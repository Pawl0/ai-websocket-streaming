// ─── Stream Manager ─────────────────────────────────────────────────────────
// Core orchestration class. Manages the lifecycle of AI generations:
//   - Tracks active streams via Map<requestId, AbortController>
//   - Handles generate, cancel, and disconnect events
//   - Enforces hard timeouts (you decide when to give up, not the model)
//   - Cleans up orphaned streams on disconnect
//
// Transport-agnostic: communicates through a `send` callback.
// ─────────────────────────────────────────────────────────────────────────────

import type { ServerEvent } from '@streaming/shared';
import type { LLMProvider } from './llm-provider.ts';

export interface StreamManagerOptions {
  provider: LLMProvider;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 30_000;

export class StreamManager {
  private readonly provider: LLMProvider;
  private readonly timeoutMs: number;
  private readonly activeStreams = new Map<string, AbortController>();

  constructor(options: StreamManagerOptions) {
    this.provider = options.provider;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  /** Start a new AI generation for the given request. */
  async handleGenerate(
    requestId: string,
    prompt: string,
    send: (event: ServerEvent) => void,
  ): Promise<void> {
    const controller = new AbortController();
    this.activeStreams.set(requestId, controller);

    // Hard timeout — don't let the upstream decide when you give up
    const timeout = setTimeout(() => {
      controller.abort();
      send({ type: 'ai:error', requestId, message: 'Stream timed out.' });
    }, this.timeoutMs);

    send({ type: 'ai:start', requestId });

    try {
      const stream = await this.provider.createStream(prompt, controller.signal);

      for await (const chunk of stream) {
        if (controller.signal.aborted) break;
        if (chunk.content) {
          send({ type: 'ai:token', requestId, chunk: chunk.content });
        }
      }

      // Only emit done if not aborted (cancelled/timed-out streams
      // already received their error event)
      if (!controller.signal.aborted) {
        send({ type: 'ai:done', requestId });
      }
    } catch (err: unknown) {
      if (!controller.signal.aborted) {
        const message = err instanceof Error ? err.message : 'Upstream streaming failed.';
        send({ type: 'ai:error', requestId, message });
      }
    } finally {
      clearTimeout(timeout);
      this.activeStreams.delete(requestId);
    }
  }

  /** Cancel an in-flight generation. */
  handleCancel(requestId: string, send: (event: ServerEvent) => void): void {
    const controller = this.activeStreams.get(requestId);
    if (controller) {
      controller.abort();
      send({ type: 'ai:error', requestId, message: 'Generation cancelled.' });
    }
  }

  /** Abort all active streams — called when the client disconnects. */
  handleDisconnect(): void {
    for (const controller of this.activeStreams.values()) {
      controller.abort();
    }
    this.activeStreams.clear();
  }

  /** Number of currently active streams (useful for testing/monitoring). */
  get activeCount(): number {
    return this.activeStreams.size;
  }
}
