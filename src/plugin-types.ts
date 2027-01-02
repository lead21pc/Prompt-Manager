import type { Pair } from './settings';
import { reservedName } from './export-formats';

/** What a plugin may ask the app for. Each one is turned on by the person on its own; none is on after installing. */
export const PERMISSIONS = ['file.read', 'draft.write', 'compare.read', 'ai', 'storage'] as const;
export type Permission = (typeof PERMISSIONS)[number];
export const PERMISSION_TEXT: Record<Permission, { name: Pair; means: Pair }> = {
  'file.read': {
    name: ['Đọc file đang mở', 'Read the open file'],
    means: [
      'Thấy đường dẫn và nội dung file đang mở, kể cả phần chưa lưu.',
      'Sees the path and text of the open file, unsaved changes included.',
    ],
  },
  'draft.write': {
    name: ['Sửa bản nháp', 'Change the draft'],
    means: [
      'Thay nội dung bản nháp của file đang mở. Không lưu xuống đĩa: bạn vẫn tự bấm Lưu file.',
      'Replaces the draft of the open file. Nothing is saved to disk: you still press Save file.',
    ],
  },
  'compare.read': {
    name: ['Đọc phép so sánh', 'Read the comparison'],
    means: [
      'Thấy hai bản đang so sánh và các chỗ khác biệt.',
      'Sees the two versions being compared and their differences.',
    ],
  },
  ai: {
    name: ['Gọi AI', 'Call AI'],
    means: [
      'Gửi văn bản tới AI bạn chọn cho plugin này và nhận câu trả lời. Văn bản rời máy nếu AI đó ở ngoài.',
      'Sends text to the AI you choose for this plugin and gets the answer. The text leaves this computer if that AI is outside it.',
    ],
  },
  storage: {
    name: ['Lưu dữ liệu riêng', 'Keep its own data'],
    means: ['Giữ tối đa 1 MB dữ liệu của chính nó trên máy này.', 'Keeps up to 1 MB of its own data on this computer.'],
  },
};
/** Where a plugin shows up. The preview, check and export points receive the open file, so they need file.read. */
export const POINTS = ['tab', 'panel', 'preview', 'check', 'export'] as const;
export type Point = (typeof POINTS)[number];
export const POINT_TEXT: Record<Point, Pair> = {
  tab: ['Một tab riêng ở thanh bên', 'A tab of its own in the side bar'],
  panel: ['Một khung dưới ô soạn', 'A panel under the editor'],
  preview: ['Một nền tảng trong Xem trước', 'A platform in Preview'],
  check: ['Một cách kiểm tra trong Xem trước', 'A check in Preview'],
  export: ['Một định dạng trong Xuất', 'A format in Export'],
};
export const NEEDS: Partial<Record<Point, Permission>> = {
  preview: 'file.read',
  check: 'file.read',
  export: 'file.read',
};

