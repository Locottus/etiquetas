export class AssistantStreamError extends Error {
  constructor(readonly code: string) { super(code); }
}

interface StreamOptions {
  url: string;
  token: string;
  key: string;
  body: object;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  onUnauthorized: (code: string | undefined) => void;
}

export async function streamAssistant(options: StreamOptions): Promise<{ navigation?: unknown; highlight?: unknown }> {
  const response = await fetch(options.url, {
    method: 'POST', signal: options.signal, redirect: 'error', cache: 'no-store',
    headers: { authorization: `Bearer ${options.token}`, 'content-type': 'application/json', 'idempotency-key': options.key },
    body: JSON.stringify(options.body)
  });
  if (!response.ok) {
    const problem: { code?: string } = await response.json();
    if (response.status === 401) options.onUnauthorized(problem.code);
    throw new AssistantStreamError(problem.code ?? 'AI_REQUEST_FAILED');
  }
  if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
    throw new AssistantStreamError('AI_INVALID_RESPONSE');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let completed = false;
  let navigation: unknown;
  let highlight: unknown;
  const line = (value: string): void => {
    if (!value.startsWith('data:')) return;
    const event: { type?: string; text?: string; code?: string; requiresReconciliation?: boolean; navigation?: unknown; highlight?: unknown } = JSON.parse(value.slice(5).trim());
    if (event.type === 'delta' && typeof event.text === 'string') options.onDelta(event.text);
    else if (event.type === 'completed') { completed = true; navigation = event.navigation; highlight = event.highlight; }
    else if (event.type === 'error') throw new AssistantStreamError(event.requiresReconciliation ? 'AI_OUTCOME_UNKNOWN' : event.code ?? 'AI_PROVIDER_ERROR');
  };
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      buffer += decoder.decode(part.value, { stream: true });
      if (buffer.length > 262144) throw new AssistantStreamError('AI_INVALID_RESPONSE');
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const value of lines) line(value.trimEnd());
    }
    buffer += decoder.decode();
    if (buffer) line(buffer.trimEnd());
  } finally { reader.releaseLock(); }
  if (!completed) throw new AssistantStreamError('AI_OUTCOME_UNKNOWN');
  return { navigation, highlight };
}
