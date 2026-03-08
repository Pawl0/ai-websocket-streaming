// ─── useStreamingChat ───────────────────────────────────────────────────────
// Custom hook encapsulating the entire WebSocket + streaming state lifecycle.
//
// Key design decisions from the article:
//   1. Request-scoped state (MessageState per requestId)
//   2. Token accumulation in a ref + requestAnimationFrame flush
//      (prevents re-render storms at 30+ tokens/sec)
//   3. TTFT metric tracking per message
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useRef, useState, useCallback } from 'react';
import type {
  ServerEvent,
  ClientEvent,
} from '../../../shared/protocol';

export type MessageStatus = 'streaming' | 'done' | 'error';

export interface MessageState {
  requestId: string;
  content: string;
  status: MessageStatus;
  error?: string;
  ttftMs?: number;
  ttfrMs?: number;
}

interface PendingAccumulator {
  chunks: string[];
  startedAt: number;
  firstTokenAt?: number;
}

const WS_URL = import.meta.env.VITE_WS_URL ?? 'ws://localhost:8080';

export function useStreamingChat() {
  const socketRef = useRef<WebSocket | null>(null);
  const [messages, setMessages] = useState<MessageState[]>([]);
  const [connected, setConnected] = useState(false);
  const [cancellations, setCancellations] = useState(0);

  // Accumulator ref: collects tokens between animation frames to avoid
  // triggering a React re-render on every single token.
  const accumulatorRef = useRef<Map<string, PendingAccumulator>>(new Map());
  const rafIdRef = useRef<number | null>(null);

  // Tracks when each request was initiated to measure Perceived TTFT
  const requestStartTimesRef = useRef<Map<string, number>>(new Map());

  // Flush accumulated tokens into React state on animation frame boundary
  const flush = useCallback(() => {
    const acc = accumulatorRef.current;
    if (acc.size === 0) {
      rafIdRef.current = null;
      return;
    }

    const updates = new Map<string, { text: string; ttftMs?: number }>();
    for (const [requestId, pending] of acc) {
      if (pending.chunks.length > 0) {
        const text = pending.chunks.join('');
        const ttftMs = pending.firstTokenAt
          ? pending.firstTokenAt - pending.startedAt
          : undefined;
        updates.set(requestId, { text, ttftMs });
        pending.chunks = [];
      }
    }

    if (updates.size > 0) {
      setMessages((prev) =>
        prev.map((m) => {
          const update = updates.get(m.requestId);
          if (!update) return m;
          return {
            ...m,
            content: m.content + update.text,
            ...(update.ttftMs !== undefined && !m.ttftMs ? { ttftMs: update.ttftMs } : {}),
          };
        }),
      );
    }

    rafIdRef.current = requestAnimationFrame(flush);
  }, []);

  useEffect(() => {
    const ws = new WebSocket(WS_URL);
    socketRef.current = ws;

    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);

    ws.onmessage = ({ data }) => {
      let msg: ServerEvent;
      try {
        msg = JSON.parse(data as string);
      } catch {
        return;
      }

      if (msg.type === 'ai:start') {
        const startedAt = requestStartTimesRef.current.get(msg.requestId) ?? performance.now();
        accumulatorRef.current.set(msg.requestId, {
          chunks: [],
          startedAt,
        });

        // Restart the flush loop if it's not currently running
        if (rafIdRef.current === null) {
          rafIdRef.current = requestAnimationFrame(flush);
        }

        setMessages((prev) => [
          ...prev,
          { requestId: msg.requestId, content: '', status: 'streaming' },
        ]);
      }

      if (msg.type === 'ai:token') {
        const pending = accumulatorRef.current.get(msg.requestId);
        if (pending) {
          if (!pending.firstTokenAt) pending.firstTokenAt = performance.now();
          pending.chunks.push(msg.chunk);
        }
      }

      if (msg.type === 'ai:done') {
        const finishedAt = performance.now();
        const startedAt = requestStartTimesRef.current.get(msg.requestId);
        const ttfrMs = startedAt ? finishedAt - startedAt : undefined;

        // Flush any remaining tokens before marking done
        const pending = accumulatorRef.current.get(msg.requestId);
        if (pending && pending.chunks.length > 0) {
          const remaining = pending.chunks.join('');
          const ttftMs = pending.firstTokenAt
            ? pending.firstTokenAt - pending.startedAt
            : undefined;
          setMessages((prev) =>
            prev.map((m) =>
              m.requestId === msg.requestId
                ? {
                    ...m,
                    content: m.content + remaining,
                    status: 'done',
                    ttfrMs,
                    ...(ttftMs !== undefined && !m.ttftMs ? { ttftMs } : {}),
                  }
                : m,
            ),
          );
        } else {
          setMessages((prev) =>
            prev.map((m) =>
              m.requestId === msg.requestId ? { ...m, status: 'done', ttfrMs } : m,
            ),
          );
        }
        accumulatorRef.current.delete(msg.requestId);
        requestStartTimesRef.current.delete(msg.requestId);
      }

      if (msg.type === 'ai:error') {
        const finishedAt = performance.now();
        const startedAt = requestStartTimesRef.current.get(msg.requestId);
        const ttfrMs = startedAt ? finishedAt - startedAt : undefined;

        setMessages((prev) =>
          prev.map((m) =>
            m.requestId === msg.requestId
              ? { ...m, status: 'error', error: msg.message, ttfrMs }
              : m,
          ),
        );
        accumulatorRef.current.delete(msg.requestId);
        requestStartTimesRef.current.delete(msg.requestId);
      }
    };

    // Flush loop now starts on demand in 'ai:start'

    return () => {
      ws.close();
      if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
    };
  }, [flush]);

  const send = useCallback((prompt: string) => {
    const requestId = crypto.randomUUID();
    requestStartTimesRef.current.set(requestId, performance.now());
    const event: ClientEvent = { type: 'ai:generate', requestId, prompt };
    socketRef.current?.send(JSON.stringify(event));
    return requestId;
  }, []);

  const cancel = useCallback((requestId: string) => {
    const event: ClientEvent = { type: 'ai:cancel', requestId };
    socketRef.current?.send(JSON.stringify(event));
    setCancellations((c) => c + 1);
  }, []);

  return { messages, connected, cancellations, send, cancel };
}
