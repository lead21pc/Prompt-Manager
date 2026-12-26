import type { FileStats } from './workspace-types';
import type { ChangelogEntry, RuntimeVerification } from './changelog-types';

const n = (value: number) => value.toLocaleString('vi-VN');
/** Facts measured from the stored bytes. They describe the artifact, never how a model behaves. */
export function structureSummary(s: FileStats): string {
  return [`${n(s.chars)} ký tự${s.pasteChars !== s.chars ? ` (${n(s.pasteChars)} khi dán, vì mỗi CRLF thành một ký tự xuống dòng)` : ''} và ${n(s.bytes)} byte UTF-8`,
    s.lineBreaks ? `${n(s.lineBreaks)} dấu xuống dòng ${s.lineEnding === 'mixed' ? 'hỗn hợp' : s.lineEnding}` : 'không có dấu xuống dòng',
    s.finalNewline ? 'có xuống dòng cuối tệp' : 'không có xuống dòng cuối tệp',
    s.trailingWhitespaceLines ? `${n(s.trailingWhitespaceLines)} dòng có khoảng trắng cuối` : 'không có khoảng trắng cuối dòng',
    s.bom ? 'có BOM UTF-8' : 'không có BOM UTF-8'].join(', ') + `. SHA-256: \`${s.sha256.toUpperCase()}\`.`;
}
export const runtimeLabels: Record<RuntimeVerification['status'], string> = {
  'not-run': 'Chưa chạy', 'user-reported': 'Người dùng báo cáo', controlled: 'Thử có kiểm soát',
};
export function runtimeSummary(runtime?: RuntimeVerification): string {
  if (!runtime || runtime.status === 'not-run') return 'Chưa có kết quả kiểm thử hành vi cho đúng bản này; kiểm tra cấu trúc không chứng minh được hành vi của mô hình.';
  return runtime.status === 'user-reported'
    ? `Hành vi do người dùng báo cáo: ${runtime.note} Kết quả chỉ có giá trị trong môi trường đã thử.`
    : `Thử có kiểm soát: ${runtime.note} Kết quả chỉ có giá trị với cấu hình đã ghi.`;
}
/** Markdown for a changelog file: the reviewed text, then a boundary generated from evidence instead of prose claims. */
export function entryMarkdown(entry: ChangelogEntry): string {
  const seen = new Set<string>(), lines: string[] = [];
  for (const e of entry.evidence) {
    const { left, right } = e.change;
    if (!e.stats) { lines.push(`- Không đọc được snapshot của \`${right.relativePath}\`; chưa kiểm tra cấu trúc.`); continue; }
    const key = right.relativePath + right.contentHash;
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(`- \`${right.relativePath}\`: ${structureSummary(e.stats.right)} So với ${e.labels?.left ? `${e.labels.left}, ` : ''}\`${left.relativePath}\`, SHA-256 \`${left.contentHash.toUpperCase()}\`.`);
  }
  const labels = [...new Set(entry.evidence.map(e => e.labels?.right).filter(Boolean))];
  // Name the version only when the text does not already open with its own heading at that level.
  const heading = labels.length && !/^##? /.test(entry.text.trim()) ? `## ${labels.join(', ')}\n\n` : '';
  return `${heading}${entry.text.trim()}\n\n### Ranh giới kiểm chứng\n\n${lines.join('\n')}\n- ${runtimeSummary(entry.metadata.runtime)}\n`;
}
