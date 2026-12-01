"use client";

import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import { childrenOf, inOrder, type Category, type Taxonomy } from "@/lib/categories";
import ConfirmDialog from "./ConfirmDialog";
import { PlusIcon, TrashIcon } from "./icons";
import { btnDark, inputCls, panelCls, rowCls } from "./ui";

type Pending = { kind: "category"; id: string; name: string; count: number; subs: number } | { kind: "tag"; name: string; count: number };

const nameField = "min-w-0 rounded-lg bg-transparent px-1.5 py-1.5 text-sm font-medium text-foreground outline-none transition focus:bg-accent-soft";
const countBadge = "min-w-7 shrink-0 rounded-md bg-accent-soft px-2 py-0.5 text-center text-[12px] font-bold tabular-nums text-muted";
const trashBtn = "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-2 transition hover:bg-accent-soft hover:text-rose-600 active:text-rose-600";
const menuItem = "flex w-full items-center rounded-lg px-2.5 py-2 text-start text-[13px] font-medium transition hover:bg-accent-soft active:bg-accent-soft";

/** The width of a name field follows its text, so the number sits right next to the name. */
const sizeOf = (text: string) => Math.min(Math.max(text.length + 1, 3), 28);

/** A three-dot button that opens a small menu on its left edge. `children` is drawn only while it is open. */
function DotsMenu({ label, children }: { label: string; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={root} className="relative shrink-0">
      <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={trashBtn}>
        <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor">
          <circle cx="8" cy="3" r="1.4" />
          <circle cx="8" cy="8" r="1.4" />
          <circle cx="8" cy="13" r="1.4" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute start-0 top-full z-30 mt-1 max-h-64 min-w-[11rem] overflow-y-auto rounded-xl border border-line bg-card p-1 shadow-lg">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** What a category's menu offers: add a subcategory, move it under another category, delete it. */
function CategoryMenuBody({ c, subs, parents, close, onAddSub, onMove, onDelete }: { c: Category & { depth: 0 | 1 }; subs: number; parents: Category[]; close: () => void; onAddSub: () => void; onMove: (parent: string) => void; onDelete: () => void }) {
  const [moving, setMoving] = useState(false);
  if (moving) {
    return (
      <>
        <button type="button" role="menuitem" onClick={() => setMoving(false)} className={`${menuItem} text-muted`}>
          ‹ Back
        </button>
        {c.parent && (
          <button type="button" role="menuitem" onClick={() => { onMove(""); close(); }} className={menuItem}>
            Top level
          </button>
        )}
        {parents.map((p) => (
          <button key={p.id} type="button" role="menuitem" onClick={() => { onMove(p.id); close(); }} className={`${menuItem} ${p.id === c.parent ? "font-bold" : ""}`}>
            {p.id === c.parent ? "✓ " : ""}
            <bdi>{p.name}</bdi>
          </button>
        ))}
      </>
    );
  }
  return (
    <>
      {!c.depth && (
        <button type="button" role="menuitem" onClick={() => { onAddSub(); close(); }} className={menuItem}>
          Add subcategory
        </button>
      )}
      {subs === 0 && (parents.length > 0 || c.parent) && (
        <button type="button" role="menuitem" onClick={() => setMoving(true)} className={menuItem}>
          Move under…
        </button>
      )}
      <button type="button" role="menuitem" onClick={() => { onDelete(); close(); }} className={`${menuItem} text-rose-600`}>
        Delete
      </button>
    </>
  );
}

/** Add, rename and delete the categories (types of food) and tags (keywords) available on the site. */
export default function ManageTaxonomy({
  initial,
  categoryCounts,
  tagCounts,
}: {
  initial: Taxonomy;
  categoryCounts: Record<string, number>;
  tagCounts: Record<string, number>;
}) {
  const router = useRouter();
  const [tax, setTax] = useState<Taxonomy>(initial);
  const [newCategory, setNewCategory] = useState("");
  // The category a new subcategory is being typed for.
  const [subOf, setSubOf] = useState<string | null>(null);
  const [newSub, setNewSub] = useState("");
  const [newTag, setNewTag] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(body: Record<string, unknown>) {
    setError("");
    try {
      const res = await fetch("/api/taxonomy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error();
      setTax((await res.json()) as Taxonomy);
      router.refresh();
    } catch {
      setError("Couldn't save the change. Try again.");
    }
  }

  async function confirmDelete() {
    if (!pending) return;
    setBusy(true);
    await send(pending.kind === "category" ? { op: "deleteCategory", id: pending.id } : { op: "deleteTag", name: pending.name });
    setBusy(false);
    setPending(null);
  }

  return (
    <div className="space-y-5">
      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </p>
      )}

      {/* Categories */}
      <section className={`${panelCls} space-y-3 p-4`}>
        <div>
          <h2 className="text-sm font-bold">Categories</h2>
          <p className="text-[12px] text-muted">The type of food (cookies, soup, dessert...). Recipes are browsed by category. A category can have subcategories (one level): a recipe in a subcategory also shows under its parent.</p>
        </div>

        <form
          className="flex items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newCategory.trim()) return;
            await send({ op: "addCategory", name: newCategory });
            setNewCategory("");
          }}
        >
          <input dir="auto" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="New category" aria-label="New category" className={`${inputCls} min-w-0 flex-1 py-2`} />
          <button type="submit" className={btnDark}>
            <PlusIcon className="h-3.5 w-3.5" />
            Add
          </button>
        </form>

        <ul className="space-y-2">
          {inOrder(tax.categories).map((c) => {
            const subs = childrenOf(tax.categories, c.id).length;
            const parents = tax.categories.filter((p) => !p.parent && p.id !== c.id);
            const count = categoryCounts[c.id] ?? 0;
            return (
              <Fragment key={c.id}>
                {/* Left to right: the menu, the number (kept apart from the menu), then the name at the far right */}
                <li className={`flex items-center gap-2 p-2 ${rowCls} ${c.depth ? "me-6" : ""}`}>
                  <DotsMenu label={`Options for ${c.name}`}>
                    {(close) => (
                      <CategoryMenuBody
                        c={c}
                        subs={subs}
                        parents={parents}
                        close={close}
                        onAddSub={() => {
                          setSubOf(c.id);
                          setNewSub("");
                        }}
                        onMove={(parent) => void send({ op: "setParent", id: c.id, parent })}
                        onDelete={() => setPending({ kind: "category", id: c.id, name: c.name, count, subs })}
                      />
                    )}
                  </DotsMenu>
                  <span className={`${countBadge} ms-3`} title="Recipes in this category">
                    {count}
                  </span>
                  <span className="min-w-0 flex-1" />
                  <input
                    key={c.name}
                    dir="auto"
                    size={sizeOf(c.name)}
                    defaultValue={c.name}
                    aria-label={`Rename ${c.name}`}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== c.name) void send({ op: "renameCategory", id: c.id, name: v });
                      else e.target.value = c.name;
                    }}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                    className={nameField}
                  />
                </li>
                {subOf === c.id && (
                  <li className="me-6">
                    <form
                      className="flex items-center gap-2"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!newSub.trim()) return;
                        await send({ op: "addCategory", name: newSub, parent: c.id });
                        setNewSub("");
                        setSubOf(null);
                      }}
                    >
                      <input autoFocus dir="auto" value={newSub} onChange={(e) => setNewSub(e.target.value)} placeholder={`New subcategory of ${c.name}`} aria-label={`New subcategory of ${c.name}`} className={`${inputCls} min-w-0 flex-1 py-2`} />
                      <button type="submit" className={btnDark}>
                        <PlusIcon className="h-3.5 w-3.5" />
                        Add
                      </button>
                    </form>
                  </li>
                )}
              </Fragment>
            );
          })}
          {tax.categories.length === 0 && <li className="text-[12px] italic text-muted-2">No categories yet</li>}
        </ul>
      </section>

      {/* Tags */}
      <section className={`${panelCls} space-y-3 p-4`}>
        <div>
          <h2 className="text-sm font-bold">Tags</h2>
          <p className="text-[12px] text-muted">Keywords that describe a dish (spicy, 15 minutes...). Used to search and offered when you add a recipe.</p>
        </div>

        <form
          className="flex items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newTag.trim()) return;
            await send({ op: "addTag", name: newTag });
            setNewTag("");
          }}
        >
          <input dir="auto" value={newTag} onChange={(e) => setNewTag(e.target.value)} placeholder="New tag" aria-label="New tag" className={`${inputCls} min-w-0 flex-1 py-2`} />
          <button type="submit" className={btnDark}>
            <PlusIcon className="h-3.5 w-3.5" />
            Add
          </button>
        </form>

        <ul className="space-y-2">
          {tax.tags.map((t) => (
            <li key={t} className={`flex items-center gap-2 p-2 ${rowCls}`}>
              {/* Left to right: the delete icon, the number (kept apart from it), then the name at the far right */}
              <button type="button" aria-label={`Delete tag ${t}`} onClick={() => setPending({ kind: "tag", name: t, count: tagCounts[t] ?? 0 })} className={trashBtn}>
                <TrashIcon className="h-3.5 w-3.5" />
              </button>
              <span className={`${countBadge} ms-3`} title="Recipes with this tag">
                {tagCounts[t] ?? 0}
              </span>
              <span className="min-w-0 flex-1" />
              <input
                key={t}
                dir="auto"
                size={sizeOf(t)}
                defaultValue={t}
                aria-label={`Rename tag ${t}`}
                onBlur={(e) => {
                  const v = e.target.value.trim().replace(/^#/, "");
                  if (v && v !== t) void send({ op: "renameTag", from: t, to: v });
                  else e.target.value = t;
                }}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                className={nameField}
              />
            </li>
          ))}
          {tax.tags.length === 0 && <li className="text-[12px] italic text-muted-2">No tags yet</li>}
        </ul>
      </section>

      <ConfirmDialog
        open={!!pending}
        title={pending ? `Delete "${pending.name}"?` : ""}
        message={pending ? `It will be removed from ${pending.count} recipe${pending.count === 1 ? "" : "s"}.${pending.kind === "category" && pending.subs ? ` Its ${pending.subs} subcategor${pending.subs === 1 ? "y becomes a regular category" : "ies become regular categories"}.` : ""} This can't be undone.` : undefined}
        busy={busy}
        onConfirm={confirmDelete}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}
