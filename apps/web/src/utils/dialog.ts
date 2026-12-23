/**
 * @file dialog.ts
 * @description Keyboard and screen reader behaviour shared by every modal dialog:
 * focus moves into it when it opens, Tab stays inside, Escape closes it, and
 * closing it gives the focus back to what opened it.
 */

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** Open dialogs, the last one on top: only that one answers to the keyboard. */
const openDialogs: HTMLElement[] = [];

function focusableIn(dialog: HTMLElement): HTMLElement[] {
  return [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    // Missing in older browsers and in jsdom: there, every match counts as visible.
    (element) => element.checkVisibility?.() ?? true,
  );
}

/**
 * Put the returned ref, and `tabIndex={-1}`, on the element with `role="dialog"`.
 * Call it before any early return, with the same `isOpen` that decides whether it renders.
 */
export function useDialog(isOpen: boolean, onClose: () => void): RefObject<HTMLDivElement | null> {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Read while rendering, because a field with autoFocus takes the focus before any effect runs.
  const wasOpenRef = useRef(false);
  const focusedBeforeRef = useRef<Element | null>(null);
  if (isOpen && !wasOpenRef.current) focusedBeforeRef.current = document.activeElement;
  wasOpenRef.current = isOpen;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return;

    const focusIsInside = dialog.contains(document.activeElement);
    // When one dialog replaces another, the first has already given the focus back by now.
    const opener = focusIsInside ? focusedBeforeRef.current : document.activeElement;
    // The dialog itself and not its first field: a phone would open its keyboard over it.
    if (!focusIsInside) dialog.focus({ preventScroll: true });
    // It is not a control, so no ring around it: the one on its buttons is enough.
    dialog.style.outline = "none";
    openDialogs.push(dialog);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== dialog || event.defaultPrevented) return;
      if (event.key === "Escape" && !event.isComposing) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = focusableIn(dialog);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      const active = document.activeElement;
      const outside = !dialog.contains(active);
      if (event.shiftKey && (outside || active === first || active === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (outside || active === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      openDialogs.splice(openDialogs.indexOf(dialog), 1);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [isOpen]);

  return dialogRef;
}
