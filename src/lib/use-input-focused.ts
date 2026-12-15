"use client";

import { useEffect, useState } from "react";

const NON_KEYBOARD_INPUT_TYPES = new Set([
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "file",
  "range",
  "color",
  "hidden",
]);

function isKeyboardInput(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    return !el.disabled;
  }
  if (el instanceof HTMLInputElement) {
    return !el.disabled && !el.readOnly && !NON_KEYBOARD_INPUT_TYPES.has(el.type);
  }
  return (el as HTMLElement).isContentEditable === true;
}

/**
 * Tracks whether a keyboard-triggering form control is currently focused,
 * so floating action buttons and swipe gestures stay out of the way while typing.
 */
export function useTextInputFocused(): boolean {
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    let rafId = 0;

    function syncFocus() {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        setFocused(isKeyboardInput(document.activeElement));
      });
    }

    document.addEventListener("focusin", syncFocus);
    document.addEventListener("focusout", syncFocus);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("focusin", syncFocus);
      document.removeEventListener("focusout", syncFocus);
    };
  }, []);

  return focused;
}
