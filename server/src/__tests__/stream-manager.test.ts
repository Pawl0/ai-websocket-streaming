// ─── StreamManager Unit Tests ───────────────────────────────────────────────
import { describe, it, expect, vi } from 'vitest';
import { StreamManager } from '../stream-manager.ts';
import { MockLLMProvider } from '../llm-provider.ts';
import type { ServerEvent } from '@streaming/shared';

function collectEvents(manager: StreamManager, requestId: string, prompt: string): Promise<ServerEvent[]> {
  const events: ServerEvent[] = [];
  const send = (event: ServerEvent) => events.push(event);
  return manager.handleGenerate(requestId, prompt, send).then(() => events);
}

describe('StreamManager', () => {
  it('emits start → tokens → done for a normal generation', async () => {
    const provider = new MockLLMProvider({ tokens: ['Hi', ' there'], delayMs: 5 });
    const manager = new StreamManager({ provider, timeoutMs: 5_000 });

    const events = await collectEvents(manager, 'req-1', 'Hello');

    expect(events[0]).toEqual({ type: 'ai:start', requestId: 'req-1' });
    expect(events[1]).toEqual({ type: 'ai:token', requestId: 'req-1', chunk: 'Hi' });
    expect(events[2]).toEqual({ type: 'ai:token', requestId: 'req-1', chunk: ' there' });
    expect(events[3]).toEqual({ type: 'ai:done', requestId: 'req-1' });
    expect(events).toHaveLength(4);
  });

  it('cleans up active streams after generation completes', async () => {
    const provider = new MockLLMProvider({ tokens: ['x'], delayMs: 5 });
    const manager = new StreamManager({ provider, timeoutMs: 5_000 });

    await collectEvents(manager, 'req-2', 'test');

    expect(manager.activeCount).toBe(0);
  });

  it('handles cancellation and emits an error event', async () => {
    const provider = new MockLLMProvider({ tokens: ['a', 'b', 'c', 'd'], delayMs: 100 });
    const manager = new StreamManager({ provider, timeoutMs: 5_000 });

    const events: ServerEvent[] = [];
    const send = (event: ServerEvent) => events.push(event);

    const generatePromise = manager.handleGenerate('req-3', 'test', send);

    // Cancel after a short delay to allow at least ai:start to fire
    await new Promise((r) => setTimeout(r, 50));
    manager.handleCancel('req-3', send);

    await generatePromise;

    expect(events[0]).toEqual({ type: 'ai:start', requestId: 'req-3' });

    const errorEvent = events.find((e) => e.type === 'ai:error');
    expect(errorEvent).toBeDefined();
    expect(errorEvent).toMatchObject({
      type: 'ai:error',
      requestId: 'req-3',
      message: 'Generation cancelled.',
    });

    // Should NOT have ai:done after cancellation
    const doneEvent = events.find((e) => e.type === 'ai:done');
    expect(doneEvent).toBeUndefined();

    expect(manager.activeCount).toBe(0);
  });

  it('emits timeout error when the provider is too slow', async () => {
    const provider = new MockLLMProvider({ tokens: ['slow'], delayMs: 500 });
    const manager = new StreamManager({ provider, timeoutMs: 100 });

    const events = await collectEvents(manager, 'req-4', 'test');

    expect(events[0]).toEqual({ type: 'ai:start', requestId: 'req-4' });

    const errorEvent = events.find((e) => e.type === 'ai:error');
    expect(errorEvent).toMatchObject({
      type: 'ai:error',
      requestId: 'req-4',
      message: 'Stream timed out.',
    });

    expect(manager.activeCount).toBe(0);
  });

  it('handleDisconnect aborts all in-flight streams', async () => {
    const provider = new MockLLMProvider({ tokens: ['a', 'b', 'c'], delayMs: 200 });
    const manager = new StreamManager({ provider, timeoutMs: 5_000 });

    const events1: ServerEvent[] = [];
    const events2: ServerEvent[] = [];

    const p1 = manager.handleGenerate('req-5', 'test', (e) => events1.push(e));
    const p2 = manager.handleGenerate('req-6', 'test', (e) => events2.push(e));

    // Let streams start
    await new Promise((r) => setTimeout(r, 50));
    expect(manager.activeCount).toBe(2);

    manager.handleDisconnect();

    await Promise.all([p1, p2]);

    expect(manager.activeCount).toBe(0);

    // Neither should have ai:done
    expect(events1.find((e) => e.type === 'ai:done')).toBeUndefined();
    expect(events2.find((e) => e.type === 'ai:done')).toBeUndefined();
  });

  it('handles multiple concurrent generations independently', async () => {
    const provider = new MockLLMProvider({ tokens: ['X'], delayMs: 5 });
    const manager = new StreamManager({ provider, timeoutMs: 5_000 });

    const [events1, events2] = await Promise.all([
      collectEvents(manager, 'req-7', 'first'),
      collectEvents(manager, 'req-8', 'second'),
    ]);

    // Each gets its own lifecycle
    expect(events1.every((e) => 'requestId' in e && e.requestId === 'req-7')).toBe(true);
    expect(events2.every((e) => 'requestId' in e && e.requestId === 'req-8')).toBe(true);

    // Both complete normally
    expect(events1[events1.length - 1]).toMatchObject({ type: 'ai:done' });
    expect(events2[events2.length - 1]).toMatchObject({ type: 'ai:done' });
  });
});
