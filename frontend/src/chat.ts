export type Connection = { token: string; members: number }
export type Inbox = { messages: string[]; members: number }

export async function chatRequest<T>(
  route: string,
  body: Record<string, string> = {},
  signal?: AbortSignal,
  keepalive = false,
): Promise<T> {
  const response = await fetch('/api/' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal,
    keepalive,
  })
  const data = await response.json() as T & { error?: string }
  if (!response.ok) throw new Error(data.error || 'Não foi possível comunicar com o servidor.')
  return data
}
