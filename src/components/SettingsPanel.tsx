import React from 'react';
import PromptAIIntegration from './PromptAIIntegration';
import { PhysicalDiff } from './PhysicalDiff';
import { BRANDS, DIFF_COLORS, HIDEABLE, SCALES, resetLook, setSettings, useUi } from '../settings';
import type { Pair, Settings, Tab } from '../settings';
import type { DocumentDiff } from '../workspace-types';

const TAB_NAMES: Partial<Record<Tab, Pair>> = { diff: ['So sánh', 'Compare'], audit: ['Kiểm tra', 'Audit'], log: ['Nhật ký', 'Changelog'], ver: ['Phiên bản', 'Versions'], lib: ['Thư viện', 'Library'] };

function Segmented<K extends keyof Settings>({ name, legend, options }: { name: K; legend: string; options: [Settings[K], string][] }) {
  const value = useUi()[name];
  return <fieldset><legend>{legend}</legend><div className="seg">{options.map(([option, label]) =>
    <button key={String(option)} type="button" aria-pressed={value === option} onClick={() => setSettings({ [name]: option } as Partial<Settings>)}>{label}</button>)}</div></fieldset>;
}

export default function SettingsPanel({ openLegacy }: { openLegacy: () => void }) {
  const { L, say, adv, brand, del, add, strength, fontSize, hide, lang } = useUi();
  const sample = React.useMemo<DocumentDiff>(() => {
    const [before, after] = lang === 'en' ? [['Always open with a ', 'summary.'], ['Open with the ', 'conclusion.']] : [['Luôn mở đầu bằng ', 'tóm tắt.'], ['Mở đầu bằng ', 'kết luận.']];
    const same = lang === 'en' ? 'Do not invent sources or figures.' : 'Không bịa nguồn hay số liệu.', extra = lang === 'en' ? 'If you do not know, say so.' : 'Không biết thì nói không biết.';
    return { facts: [{ id: 's1', type: 'modified' }, { id: 's2', type: 'added' }], rows: [
      { type: 'unchanged', oldLine: 1, newLine: 1, oldText: same, newText: same },
      { type: 'modified', oldLine: 2, newLine: 2, factId: 's1', oldText: before.join(''), newText: after.join(''),
        words: [{ value: before[0], removed: true }, { value: after[0], added: true }, { value: before[1], removed: true }, { value: after[1], added: true }] },
      { type: 'added', newLine: 3, newText: extra, factId: 's2' }] };
  }, [lang]);
  return <div className="stack" data-testid="settings">
    <div className="two">
      <section className="box set" aria-label={L('Giao diện', 'Appearance')}>
        <Segmented name="theme" legend={L('Nền', 'Background')} options={[['auto', L('Theo máy', 'System')], ['light', L('Sáng', 'Light')], ['dark', L('Tối', 'Dark')]]} />
        <fieldset><legend>{L('Màu chủ đạo', 'Main colour')}</legend><div className="swatches">{BRANDS.map(b =>
          <button key={b.id} type="button" aria-pressed={brand === b.id} onClick={() => setSettings({ brand: b.id })}><span style={{ background: `linear-gradient(135deg,${b.main} 60%,${b.mark} 60%)` }} />{say(b.name)}</button>)}</div></fieldset>
        <label className="range">{L('Cỡ chữ', 'Text size')}: {fontSize} px<input type="range" aria-label={L('Cỡ chữ', 'Text size')} min={14} max={21} value={fontSize} onChange={e => setSettings({ fontSize: Number(e.target.value) })} /></label>
        <Segmented name="scale" legend={L('Cỡ giao diện', 'Interface scale')} options={SCALES.map(s => [s, s ? `${Math.round(s * 100)}%` : L('Theo màn hình', 'Fit screen')])} />
        <Segmented name="dense" legend={L('Mật độ', 'Density')} options={[[false, L('Thoáng', 'Roomy')], [true, L('Gọn', 'Compact')]]} />
        <fieldset><legend>{L('Tab hiển thị', 'Visible tabs')}</legend><div className="checks">{HIDEABLE.map(t => <label key={t}><input type="checkbox" checked={!hide.includes(t)}
          onChange={e => setSettings({ hide: e.target.checked ? hide.filter(x => x !== t) : [...hide, t] })} />{say(TAB_NAMES[t]!)}</label>)}</div></fieldset>
        <div><button type="button" onClick={resetLook}>{L('Về giao diện mặc định', 'Reset the look')}</button></div>
      </section>
      <section className="box" aria-label={L('Màu so sánh', 'Diff colours')}>
        <div className="set">
          <fieldset><legend>{L('Màu so sánh', 'Diff colours')}</legend><div className="swatches">{DIFF_COLORS.map(d =>
            <button key={d.del} type="button" aria-pressed={del === d.del && add === d.add} onClick={() => setSettings({ del: d.del, add: d.add })}><span style={{ background: `linear-gradient(90deg,${d.del} 50%,${d.add} 50%)` }} />{say(d.name)}</button>)}</div></fieldset>
          <div className="checks"><label><input type="color" value={del} onChange={e => setSettings({ del: e.target.value })} />{L('Phần bỏ', 'Removed')}</label>
            <label><input type="color" value={add} onChange={e => setSettings({ add: e.target.value })} />{L('Phần thêm', 'Added')}</label></div>
          <label className="range">{L('Độ đậm', 'Strength')}: {strength}%<input type="range" aria-label={L('Độ đậm', 'Strength')} min={8} max={40} value={strength} onChange={e => setSettings({ strength: Number(e.target.value) })} /></label>
        </div>
        <div className="head"><h2>{L('Xem thử', 'Sample')}</h2></div>
        <PhysicalDiff diff={sample} sample />
      </section>
    </div>
    <PromptAIIntegration />
    {adv && <section className="box pad"><h2>{L('Công cụ cũ', 'Old tools')}</h2>
      <p>{L('Thư viện prompt, Playground, Benchmark, Git và Plugins của bản trước. Dữ liệu cũ vẫn còn nguyên.', 'The prompt library, Playground, Benchmark, Git and Plugins from the earlier version. The old data is untouched.')}</p>
      <div><button type="button" onClick={openLegacy}>{L('Mở thư viện prompt cũ', 'Open the old prompt library')}</button></div></section>}
  </div>;
}
