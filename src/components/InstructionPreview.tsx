import React, { useEffect, useMemo, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import {
  PLATFORMS,
  PLATFORMS_CHECKED_AT,
  countChars,
  countLines,
  detectPlatform,
  inspectInstruction,
  splitFrontmatter,
  withLimits,
} from '../instruction-platforms';
import { copyText } from './clipboard';
import PluginFrame from './PluginFrame';
import { usePlugins, worker } from '../plugin-host';
import { live, PLUGIN_LIMITS, textOf } from '../plugin-types';
import type { PluginCheck } from '../plugin-types';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';

const levels = {
  ok: ['✓', 'Đạt', 'Passed'],
  info: ['i', 'Thông tin', 'Information'],
  warn: ['!', 'Cảnh báo', 'Warning'],
  error: ['✕', 'Lỗi', 'Error'],
} as const;
const storageKey = (id: string) => `preview-platform-${id}`;

function remembered(id: string, path: string) {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(storageKey(id));
  } catch {
    /* The choice is a convenience; fall back to detection. */
  }
  return PLATFORMS.some(p => p.id === saved) || saved?.startsWith('plugin:')
    ? saved!
    : detectPlatform(path) || 'chatgpt';
}

/** Shows the unsaved draft as each platform would receive it. It never changes the document. */
export default function InstructionPreview({
  documentId,
  path,
  text,
}: {
  documentId: string;
  path: string;
  text: string;
}) {
  const { L, say, n, lang, limits } = useUi();
  const [platformId, setPlatformId] = useState(() => remembered(documentId, path));
  const { plugins } = usePlugins(),
    previews = plugins.filter(p => live(p, 'preview')),
    checkers = plugins.filter(p => live(p, 'check'));
  // A plugin platform shows the plugin's own page; checks and length still follow the platform the path suggests.
  const byPlugin = platformId.startsWith('plugin:')
    ? previews.find(p => `plugin:${p.manifest.id}` === platformId)
    : undefined;
  const base =
    PLATFORMS.find(p => p.id === platformId) || PLATFORMS.find(p => p.id === (detectPlatform(path) || 'chatgpt'))!;
  const platform = useMemo(() => withLimits(base, limits), [base.id, limits]);
  const [pluginChecks, setPluginChecks] = useState<(PluginCheck & { from: string })[]>([]);
  useEffect(() => {
    // Each check plugin answers in its hidden frame, a moment after the text stops changing.
    setPluginChecks([]);
    if (!checkers.length) return;
    let current = true;
    const wait = setTimeout(
      () =>
        void Promise.all(
          checkers.map(p =>
            worker(p)
              .then(b => b.request<PluginCheck[]>('check', { text, path }))
              .then(
                list =>
                  (Array.isArray(list) ? list : [])
                    .slice(0, PLUGIN_LIMITS.checks)
                    .filter(c => c && ['ok', 'info', 'warn', 'error'].includes(c.level) && typeof c.text === 'string')
                    .map(c => ({
                      level: c.level,
                      text: c.text.slice(0, 500),
                      line: Number.isInteger(c.line) ? c.line : undefined,
                      from: textOf(p.manifest.contributes.check!.title, lang),
                    })),
                e => [
                  {
                    level: 'warn' as const,
                    text: `${e instanceof Error ? e.message : e}`,
                    from: textOf(p.manifest.contributes.check!.title, lang),
                  },
                ],
              ),
          ),
        ).then(all => {
          if (current) setPluginChecks(all.flat());
        }),
      400,
    );
    return () => {
      current = false;
      clearTimeout(wait);
    };
  }, [text, path, checkers.map(p => p.hash + p.granted.join()).join(), lang]);
  const [view, setView] = useState<'raw' | 'formatted' | null>(null);
  const [limitIndex, setLimitIndex] = useState(0);
  const [copied, setCopied] = useState<Message>('');
  const latest = useRef(text);
  latest.current = text;
  useEffect(() => {
    setPlatformId(remembered(documentId, path));
    setView(null);
    setLimitIndex(0);
  }, [documentId, path]);
  useEffect(() => setCopied(''), [text, platformId, documentId]);
  const checks = useMemo(() => inspectInstruction(platform, text, path, lang), [platform, text, path, lang]);
  const front = useMemo(() => splitFrontmatter(text), [text]);
  const shown = view || (platform.surface === 'field' ? 'raw' : 'formatted');
  const hard = platform.limits.filter(l => l.kind === 'hard' && l.unit === 'chars');
  const cut = hard[limitIndex]?.max ?? Infinity;
  function choose(id: string) {
    setPlatformId(id);
    setView(null);
    setLimitIndex(0);
    try {
      localStorage.setItem(storageKey(documentId), id);
    } catch {
      /* Not worth interrupting editing. */
    }
  }
  const pick = (value: 'raw' | 'formatted', label: string) => (
    <button aria-pressed={shown === value} onClick={() => setView(value)}>
      {label}
    </button>
  );
  return (
    <section aria-label={L('Xem trước theo nền tảng', 'Preview by platform')} className="box">
      <div className="bar">
        <select
          aria-label={L('Nền tảng xem trước', 'Preview platform')}
          value={byPlugin || !platformId.startsWith('plugin:') ? platformId : base.id}
          onChange={e => choose(e.target.value)}
        >
          {PLATFORMS.map(p => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          {previews.map(p => (
            <option key={p.manifest.id} value={`plugin:${p.manifest.id}`}>
              {textOf(p.manifest.contributes.preview!.title, lang)} · plugin
            </option>
          ))}
        </select>
        <button
          className="icon"
          aria-label={L('Sao chép', 'Copy')}
          title={L('Sao chép', 'Copy')}
          disabled={!text}
          onClick={() => {
            const value = text;
            void copyText(value).then(
              () => {
                if (latest.current === value)
                  setCopied(['Đã sao chép toàn bộ bản nháp.', 'The whole draft was copied.']);
              },
              e => setCopied(toMessage(e)),
            );
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 9h11v11H9zM15 9V4H4v11h5" />
          </svg>
        </button>
        <div className="seg">
          {pick('raw', L('Văn bản thô', 'Plain text'))}
          {pick('formatted', L('Đã định dạng', 'Formatted'))}
        </div>
        {copied && <small role="status">{say(copied)}</small>}
      </div>
      <div className="pad tight">
        <p>
          {platform.surface === 'field' ? L('Dán vào', 'Paste into') : L('Lưu thành', 'Save as')}:{' '}
          <strong>{say(platform.target)}</strong> · {n(countChars(text))} {L('ký tự', 'characters')} ·{' '}
          {n(countLines(text))} {L('dòng', 'lines')}
        </p>
        <ul className="levels" data-testid="preview-checks">
          {checks.map((check, i) => (
            <li key={i} data-level={check.level}>
              <span role="img" aria-label={levels[check.level][lang === 'en' ? 2 : 1]}>
                {levels[check.level][0]}
              </span>
              {check.text}
            </li>
          ))}
          {pluginChecks.map((check, i) => (
            <li key={`p${i}`} data-level={check.level} data-source="plugin">
              <span role="img" aria-label={levels[check.level][lang === 'en' ? 2 : 1]}>
                {levels[check.level][0]}
              </span>
              <small>{check.from}:</small> {check.line ? `${L('Dòng', 'Line')} ${n(check.line)}: ` : ''}
              {check.text}
            </li>
          ))}
        </ul>
        {hard.length > 1 && (
          <label>
            {L('Đánh dấu phần vượt theo gói', 'Mark text over the limit of')}
            <select
              aria-label={L('Gói giới hạn', 'Plan limit')}
              value={limitIndex}
              onChange={e => setLimitIndex(Number(e.target.value))}
            >
              {hard.map((l, i) => (
                <option key={l.label} value={i}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {byPlugin ? (
        <PluginFrame key={byPlugin.manifest.id} plugin={byPlugin} point="preview" initial={360} data={{ text, path }} />
      ) : (
        <div
          data-testid="preview-content"
          tabIndex={0}
          role="group"
          aria-label={L('Nội dung xem trước', 'Preview text')}
          className="preview"
        >
          {shown === 'raw' ? (
            <pre>
              {text.slice(0, cut)}
              {text.length > cut && <mark data-testid="preview-overflow">{text.slice(cut)}</mark>}
            </pre>
          ) : (
            <>
              {front.fields && Object.keys(front.fields).length > 0 && (
                <table data-testid="preview-frontmatter">
                  <tbody>
                    {Object.entries(front.fields).map(([key, value]) => (
                      <tr key={key}>
                        <th>{key}</th>
                        <td>{typeof value === 'string' ? value : JSON.stringify(value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {front.error && <pre className="note bad">{front.raw}</pre>}
              {/* Raw HTML/XML tags stay visible as text. Images are not loaded: a preview must not contact other hosts. */}
              <div className="instruction-markdown">
                <Markdown
                  components={{
                    a: ({ href, children }) => (
                      <a href={href} target="_blank" rel="noreferrer noopener">
                        {children}
                      </a>
                    ),
                    img: ({ alt, src }) => (
                      <span>
                        [{L('Ảnh', 'Image')}: {alt || String(src || '')}]
                      </span>
                    ),
                  }}
                >
                  {front.body}
                </Markdown>
              </div>
            </>
          )}
        </div>
      )}
      <p className="foot">
        {L(
          `Mô phỏng nội dung và độ dài, không phải ảnh chụp giao diện nền tảng. Dữ liệu giới hạn kiểm tra ngày ${PLATFORMS_CHECKED_AT}`,
          `Simulates the text and its length, not the look of the platform. Limits checked on ${PLATFORMS_CHECKED_AT}`,
        )}
        {platform.source && (
          <>
            {' '}
            ·{' '}
            <a href={platform.source} target="_blank" rel="noreferrer noopener">
              {platform.source}
            </a>
          </>
        )}
      </p>
    </section>
  );
}
