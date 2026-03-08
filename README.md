# AI WebSocket Streaming

> **"A loading spinner is not a UX strategy."**

Production-grade AI streaming over WebSockets with React, Node.js, and TypeScript. This project is a functional reference implementation of the article's key ideas — from typed wire protocols to request-scoped lifecycle management.

## What It Demonstrates

| Article Concept | Implementation |
|---|---|
| Typed wire protocol | `shared/protocol.ts` — discriminated union events with type guards |
| LLMs as unreliable upstreams | `server/src/stream-manager.ts` — hard timeouts, abort propagation |
| Real cancellation | `AbortController` flows from "Stop" button to the LLM provider |
| Orphan stream cleanup | `ws.on('close')` aborts all active generations |
| Re-render storm fix | `useStreamingChat` accumulates tokens in a ref, flushes via `requestAnimationFrame` |
| Request-scoped state | Every message is tracked by `requestId`, enabling safe concurrency |
| TTFT & **TTFR** metrics | `MetricsBar` displays Time to First Token **and Time to Full Response** |
| **Provider Warm-up** | Client pre-instantiation in `llm-provider.ts` to eliminate cold-start lag |
| **Perceived Latency** | Metrics start from client-side `send()`, not server acknowledgement |

## Architecture

```
┌───────────────┐  WebSocket   ┌──────────────────┐       ┌─────────────┐
│  React Client │◄────────────►│  Node.js Server  │──────►│ LLM Provider│
│               │  typed       │  (StreamManager)  │       │ (Mock/Real) │
│ useStreaming   │  protocol    │                  │       └─────────────┘
│   Chat hook   │              │  AbortController │
│ MetricsBar    │              │  Timeout guard   │
└───────────────┘              └──────────────────┘
```

## Prerequisites

- **Node.js** ≥ 18
- **npm** ≥ 9

## Getting Started

```bash
# 1. Install all dependencies (both client and server)
npm install

# 2. Start the WebSocket server (port 8080)
npm run dev:server

# 3. In a second terminal — start the React dev server (port 5173)
npm run dev:client
```

Open [http://localhost:5173](http://localhost:5173), type a prompt, and watch tokens stream in real-time.

> **Tip:** The demo uses a mock LLM provider by default. To use a real OpenAI model, set `OPENAI_API_KEY` in your environment before starting the server.

## Running Tests

```bash
# Run all tests (server + client)
npm test

# Run only server tests
npm run test:server

# Run only client tests
npm run test:client
```

## Project Structure

```
ai-websocket-streaming/
├── shared/
│   └── protocol.ts          # Wire protocol types, guards, serializers
├── server/
│   └── src/
│       ├── index.ts          # WebSocket server entry point
│       ├── stream-manager.ts # Lifecycle orchestration (abort, timeout, cleanup)
│       ├── llm-provider.ts   # LLM abstraction (Mock + OpenAI implementations)
│       └── __tests__/
│           ├── stream-manager.test.ts
│           └── protocol.test.ts
├── client/
│   └── src/
│       ├── hooks/
│       │   └── useStreamingChat.ts  # WebSocket hook with rAF flush
│       ├── components/
│       │   ├── AIChat.tsx           # Main chat UI
│       │   └── MetricsBar.tsx       # TTFT + cancellation metrics
│       ├── App.tsx
│       ├── index.css                # Premium dark-mode design
│       └── __tests__/
│           └── useStreamingChat.test.ts
├── package.json              # npm workspaces root
└── README.md
```

## Key Design Decisions

1. **Dependency Inversion** — `StreamManager` depends on the `LLMProvider` interface, not on OpenAI directly. Swap providers without touching orchestration logic.
2. **Transport-agnostic orchestration** — `StreamManager` communicates via a `send` callback. It knows nothing about WebSocket internals.
3. **Token batching** — The React hook accumulates incoming tokens in a `useRef` and flushes them to state on `requestAnimationFrame` boundaries. This prevents re-render storms at 30+ tokens/second.
4. **Perceived Latency Measurement** — Metrics are calculated from the client-side `send()` action, providing a true reflection of the user's wait time including network flight time.
5. **Provider Warming** — The LLM client is instantiated once at startup, eliminating the ~300ms overhead of per-request initialization.
6. **Single source of truth** — `shared/protocol.ts` defines the wire protocol once, used by both client and server.

## License

MIT
