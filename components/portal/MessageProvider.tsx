"use client";
// ============================================================
// AERIE — the short messages after an action, for the whole portal
// One list outside the pages, so a message is still there when the
// view that sent it is gone. An `ok` message leaves by itself, a
// `failed` one stays until it is closed. Toast is how one looks.
// ============================================================
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { reducedMotion } from "@/components/hooks/usePresence";
import { leavingProps } from "@/components/hooks/useMenu";
import { Toast } from "@/components/modals/Toast";
import "@/styles/messages.css";

export type Tone = "ok" | "failed";

export interface Message {
  text: string;
  tone: Tone;
  action?: { label: string; run: () => void };
}

/** `sent` is new each time the text is sent; `id` stays. */
type Shown = Message & { id: number; sent: number };

export const OK_MS = 4_000;
export const ACTION_MS = 8_000;
/** How long one takes to leave (styles/messages.css). */
export const MESSAGE_LEAVE_MS = 140;
const MOST = 3;

const NONE: Shown[] = [];
let list = NONE;
let lastId = 0;
const listeners = new Set<() => void>();

function set(next: Shown[]) {
  list = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * The same text again renews its message where it is, so that the focus stays on it. A fourth
 * one removes the oldest `ok` one first.
 */
function show(message: Message): void {
  const sent = ++lastId;
  const same = list.find((m) => m.text === message.text);
  if (same) return set(list.map((m) => (m === same ? { ...message, id: m.id, sent } : m)));
  const kept = [...list];
  if (kept.length >= MOST) {
    const ok = kept.filter((m) => m.tone === "ok");
    const oldest = (ok.length ? ok : kept).reduce((a, b) => (a.sent < b.sent ? a : b));
    kept.splice(kept.indexOf(oldest), 1);
  }
  set([...kept, { ...message, id: sent, sent }]);
}

/** False: it was gone already. */
function dismiss(id: number): boolean {
  if (!list.some((m) => m.id === id)) return false;
  set(list.filter((m) => m.id !== id));
  return true;
}

/** Signing out clears all. */
export function clearMessages(): void {
  set(NONE);
}

const api = { show };

export function useMessage() {
  return api;
}

const STACK = "aerie-messages";

const inMessages = (el: Element) => el.closest(`.${STACK}`) !== null;

/**
 * For a dialog that keeps Tab inside: the messages' buttons belong to the round, after the
 * dialog's own. True when it moved the focus.
 */
export function tabToMessages(e: KeyboardEvent, dialog: HTMLElement, stops: HTMLElement[]): boolean {
  const buttons = [...document.querySelectorAll<HTMLElement>(`.${STACK} > li:not([data-leaving]) button`)];
  if (buttons.length === 0) return false;
  const active = document.activeElement as HTMLElement;
  const at = buttons.indexOf(active);
  let next: HTMLElement | undefined;
  if (at >= 0) {
    next = buttons[at + (e.shiftKey ? -1 : 1)] ?? (e.shiftKey ? stops[stops.length - 1] : stops[0]);
  } else if (!e.shiftKey && active === stops[stops.length - 1]) {
    next = buttons[0];
  } else if (e.shiftKey && (active === stops[0] || active === dialog)) {
    next = buttons[buttons.length - 1];
  }
  if (!next) return false;
  e.preventDefault();
  next.focus();
  return true;
}

type Drawn = Shown & { leaving: boolean };

/** The list, and what has just gone from it, in its old place. */
function withLeaving(drawn: Drawn[], shown: Shown[]): Drawn[] {
  const now = new Map(shown.map((m) => [m.id, m]));
  const texts = new Set(shown.map((m) => m.text));
  const keep = !reducedMotion();
  const next: Drawn[] = [];
  for (const old of drawn) {
    const m = now.get(old.id);
    if (m) next.push({ ...m, leaving: false });
    // The same text sent again is not seen twice.
    else if (keep && !texts.has(old.text)) next.push({ ...old, leaving: true });
    now.delete(old.id);
  }
  return [...next, ...[...now.values()].map((m) => ({ ...m, leaving: false }))];
}

function Item({ message, onGone, giveFocusBack }: { message: Drawn; onGone: (id: number) => void; giveFocusBack: () => void }) {
  const { id, sent, text, tone, action, leaving } = message;
  const box = useRef<HTMLLIElement>(null);
  const [pointer, setPointer] = useState(false);
  const [focus, setFocus] = useState(false);
  const time = action ? ACTION_MS : OK_MS;
  const left = useRef({ sent, ms: time });
  const held = pointer || focus;

  // The time stands still while the pointer or the focus is on the message.
  useEffect(() => {
    if (leaving || tone === "failed" || held) return;
    // Sent again: its time starts over.
    if (left.current.sent !== sent) left.current = { sent, ms: time };
    const from = Date.now();
    const timer = setTimeout(() => dismiss(id), left.current.ms);
    return () => {
      clearTimeout(timer);
      left.current.ms -= Date.now() - from;
    };
  }, [id, sent, tone, time, held, leaving]);

  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => onGone(id), MESSAGE_LEAVE_MS);
    return () => clearTimeout(timer);
  }, [id, leaving, onGone]);

  // When it starts to leave. With reduced motion it is taken out at once: then just before that.
  useLayoutEffect(() => {
    const el = box.current;
    const back = () => {
      if (el?.contains(document.activeElement)) giveFocusBack();
    };
    if (leaving) back();
    return back;
  }, [leaving, giveFocusBack]);

  return (
    <li
      ref={box}
      {...leavingProps(leaving)}
      onPointerEnter={() => setPointer(true)}
      onPointerLeave={() => setPointer(false)}
      onFocus={() => setFocus(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false);
      }}
    >
      <Toast
        text={text}
        tone={tone}
        action={action && { label: action.label, run: () => dismiss(id) && action.run() }}
        onClose={() => dismiss(id)}
      />
    </li>
  );
}

