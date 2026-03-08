// ─── AIChat ─────────────────────────────────────────────────────────────────
// Main chat component. Demonstrates:
//   - Request-scoped message rendering (each message tied to a requestId)
//   - Blinking cursor (▍) signaling life during streaming gaps
//   - Per-message "Stop" button for real cancellation
//   - Error display with context
//   - TTFT badge per completed message
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useRef, useEffect } from 'react';
import { useStreamingChat } from '../hooks/useStreamingChat';
import { MetricsBar } from './MetricsBar';

export function AIChat() {
  const { messages, connected, cancellations, send, cancel } = useStreamingChat();
  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new content
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || !connected) return;
    send(trimmed);
    setInput('');
  };

  return (
    <div className="chat-container">
      <header className="chat-header">
        <div className="header-content">
          <h1>AI Stream</h1>
          <p className="subtitle">Production-grade WebSocket streaming</p>
        </div>
        <div className={`connection-badge ${connected ? 'connected' : 'disconnected'}`}>
          <span className="dot" />
          {connected ? 'Connected' : 'Disconnected'}
        </div>
      </header>

      <MetricsBar messages={messages} cancellations={cancellations} />

      <div className="messages-area">
        {messages.length === 0 && (
          <div className="empty-state">
            <div className="empty-icon">⚡</div>
            <h2>Ready to stream</h2>
            <p>
              Type a prompt below. Tokens arrive in real-time via WebSocket.
              <br />
              Try cancelling mid-stream to see lifecycle management in action.
            </p>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.requestId} className={`message message-${m.status}`}>
            <div className="message-content">
              <p className="message-text">
                {m.content}
                {m.status === 'streaming' && <span className="cursor">▍</span>}
              </p>

              {m.status === 'error' && (
                <div className="error-banner">
                  <span className="error-icon">⚠</span>
                  {m.error}
                </div>
              )}
            </div>

            <div className="message-footer">
              {m.status === 'streaming' && (
                <button
                  className="stop-button"
                  onClick={() => cancel(m.requestId)}
                  aria-label="Stop generation"
                >
                  ■ Stop
                </button>
              )}

              {m.status === 'done' && m.ttftMs !== undefined && (
                <span className="ttft-badge">TTFT: {Math.round(m.ttftMs)}ms</span>
              )}

              {m.ttfrMs !== undefined && (
                <span className="ttfr-badge">TTFR: {Math.round(m.ttfrMs)}ms</span>
              )}

              <span className={`status-badge status-${m.status}`}>
                {m.status === 'streaming' && '● Streaming'}
                {m.status === 'done' && '✓ Complete'}
                {m.status === 'error' && '✕ Error'}
              </span>
            </div>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      <form className="input-area" onSubmit={handleSubmit}>
        <input
          id="prompt-input"
          type="text"
          placeholder={connected ? 'Type a prompt…' : 'Connecting…'}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={!connected}
          autoComplete="off"
        />
        <button
          id="send-button"
          type="submit"
          disabled={!connected || !input.trim()}
        >
          Send
        </button>
      </form>
    </div>
  );
}
