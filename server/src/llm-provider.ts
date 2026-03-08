// ─── LLM Provider ───────────────────────────────────────────────────────────
// Dependency Inversion: the StreamManager depends on this abstraction,
// not on any concrete SDK. Swap implementations without touching orchestration.
// ─────────────────────────────────────────────────────────────────────────────

/** A single chunk yielded by the LLM provider. */
export interface LLMChunk {
  content: string | null;
}

/** Async iterable stream of LLM chunks. */
export type LLMStream = AsyncIterable<LLMChunk>;

/** Abstraction over any LLM backend. */
export interface LLMProvider {
  createStream(prompt: string, signal: AbortSignal): Promise<LLMStream>;
}

// ─── Mock Provider ──────────────────────────────────────────────────────────
// Used for demos, dev, and testing. Emits realistic token-by-token output
// with configurable delay and content.
// ─────────────────────────────────────────────────────────────────────────────

export interface MockLLMOptions {
  tokens?: string[];
  delayMs?: number;
}

const DEFAULT_TOKENS = [
  'Hello', '!', ' I', "'m", ' an', ' AI', ' assistant', '.',
  ' How', ' can', ' I', ' help', ' you', ' today', '?',
];

const DEFAULT_DELAY_MS = 80;

export class MockLLMProvider implements LLMProvider {
  private readonly tokens: string[];
  private readonly delayMs: number;

  constructor(options: MockLLMOptions = {}) {
    this.tokens = options.tokens ?? DEFAULT_TOKENS;
    this.delayMs = options.delayMs ?? DEFAULT_DELAY_MS;
  }

  async createStream(_prompt: string, signal: AbortSignal): Promise<LLMStream> {
    const tokens = this.tokens;
    const delayMs = this.delayMs;

    async function* generate(): LLMStream {
      for (const token of tokens) {
        if (signal.aborted) return;
        await delay(delayMs, signal);
        if (signal.aborted) return;
        yield { content: token };
      }
    }

    return generate();
  }
}

// ─── OpenAI Provider ────────────────────────────────────────────────────────
// Real implementation using the OpenAI SDK. Only used when OPENAI_API_KEY
// is present in the environment.
// ─────────────────────────────────────────────────────────────────────────────

import OpenAI from 'openai';

export class OpenAIProvider implements LLMProvider {
  private readonly client: OpenAI;

  constructor(private readonly apiKey: string, private readonly model = 'gpt-4o') {
    this.client = new OpenAI({ apiKey: this.apiKey });
  }

  async createStream(prompt: string, signal: AbortSignal): Promise<LLMStream> {
    const stream = await this.client.chat.completions.create(
      {
        model: this.model,
        messages: [{ role: 'user', content: prompt }],
        stream: true,
      },
      { signal },
    );

    async function* adapt(): LLMStream {
      for await (const chunk of stream) {
        yield { content: chunk.choices[0]?.delta?.content ?? null };
      }
    }

    return adapt();
  }
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function delay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.onabort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
  });
}
