"use client";

import { useEffect, useState } from "react";
import { btnPrimary } from "./ui";

/** The header's Save button. It lives outside the form, so the form tells it when a save is under way ("recipe-saving" event). */
export default function SaveButton() {
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setSaving((e as CustomEvent<boolean>).detail);
    window.addEventListener("recipe-saving", on);
    return () => window.removeEventListener("recipe-saving", on);
  }, []);
  return (
    <button type="submit" form="recipe-form" disabled={saving} className={`${btnPrimary} disabled:opacity-60`}>
      {saving ? "Saving…" : "Save"}
    </button>
  );
}
