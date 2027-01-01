import { useRef } from 'react';
import { useUi } from '../settings';

export function WorkspaceDrawerResizer({ width, resize }: { width: number; resize: (width: number) => void }) {
  const { L } = useUi(),
    drag = useRef<{ pointer: number; x: number; width: number; scale: number } | null>(null);
  function dimensions(handle: HTMLElement) {
    const panel = handle.parentElement!,
      rect = panel.getBoundingClientRect(),
      scale = rect.width / panel.offsetWidth;
    const max = Math.min(880, document.documentElement.clientWidth / scale - 54);
    return { width: rect.width / scale, scale, min: Math.min(270, max), max };
  }
  function apply(handle: HTMLElement, width: number) {
    const { min, max } = dimensions(handle);
    resize(Math.max(min, Math.min(max, width)));
  }
  return (
    <div
      className="workspace-drawer-resizer"
      role="separator"
      aria-orientation="vertical"
      tabIndex={0}
      aria-label={L('Đổi chiều rộng bảng Workspace', 'Resize Workspace panel')}
      aria-valuemin={270}
      aria-valuemax={880}
      aria-valuenow={Math.round(width)}
      title={L(
        'Kéo mép phải để đổi chiều rộng · phím trái/phải khi đang chọn',
        'Drag the right edge to resize · left/right arrows when focused',
      )}
      onPointerDown={e => {
        if (e.button !== 0) return;
        e.preventDefault();
        const size = dimensions(e.currentTarget);
        drag.current = { pointer: e.pointerId, x: e.clientX, width: size.width, scale: size.scale };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const start = drag.current;
        if (start?.pointer === e.pointerId) apply(e.currentTarget, start.width + (e.clientX - start.x) / start.scale);
      }}
      onPointerUp={e => {
        if (drag.current?.pointer === e.pointerId) {
          drag.current = null;
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onKeyDown={e => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const { width, min, max } = dimensions(e.currentTarget),
          step = e.shiftKey ? 64 : 24;
        apply(
          e.currentTarget,
          e.key === 'Home' ? min : e.key === 'End' ? max : width + (e.key === 'ArrowLeft' ? -step : step),
        );
      }}
    />
  );
}
