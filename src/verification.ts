import type { FileStats } from './workspace-types';
import type { ChangelogEntry, RuntimeVerification } from './changelog-types';
import type { Lang } from './messages';
/** Facts measured from the stored bytes. They describe the artifact, never how a model behaves. */
export function structureSummary(s: FileStats, lang: Lang = 'vi'): string {
  const L = (vi: string, en: string) => (lang === 'en' ? en : vi),
    n = (value: number) => value.toLocaleString(L('vi-VN', 'en-US'));
  const count = (value: number, vi: string, en: string) => `${n(value)} ${L(vi, value === 1 ? en : `${en}s`)}`;
  return (
    [
      `${count(s.chars, 'ký tự', 'character')}${s.pasteChars !== s.chars ? L(` (${n(s.pasteChars)} khi dán, vì mỗi CRLF thành một ký tự xuống dòng)`, ` (${n(s.pasteChars)} once pasted, because each CRLF becomes one line break)`) : ''} ${L('và', 'and')} ${count(s.bytes, 'byte UTF-8', 'UTF-8 byte')}`,
      s.lineBreaks
        ? L(
            `${n(s.lineBreaks)} dấu xuống dòng ${s.lineEnding === 'mixed' ? 'hỗn hợp' : s.lineEnding}`,
            count(s.lineBreaks, '', `${s.lineEnding} line break`),
          )
        : L('không có dấu xuống dòng', 'no line breaks'),
      s.finalNewline
        ? L('có xuống dòng cuối tệp', 'ends with a line break')
        : L('không có xuống dòng cuối tệp', 'does not end with a line break'),
      s.trailingWhitespaceLines
        ? L(
            `${n(s.trailingWhitespaceLines)} dòng có khoảng trắng cuối`,
            `${count(s.trailingWhitespaceLines, '', 'line')} with trailing spaces`,
          )
        : L('không có khoảng trắng cuối dòng', 'no trailing spaces'),
      s.bom ? L('có BOM UTF-8', 'has a UTF-8 BOM') : L('không có BOM UTF-8', 'no UTF-8 BOM'),
    ].join(', ') + `. SHA-256: \`${s.sha256.toUpperCase()}\`.`
  );
}
export const runtimeLabels: Record<RuntimeVerification['status'], readonly [vi: string, en: string]> = {
  'not-run': ['Chưa chạy', 'Not run'],
  'user-reported': ['Người dùng báo cáo', 'Reported by the user'],
  controlled: ['Thử có kiểm soát', 'Controlled test'],
};
export function runtimeSummary(runtime?: RuntimeVerification, lang: Lang = 'vi'): string {
  const L = (vi: string, en: string) => (lang === 'en' ? en : vi);
  if (!runtime || runtime.status === 'not-run')
    return L(
      'Chưa có kết quả kiểm thử hành vi cho đúng bản này; kiểm tra cấu trúc không chứng minh được hành vi của mô hình.',
      'No behaviour test result exists for this exact version; a structure check does not prove how a model behaves.',
    );
  return runtime.status === 'user-reported'
    ? L(
        `Hành vi do người dùng báo cáo: ${runtime.note} Kết quả chỉ có giá trị trong môi trường đã thử.`,
        `Behaviour reported by the user: ${runtime.note} The result holds only for the environment that was tried.`,
      )
    : L(
        `Thử có kiểm soát: ${runtime.note} Kết quả chỉ có giá trị với cấu hình đã ghi.`,
        `Controlled test: ${runtime.note} The result holds only for the recorded configuration.`,
      );
}
/** Markdown for a changelog file: the reviewed text, then a boundary generated from evidence instead of prose claims. */
export function entryMarkdown(entry: ChangelogEntry, lang: Lang = 'vi'): string {
  const L = (vi: string, en: string) => (lang === 'en' ? en : vi);
  const seen = new Set<string>(),
    lines: string[] = [];
  for (const e of entry.evidence) {
    const { left, right } = e.change;
    if (!e.stats) {
      lines.push(
        L(
          `- Không đọc được snapshot của \`${right.relativePath}\`; chưa kiểm tra cấu trúc.`,
          `- The snapshot of \`${right.relativePath}\` could not be read; its structure was not checked.`,
        ),
      );
      continue;
    }
    const key = right.relativePath + right.contentHash;
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(
      `- \`${right.relativePath}\`: ${structureSummary(e.stats.right, lang)} ${L('So với', 'Compared with')} ${e.labels?.left ? `${e.labels.left}, ` : ''}\`${left.relativePath}\`, SHA-256 \`${left.contentHash.toUpperCase()}\`.`,
    );
  }
  const labels = [...new Set(entry.evidence.map(e => e.labels?.right).filter(Boolean))];
  // Name the version only when the text does not already open with its own heading at that level.
  const heading = labels.length && !/^##? /.test(entry.text.trim()) ? `## ${labels.join(', ')}\n\n` : '';
  return `${heading}${entry.text.trim()}\n\n### ${L('Ranh giới kiểm chứng', 'Verification boundary')}\n\n${lines.join('\n')}\n- ${runtimeSummary(entry.metadata.runtime, lang)}\n`;
}
