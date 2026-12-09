import express, { Router } from 'express';
import path from 'node:path';
import type { AIIntegrationState } from '../src/types';
import { runOperation, resolveOperation } from './llm-operation';
import { WorkspaceError, WorkspaceStore } from './workspace';

export function workspaceApi(aiState: () => AIIntegrationState = () => ({ providers: {} })) {
  const router = Router() as Router & { close: () => void };
  router.use(express.json({ limit: '16mb' }));
  let store: WorkspaceStore;
  router.close = () => { store?.close(); store = undefined; };
  // Lazy initialization keeps a damaged SQLite database from blocking the legacy path.
  router.use((_req, res, next) => {
    try {
      store ??= new WorkspaceStore(process.env.PROMPT_MANAGER_WORKSPACE_DATA || path.join(path.dirname(process.env.PROMPT_MANAGER_DB_PATH || path.join(process.cwd(), 'data', 'db.json')), 'workspace'));
      next();
    } catch (error: any) {
      process.parentPort?.postMessage({ type: 'storage-failure', code: 'SQLITE_OR_SNAPSHOTS' });
      res.status(500).json({ error: `Không mở được SQLite/metadata; không reset dữ liệu. ${error.message}` });
    }
  });
  router.post('/llm-operation', (req, res, next) => {
    void runOperation(store, req.body, aiState()).then(result => res.json(result)).catch(next);
  });
  router.post('/llm-operation/validate', (req, res, next) => {
    try { res.json(resolveOperation(store, req.body)); } catch (error) { next(error); }
  });
  router.get('/workspaces', (_req, res) => res.json({ workspaces: store.list(), activeWorkspaceId: store.active() }));
  router.post('/workspaces', (req, res) => res.status(201).json(store.register(req.body.rootPath)));
  router.post('/workspaces/:id/scan', (req, res) => res.json(store.scan(req.params.id)));
  router.get('/workspaces/:id/search', (req, res) => res.json(store.search(req.params.id, String(req.query.q || ''))));
  router.get('/documents/:id', (req, res) => res.json(store.open(req.params.id)));
  router.put('/documents/:id', (req, res) => res.json(store.save(req.params.id, req.body.content, req.body.expectedHash)));
  router.get('/documents/:id/revisions', (req, res) => res.json(store.revisions(req.params.id)));
  router.get('/revisions/:id', (req, res) => res.json(store.revision(req.params.id)));
  router.get('/diff', (req, res) => res.json(store.diff(String(req.query.old || ''), String(req.query.new || ''))));
  router.post('/diff', (req, res) => res.json(store.compare(req.body?.left, req.body?.right)));
  router.use(((error, _req, res, _next) => {
    if (!(error instanceof WorkspaceError)) process.parentPort?.postMessage({ type: 'storage-failure', code: 'WORKSPACE_IO' });
    res.status(error instanceof WorkspaceError ? error.status : 500).json({ error: error instanceof Error ? error.message : 'Thao tác workspace thất bại; dữ liệu chưa được xác nhận.' });
  }) as import('express').ErrorRequestHandler);
  return router;
}
