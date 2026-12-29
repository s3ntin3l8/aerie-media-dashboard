// ============================================================
// AERIE — while Aerie is away, what changes something is off
// One place instead of every view: the main, secondary, tonal and
// danger buttons, submit buttons and any control marked `data-changes`
// are really disabled, also ones that appear later, and get their old
// state back afterwards. `data-offline-ok` leaves one alone.
// ============================================================
const BUTTONS = [".btn-primary", ".btn-secondary", ".btn-tonal", ".btn-danger", '[type="submit"]', ".aerie-notify-btn", ".aerie-app-pin"];
export const CHANGING = [...BUTTONS.map((selector) => `button${selector}`), "[data-changes]"]
  .map((selector) => `${selector}:not([data-offline-ok])`)
  .join(",");

const MARK = "data-offline-disabled";
type Control = HTMLButtonElement | HTMLInputElement | HTMLSelectElement;

/** Turns them off now and as they appear; the result turns back on what it turned off. */
export function disableChanges(root: HTMLElement = document.body): () => void {
  const off = (button: Control) => {
    if (button.disabled) return;
    button.disabled = true;
    button.setAttribute(MARK, "");
  };
  const sweep = () => root.querySelectorAll<Control>(CHANGING).forEach(off);

  const observer = new MutationObserver((records) => {
    for (const { type, attributeName, target } of records) {
      if (type !== "attributes" || attributeName !== "disabled") continue;
      const button = target as Control;
      if (!button.hasAttribute(MARK)) continue;
      // The view set it itself: disabled is now its own, enabled is turned off again.
      if (button.disabled) button.removeAttribute(MARK);
      else button.disabled = true;
    }
    sweep();
    observer.takeRecords();
  });
  sweep();
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "class"] });

  return () => {
    observer.disconnect();
    root.querySelectorAll<Control>(`[${MARK}]`).forEach((button) => {
      button.disabled = false;
      button.removeAttribute(MARK);
    });
  };
}
