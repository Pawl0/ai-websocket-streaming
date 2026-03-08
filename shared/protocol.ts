// ─── Wire Protocol ──────────────────────────────────────────────────────────
// Single source of truth for all events exchanged over the WebSocket.
// Every event is typed, traceable, and tied to a requestId.
// ─────────────────────────────────────────────────────────────────────────────

/** Events the server can send to the client. */
export type ServerEvent =
  | { type: 'ai:start';  requestId: string }
  | { type: 'ai:token';  requestId: string; chunk: string }
  | { type: 'ai:done';   requestId: string }
  | { type: 'ai:error';  requestId: string; message: string };

/** Events the client can send to the server. */
export type ClientEvent =
  | { type: 'ai:generate'; requestId: string; prompt: string }
  | { type: 'ai:cancel';   requestId: string };

// ─── Type Guards ────────────────────────────────────────────────────────────

export function isServerEvent(data: unknown): data is ServerEvent {
  if (typeof data !== 'object' || data === null) return false;
  const event = data as Record<string, unknown>;
  if (typeof event.type !== 'string' || typeof event.requestId !== 'string') return false;
  return ['ai:start', 'ai:token', 'ai:done', 'ai:error'].includes(event.type);
}

export function isClientEvent(data: unknown): data is ClientEvent {
  if (typeof data !== 'object' || data === null) return false;
  const event = data as Record<string, unknown>;
  if (typeof event.type !== 'string' || typeof event.requestId !== 'string') return false;
  return ['ai:generate', 'ai:cancel'].includes(event.type);
}

// ─── Serialization Helpers ──────────────────────────────────────────────────

export function serializeEvent(event: ServerEvent | ClientEvent): string {
  return JSON.stringify(event);
}

export function parseEvent<T>(raw: string, guard: (data: unknown) => data is T): T | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return guard(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
