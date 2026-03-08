// ─── Protocol Unit Tests ────────────────────────────────────────────────────
import { describe, it, expect } from 'vitest';
import {
  isServerEvent,
  isClientEvent,
  serializeEvent,
  parseEvent,
} from '@streaming/shared';
import type { ServerEvent, ClientEvent } from '@streaming/shared';

describe('Protocol', () => {
  describe('isServerEvent', () => {
    it('accepts valid server events', () => {
      expect(isServerEvent({ type: 'ai:start', requestId: '1' })).toBe(true);
      expect(isServerEvent({ type: 'ai:token', requestId: '1', chunk: 'x' })).toBe(true);
      expect(isServerEvent({ type: 'ai:done', requestId: '1' })).toBe(true);
      expect(isServerEvent({ type: 'ai:error', requestId: '1', message: 'err' })).toBe(true);
    });

    it('rejects invalid data', () => {
      expect(isServerEvent(null)).toBe(false);
      expect(isServerEvent({})).toBe(false);
      expect(isServerEvent({ type: 'unknown', requestId: '1' })).toBe(false);
      expect(isServerEvent({ type: 'ai:start' })).toBe(false);
    });
  });

  describe('isClientEvent', () => {
    it('accepts valid client events', () => {
      expect(isClientEvent({ type: 'ai:generate', requestId: '1', prompt: 'hi' })).toBe(true);
      expect(isClientEvent({ type: 'ai:cancel', requestId: '1' })).toBe(true);
    });

    it('rejects invalid data', () => {
      expect(isClientEvent(null)).toBe(false);
      expect(isClientEvent({ type: 'ai:start', requestId: '1' })).toBe(false);
    });
  });

  describe('serializeEvent / parseEvent', () => {
    it('round-trips a server event', () => {
      const event: ServerEvent = { type: 'ai:token', requestId: '42', chunk: 'hello' };
      const serialized = serializeEvent(event);
      const parsed = parseEvent(serialized, isServerEvent);
      expect(parsed).toEqual(event);
    });

    it('round-trips a client event', () => {
      const event: ClientEvent = { type: 'ai:generate', requestId: '42', prompt: 'test' };
      const serialized = serializeEvent(event);
      const parsed = parseEvent(serialized, isClientEvent);
      expect(parsed).toEqual(event);
    });

    it('returns null for invalid JSON', () => {
      expect(parseEvent('not json', isServerEvent)).toBeNull();
    });

    it('returns null when guard fails', () => {
      const serialized = JSON.stringify({ type: 'bad', requestId: '1' });
      expect(parseEvent(serialized, isServerEvent)).toBeNull();
    });
  });
});
