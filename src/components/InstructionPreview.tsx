import React, { useEffect, useMemo, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import { PLATFORMS, PLATFORMS_CHECKED_AT, countChars, countLines, detectPlatform, inspectInstruction, splitFrontmatter } from '../instruction-platforms';

const levels = { ok: ['✓', 'text-green-800'], info: ['i', 'text-gray-600'], warn: ['!', 'text-amber-800'], error: ['✕', 'text-red-800'] } as const;
const levelNames = { ok: 'Đạt', info: 'Thông tin', warn: 'Cảnh báo', error: 'Lỗi' };
const storageKey = (id: string) => `preview-platform-${id}`;

function remembered(id: string, path: string) {
  let saved: string | null = null;
  try { saved = localStorage.getItem(storageKey(id)); } catch { /* The choice is a convenience; fall back to detection. */ }
  return PLATFORMS.some(p => p.id === saved) ? saved! : detectPlatform(path) || 'chatgpt';
}
async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return; } catch { /* Clipboard permission can be denied; use the selection path. */ }
  const area = document.createElement('textarea'); area.value = text; area.style.position = 'fixed'; area.style.opacity = '0';
  document.body.append(area); area.select();
  try { if (!document.execCommand('copy')) throw new Error('Không sao chép được; hãy chọn và chép thủ công.'); } finally { area.remove(); }
}

/** Shows the unsaved draft as each platform would receive it. It never changes the document. */
export default function InstructionPreview({ documentId, path, text }: { documentId: string; path: string; text: string }) {
  const [platformId, setPlatformId] = useState(() => remembered(documentId, path));
  const platform = PLATFORMS.find(p => p.id === platformId)!;
  const [view, setView] = useState<'raw' | 'formatted' | null>(null);
  const [limitIndex, setLimitIndex] = useState(0);
  const [copied, setCopied] = useState('');
  const latest = useRef(text); latest.current = text;
  useEffect(() => { setPlatformId(remembered(documentId, path)); setView(null); setLimitIndex(0); }, [documentId, path]);
  useEffect(() => setCopied(''), [text, platformId, documentId]);
  const checks = useMemo(() => inspectInstruction(platform, text, path), [platform, text, path]);
  const front = useMemo(() => splitFrontmatter(text), [text]);
  const shown = view || (platform.surface === 'field' ? 'raw' : 'formatted');
  const hard = platform.limits.filter(l => l.kind === 'hard' && l.unit === 'chars');
  const cut = hard[limitIndex]?.max ?? Infinity;
  function choose(id: string) {
    setPlatformId(id); setView(null); setLimitIndex(0);
    try { localStorage.setItem(storageKey(documentId), id); } catch { /* Not worth interrupting editing. */ }
  }
  return <section aria-label="Xem trước theo nền tảng" className="border rounded min-w-0 flex flex-col">
    <div className="flex flex-wrap items-center gap-2 p-2 bg-gray-100">
      <label>Nền tảng <select aria-label="Nền tảng xem trước" value={platformId} onChange={e => choose(e.target.value)}>
        {PLATFORMS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      <button aria-pressed={shown === 'raw'} className={shown === 'raw' ? 'bg-white font-bold' : ''} onClick={() => setView('raw')}>Văn bản thô</button>
      <button aria-pressed={shown === 'formatted'} className={shown === 'formatted' ? 'bg-white font-bold' : ''} onClick={() => setView('formatted')}>Đã định dạng</button>
      <button disabled={!text} onClick={() => { const value = text; void copyText(value).then(() => { if (latest.current === value) setCopied('Đã sao chép toàn bộ bản nháp.'); }, e => setCopied(e.message)); }}>Sao chép</button>
      {copied && <span role="status" className="text-xs">{copied}</span>}
    </div>
    <div className="p-2 text-xs border-b space-y-1">
      <p>{platform.surface === 'field' ? 'Dán vào' : 'Lưu thành'}: <strong>{platform.target}</strong> · {countChars(text).toLocaleString('vi-VN')} ký tự · {countLines(text).toLocaleString('vi-VN')} dòng</p>
      <ul data-testid="preview-checks">{checks.map((check, i) => <li key={i} data-level={check.level} className={levels[check.level][1]}>
        <span aria-label={levelNames[check.level]} className="inline-block w-4 font-bold">{levels[check.level][0]}</span>{check.text}</li>)}</ul>
      {hard.length > 1 && <label>Đánh dấu phần vượt theo gói <select aria-label="Gói giới hạn" value={limitIndex} onChange={e => setLimitIndex(Number(e.target.value))}>
        {hard.map((l, i) => <option key={l.label} value={i}>{l.label}</option>)}</select></label>}
    </div>
    <div data-testid="preview-content" tabIndex={0} aria-label="Nội dung xem trước" className="p-3 overflow-auto h-[40vh] min-h-72">
      {shown === 'raw'
        ? <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-[21px]">{text.slice(0, cut)}{text.length > cut && <mark data-testid="preview-overflow" className="bg-red-200 text-red-900">{text.slice(cut)}</mark>}</pre>
        : <>
          {front.fields && Object.keys(front.fields).length > 0 && <table data-testid="preview-frontmatter" className="text-xs mb-3 border w-full"><tbody>
            {Object.entries(front.fields).map(([key, value]) => <tr key={key} className="border-b align-top"><th className="text-left p-1 pr-3 bg-gray-50">{key}</th>
              <td className="p-1 break-words whitespace-pre-wrap">{typeof value === 'string' ? value : JSON.stringify(value)}</td></tr>)}</tbody></table>}
          {front.error && <pre className="text-xs whitespace-pre-wrap bg-red-50 p-2 mb-3">{front.raw}</pre>}
          {/* Raw HTML/XML tags stay visible as text. Images are not loaded: a preview must not contact other hosts. */}
          <div className="instruction-markdown"><Markdown components={{
            a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>,
            img: ({ alt, src }) => <span className="text-gray-600">[Ảnh: {alt || String(src || '')}]</span>,
          }}>{front.body}</Markdown></div>
        </>}
    </div>
    <p className="text-xs p-2 text-gray-600 break-words">Mô phỏng nội dung và độ dài, không phải ảnh chụp giao diện nền tảng. Dữ liệu giới hạn kiểm tra ngày {PLATFORMS_CHECKED_AT}{platform.source && <> · <a className="underline" href={platform.source} target="_blank" rel="noreferrer noopener">{platform.source}</a></>}</p>
  </section>;
}