export function MessageProvider({ children }: { children: React.ReactNode }) {
  const shown = useSyncExternalStore(subscribe, () => list, () => NONE);
  const [{ of, drawn }, setDrawn] = useState<{ of: Shown[]; drawn: Drawn[] }>({ of: NONE, drawn: [] });
  if (of !== shown) setDrawn({ of: shown, drawn: withLeaving(drawn, shown) });
  const gone = useCallback((id: number) => setDrawn((d) => ({ ...d, drawn: d.drawn.filter((m) => m.id !== id || !m.leaving) })), []);
  const stack = useRef<HTMLUListElement>(null);
  /** Where the focus was before it came to the messages. */
  const cameFrom = useRef<HTMLElement | null>(null);
  const giveFocusBack = useCallback(() => cameFrom.current?.focus(), []);
  // Leaving the portal, as signing out does, ends them.
  useEffect(() => clearMessages, []);

  // Open dialogs make room for the messages (styles/messages.css).
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (shown.length === 0) return;
    root.style.setProperty("--messages-h", `${stack.current?.offsetHeight ?? 0}px`);
    root.setAttribute("data-messages", "");
    return () => {
      root.style.removeProperty("--messages-h");
      root.removeAttribute("data-messages");
    };
  }, [shown, drawn]);

  return (
    <>
      {children}
      {/* Always in the page, so that what is put into it is read out. */}
      <div role="status" aria-atomic="false" className="sr-only" data-messages-status>
        {shown.map((m) => m.tone === "ok" && <p key={m.sent}>{m.text}</p>)}
      </div>
      {/* A landmark of its own, as it stands outside the page's; none while there is nothing in it. */}
      <section aria-label={shown.length ? "Messages" : undefined}>
        <ul
          ref={stack}
          className={`${STACK} custom-scrollbar`}
          onFocus={(e) => {
            if (e.relatedTarget instanceof HTMLElement && !inMessages(e.relatedTarget)) cameFrom.current = e.relatedTarget;
          }}
        >
          {drawn.map((m) => (
            <Item key={m.id} message={m} onGone={gone} giveFocusBack={giveFocusBack} />
          ))}
        </ul>
      </section>
    </>
  );
}
