/** Server messages keep their original wording here; they are translated when shown (see messages.ts). */
export async function request<T>(url: string, body?: unknown, method = 'POST', signal?: AbortSignal): Promise<T> {
  const res = await fetch(
    url,
    body === undefined
      ? { signal }
      : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal },
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || data.message || `HTTP ${res.status}`);
  return data;
}
export const api = <T>(route: string, body?: unknown, method?: string, signal?: AbortSignal) =>
  request<T>(`/api/local${route}`, body, method, signal);
