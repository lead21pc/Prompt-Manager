import express, { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { AIIntegrationState } from '../src/types';
import { exportDocument } from './export';
import { FRAME_POLICY, PluginStore } from './plugins';
import { runText } from './execution';
import { previewOperation, runOperation, resolveOperation } from './llm-operation';
import { BehaviorStore } from './behavior';
import { ChangelogStore } from './changelog';
import { VersionStore } from './versions';
import { TrialStore } from './trial';
import { InstallationStore } from './installations';
import { WorkspaceError, WorkspaceStore } from './workspace';

/** The sample plugin that comes with the app, if this copy has it. */
export function sampleFolder() {
  for (const root of [process.env.PROMPT_MANAGER_APP, process.cwd()])
    if (root && fs.existsSync(path.join(root, 'plugins', 'outline-check', 'plugin.json')))
      return path.join(root, 'plugins', 'outline-check');
  return undefined;
}
export function workspaceApi(aiState: () => AIIntegrationState = () => ({ providers: {} })) {
  const router = Router() as Router & { close: () => void };
  router.use(express.json({ limit: '16mb' }));
  let store: WorkspaceStore;
  router.close = () => {
    store?.close();
    store = undefined;
  };
  // Lazy initialization keeps a damaged SQLite database from blocking the legacy path.
  router.use((_req, res, next) => {
    try {
      store ??= new WorkspaceStore(
        process.env.PROMPT_MANAGER_WORKSPACE_DATA ||
          path.join(
            path.dirname(process.env.PROMPT_MANAGER_DB_PATH || path.join(process.cwd(), 'data', 'db.json')),
            'workspace',
          ),
      );
      next();
    } catch (error: any) {
      process.parentPort?.postMessage({ type: 'storage-failure', code: 'SQLITE_OR_SNAPSHOTS' });
      res.status(500).json({ error: `Không mở được SQLite/metadata; không reset dữ liệu. ${error.message}` });
    }
  });
  router.post('/llm-operation', (req, res, next) => {
    void runOperation(store, req.body, aiState())
      .then(result => res.json(result))
      .catch(next);
  });
  router.post('/llm-operation/preview', (req, res, next) => {
    try {
      res.json(previewOperation(store, req.body));
    } catch (error) {
      next(error);
    }
  });
  router.post('/llm-operation/validate', (req, res, next) => {
    try {
      res.json(resolveOperation(store, req.body));
    } catch (error) {
      next(error);
    }
  });
  router.post('/changes', (req, res) => res.status(201).json(new ChangelogStore(store).record(req.body)));
  router.get('/changes', (req, res) =>
    res.json(new ChangelogStore(store).changes(String(req.query.workspaceId || ''))),
  );
  router.get('/changes/:id', (req, res) => {
    const log = new ChangelogStore(store);
    res.json(log.resolve(log.change(String(req.query.workspaceId || ''), req.params.id)));
  });
  router.get('/changelog/entries', (req, res) =>
    res.json(new ChangelogStore(store).entries(String(req.query.workspaceId || ''))),
  );
  router.post('/changelog/entries', (req, res) => res.status(201).json(new ChangelogStore(store).manual(req.body)));
  router.patch('/changelog/entries/:id', (req, res) =>
    res.json(new ChangelogStore(store).patch(req.body?.workspaceId, req.params.id, req.body)),
  );
  router.post('/changelog/entries/:id/evidence', (req, res) =>
    res.json(new ChangelogStore(store).attach(req.body?.workspaceId, req.params.id, req.body?.changeIds)),
  );
  router.post('/changelog/propose', (req, res, next) => {
    void new ChangelogStore(store)
      .propose(req.body, aiState())
      .then(entry => res.status(201).json(entry))
      .catch(next);
  });
  router.post('/behavior/runs', (req, res) => res.status(201).json(new BehaviorStore(store, aiState).create(req.body)));
  router.get('/behavior/runs', (req, res) =>
    res.json(
      new BehaviorStore(store, aiState).runs(
        String(req.query.workspaceId || ''),
        req.query.left ? String(req.query.left) : undefined,
        req.query.right ? String(req.query.right) : undefined,
      ),
    ),
  );
  router.post('/workspaces/:id/studio/runs', (req, res) =>
    res.status(201).json(new BehaviorStore(store, aiState).fromManifest(req.params.id, req.body)),
  );
  router.get('/workspaces/:id/studio/manifests/:manifestId/runs', (req, res) =>
    res.json(new BehaviorStore(store, aiState).manifestRuns(req.params.id, req.params.manifestId)),
  );
  router.get('/behavior/runs/:id', (req, res) => res.json(new BehaviorStore(store, aiState).run(req.params.id)));
  // One agent at a time: each call copies a folder and may run for minutes. Closing the request stops the agent.
  let calling = false;
  router.post('/behavior/runs/:id/calls', (req, res, next) => {
    if (calling) {
      res.status(409).json({ error: 'Đang chạy một lần gọi test khác; hãy đợi.' });
      return;
    }
    const stop = new AbortController();
    calling = true;
    res.on('close', () => {
      if (!res.writableEnded) stop.abort();
    });
    void new BehaviorStore(store, aiState)
      .call(req.params.id, req.body, stop.signal)
      .then(call => res.json(call))
      .catch(next)
      .finally(() => {
        calling = false;
      });
  });
  router.get('/versions', (req, res) => res.json(new VersionStore(store).list(String(req.query.workspaceId || ''))));
  router.get('/workspaces/:id/installations', (req, res) => res.json(new InstallationStore(store).list(req.params.id)));
  router.post('/workspaces/:id/installations', (req, res) =>
    res.status(201).json(new InstallationStore(store).create(req.params.id, req.body)),
  );
  router.post('/workspaces/:id/installations/:binding/trace', (req, res) =>
    res.status(201).json(new InstallationStore(store).trace(req.params.id, req.params.binding)),
  );
  router.delete('/workspaces/:id/installations/:binding', (req, res) => {
    new InstallationStore(store).remove(req.params.id, req.params.binding);
    res.json({ removed: true });
  });
  router.get('/versions/all', (_req, res) => res.json(new VersionStore(store).names()));
  router.get('/versions/:id/core', (req, res) =>
    res.json(new VersionStore(store).core(String(req.query.workspaceId || ''), req.params.id)),
  );
  router.post('/versions', (req, res) => res.status(201).json(new VersionStore(store).register(req.body)));
  router.patch('/versions/:id', (req, res) =>
    res.json(new VersionStore(store).patch(req.body?.workspaceId, req.params.id, req.body)),
  );
  router.post('/versions/:id/deployed', (req, res) =>
    res.json(new VersionStore(store).deployed(req.body?.workspaceId, req.params.id)),
  );
  router.delete('/versions/:id', (req, res) =>
    res.json(new VersionStore(store).remove(req.body?.workspaceId, req.params.id)),
  );
  router.get('/workspaces', (_req, res) => res.json({ workspaces: store.list(), activeWorkspaceId: store.active() }));
  router.post('/boards', (req, res) =>
    res.status(201).json(new TrialStore(store).createBoard(req.body?.name, req.body?.snapshot)),
  );
  router.post('/workspaces/:id/activate', (req, res) => res.json(store.activate(req.params.id)));
  router.get('/workspaces/:id/studio', (req, res) => res.json(new TrialStore(store).list(req.params.id)));
  router.post('/workspaces/:id/studio/configs', (req, res) =>
    res.json(new TrialStore(store).config(req.params.id, req.body)),
  );
  router.post('/workspaces/:id/studio/scenarios', (req, res) =>
    res.json(new TrialStore(store).scenario(req.params.id, req.body)),
  );
  router.post('/workspaces/:id/studio/manifests', (req, res) =>
    res.status(201).json(new TrialStore(store).prepare(req.params.id, req.body)),
  );
  router.put('/workspaces/:id/studio/canvas', (req, res) =>
    res.json(new TrialStore(store).saveCanvas(req.params.id, req.body)),
  );
  router.post('/workspaces', (req, res) =>
    res.status(201).json(store.register(req.body.rootPath, req.body.activate !== false)),
  );
  router.post('/workspaces/:id/scan', (req, res) => res.json(store.scan(req.params.id, req.body?.activate !== false)));
  router.get('/workspaces/:id/search', (req, res) => res.json(store.search(req.params.id, String(req.query.q || ''))));
  router.get('/documents/:id', (req, res) => res.json(store.open(req.params.id)));
  router.put('/documents/:id', (req, res) => {
    const saved = store.save(req.params.id, req.body.content, req.body.expectedHash);
    store.dropDraft(req.params.id);
    res.json(saved);
  });
  router.patch('/documents/:id', (req, res) => res.json(store.setKind(req.params.id, req.body?.kind ?? null)));
  router.post('/workspaces/:id/files', (req, res) =>
    res.status(201).json(store.create(req.params.id, req.body?.relativePath, req.body?.content, req.body?.kind)),
  );
  router.post('/export', (req, res) =>
    res.status(req.body?.dry ? 200 : 201).json(exportDocument(store, req.body, new PluginStore(store.directory))),
  );
  const plugins = () => new PluginStore(store.directory);
  router.get('/plugins', (_req, res) => res.json({ plugins: plugins().list(), sample: sampleFolder() }));
  router.post('/plugins', (req, res) => res.status(201).json(plugins().install(req.body?.folder)));
  router.get('/plugins/:id/source', (req, res) => res.json(plugins().source(req.params.id)));
  router.patch('/plugins/:id', (req, res) => res.json(plugins().patch(req.params.id, req.body)));
  router.delete('/plugins/:id', (req, res) => res.json(plugins().remove(req.params.id)));
  router.get('/plugins/:id/data', (req, res) => res.json(plugins().data(req.params.id)));
  router.put('/plugins/:id/data', (req, res) =>
    res.json(plugins().setData(req.params.id, req.body?.key, req.body?.value)),
  );
  router.post('/plugins/:id/ai', (req, res, next) => {
    const state = plugins().allowed(req.params.id, 'ai'),
      text = req.body?.text;
    if (!state.ai) throw new WorkspaceError('Chưa chọn AI cho plugin này trong Cài đặt.');
    if (typeof text !== 'string' || !text.trim() || text.length > 2 * 1024 * 1024)
      throw new WorkspaceError('Plugin gửi văn bản trống hoặc quá dài.');
    runText({ provider: state.ai.provider, model: state.ai.model, text }, aiState()).then(
      result => res.json({ success: result.success, text: result.text, error: result.error, usage: result.usage }),
      next,
    );
  });
  router.get('/plugins/:id/frame', (req, res) => {
    const page = plugins().frame(req.params.id);
    res.setHeader('Content-Security-Policy', FRAME_POLICY);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type('html').send(page);
  });
  router.get('/workspaces/:id/drafts', (req, res) => res.json(store.drafts(req.params.id)));
  router.get('/documents/:id/draft', (req, res) => res.json(store.draft(req.params.id) ?? null));
  router.put('/documents/:id/draft', (req, res) =>
    res.json(store.saveDraft(req.params.id, req.body?.content, req.body?.expectedHash)),
  );
  router.post('/documents/:id/draft/restore', (req, res) =>
    res.json(store.restoreDraft(req.params.id, req.body?.recoveryId, req.body?.previous)),
  );
  router.delete('/documents/:id/draft', (req, res) => res.json(store.dropDraft(req.params.id)));
  router.get('/documents/:id/recovery', (req, res) => res.json(store.recovery(req.params.id)));
  router.get('/documents/:id/revisions', (req, res) => res.json(store.revisions(req.params.id)));
  router.get('/revisions/:id', (req, res) => res.json(store.revision(req.params.id)));
  router.get('/diff', (req, res) => res.json(store.diff(String(req.query.old || ''), String(req.query.new || ''))));
  router.post('/diff', (req, res) => res.json(store.compare(req.body?.left, req.body?.right)));
  router.use(((error, _req, res, _next) => {
    if (!(error instanceof WorkspaceError))
      process.parentPort?.postMessage({ type: 'storage-failure', code: 'WORKSPACE_IO' });
    res.status(error instanceof WorkspaceError ? error.status : 500).json({
      error: error instanceof Error ? error.message : 'Thao tác workspace thất bại; dữ liệu chưa được xác nhận.',
    });
  }) as import('express').ErrorRequestHandler);
  return router;
}
