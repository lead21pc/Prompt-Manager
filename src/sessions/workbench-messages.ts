import { useState } from 'react';
import type { Message } from '../settings';

/** The error and the notice of each workbench, so that a late answer to Simple does not show up in Advanced. */
export function useWorkbenchMessages(workbench: 'simple' | 'advanced') {
  const [errors, setErrors] = useState<Record<'simple' | 'advanced', Message>>({ simple: '', advanced: '' });
  const setError = (value: Message) => setErrors(previous => ({ ...previous, [workbench]: value }));
  const errorFor = (mode: 'simple' | 'advanced') => errors[mode],
    error = errorFor(workbench);
  const [notices, setNotices] = useState<Record<'simple' | 'advanced', Message>>({ simple: '', advanced: '' });
  const setNotice = (value: Message) => setNotices(previous => ({ ...previous, [workbench]: value }));
  const noticeFor = (mode: 'simple' | 'advanced') => notices[mode],
    notice = noticeFor(workbench);
  return { error, errorFor, setError, notice, noticeFor, setNotice, setNotices };
}
