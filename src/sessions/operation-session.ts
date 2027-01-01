import { useEffect, useRef, useState } from 'react';
import { api, request } from '../api';
import { useCheckSet } from '../components/CheckSets';
import { isUsable } from '../components/PromptAIIntegration';
import { UiError, toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import type { OpenDocument, WorkspaceDocument } from '../workspace-types';
import type { AIIntegrationState } from '../types';
import type { TextSelection, OperationRequest, OperationResponse, LlmOperation } from '../operation-types';

const operationApi = <T>(route: string, body: unknown) => api<T>(`/llm-operation${route}`, body);
export function useOperationSession({
  visible,
  workspaceId,
  pending,
  diff,
  documents,
  opened,
  draft,
  apply,
  created,
}: {
  visible: boolean;
  workspaceId: string;
  pending: TextSelection | null;
  diff: OperationRequest['diff'];
  documents: WorkspaceDocument[];
  opened: OpenDocument | null;
  draft: string | undefined;
  apply: (text: string) => void;
  created: (id: string) => Promise<void>;
}) {
  const { L, say, adv, n } = useUi(),
    own = useCheckSet(workspaceId, documents, created);
  const [selections, setSelections] = useState<TextSelection[]>([]);
  const [providers, setProviders] = useState<AIIntegrationState>({ providers: {} });
  const [provider, setProvider] = useState(''),
    [model, setModel] = useState('');
  const [pasted, setPasted] = useState(''),
    [chosen, setChosen] = useState<'hand' | 'ai' | ''>('');
  const mode = chosen || (Object.values(providers.providers).some(isUsable) ? 'ai' : 'hand');
  const [operation, setOperation] = useState<LlmOperation>('explain');
  const [userRequest, setUserRequest] = useState(''),
    [fullDocument, setFullDocument] = useState(false);
  const [useDiff, setUseDiff] = useState(false),
    [busy, setBusy] = useState(false),
    [preview, setPreview] = useState(false);
  const [response, setResponse] = useState<OperationResponse | null>(null),
    [error, setError] = useState<Message>('');
  const requestRef = useRef<OperationRequest | null>(null),
    generation = useRef(0);
  const live = useRef({ opened, draft, selections });
  live.current = { opened, draft, selections };
  function reset() {
    generation.current++;
    setResponse(null);
    setPreview(false);
    setBusy(false);
    setError('');
  }
  async function loadProviders() {
    try {
      const state = await request<AIIntegrationState>('/api/ai/state');
      setProviders(state);
      if (!provider) {
        const first = Object.entries(state.providers).find(([, p]) => isUsable(p));
        if (first) {
          setProvider(first[0]);
          setModel(first[1].defaultModel);
        }
      }
    } catch (e) {
      setError(toMessage(e));
    }
  }
  // Keys are edited in Settings, so read them again each time this tab opens.
  useEffect(() => {
    if (visible) void loadProviders();
  }, [visible]);
  useEffect(() => {
    reset();
    setSelections(previous => previous.filter(s => s.source.kind === 'text'));
    setUseDiff(false);
  }, [workspaceId]);
  // Reopening or saving an unrelated document must not clear this operation or cancel its response.
  const documentState = (id: string) => {
    const doc = documents.find(d => d.id === id);
    return doc ? [doc.id, doc.currentHash, doc.missing, doc.relativePath] : null;
  };
  const sourceState = JSON.stringify([
    selections.map(s =>
      s.source.kind === 'text'
        ? null
        : s.source.kind === 'revision'
          ? documents.some(d => d.id === s.documentId)
          : [documentState(s.documentId), opened?.document.id === s.documentId ? [opened.hash, draft] : null],
    ),
    useDiff && diff
      ? [diff.left, diff.right].map(source => (source.kind === 'current' ? documentState(source.documentId) : null))
      : null,
  ]);
  useEffect(() => {
    reset();
  }, [selections, sourceState, diff, operation, provider, model, userRequest, fullDocument, useDiff, own.set?.key]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  function stale(s: TextSelection) {
    if (s.source.kind === 'text') return false;
    const doc = documents.find(d => d.id === s.documentId);
    if (!doc) return true;
    if (s.source.kind === 'revision') return false;
    return (
      !!doc.missing ||
      doc.currentHash !== s.contentHash ||
      (opened?.document.id === s.documentId &&
        (opened.hash !== s.contentHash || draft !== opened.content.replace(/\r\n/g, '\n')))
    );
  }
  function keep(index?: number) {
    if (!pending || stale(pending)) {
      setError([
        'Hãy chọn lại một đoạn từ nguồn đã lưu, còn hiệu lực.',
        'Select a passage again from a saved source that is still current.',
      ]);
      return;
    }
    reset();
    setSelections(previous =>
      index === undefined
        ? previous.length < 2
          ? [...previous, pending]
          : previous
        : previous.map((s, i) => (i === index ? pending : s)),
    );
  }
  async function keepPasted() {
    const text = pasted.replace(/\r\n/g, '\n'),
      digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const contentHash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    reset();
    setPasted('');
    setSelections(previous =>
      previous.length < 2
        ? [
            ...previous,
            {
              documentId: '',
              source: { kind: 'text', text },
              contentHash,
              range: { start: 0, end: text.length },
              selectedText: text,
            },
          ]
        : previous,
    );
  }
  /** The saved file as one passage. A long one is then checked part by part. */
  const whole: TextSelection | null =
    opened && opened.content
      ? {
          documentId: opened.document.id,
          source: { kind: 'current', documentId: opened.document.id },
          contentHash: opened.hash,
          range: { start: 0, end: opened.content.replace(/\r\n/g, '\n').length },
          selectedText: opened.content.replace(/\r\n/g, '\n'),
        }
      : null;
  const title = (s: TextSelection) =>
    s.source.kind === 'text'
      ? L('Văn bản dán', 'Pasted text')
      : documents.find(d => d.id === s.documentId)?.relativePath || '';
  async function run() {
    const token = ++generation.current;
    const request: OperationRequest = {
      contractVersion: 'm2-v1',
      workspaceId,
      operation,
      selections,
      ...(useDiff && diff ? { diff } : {}),
      provider,
      model,
      userRequest,
      fullDocument,
      ...(operation === 'audit' && own.set
        ? { checks: own.set.checks.map(({ ask, look, must, never }) => ({ ask, look, must, never })) }
        : {}),
    };
    setBusy(true);
    setError('');
    setResponse(null);
    setPreview(false);
    requestRef.current = request;
    try {
      const data = await operationApi<OperationResponse>('', request);
      if (token === generation.current) setResponse(data);
    } catch (e) {
      if (token === generation.current) setError(toMessage(e));
    } finally {
      if (token === generation.current) setBusy(false);
    }
  }
  const replacement = response?.result?.operation === 'improve' ? response.result.replacement : undefined;
  const target = response?.selections[0];
  const canApply =
    replacement !== undefined &&
    target?.source.kind === 'current' &&
    opened?.document.id === target.documentId &&
    !stale(target);
  async function applyReplacement() {
    if (!canApply || !target || !requestRef.current) return;
    const token = generation.current;
    try {
      await operationApi('/validate', requestRef.current);
      const current = live.current;
      if (
        token !== generation.current ||
        current.opened?.document.id !== target.documentId ||
        current.opened.hash !== target.contentHash ||
        current.draft !== current.opened.content.replace(/\r\n/g, '\n') ||
        current.draft.slice(target.range.start, target.range.end) !== target.selectedText
      )
        throw new UiError(['Nguồn đã cũ; hãy chọn và chạy lại.', 'The source is out of date; select again and rerun.']);
      apply(current.draft.slice(0, target.range.start) + replacement + current.draft.slice(target.range.end));
      reset();
    } catch (e) {
      setError(toMessage(e));
    }
  }
  return {
    L,
    say,
    adv,
    n,
    own,
    selections,
    setSelections,
    providers,
    provider,
    setProvider,
    model,
    setModel,
    pasted,
    setPasted,
    setChosen,
    mode,
    operation,
    setOperation,
    userRequest,
    setUserRequest,
    fullDocument,
    setFullDocument,
    useDiff,
    setUseDiff,
    busy,
    preview,
    setPreview,
    response,
    error,
    reset,
    stale,
    keep,
    keepPasted,
    whole,
    title,
    run,
    replacement,
    target,
    canApply,
    applyReplacement,
  };
}
