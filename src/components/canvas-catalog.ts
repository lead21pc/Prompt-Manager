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
  ['write', 'Soạn văn bản', 'Write text'],
  ['compare', 'So sánh · hai phía', 'Compare · two sides'],
  ['quad', 'So sánh · 2×2', 'Compare · 2×2'],
  ['testing', 'Chuẩn bị phiên thử', 'Prepare a trial'],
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
