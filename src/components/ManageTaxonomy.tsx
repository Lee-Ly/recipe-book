"use client";

import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import { childrenOf, inOrder, type Category, type Taxonomy } from "@/lib/categories";
import ConfirmDialog from "./ConfirmDialog";
import { PlusIcon, TrashIcon } from "./icons";
import { btnDark, inputCls, panelCls, rowCls } from "./ui";

type Pending = { kind: "category"; id: string; name: string; count: number; subs: number } | { kind: "tag"; name: string; count: number };

const nameField = "min-w-0 rounded-lg bg-transparent px-1.5 py-1.5 text-sm font-medium text-foreground outline-none transition focus:bg-accent-soft";
const countBadge = "min-w-7 shrink-0 rounded-md bg-accent-soft px-2 py-0.5 text-center text-[12px] font-bold tabular-nums text-muted";
const trashBtn = "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-2 transition hover:bg-accent-soft hover:text-rose-600 active:text-rose-600";

/** The width of a name field follows its text, so the number sits right next to the name. */
const sizeOf = (text: string) => Math.min(Math.max(text.length + 1, 3), 28);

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

  // Drag and drop: the handle follows the pointer (mouse or finger); the row under it says where it would land.
  const [drag, setDrag] = useState<{ id: string; over: string | null; place: "before" | "after" | "into" } | null>(null);

  function startDrag(e: React.PointerEvent, id: string) {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id, over: null, place: "after" });
  }

  function moveDrag(e: React.PointerEvent) {
    if (!drag) return;
    if (e.clientY < 70) window.scrollBy(0, -12);
    else if (e.clientY > window.innerHeight - 70) window.scrollBy(0, 12);
    const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-cat-id]");
    const target = row ? tax.categories.find((c) => c.id === row.dataset.catId) : undefined;
    const me = tax.categories.find((c) => c.id === drag.id);
    if (!row || !target || !me || target.id === me.id) return setDrag({ ...drag, over: null });
    const box = row.getBoundingClientRect();
    const at = (e.clientY - box.top) / box.height;
    const hasKids = childrenOf(tax.categories, me.id).length > 0;
    // Under another category: only onto a top-level one, and only for a category without subcategories of its own.
    const canInto = !target.parent && !hasKids;
    let over = target.id;
    let place: "before" | "after" | "into" = canInto && at > 0.3 && at < 0.7 ? "into" : at < 0.5 ? "before" : "after";
    // A category with subcategories stays top-level: next to a subcategory it goes next to that one's parent.
    if (hasKids && target.parent) {
      if (target.parent === me.id) return setDrag({ ...drag, over: null });
      over = target.parent;
      place = "after";
    }
    setDrag({ ...drag, over, place });
  }

  function endDrag() {
    const d = drag;
    setDrag(null);
    if (d?.over) void send({ op: "moveCategory", id: d.id, ref: d.over, place: d.place });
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
            const count = categoryCounts[c.id] ?? 0;
            return (
              <Fragment key={c.id}>
                {/* Left to right: the number, delete, add subcategory, drag handle, then the name at the far right */}
                <li data-cat-id={c.id} className={`relative flex items-center gap-2 p-2 ${rowCls} ${c.depth ? "me-6" : ""} ${drag?.id === c.id ? "opacity-40" : ""} ${drag?.over === c.id && drag.place === "into" ? "!border-accent bg-accent-soft" : ""}`}>
                  {drag?.over === c.id && drag.place !== "into" && <span aria-hidden className={`pointer-events-none absolute inset-x-0 h-0.5 rounded bg-accent ${drag.place === "before" ? "-top-[5px]" : "-bottom-[5px]"}`} />}
                  <span className={countBadge} title="Recipes in this category">
                    {count}
                  </span>
                  <button type="button" aria-label={`Delete ${c.name}`} title="Delete" onClick={() => setPending({ kind: "category", id: c.id, name: c.name, count, subs })} className={trashBtn}>
                    <TrashIcon className="h-3.5 w-3.5" />
                  </button>
                  {c.depth ? (
                    <span className="h-8 w-8 shrink-0" aria-hidden />
                  ) : (
                    <button type="button" aria-label={`Add a subcategory to ${c.name}`} title="Add subcategory" onClick={() => { setSubOf(subOf === c.id ? null : c.id); setNewSub(""); }} className={trashBtn}>
                      <PlusIcon className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Drag ${c.name} to move it`}
                    title="Drag to move"
                    onPointerDown={(e) => startDrag(e, c.id)}
                    onPointerMove={moveDrag}
                    onPointerUp={endDrag}
                    onPointerCancel={() => setDrag(null)}
                    className={`${trashBtn} cursor-grab touch-none select-none hover:text-foreground active:cursor-grabbing`}
                  >
                    <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor">
                      <path d="M8 1.5 12.5 7h-9z" />
                      <path d="M8 14.5 3.5 9h9z" />
                    </svg>
                  </button>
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
              {/* Left to right: the number, the delete icon, then the name at the far right */}
              <span className={`${countBadge}`} title="Recipes with this tag">
                {tagCounts[t] ?? 0}
              </span>
              <button type="button" aria-label={`Delete tag ${t}`} onClick={() => setPending({ kind: "tag", name: t, count: tagCounts[t] ?? 0 })} className={trashBtn}>
                <TrashIcon className="h-3.5 w-3.5" />
              </button>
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
