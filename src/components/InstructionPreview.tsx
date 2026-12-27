import React, { useEffect, useMemo, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import { PLATFORMS, PLATFORMS_CHECKED_AT, countChars, countLines, detectPlatform, inspectInstruction, splitFrontmatter, withLimits } from '../instruction-platforms';
import { copyText } from './clipboard';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';

const levels = { ok: ['✓', 'Đạt', 'Passed'], info: ['i', 'Thông tin', 'Information'], warn: ['!', 'Cảnh báo', 'Warning'], error: ['✕', 'Lỗi', 'Error'] } as const;
const storageKey = (id: string) => `preview-platform-${id}`;

function remembered(id: string, path: string) {
  let saved: string | null = null;
  try { saved = localStorage.getItem(storageKey(id)); } catch { /* The choice is a convenience; fall back to detection. */ }
  return PLATFORMS.some(p => p.id === saved) ? saved! : detectPlatform(path) || 'chatgpt';
}

/** Shows the unsaved draft as each platform would receive it. It never changes the document. */
export default function InstructionPreview({ documentId, path, text }: { documentId: string; path: string; text: string }) {
  const { L, say, n, lang, limits } = useUi();
  const [platformId, setPlatformId] = useState(() => remembered(documentId, path));
  const platform = useMemo(() => withLimits(PLATFORMS.find(p => p.id === platformId)!, limits), [platformId, limits]);
  const [view, setView] = useState<'raw' | 'formatted' | null>(null);
  const [limitIndex, setLimitIndex] = useState(0);
  const [copied, setCopied] = useState<Message>('');
  const latest = useRef(text); latest.current = text;
  useEffect(() => { setPlatformId(remembered(documentId, path)); setView(null); setLimitIndex(0); }, [documentId, path]);
  useEffect(() => setCopied(''), [text, platformId, documentId]);
  const checks = useMemo(() => inspectInstruction(platform, text, path, lang), [platform, text, path, lang]);
  const front = useMemo(() => splitFrontmatter(text), [text]);
  const shown = view || (platform.surface === 'field' ? 'raw' : 'formatted');
  const hard = platform.limits.filter(l => l.kind === 'hard' && l.unit === 'chars');
  const cut = hard[limitIndex]?.max ?? Infinity;
  function choose(id: string) {
    setPlatformId(id); setView(null); setLimitIndex(0);
    try { localStorage.setItem(storageKey(documentId), id); } catch { /* Not worth interrupting editing. */ }
  }
  const pick = (value: 'raw' | 'formatted', label: string) => <button aria-pressed={shown === value} onClick={() => setView(value)}>{label}</button>;
  return <section aria-label={L('Xem trước theo nền tảng', 'Preview by platform')} className="box">
    <div className="bar">
      <select aria-label={L('Nền tảng xem trước', 'Preview platform')} value={platformId} onChange={e => choose(e.target.value)}>
        {PLATFORMS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <button className="icon" aria-label={L('Sao chép', 'Copy')} title={L('Sao chép', 'Copy')} disabled={!text} onClick={() => { const value = text; void copyText(value).then(() => { if (latest.current === value) setCopied(['Đã sao chép toàn bộ bản nháp.', 'The whole draft was copied.']); }, e => setCopied(toMessage(e))); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 9h11v11H9zM15 9V4H4v11h5" /></svg></button>
      <div className="seg">{pick('raw', L('Văn bản thô', 'Plain text'))}{pick('formatted', L('Đã định dạng', 'Formatted'))}</div>
      {copied && <small role="status">{say(copied)}</small>}
    </div>
    <div className="pad tight">
      <p>{platform.surface === 'field' ? L('Dán vào', 'Paste into') : L('Lưu thành', 'Save as')}: <strong>{say(platform.target)}</strong> · {n(countChars(text))} {L('ký tự', 'characters')} · {n(countLines(text))} {L('dòng', 'lines')}</p>
      <ul className="levels" data-testid="preview-checks">{checks.map((check, i) => <li key={i} data-level={check.level}>
        <span role="img" aria-label={levels[check.level][lang === 'en' ? 2 : 1]}>{levels[check.level][0]}</span>{check.text}</li>)}</ul>
      {hard.length > 1 && <label>{L('Đánh dấu phần vượt theo gói', 'Mark text over the limit of')}<select aria-label={L('Gói giới hạn', 'Plan limit')} value={limitIndex} onChange={e => setLimitIndex(Number(e.target.value))}>
        {hard.map((l, i) => <option key={l.label} value={i}>{l.label}</option>)}</select></label>}
    </div>
    <div data-testid="preview-content" tabIndex={0} role="group" aria-label={L('Nội dung xem trước', 'Preview text')} className="preview">
      {shown === 'raw'
        ? <pre>{text.slice(0, cut)}{text.length > cut && <mark data-testid="preview-overflow">{text.slice(cut)}</mark>}</pre>
        : <>
          {front.fields && Object.keys(front.fields).length > 0 && <table data-testid="preview-frontmatter"><tbody>
            {Object.entries(front.fields).map(([key, value]) => <tr key={key}><th>{key}</th><td>{typeof value === 'string' ? value : JSON.stringify(value)}</td></tr>)}</tbody></table>}
          {front.error && <pre className="note bad">{front.raw}</pre>}
          {/* Raw HTML/XML tags stay visible as text. Images are not loaded: a preview must not contact other hosts. */}
          <div className="instruction-markdown"><Markdown components={{
            a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>,
            img: ({ alt, src }) => <span>[{L('Ảnh', 'Image')}: {alt || String(src || '')}]</span>,
          }}>{front.body}</Markdown></div>
        </>}
    </div>
    <p className="foot">{L(`Mô phỏng nội dung và độ dài, không phải ảnh chụp giao diện nền tảng. Dữ liệu giới hạn kiểm tra ngày ${PLATFORMS_CHECKED_AT}`, `Simulates the text and its length, not the look of the platform. Limits checked on ${PLATFORMS_CHECKED_AT}`)}{platform.source && <> · <a href={platform.source} target="_blank" rel="noreferrer noopener">{platform.source}</a></>}</p>
  </section>;
}
