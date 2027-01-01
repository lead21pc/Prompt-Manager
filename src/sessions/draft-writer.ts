export type DocumentDraft = { content: string; expectedHash: string };
type Pending = { id: string; draft: DocumentDraft; version: number; timer?: ReturnType<typeof setTimeout> };

/** One owner serializes draft writes, deletion and explicit file actions for all document views. */
export class DraftWriter {
  private pending = new Map<string, Pending>();
  private versions = new Map<string, number>();
  private tail: Promise<unknown> = Promise.resolve();
  constructor(
    private write: (id: string, draft: DocumentDraft | null) => Promise<unknown>,
    private failed: () => void,
    private delay = 800,
  ) {}

  run<T>(action: () => Promise<T>): Promise<T> {
    const result = this.tail.then(action);
    this.tail = result.catch(() => undefined);
    return result;
  }
  schedule(id: string, draft: DocumentDraft) {
    this.cancel(id);
    const version = this.versions.get(id)!;
    const next: Pending = { id, draft, version };
    next.timer = setTimeout(() => {
      void this.flush(id);
    }, this.delay);
    this.pending.set(id, next);
  }
  cancel(id: string) {
    const previous = this.pending.get(id);
    if (previous?.timer) clearTimeout(previous.timer);
    this.pending.delete(id);
    this.versions.set(id, (this.versions.get(id) || 0) + 1);
  }
  async flush(id?: string): Promise<boolean> {
    const batch = [...this.pending.values()].filter(p => !id || p.id === id);
    const calls = batch.map(next => {
      if (next.timer) clearTimeout(next.timer);
      this.pending.delete(next.id);
      return this.run(() => this.write(next.id, next.draft)).then(
        () => true,
        () => {
          // A failed older write must not put itself back over newer text or a deletion.
          if (this.versions.get(next.id) === next.version && !this.pending.has(next.id))
            this.pending.set(next.id, { ...next, timer: undefined });
          this.failed();
          return false;
        },
      );
    });
    await this.tail;
    const done = await Promise.all(calls);
    return done.every(Boolean) && ![...this.pending.keys()].some(key => !id || key === id);
  }
  forget(id: string) {
    this.cancel(id);
    return this.run(() => this.write(id, null));
  }
}