export type Text = string | Pair;
export type Manifest = {
  id: string;
  name: Text;
  version: string;
  author?: string;
  description?: Text;
  entry: string;
  permissions: Permission[];
  contributes: Partial<Record<Point, { title: Text; path?: string }>>;
};
export type PluginInfo = {
  manifest: Manifest;
  hash: string;
  size: number;
  installedAt: string;
  enabled: boolean;
  granted: Permission[];
  ai?: { provider: string; model: string };
};
export type PluginCheck = { level: 'ok' | 'info' | 'warn' | 'error'; text: string; line?: number };
export const PLUGIN_LIMITS = { entry: 512 * 1024, data: 1024 * 1024, text: 2 * 1024 * 1024, checks: 100, title: 60 };
/** Exported files keep to plain names and text types: no hidden folders such as .git or .vscode, whose files can run code. */
export const EXPORT_PATH = /^[A-Za-z0-9{][A-Za-z0-9 ._{}-]*(\/[A-Za-z0-9{][A-Za-z0-9 ._{}-]*)*\.(md|mdc|txt)$/;
export const safeExportPath = (path: string) =>
  EXPORT_PATH.test(path) &&
  !path.split('/').some(p => p === '..' || p.startsWith('.') || /[. ]$/.test(p) || reservedName(p)) &&
  path.length <= 200;

const text = (v: unknown, max: number) =>
  (typeof v === 'string' && v.trim().length > 0 && v.length <= max) ||
  (Array.isArray(v) && v.length === 2 && v.every(s => typeof s === 'string' && s.trim() && s.length <= max));
/** The reason the manifest is refused, as a message pair, or nothing when it can be installed. */
export function manifestProblem(m: any): Pair | undefined {
  if (!m || typeof m !== 'object' || Array.isArray(m))
    return ['plugin.json không phải một đối tượng JSON.', 'plugin.json is not a JSON object.'];
  if (typeof m.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.id) || m.id.length > 40)
    return [
      'id chỉ dùng chữ thường, số và dấu gạch ngang, tối đa 40 ký tự.',
      'id may use lowercase letters, digits and hyphens, up to 40 characters.',
    ];
  if (!text(m.name, PLUGIN_LIMITS.title))
    return ['Thiếu name, hoặc dài quá 60 ký tự.', 'name is missing or longer than 60 characters.'];
  if (typeof m.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(m.version))
    return ['version cần dạng 1.0.0.', 'version needs the form 1.0.0.'];
  if (m.description !== undefined && !text(m.description, 400))
    return ['description dài quá 400 ký tự.', 'description is longer than 400 characters.'];
  if (m.author !== undefined && (typeof m.author !== 'string' || m.author.length > 80))
    return ['author dài quá 80 ký tự.', 'author is longer than 80 characters.'];
  if (typeof m.entry !== 'string' || !/^[A-Za-z0-9_-]+\.html$/.test(m.entry))
    return [
      'entry cần là tên một file .html nằm cạnh plugin.json.',
      'entry needs to name an .html file next to plugin.json.',
    ];
  if (
    !Array.isArray(m.permissions) ||
    m.permissions.some((p: unknown) => !PERMISSIONS.includes(p as Permission)) ||
    new Set(m.permissions).size !== m.permissions.length
  )
    return ['permissions có quyền không có trong danh sách.', 'permissions lists a permission that does not exist.'];
  const points =
    m.contributes && typeof m.contributes === 'object' && !Array.isArray(m.contributes)
      ? Object.entries(m.contributes)
      : null;
  if (!points || !points.length)
    return [
      'contributes cần ít nhất một chỗ hiện: tab, panel, preview, check hoặc export.',
      'contributes needs at least one place to show: tab, panel, preview, check or export.',
    ];
  for (const [point, value] of points as [string, any][]) {
    if (!POINTS.includes(point as Point))
      return ['contributes có chỗ hiện không có trong danh sách.', 'contributes names a place that does not exist.'];
    if (!value || typeof value !== 'object' || !text(value.title, PLUGIN_LIMITS.title))
      return ['Mỗi chỗ hiện cần title, tối đa 60 ký tự.', 'Each place needs a title, up to 60 characters.'];
    const need = NEEDS[point as Point];
    if (need && !m.permissions.includes(need))
      return [
        'preview, check và export nhận file đang mở, nên cần quyền file.read.',
        'preview, check and export receive the open file, so they need file.read.',
      ];
    if (point === 'export' && (typeof value.path !== 'string' || !safeExportPath(value.path)))
      return [
        'export.path cần một đường dẫn tương đối đuôi .md, .mdc hoặc .txt, không có thư mục ẩn.',
        'export.path needs a relative path ending in .md, .mdc or .txt, with no hidden folder.',
      ];
  }
  return undefined;
}
/** Whether a point is live: the plugin is on and holds what the point needs. */
export const live = (p: PluginInfo, point: Point) =>
  p.enabled && !!p.manifest.contributes[point] && (!NEEDS[point] || p.granted.includes(NEEDS[point]!));
export const textOf = (t: Text | undefined, lang: 'vi' | 'en') =>
  t === undefined ? '' : typeof t === 'string' ? t : t[lang === 'en' ? 1 : 0];
