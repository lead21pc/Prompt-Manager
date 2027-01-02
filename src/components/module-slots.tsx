import React, { createContext, useCallback, useContext, useRef } from 'react';
export type ModuleSlots = {
  hosts: Map<string, HTMLDivElement>;
  parking: HTMLDivElement;
  positions: Map<string, { element: HTMLElement; top: number; left: number }[]>;
};
export const createSlots = (): ModuleSlots => ({
  hosts: new Map(),
  parking: document.createElement('div'),
  positions: new Map(),
});
const Context = createContext<ModuleSlots | null>(null);
export const ModuleSlotsProvider = Context.Provider;
export function Slot({ id }: { id: string }) {
  const { hosts, parking, positions } = useContext(Context)!,
    mounted = useRef<HTMLDivElement | null>(null);
  const attach = useCallback(
    (element: HTMLDivElement | null) => {
      const host = hosts.get(id)!;
      if (!element) {
        if (host.parentElement === mounted.current) {
          positions.set(
            id,
            [...host.querySelectorAll<HTMLElement>('*')]
              .filter(e => e.scrollTop || e.scrollLeft)
              .map(element => ({ element, top: element.scrollTop, left: element.scrollLeft })),
          );
          parking.appendChild(host);
        }
        mounted.current = null;
        return;
      }
      if (host.parentElement && host.parentElement !== parking && host.parentElement !== element)
        positions.set(
          id,
          [...host.querySelectorAll<HTMLElement>('*')]
            .filter(e => e.scrollTop || e.scrollLeft)
            .map(element => ({ element, top: element.scrollTop, left: element.scrollLeft })),
        );
      mounted.current = element;
      element.appendChild(host);
      const restore = () => {
        if (host.parentElement === element)
          for (const p of positions.get(id) || []) {
            p.element.scrollTop = p.top;
            p.element.scrollLeft = p.left;
          }
      };
      restore();
      requestAnimationFrame(restore);
    },
    [id, hosts, parking, positions],
  );
  return <div className="studio-slot" data-slot={id} ref={attach} />;
}
