import React from 'react';
import PromptAIIntegration from './PromptAIIntegration';
import PluginSettings from './PluginSettings';
import { PhysicalDiff } from './PhysicalDiff';
import { PLATFORMS, PLATFORMS_CHECKED_AT, limitKey } from '../instruction-platforms';
import { BRANDS, DIFF_COLORS, HIDEABLE, SCALES, isLimit, resetLook, setSettings, useUi } from '../settings';
import type { Pair, Settings, Tab } from '../settings';
import type { DocumentDiff } from '../workspace-types';

const TAB_NAMES: Partial<Record<Tab, Pair>> = {
  diff: ['So sánh', 'Compare'],
  audit: ['Kiểm tra', 'Audit'],
  log: ['Nhật ký', 'Changelog'],
  ver: ['Phiên bản', 'Versions'],
  lib: ['Thư viện', 'Library'],
};

function Segmented<K extends keyof Settings>({
  name,
  legend,
  options,
}: {
  name: K;
  legend: string;
  options: [Settings[K], string][];
}) {
  const value = useUi()[name];
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="seg">
        {options.map(([option, label]) => (
          <button
            key={String(option)}
            type="button"
            aria-pressed={value === option}
            onClick={() => setSettings({ [name]: option } as Partial<Settings>)}
          >
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Vendors change these numbers without notice, so each one can be corrected here instead of in the code. */
function PlatformLimits() {
  const { L, say, n, limits } = useUi();
  const set = (key: string, value?: number) => {
    const next = { ...limits };
    if (value) next[key] = value;
    else delete next[key];
    setSettings({ limits: next });
  };
  return (
    <section className="box pad" aria-label={L('Giới hạn nền tảng', 'Platform limits')}>
      <h2>{L('Giới hạn nền tảng', 'Platform limits')}</h2>
      <p>
        {L(
          `Số của app được kiểm tra ngày ${PLATFORMS_CHECKED_AT}. Thấy nền tảng đổi số thì sửa ở đây; Xem trước và Phiên bản dùng số mới ngay.`,
          `The app’s figures were checked on ${PLATFORMS_CHECKED_AT}. If a platform shows another number, correct it here; Preview and Versions use it at once.`,
        )}
      </p>
      <ul className="limits">
        {PLATFORMS.flatMap(p =>
          p.limits.map(limit => {
            const key = limitKey(p, limit),
              name = `${p.name} · ${say(limit.label)}`,
              own = limits[key];
            return (
              <li key={key}>
                <label>
                  <span>
                    {name}{' '}
                    <small>
                      {own
                        ? L(`số của bạn, app ghi ${n(limit.max)}`, `your figure, the app has ${n(limit.max)}`)
                        : limit.official
                          ? L('hãng công bố', 'published')
                          : limit.from === 'app'
                            ? L('thấy trong app, hãng không công bố', 'seen in the app, not published')
                            : L('chưa có nguồn chính thức', 'no official source')}
                      {limit.kind === 'advice' && ` · ${L('khuyến nghị', 'advice')}`}
                    </small>
                  </span>
                  <input
                    key={own || limit.max}
                    type="number"
                    min={1}
                    max={10000000}
                    aria-label={`${L('Giới hạn', 'Limit')} ${name}`}
                    defaultValue={own || limit.max}
                    onBlur={e => {
                      const value = Number(e.target.value);
                      if (!isLimit(value)) e.target.value = String(own || limit.max);
                      else if (value !== (own || limit.max)) set(key, value === limit.max ? undefined : value);
                    }}
                  />
                </label>
                <span>{limit.unit === 'chars' ? L('ký tự', 'characters') : L('dòng', 'lines')}</span>
                <button
                  type="button"
                  disabled={!own}
                  aria-label={`${L('Về số của app:', 'Use the app’s figure:')} ${name}`}
                  onClick={() => set(key)}
                >
                  {L('Về số của app', 'Reset')}
                </button>
              </li>
            );
          }),
        )}
      </ul>
    </section>
  );
}
export default function SettingsPanel({ updates }: { updates?: React.ReactNode }) {
  const { L, say, brand, del, add, strength, fontSize, hide, lang } = useUi();
  const sample = React.useMemo<DocumentDiff>(() => {
    const [before, after] =
      lang === 'en'
        ? [
            ['Always open with a ', 'summary.'],
            ['Open with the ', 'conclusion.'],
          ]
        : [
            ['Luôn mở đầu bằng ', 'tóm tắt.'],
            ['Mở đầu bằng ', 'kết luận.'],
          ];
    const same = lang === 'en' ? 'Do not invent sources or figures.' : 'Không bịa nguồn hay số liệu.',
      extra = lang === 'en' ? 'If you do not know, say so.' : 'Không biết thì nói không biết.';
    return {
      facts: [
        { id: 's1', type: 'modified' },
        { id: 's2', type: 'added' },
      ],
      rows: [
        { type: 'unchanged', oldLine: 1, newLine: 1, oldText: same, newText: same },
        {
          type: 'modified',
          oldLine: 2,
          newLine: 2,
          factId: 's1',
          oldText: before.join(''),
          newText: after.join(''),
          words: [
            { value: before[0], removed: true },
            { value: after[0], added: true },
            { value: before[1], removed: true },
            { value: after[1], added: true },
          ],
        },
        { type: 'added', newLine: 3, newText: extra, factId: 's2' },
      ],
    };
  }, [lang]);
  return (
    <div className="stack" data-testid="settings">
      <Segmented
        name="startupWorkbench"
        legend={L('Giao diện khi mở ứng dụng', 'Startup workbench')}
        options={[
          ['last', L('Dùng lần trước', 'Last used')],
          ['simple', 'Simple'],
          ['advanced', 'Advanced'],
        ]}
      />
      <div className="two">
        <section className="box set" aria-label={L('Giao diện', 'Appearance')}>
          <Segmented
            name="theme"
            legend={L('Nền', 'Background')}
            options={[
              ['auto', L('Theo máy', 'System')],
              ['light', L('Sáng', 'Light')],
              ['dark', L('Tối', 'Dark')],
            ]}
          />
          <fieldset>
            <legend>{L('Màu chủ đạo', 'Main colour')}</legend>
            <div className="swatches">
              {BRANDS.map(b => (
                <button
                  key={b.id}
                  type="button"
                  aria-pressed={brand === b.id}
                  onClick={() => setSettings({ brand: b.id })}
                >
                  <span style={{ background: `linear-gradient(135deg,${b.main} 60%,${b.mark} 60%)` }} />
                  {say(b.name)}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="range">
            {L('Cỡ chữ', 'Text size')}: {fontSize} px
            <input
              type="range"
              aria-label={L('Cỡ chữ', 'Text size')}
              min={14}
              max={21}
              value={fontSize}
              onChange={e => setSettings({ fontSize: Number(e.target.value) })}
            />
          </label>
          <Segmented
            name="scale"
            legend={L('Cỡ giao diện', 'Interface scale')}
            options={SCALES.map(s => [s, s ? `${Math.round(s * 100)}%` : L('Theo màn hình', 'Fit screen')])}
          />
          <Segmented
            name="dense"
            legend={L('Mật độ', 'Density')}
            options={[
              [false, L('Thoáng', 'Roomy')],
              [true, L('Gọn', 'Compact')],
            ]}
          />
          <fieldset>
            <legend>{L('Tab hiển thị', 'Visible tabs')}</legend>
            <div className="checks">
              {HIDEABLE.map(t => (
                <label key={t}>
                  <input
                    type="checkbox"
                    checked={!hide.includes(t)}
                    onChange={e => setSettings({ hide: e.target.checked ? hide.filter(x => x !== t) : [...hide, t] })}
                  />
                  {say(TAB_NAMES[t]!)}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <button type="button" onClick={resetLook}>
              {L('Về giao diện mặc định', 'Reset the look')}
            </button>
          </div>
        </section>
        <section className="box" aria-label={L('Màu so sánh', 'Diff colours')}>
          <div className="set">
            <fieldset>
              <legend>{L('Màu so sánh', 'Diff colours')}</legend>
              <div className="swatches">
                {DIFF_COLORS.map(d => (
                  <button
                    key={d.del}
                    type="button"
                    aria-pressed={del === d.del && add === d.add}
                    onClick={() => setSettings({ del: d.del, add: d.add })}
                  >
                    <span style={{ background: `linear-gradient(90deg,${d.del} 50%,${d.add} 50%)` }} />
                    {say(d.name)}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="checks">
              <label>
                <input type="color" value={del} onChange={e => setSettings({ del: e.target.value })} />
                {L('Phần bỏ', 'Removed')}
              </label>
              <label>
                <input type="color" value={add} onChange={e => setSettings({ add: e.target.value })} />
                {L('Phần thêm', 'Added')}
              </label>
            </div>
            <label className="range">
              {L('Độ đậm', 'Strength')}: {strength}%
              <input
                type="range"
                aria-label={L('Độ đậm', 'Strength')}
                min={8}
                max={40}
                value={strength}
                onChange={e => setSettings({ strength: Number(e.target.value) })}
              />
            </label>
          </div>
          <div className="head">
            <h2>{L('Xem thử', 'Sample')}</h2>
          </div>
          <PhysicalDiff diff={sample} sample />
        </section>
      </div>
      <PlatformLimits />
      <PromptAIIntegration />
      {updates}
      <PluginSettings />
    </div>
  );
}
