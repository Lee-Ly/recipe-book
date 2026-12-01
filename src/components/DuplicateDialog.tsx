"use client";

import { btnDark, btnGhost, btnPrimary } from "./ui";

/** Asks what to do when the link being saved already belongs to a recipe. */
export default function DuplicateDialog({ title, onOverride, onKeepBoth, onCancel }: { title: string; onOverride: () => void; onKeepBoth: () => void; onCancel: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-5" onClick={onCancel}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="duplicate-title" className="w-full max-w-sm rounded-2xl bg-card p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 id="duplicate-title" className="text-base font-bold">
          This link is already saved
        </h2>
        <p className="mt-1.5 text-sm text-muted">
          You have a recipe from this link: <bdi className="font-bold text-foreground">{title}</bdi>. Override it, or keep both?
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <button type="button" onClick={onOverride} className={`${btnPrimary} py-2.5`}>
            Override
          </button>
          <button type="button" onClick={onKeepBoth} className={`${btnDark} py-2.5`}>
            Keep both
          </button>
          <button type="button" autoFocus onClick={onCancel} className={btnGhost}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
