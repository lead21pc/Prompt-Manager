import React, { useState } from 'react';
import { REQUEST_APIS, USER_PLACEHOLDER, apiRequest, requestJson, requestPowerShell } from '../api-request';
import type { RequestApi, RequestRole } from '../api-request';
import { copyText } from './clipboard';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';

/** Copies the text as the body of an API request, or as a PowerShell command that sends it, for use outside the app. */
export default function ApiRequestCopy({ text, role }: { text: string; role: RequestRole }) {
  const { L, say } = useUi();
  const [choice, setChoice] = useState(`${REQUEST_APIS[0].id}:json`),
    [note, setNote] = useState<Message>('');
  const [api, format] = choice.split(':') as [RequestApi, 'json' | 'powershell'];
  return (
    <div className="row" role="group" aria-label={L('Request API', 'API request')}>
      <select
        aria-label={L('Dạng request API', 'API request format')}
        value={choice}
        onChange={e => {
          setChoice(e.target.value);
          setNote('');
        }}
      >
        {REQUEST_APIS.flatMap(a => [
          <option key={`${a.id}:json`} value={`${a.id}:json`}>
            {a.name} · JSON
          </option>,
          <option key={`${a.id}:powershell`} value={`${a.id}:powershell`}>
            {a.name} · PowerShell
          </option>,
        ])}
      </select>
      <button
        disabled={!text.trim()}
        title={
          role === 'system'
            ? L(
                `Văn bản đi vào vai system; tin nhắn người dùng là ${USER_PLACEHOLDER} để bạn thay. Key chỉ được gọi bằng tên biến môi trường.`,
                `The text goes in as the system prompt; the user message is ${USER_PLACEHOLDER} for you to replace. The key is only named by its environment variable.`,
              )
            : L(
                'Văn bản đi vào tin nhắn người dùng. Key chỉ được gọi bằng tên biến môi trường.',
                'The text goes in as the user message. The key is only named by its environment variable.',
              )
        }
        onClick={() => {
          const request = apiRequest(api, role, text);
          void copyText(format === 'json' ? requestJson(request) : requestPowerShell(request)).then(
            () =>
              setNote(
                role === 'system'
                  ? [
                      `Đã sao chép. Thay ${USER_PLACEHOLDER} bằng tin nhắn người dùng.`,
                      `Copied. Replace ${USER_PLACEHOLDER} with the user message.`,
                    ]
                  : ['Đã sao chép.', 'Copied.'],
              ),
            e => setNote(toMessage(e)),
          );
        }}
      >
        {L('Sao chép request API', 'Copy API request')}
      </button>
      {note && <small role="status">{say(note)}</small>}
    </div>
  );
}
