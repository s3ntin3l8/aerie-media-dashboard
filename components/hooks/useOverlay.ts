"use client";
// ============================================================
// AERIE — how a dialog or sheet leaves, and where the focus goes
// Most dialogs are taken out of the page by the component that opened
// them, in one go. So what is seen leaving is a picture of the dialog:
// a copy without behaviour, which takes no clicks and is hidden from
// screen readers. The motion itself is in styles/overlays.css.
// ============================================================
import { useEffect, useLayoutEffect, useState } from "react";
import { reducedMotion } from "@/components/hooks/usePresence";

/** The longest way out, a phone's sheet (styles/overlays.css). */
export const OVERLAY_LEAVE_MS = 220;

const DIALOG = '[aria-modal="true"]';

/** What had the focus when a dialog opened, and the dialog that was in, if any. */
interface Opener {
  el: HTMLElement | null;
  within: Element | null;
}
const openers = new WeakMap<Element, Opener>();

function currentOpener(): Opener {
  const active = typeof document === "undefined" ? null : document.activeElement;
  const el = active instanceof HTMLElement && active !== document.body ? active : null;
  return { el, within: el?.closest(DIALOG) ?? null };
}

/** Opened from a dialog that is gone by now: what opened that one. */
function focusOpener(opener: Opener | undefined) {
  let at = opener;
  while (at && !at.el?.isConnected) at = at.within ? openers.get(at.within) : undefined;
  at?.el?.focus();
}

/** The pictures on their way out, and what ends each. */
const leaving = new Map<HTMLElement, () => void>();

/** The names of loading frames that are making way for their dialogs (components/modals/lazyDialog.tsx). */
const madeWay = new Set<string>();

