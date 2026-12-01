"use client";

import { useState, useSyncExternalStore } from "react";
import BackButton from "./BackButton";
import ConfirmDialog from "./ConfirmDialog";
import SiteHeader from "./SiteHeader";
import { btnDark, btnGhost, btnPrimary, fieldLabel, inputCls, panelCls, rowCls } from "./ui";

interface State {
  enabled: boolean;
  password: string;
}

const noSubscribe = () => () => {};
const origin = () => window.location.origin;

/** The owner's control for the password friends use to view the site. */
export default function AccessSettings({ initial }: { initial: State }) {
  const [state, setState] = useState<State>(initial);
  const [draft, setDraft] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const site = useSyncExternalStore(noSubscribe, origin, () => "");

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/access", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const json = (await res.json()) as State & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Couldn't save.");
      setState({ enabled: json.enabled, password: json.password });
      setDraft("");
      setMessage(body.op === "disable" ? "Friends' access is off. Everyone who had the password was signed out." : body.op === "enable" ? "Friends' access is on." : "Saved. Everyone who had the old password was signed out and needs the new one.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(`${what} copied.`);
      setError("");
    } catch {
      setError("Couldn't copy. Select the text and copy it by hand.");
    }
  }

  // The password comes last, so the password window can pick it out when a friend pastes the whole message.
  const invitation = `היי! הנה ספר המתכונים שלי: ${site}\nאפשר להעתיק את כל ההודעה ולהדביק בשדה הסיסמה.\nהסיסמה: ${state.password}`;

  const toggle = (
    <button
      type="button"
      role="switch"
      aria-checked={state.enabled}
      aria-label="Friends' access"
      disabled={busy}
      onClick={() => (state.enabled ? setAsking(true) : void send({ op: "enable" }))}
      className="flex items-center gap-1.5 text-xs font-bold disabled:opacity-50"
    >
      <span className="text-muted">{state.enabled ? "On" : "Off"}</span>
      <span aria-hidden className={`flex h-6 w-11 items-center rounded-full p-0.5 transition ${state.enabled ? "justify-end bg-accent" : "justify-start bg-line-strong"}`}>
        <span className="h-5 w-5 rounded-full bg-white shadow-sm" />
      </span>
    </button>
  );

  return (
    <>
    <SiteHeader left={<BackButton />} center={<h1 className="text-base font-bold">Friends&apos; Access</h1>} right={toggle} />
    <div dir="ltr" className="mx-auto max-w-2xl space-y-5 pb-4 pt-4">
      {(message || error) && (
        <p role={error ? "alert" : "status"} className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${error ? "border-red-200 bg-red-50 text-red-700" : "border-line bg-accent-soft text-ink-2"}`}>
          {error || message}
        </p>
      )}

      <section className={`${panelCls} space-y-3 p-4`}>
        <div>
          <h2 className="text-sm font-bold">Friends&apos; access is {state.enabled ? "on" : "off"}</h2>
          <p className="text-[11px] text-muted">
            Friends who enter the friends&apos; password can view all the recipes. They can&apos;t change anything, and they don&apos;t see your notes or favorites. Your own password still gives you full access.
          </p>
        </div>

        {state.password && (
          <div className="space-y-2">
            <div>
              <span className={fieldLabel}>Site address</span>
              <div className={`flex items-center gap-2 p-2 ${rowCls}`}>
                <span dir="ltr" className="min-w-0 flex-1 truncate px-1.5 text-sm font-medium">
                  {site}
                </span>
                <button type="button" onClick={() => copy(site, "Address")} className={btnGhost}>
                  Copy
                </button>
              </div>
            </div>
            <div>
              <span className={fieldLabel}>Friends&apos; password</span>
              <div className={`flex items-center gap-2 p-2 ${rowCls}`}>
                <span dir="ltr" className="min-w-0 flex-1 truncate px-1.5 text-sm font-bold tracking-wide">
                  {state.password}
                </span>
                <button type="button" onClick={() => copy(state.password, "Password")} className={btnGhost}>
                  Copy
                </button>
              </div>
            </div>
            {state.enabled ? (
              <button type="button" onClick={() => copy(invitation, "Invitation")} className={`${btnPrimary} w-full py-2.5`}>
                Copy invitation (address and password)
              </button>
            ) : (
              <p className="text-[11px] text-muted">This password is kept and works again when you turn access on.</p>
            )}
          </div>
        )}
      </section>

      <section className={`${panelCls} space-y-3 p-4`}>
        <div>
          <h2 className="text-sm font-bold">{state.password ? "Change the password" : "Turn on friends' access"}</h2>
          <p className="text-[11px] text-muted">{state.password ? "Changing it signs every friend out until they enter the new password." : "Choose a password to give to your friends (at least 6 characters), or let the site make one."}</p>
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) void send({ op: "set", password: draft });
          }}
        >
          <input dir="ltr" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="New friends' password" aria-label="New friends' password" autoComplete="off" className={`${inputCls} min-w-0 flex-1 py-2`} />
          <button type="submit" disabled={busy || !draft.trim()} className={btnDark}>
            {state.password ? "Save" : "Turn on"}
          </button>
        </form>
        <button type="button" disabled={busy} onClick={() => send({ op: "generate" })} className={`${btnGhost} w-full`}>
          Make a new random password
        </button>
      </section>

      <ConfirmDialog
        open={asking}
        title="Turn off friends' access?"
        message="Your friends will be signed out and can't open the site until you turn it on again with a password."
        confirmLabel="Turn off"
        busy={busy}
        onConfirm={async () => {
          await send({ op: "disable" });
          setAsking(false);
        }}
        onCancel={() => setAsking(false)}
      />
    </div>
    </>
  );
}
