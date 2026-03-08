// ─── useStreamingChat Unit Tests ────────────────────────────────────────────
// Tests the hook against a mock WebSocket to verify protocol handling.
// ─────────────────────────────────────────────────────────────────────────────

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useStreamingChat } from '../hooks/useStreamingChat';

// ─── Mock WebSocket ─────────────────────────────────────────────────────────

type MockWSInstance = {
  onopen: (() => void) | null;
  onclose: (() => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
  send: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  readyState: number;
};

let mockWsInstance: MockWSInstance;

class MockWebSocket {
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  send = vi.fn();
  close = vi.fn();
  readyState = 1;

  constructor() {
    mockWsInstance = this;
    // Simulate connection opening asynchronously
    setTimeout(() => this.onopen?.(), 0);
  }
}

// ─── Setup / Teardown ───────────────────────────────────────────────────────

const originalWebSocket = globalThis.WebSocket;
const originalRAF = globalThis.requestAnimationFrame;
const originalCAF = globalThis.cancelAnimationFrame;

beforeEach(() => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  globalThis.WebSocket = MockWebSocket as any;
  globalThis.requestAnimationFrame = (cb: FrameRequestCallback) => {
    return setTimeout(() => cb(performance.now()), 0) as unknown as number;
  };
  globalThis.cancelAnimationFrame = (id: number) => {
    clearTimeout(id);
  };
});

afterEach(() => {
  globalThis.WebSocket = originalWebSocket;
  globalThis.requestAnimationFrame = originalRAF;
  globalThis.cancelAnimationFrame = originalCAF;
});

// ─── Helpers ────────────────────────────────────────────────────────────────

function simulateServerEvent(data: object) {
  mockWsInstance.onmessage?.({ data: JSON.stringify(data) });
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('useStreamingChat', () => {
  it('starts disconnected then connects', async () => {
    const { result } = renderHook(() => useStreamingChat());

    // Initially not connected (onopen hasn't fired yet)
    expect(result.current.connected).toBe(false);

    // Simulate connection
    await act(async () => {
      mockWsInstance.onopen?.();
    });

    expect(result.current.connected).toBe(true);
  });

  it('sends ai:generate event with a requestId on send()', async () => {
    const { result } = renderHook(() => useStreamingChat());
    await act(async () => { mockWsInstance.onopen?.(); });

    act(() => { result.current.send('Hello'); });

    expect(mockWsInstance.send).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(mockWsInstance.send.mock.calls[0][0]);
    expect(sent.type).toBe('ai:generate');
    expect(sent.prompt).toBe('Hello');
    expect(sent.requestId).toBeDefined();
  });

  it('processes ai:start → ai:token → ai:done correctly', async () => {
    const { result } = renderHook(() => useStreamingChat());
    await act(async () => { mockWsInstance.onopen?.(); });

    const requestId = 'test-req-1';

    // ai:start — creates a new message
    act(() => simulateServerEvent({ type: 'ai:start', requestId }));
    expect(result.current.messages).toHaveLength(1);
    expect(result.current.messages[0].status).toBe('streaming');
    expect(result.current.messages[0].content).toBe('');

    // ai:token — appends content (via rAF flush)
    act(() => simulateServerEvent({ type: 'ai:token', requestId, chunk: 'Hi' }));

    // ai:done — marks complete and flushes remaining tokens
    act(() => simulateServerEvent({ type: 'ai:done', requestId }));
    expect(result.current.messages[0].status).toBe('done');
    expect(result.current.messages[0].content).toContain('Hi');
  });

  it('handles ai:error events', async () => {
    const { result } = renderHook(() => useStreamingChat());
    await act(async () => { mockWsInstance.onopen?.(); });

    const requestId = 'test-req-2';

    act(() => simulateServerEvent({ type: 'ai:start', requestId }));
    act(() => simulateServerEvent({ type: 'ai:error', requestId, message: 'Stream timed out.' }));

    expect(result.current.messages[0].status).toBe('error');
    expect(result.current.messages[0].error).toBe('Stream timed out.');
  });

  it('sends ai:cancel event on cancel()', async () => {
    const { result } = renderHook(() => useStreamingChat());
    await act(async () => { mockWsInstance.onopen?.(); });

    act(() => { result.current.cancel('req-to-cancel'); });

    expect(mockWsInstance.send).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(mockWsInstance.send.mock.calls[0][0]);
    expect(sent.type).toBe('ai:cancel');
    expect(sent.requestId).toBe('req-to-cancel');
  });

  it('tracks cancellation count', async () => {
    const { result } = renderHook(() => useStreamingChat());
    await act(async () => { mockWsInstance.onopen?.(); });

    expect(result.current.cancellations).toBe(0);
    act(() => { result.current.cancel('r1'); });
    act(() => { result.current.cancel('r2'); });
    expect(result.current.cancellations).toBe(2);
  });

  it('handles multiple concurrent messages independently', async () => {
    const { result } = renderHook(() => useStreamingChat());
    await act(async () => { mockWsInstance.onopen?.(); });

    act(() => {
      simulateServerEvent({ type: 'ai:start', requestId: 'a' });
      simulateServerEvent({ type: 'ai:start', requestId: 'b' });
    });

    expect(result.current.messages).toHaveLength(2);

    act(() => simulateServerEvent({ type: 'ai:done', requestId: 'a' }));
    expect(result.current.messages[0].status).toBe('done');
    expect(result.current.messages[1].status).toBe('streaming');
  });
});
