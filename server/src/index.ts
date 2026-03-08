// ─── WebSocket Server Entry Point ───────────────────────────────────────────
// Thin wiring layer: connects ws.WebSocketServer to StreamManager.
// All business logic lives in StreamManager; this file only handles transport.
// ─────────────────────────────────────────────────────────────────────────────
import "dotenv/config";
import { WebSocketServer, WebSocket } from 'ws';
import { parseEvent, serializeEvent, isClientEvent } from '@streaming/shared';
import type { ServerEvent } from '@streaming/shared';
import { StreamManager } from './stream-manager.ts';
import { MockLLMProvider, OpenAIProvider } from './llm-provider.ts';
import type { LLMProvider } from './llm-provider.ts';

const PORT = Number(process.env.PORT ?? 8080);

function createProvider(): LLMProvider {
  const apiKey = process.env.OPENAI_API_KEY;
  if (apiKey) {
    console.log('🔑 Using OpenAI provider');
    return new OpenAIProvider(apiKey);
  }
  console.log('🧪 Using Mock LLM provider (set OPENAI_API_KEY for real usage)');
  return new MockLLMProvider();
}

const provider = createProvider();
const wss = new WebSocketServer({ port: PORT });

console.log(`🚀 WebSocket server listening on ws://localhost:${PORT}`);

wss.on('connection', (ws) => {
  console.log('⚡ Client connected');

  const manager = new StreamManager({ provider });

  const send = (event: ServerEvent): void => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serializeEvent(event));
    }
  };

  ws.on('message', (raw) => {
    const event = parseEvent(raw.toString(), isClientEvent);
    if (!event) return;

    if (event.type === 'ai:generate') {
      manager.handleGenerate(event.requestId, event.prompt, send);
    }

    if (event.type === 'ai:cancel') {
      manager.handleCancel(event.requestId, send);
    }
  });

  ws.on('close', () => {
    console.log('👋 Client disconnected — cleaning up orphaned streams');
    manager.handleDisconnect();
  });
});