const quoted = (id: string) => id.replace(/["\\]/g, "\\$&");

/** One dialog, also when it is opened again. */
function nameOf(card: Element): string {
  const heading = card.getAttribute("aria-labelledby");
  return card.getAttribute("aria-label") ?? (heading && card.querySelector(`[id="${quoted(heading)}"]`)?.textContent) ?? "";
}

function endPictureOf(name: string) {
  for (const [picture, end] of leaving) if (picture.dataset.leavingOverlay === name) end();
}

/** An element around the dialog, only so that its styles still reach the picture. */
function scopeOf(el: Element): HTMLElement {
  const scope = document.createElement("div");
  scope.className = el.className;
  for (const { name, value } of el.attributes) if (name === "style" || (name.startsWith("data-") && name !== "data-testid")) scope.setAttribute(name, value);
  scope.style.setProperty("display", "contents", "important");
  scope.dataset.leavingScope = "";
  return scope;
}

/** A copy has the values the page was made with, not the ones that were typed, nor where it was scrolled to. */
function copyState(from: Element, to: Element) {
  const copies = to.querySelectorAll("*");
  from.querySelectorAll("*").forEach((el, i) => {
    const copy = copies[i];
    if (el instanceof HTMLInputElement && copy instanceof HTMLInputElement) {
      if (el.type !== "file") copy.value = el.value;
      copy.checked = el.checked;
    } else if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
      (copy as HTMLTextAreaElement | HTMLSelectElement).value = el.value;
    }
    if (el.scrollTop) copy.scrollTop = el.scrollTop;
    if (el.scrollLeft) copy.scrollLeft = el.scrollLeft;
  });
}

/** What moves in the dialog, e.g. a busy button, goes on in the picture from where it is. What has ended stays ended. */
function copyAnimations(from: Element, to: Element) {
  const running = (root: Element) => {
    const at = new Map([...root.querySelectorAll("*")].map((el, i) => [el, i]));
    return (root.getAnimations?.({ subtree: true }) ?? []).flatMap((animation) => {
      const { target, pseudoElement } = (animation.effect ?? {}) as Partial<KeyframeEffect>;
      const index = target && at.get(target);
      if (index === undefined) return [];
      return [{ animation, key: `${index}${pseudoElement ?? ""} ${(animation as Partial<CSSAnimation>).animationName ?? ""}` }];
    });
  };
  const times = new Map(running(from).map(({ animation, key }) => [key, animation.currentTime]));
  const card = to.querySelector("[data-leaving-card]");
  for (const { animation, key } of running(to)) {
    if ((animation.effect as KeyframeEffect).target === card) continue;
    if (times.has(key)) animation.currentTime = times.get(key)!;
    else animation.cancel();
  }
}

/** Called while the dialog is still in the page. */
function leave(card: HTMLElement) {
  if (card.querySelector("[data-replaced]")) {
    const name = nameOf(card);
    madeWay.add(name);
    // The dialog takes it in this same update; without one, nothing is left over.
    queueMicrotask(() => madeWay.delete(name));
    return;
  }
  const scrim = card.parentElement;
  const at = scrim ? [...scrim.children].indexOf(card) : -1;
  if (!scrim?.isConnected || at < 0 || reducedMotion()) return;
  const name = nameOf(card);
  endPictureOf(name);

  const picture = scrim.cloneNode(true) as HTMLElement;
  const copy = picture.children[at] as HTMLElement;
  // The page may look for these; only a drawing refers to its own ids.
  for (const el of [picture, ...picture.querySelectorAll("[id]")]) if (!el.closest("svg")) el.removeAttribute("id");
  // By its name a radio button's copy would take the choice from the real ones.
  for (const el of picture.querySelectorAll("input")) el.removeAttribute("name");
  for (const name of ["role", "aria-modal", "aria-labelledby", "tabindex"]) copy.removeAttribute(name);
  picture.setAttribute("inert", "");
  picture.setAttribute("aria-hidden", "true");
  picture.dataset.leavingOverlay = name;
  copy.dataset.leavingCard = "";

  // Closed while it still opens: it leaves from where it is. Below a dialog that opens now.
  const scrimNow = getComputedStyle(scrim);
  const cardNow = getComputedStyle(card);
  picture.style.opacity = scrimNow.opacity;
  copy.style.opacity = cardNow.opacity;
  copy.style.transform = cardNow.transform;
  const z = Number.parseInt(scrimNow.zIndex, 10);
  if (!Number.isNaN(z)) picture.style.zIndex = String(z - 1);

  let outer = picture;
  for (let el = scrim.parentElement; el && el !== document.body; el = el.parentElement) {
    const scope = scopeOf(el);
    scope.append(outer);
    outer = scope;
  }
  document.body.append(outer);
  copyState(scrim, picture);
  copyAnimations(scrim, picture);

  const end = () => {
    clearTimeout(timer);
    leaving.delete(picture);
    outer.remove();
  };
  const timer = setTimeout(end, OVERLAY_LEAVE_MS);
  leaving.set(picture, end);
}

/**
 * For a dialog's card, whose parent is its backdrop, in a component that is there only while the
 * dialog is open. Taken out of the page, the dialog gives the focus back and is seen leaving.
 */
export function useOverlay(cardRef: React.RefObject<HTMLElement | null>) {
  // Read before anything in the dialog takes the focus by `autoFocus`.
  const [opener] = useState(currentOpener);

  // A layout effect ends before its elements are taken out, and before a dialog that opens at the
  // same time takes the focus.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    openers.set(card, opener);
    endPictureOf(nameOf(card));
    // In the frame's place, which has arrived already.
    if (madeWay.delete(nameOf(card))) {
      card.dataset.arrived = "";
      if (card.parentElement) card.parentElement.dataset.arrived = "";
    }
    return () => {
      leave(card);
      focusOpener(opener);
    };
  }, [cardRef, opener]);

  // Once more for a button that was disabled until this very update.
  useEffect(
    () => () => {
      if (document.activeElement === null || document.activeElement === document.body) focusOpener(opener);
    },
    [opener],
  );
}
