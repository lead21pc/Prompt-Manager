import React, { useLayoutEffect, useRef } from 'react';
import { useUi } from '../settings';

/**
 * Lifts an element above the page while open and puts it back in its place afterwards. It is the same element, so scroll,
 * selections and answers stay. The browser closes it on a click outside or on Esc and then calls close.
 */
export function usePopout<T extends HTMLElement>(open: boolean, close: () => void) {
  const { tab, workbench } = useUi(),
    ref = useRef<T>(null),
    latest = useRef(close);
  latest.current = close;
  // Leaving the tab hides the element without closing it, which would leave the page behind it dead.
  useLayoutEffect(() => {
    latest.current();
  }, [tab, workbench]);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!open || !element) return;
    const before = (e: Event) => {
      if ((e as ToggleEvent).newState === 'closed') latest.current();
    };
    const after = (e: Event) => {
      if (e.target === element && (e as ToggleEvent).newState === 'closed') element.removeAttribute('popover');
    };
    element.setAttribute('popover', 'auto');
    element.showPopover();
    element.addEventListener('beforetoggle', before);
    element.addEventListener('toggle', after);
    return () => {
      element.removeEventListener('beforetoggle', before);
      element.removeEventListener('toggle', after);
      if (element.matches(':popover-open')) element.hidePopover();
      element.removeAttribute('popover');
    };
  }, [open]);
  return ref;
}
export function ExpandButton({ open, name, toggle }: { open: boolean; name: string; toggle: () => void }) {
  const { L } = useUi(),
    label = open ? L('Thu nhỏ lại', 'Restore the layout') : `${L('Phóng to', 'Expand')} ${name}`;
  return (
    <button type="button" className="icon" aria-pressed={open} aria-label={label} title={label} onClick={toggle}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={open ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} />
      </svg>
    </button>
  );
}
