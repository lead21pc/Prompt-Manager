import { scanCheck } from './check-sets';
import type { RegexJob, RegexResult } from './regex-work';

self.onmessage = (event: MessageEvent<RegexJob>) => {
  try {
    const job = event.data;
    const regex = job.kind === 'filter' ? new RegExp(job.pattern, 'iu') : null;
    const result: RegexResult =
      job.kind === 'scan'
        ? { scans: job.items.map(item => scanCheck(item.check, item.text)) }
        : { matches: job.items.map(texts => texts.some(text => regex!.test(text))) };
    self.postMessage({ result });
  } catch {
    self.postMessage({ error: true });
  }
};
self.postMessage({ ready: true });
