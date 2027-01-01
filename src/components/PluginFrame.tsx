import React, { useEffect, useRef, useState } from 'react';
import { Bridge, frameUrl, SANDBOX } from '../plugin-host';
import { textOf } from '../plugin-types';
import type { PluginInfo, Point } from '../plugin-types';
import { useUi } from '../settings';

/** A plugin's own page, shown in a tab, a panel or Preview. It is a sandboxed frame: it talks to the app only through messages. */
export default function PluginFrame({
  plugin,
  point,
  initial = 240,
  data,
}: {
  plugin: PluginInfo;
  point: Point;
  initial?: number;
  data?: unknown;
}) {
  const { L, lang } = useUi();
  const frame = useRef<HTMLIFrameElement>(null),
    bridge = useRef<Bridge | undefined>(undefined),
    [height, setHeight] = useState(initial),
    [changed, setChanged] = useState('');
  useEffect(() => {
    const b = new Bridge(frame.current!, plugin, point, point === 'tab' ? undefined : setHeight, () =>
      setChanged(new Date().toLocaleTimeString(lang === 'en' ? 'en-US' : 'vi-VN')),
    );
    bridge.current = b;
    return () => {
      b.close();
      bridge.current = undefined;
    };
  }, [plugin.hash, plugin.granted.join(), point]);
  // The preview point receives the text it shows, each time it changes.
  useEffect(() => {
    if (data !== undefined) bridge.current?.emit('text', data);
  }, [data]);
  const title = textOf(plugin.manifest.contributes[point]?.title, lang);
  return (
    <div className="plugin-frame" data-point={point}>
      {point !== 'tab' && (
        <div className="bar">
          <strong>{title}</strong>
          <small>
            {L('Plugin', 'Plugin')} · {textOf(plugin.manifest.name, lang)} {plugin.manifest.version}
          </small>
        </div>
      )}
      {changed && (
        <p role="status" className="note">
          {L(
            `Plugin đã thay bản nháp lúc ${changed}. File trên đĩa chưa đổi.`,
            `The plugin replaced the draft at ${changed}. The file on disk has not changed.`,
          )}
        </p>
      )}
      <iframe
        ref={frame}
        title={`${title} · ${L('plugin', 'plugin')}`}
        sandbox={SANDBOX}
        src={frameUrl(plugin, point)}
        style={point === 'tab' ? undefined : { height }}
        onLoad={() => {
          if (data !== undefined) bridge.current?.emit('text', data);
        }}
        referrerPolicy="no-referrer"
      />
    </div>
  );
}
