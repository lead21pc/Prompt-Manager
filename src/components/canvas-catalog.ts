// Names of the canvas modules, what the add menu offers, and the drawers of the rail.
import type { XYPosition } from '@xyflow/react';
import type { Pair } from '../settings';
import type { ModuleKind } from '../graph';

export const STUDIO_DRAG = 'application/x-promptmanager-node';
export const NAMES: Record<ModuleKind, Pair> = {
  source: ['Nguồn văn bản', 'Text source'],
  editor: ['Soạn', 'Write'],
  reader: ['Đọc / sửa', 'Read / edit'],
  diff: ['So sánh', 'Compare'],
  delta: ['Diff hai phía', 'Two-sided diff'],
  'delta-a': ['Diff A · phần bớt', 'Diff A · removed'],
  'delta-b': ['Diff B · phần thêm', 'Diff B · added'],
  audit: ['Kiểm tra', 'Audit'],
  ver: ['Phiên bản', 'Versions'],
  config: ['Cấu hình chạy', 'Run configuration'],
  scenario: ['Tình huống thử', 'Trial scenario'],
  trial: ['Testing · phiên thử', 'Testing · trial'],
  home: ['Workspace', 'Workspace'],
  log: ['Nhật ký', 'Changelog'],
  lib: ['Thư viện', 'Library'],
  set: ['Cài đặt', 'Settings'],
  plug: ['Plugin', 'Plugin'],
};
export const CATALOG: ModuleKind[] = [
  'source',
  'editor',
  'reader',
  'diff',
  'delta',
  'delta-a',
  'delta-b',
  'audit',
  'ver',
  'trial',
  'config',
  'scenario',
];
export const TEMPLATES = [
  ['write', 'Soạn văn bản', 'Write text', 'Một module Soạn.', 'One Write module.'],
  [
    'compare',
    'So sánh · hai phía',
    'Compare · two sides',
    'Hai nguồn A và B nối vào một module So sánh.',
    'Sources A and B wired to a Compare module.',
  ],
  [
    'quad',
    'So sánh · 2×2',
    'Compare · 2×2',
    'Như hai phía, thêm hai khung phần bớt của A và phần thêm của B.',
    'Like two sides, plus panes for what A lost and what B added.',
  ],
  [
    'testing',
    'Chuẩn bị phiên thử',
    'Prepare a trial',
    'Nguồn A, B, cấu hình chạy và tình huống nối vào Testing. Chạy được AGENTS.md qua CLI hoặc API.',
    'Sources A and B, a run configuration and a scenario wired to Testing. Runs AGENTS.md through a CLI or an API.',
  ],
] as const;
export type Drawer = 'modules' | 'templates' | 'files' | 'home' | 'set' | 'lib' | 'log' | 'plug' | null;
export type AddMenu = {
  screen: XYPosition;
  position: XYPosition;
  workspace: string;
  from?: { source: string; handle: string };
};
export type AddChoice = {
  id: string;
  label: string;
  role?: ModuleKind;
  input?: string;
  template?: (typeof TEMPLATES)[number][0];
};
