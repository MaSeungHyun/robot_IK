/** Physical keys are stable across layouts; event.key is not (Korean IME turns Z into ㅋ). */
export function shortcutCode(event: KeyboardEvent): string {
  return event.code;
}

export function hasMod(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.metaKey;
}

export function isModShortcut(event: KeyboardEvent, code: string): boolean {
  return hasMod(event) && event.code === code;
}

/** True during IME composition (Korean/Hangul, keyCode 229 / key Process). */
export function isImeKey(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229 || event.key === "Process";
}

const NON_TEXT_INPUT = new Set([
  "button",
  "checkbox",
  "radio",
  "reset",
  "submit",
  "file",
  "image",
  "range",
  "hidden",
  "color",
]);

/** True only when typing in a text-like field. Checkboxes, radios, buttons, and selects do not count. */
export function isTypingInField(target: EventTarget | null): boolean {
  const el = target instanceof Element ? target : null;
  if (!el) return false;
  if (el.closest('[contenteditable="true"],[role="textbox"]')) return true;
  const field = el.closest("input,textarea,select");
  if (!field) return false;
  if (field instanceof HTMLTextAreaElement) return true;
  if (field instanceof HTMLSelectElement) return false;
  if (!(field instanceof HTMLInputElement)) return false;
  const type = (field.type || "text").toLowerCase();
  return !NON_TEXT_INPUT.has(type);
}

function isVisibleOverlay(node: Element): boolean {
  if (!(node instanceof HTMLElement)) return false;
  if (node.hasAttribute("hidden") || node.getAttribute("aria-hidden") === "true") return false;
  return node.getClientRects().length > 0;
}

/**
 * Block editor shortcuts when the event came from a listbox/menu/dialog, or a visible modal
 * dialog is open. Flyouts marked data-keeps-shortcuts (e.g. the Asset panel) stay open to keys.
 * A leftover hidden Radix listbox in the document does not block.
 */
export function isShortcutUiBlocked(event: KeyboardEvent): boolean {
  const target = event.target instanceof Element ? event.target : document.activeElement;
  if (
    target instanceof Element &&
    target.closest('[role="dialog"]:not([data-keeps-shortcuts]),[role="listbox"],[role="menu"]')
  ) {
    return true;
  }
  for (const dialog of document.querySelectorAll('[role="dialog"]:not([data-keeps-shortcuts])')) {
    if (isVisibleOverlay(dialog)) return true;
  }
  return false;
}
