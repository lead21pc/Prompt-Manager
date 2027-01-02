import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { CHECKS_TEMPLATE, isCheckFile, parseChecks } from '../check-sets';
import type { CheckSet } from '../check-sets';
import { keep, stored } from '../storage';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import type { OpenDocument, WorkspaceDocument } from '../workspace-types';

const CHOSEN = 'pm-check-set';
export type ChosenSet = CheckSet & { key: string; path: string };

/** The person's own sets of checks: files named *.checks.md in the folder. Read as data, never run. */
export function useCheckSet(
  workspaceId: string,
  documents: WorkspaceDocument[],
  created: (id: string) => Promise<void>,
) {
  const { L, say, n, lang } = useUi();
  const files = documents.filter(d => !d.missing && isCheckFile(d.relativePath));
  const [id, setId] = useState(() => stored<string>(CHOSEN, '')),
    [set, setSet] = useState<ChosenSet | null>(null),
    [error, setError] = useState<Message>('');
  const file = files.find(d => d.id === id),
    version = file?.currentHash;
  useEffect(() => {
    let live = true;
    setError('');
    if (!file) {
      setSet(null);
      return;
    }
    api<OpenDocument>(`/documents/${file.id}`).then(
      open => {
        if (live)
          setSet({
            ...parseChecks(open.content),
            key: `${file.id}:${open.hash.slice(0, 12)}`,
            path: file.relativePath,
          });
      },
      e => {
        if (live) {
          setSet(null);
          setError(toMessage(e));
        }
      },
    );
    return () => {
      live = false;
    };
  }, [file?.id, version]);
  function choose(next: string) {
    setId(next);
    keep(CHOSEN, next);
  }
  async function make() {
    setError('');
    try {
      const taken = new Set(documents.map(d => d.relativePath.toLowerCase()));
      let name = lang === 'vi' ? 'Bộ câu hỏi.checks.md' : 'My checks.checks.md';
      for (let i = 2; taken.has(name.toLowerCase()); i++)
        name = `${lang === 'vi' ? 'Bộ câu hỏi' : 'My checks'} ${i}.checks.md`;
      const made = await api<WorkspaceDocument>(`/workspaces/${workspaceId}/files`, {
        relativePath: name,
        content: say(CHECKS_TEMPLATE),
      });
      choose(made.id);
      await created(made.id);
    } catch (e) {
      setError(toMessage(e));
    }
  }
  const picker = (
    <div className="check-sets" role="group" aria-label={L('Bộ câu hỏi', 'Set of checks')}>
      <label>
        {L('Bộ câu hỏi', 'Set of checks')}
        <select value={file ? id : ''} onChange={e => choose(e.target.value)}>
          <option value="">{L('Của app', 'The app’s own')}</option>
          {files.map(f => (
            <option key={f.id} value={f.id}>
              {f.relativePath}
            </option>
          ))}
        </select>
      </label>
      <button disabled={!workspaceId} onClick={() => void make()}>
        {L('Tạo bộ câu hỏi mẫu', 'Make a sample set')}
      </button>
      <small>
        {set
          ? `${set.name || set.path} · ${n(set.checks.length)} ${L('câu hỏi', set.checks.length === 1 ? 'question' : 'questions')}. ${L('Sửa file ở tab Soạn; lưu xong là dùng được ngay.', 'Edit the file in the Write tab; once saved it is used at once.')}`
          : L(
              'Bộ câu hỏi riêng là file đặt tên kiểu “tên.checks.md” trong thư mục. File chỉ chứa chữ, không chạy mã, nên chia sẻ được.',
              'Your own set is a file named like “name.checks.md” in the folder. It holds text only and runs nothing, so it can be shared.',
            )}
      </small>
      {set?.problems.map((p, i) => (
        <p key={i} role="alert" className="note bad">
          {say(p)}
        </p>
      ))}
      {error && (
        <p role="alert" className="note bad">
          {say(error)}
        </p>
      )}
    </div>
  );
  return { picker, set: set && set.checks.length ? set : null };
}
