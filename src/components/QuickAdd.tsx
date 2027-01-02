import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useUi } from '../settings';
import type { AddChoice, AddMenu } from './canvas-catalog';

/** The menu that Space or a dropped wire opens on the board: type to filter, arrows to pick, Enter to add. */
export function QuickAdd({
  menu,
  choices,
  choose,
  close,
}: {
  menu: AddMenu;
  choices: AddChoice[];
  choose: (choice: AddChoice) => void;
  close: () => void;
}) {
  const { L } = useUi(),
    ref = useRef<HTMLDivElement>(null),
    [query, setQuery] = useState(''),
    [selected, setSelected] = useState(0);
  const matches = choices.filter(c => c.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  useLayoutEffect(() => {
    const el = ref.current!,
      box = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(menu.screen.x, innerWidth - box.width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(menu.screen.y, innerHeight - box.height - 8))}px`;
  }, [menu, query]);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [close]);
  useEffect(() => {
    ref.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  return (
    <div
      ref={ref}
      className="canvas-quick-add nodrag nopan nowheel"
      role="dialog"
      aria-label={
        menu.from ? L('Tạo module đích', 'Create destination module') : L('Thêm tại con trỏ', 'Add at cursor')
      }
      style={{ left: menu.screen.x, top: menu.screen.y }}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close();
        } else if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault();
          setSelected(i =>
            matches.length ? (i + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length : 0,
          );
        } else if (e.key === 'Enter' && matches[selected]) {
          e.preventDefault();
          choose(matches[selected]);
        }
      }}
    >
      <strong>
        {menu.from
          ? L('Nối tới module mới', 'Connect to a new module')
          : L('Thêm module hoặc template', 'Add module or template')}
      </strong>
      <input
        autoFocus
        role="combobox"
        aria-label={L('Tìm module hoặc template', 'Find module or template')}
        aria-expanded="true"
        aria-controls="canvas-add-options"
        aria-activedescendant={matches[selected] ? `add-${matches[selected].id}` : undefined}
        value={query}
        onChange={e => {
          setQuery(e.target.value);
          setSelected(0);
        }}
      />
      <div id="canvas-add-options" role="listbox">
        {matches.map((choice, i) => (
          <button
            id={`add-${choice.id}`}
            key={choice.id}
            type="button"
            role="option"
            aria-selected={i === selected}
            onPointerMove={() => setSelected(i)}
            onClick={() => choose(choice)}
          >
            {choice.label}
          </button>
        ))}
        {!matches.length && (
          <p role="status">
            {L('Không có module tương thích với tìm kiếm này.', 'No compatible modules match this search.')}
          </p>
        )}
      </div>
      <small>{L('↑↓ chọn · Enter thêm · Esc hủy', '↑↓ select · Enter add · Esc cancel')}</small>
    </div>
  );
}
