import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { OnConnectEnd, ReactFlowInstance, XYPosition } from '@xyflow/react';
import { setSettings, useUi } from '../settings';
import type { Tab } from '../settings';
import type { StudioNode } from '../sessions/studio-session';
import { ports, portName } from '../graph';
import { useModuleRuntime } from './ModuleRuntime';
import { CATALOG, NAMES, TEMPLATES } from './canvas-catalog';
import type { AddChoice, AddMenu } from './canvas-catalog';

/**
 * The add menu of the board: Space over empty board, or a wire dropped on empty board, opens it at that point,
 * and it offers the modules (or, for a wire, the inputs that take that output) and the templates.
 */
export function useAddMenu(
  flow: ReactFlowInstance<StudioNode> | null,
  flowElement: RefObject<HTMLDivElement | null>,
  previousTab: RefObject<Tab>,
) {
  const { root, output: nodeOutput } = useModuleRuntime(),
    { L, say, lang, active, studioModel: studio, trialModel: trial } = root;
  const { hide } = useUi();
  const [addMenu, setAddMenu] = useState<AddMenu | null>(null),
    pointer = useRef<XYPosition | null>(null),
    reconnecting = useRef(false);
  useEffect(() => {
    if (root.workbench !== 'advanced') {
      setAddMenu(null);
      pointer.current = null;
    }
  }, [root.workbench]);
  function positionAt(x: number, y: number): XYPosition {
    const el = flowElement.current!,
      rect = el.getBoundingClientRect(),
      scale = rect.width / el.offsetWidth;
    return flow!.screenToFlowPosition({ x: rect.left + (x - rect.left) / scale, y: rect.top + (y - rect.top) / scale });
  }
  const emptyCanvas = (target: EventTarget | null) =>
    target instanceof Element &&
    !!target.closest('.react-flow__pane') &&
    !target.closest('.react-flow__node, .react-flow__edge, .react-flow__controls, .react-flow__handle');
  function openAdd(screen: XYPosition, from?: AddMenu['from']) {
    if (!flow || trial.loading) return;
    setAddMenu({ screen, position: positionAt(screen.x, screen.y), workspace: active, from });
  }
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (
        e.code !== 'Space' ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        !pointer.current ||
        trial.loading ||
        addMenu ||
        !flow
      )
        return;
      if (
        e.target instanceof Element &&
        e.target.closest(
          'input, textarea, select, button, [contenteditable], .react-flow__node, [role=dialog], [role=separator]',
        )
      )
        return;
      if (!emptyCanvas(document.elementFromPoint(pointer.current.x, pointer.current.y))) return;
      e.preventDefault();
      e.stopPropagation();
      openAdd(pointer.current);
    };
    window.addEventListener('keydown', keydown, true);
    return () => window.removeEventListener('keydown', keydown, true);
  }, [flow, active, trial.loading, addMenu]);
  useEffect(() => {
    setAddMenu(null);
    pointer.current = null;
  }, [active, trial.loading]);
  const connectEnd: OnConnectEnd = (event, state) => {
    if (
      reconnecting.current ||
      state.isValid ||
      state.fromHandle?.type !== 'source' ||
      !state.fromNode ||
      !state.fromHandle.id
    )
      return;
    const screen = 'changedTouches' in event ? event.changedTouches[0] : event;
    if (screen && emptyCanvas(document.elementFromPoint(screen.clientX, screen.clientY)))
      openAdd({ x: screen.clientX, y: screen.clientY }, { source: state.fromNode.id, handle: state.fromHandle.id });
  };
  const choices: AddChoice[] = CATALOG.filter(
    role => !hide.includes((role === 'editor' ? 'edit' : role) as Tab),
  ).flatMap<AddChoice>(role => {
    if (!addMenu?.from) return [{ id: role, role, label: say(NAMES[role]) }];
    const origin = studio.nodes.find(n => n.id === addMenu.from!.source),
      output = origin && ports(origin.data.role).outputs.find(p => p.id === addMenu.from!.handle);
    const value = origin && nodeOutput(origin.id, addMenu.from.handle);
    if (role === 'ver' && value?.type === 'source' && !value.side.documentId) return [];
    return ports(role)
      .inputs.filter(p => p.type === output?.type)
      .map(p => ({ id: `${role}-${p.id}`, role, input: p.id, label: `${say(NAMES[role])} · ${portName(p, lang)}` }));
  });
  if (!addMenu?.from)
    choices.push(
      ...TEMPLATES.map(([template, vi, en]) => ({
        id: `template-${template}`,
        template,
        label: `Template · ${L(vi, en)}`,
      })),
    );
  function choose(choice: AddChoice) {
    if (!addMenu || addMenu.workspace !== active || trial.loading) {
      setAddMenu(null);
      return;
    }
    if (choice.template) studio.template(choice.template, addMenu.position);
    else if (choice.role) {
      if (
        addMenu.from &&
        !studio.addConnected(addMenu.from.source, addMenu.from.handle, choice.role, choice.input!, addMenu.position)
      ) {
        setAddMenu(null);
        return;
      } else if (!addMenu.from) studio.select(studio.add(choice.role, addMenu.position));
      if (['editor', 'diff', 'audit', 'ver'].includes(choice.role)) {
        const tab = choice.role === 'editor' ? 'edit' : (choice.role as Tab);
        previousTab.current = tab;
        setSettings({ tab });
      }
    }
    setAddMenu(null);
  }
  return { addMenu, setAddMenu, pointer, reconnecting, positionAt, emptyCanvas, connectEnd, choices, choose };
}
