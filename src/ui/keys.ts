// N10: when a single-key shortcut (Space, Delete) may act — not while the student types in a box,
// presses a focused button (Space clicks it already), holds a modifier, or has a dialog open.
export function shortcutAllowed(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (document.querySelector('[aria-modal="true"]')) return false;
  const el = e.target;
  return !(
    el instanceof HTMLElement &&
    (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(el.tagName))
  );
}

/**
 * SUGGESTIONS 43: when a Ctrl/Cmd shortcut of the drawing modes may act. A focused button has no
 * use for one, so it does right after a click on a button. In a one-line box only Group and
 * Ungroup do (the rest are the box's own: Undo, Paste, a Mac's Ctrl + D): the value typed is put
 * in first. In a text's words, a list or a dialog: never.
 */
export function drawingShortcutAllowed(e: KeyboardEvent): boolean {
  if (e.altKey || document.querySelector('[aria-modal="true"]')) return false;
  const el = e.target;
  if (!(el instanceof HTMLElement)) return true;
  if (el.isContentEditable || ['TEXTAREA', 'SELECT'].includes(el.tagName)) return false;
  if (el.tagName !== 'INPUT') return true;
  if (e.key.toLowerCase() !== 'g') return false;
  el.blur();
  return true;
}
