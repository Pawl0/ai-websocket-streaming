// ─── MetricsBar ─────────────────────────────────────────────────────────────
// Displays TTFT and cancellation metrics from the article.
// "Track TTFT. Track your cancellation rate."
// ─────────────────────────────────────────────────────────────────────────────

import type { MessageState } from '../hooks/useStreamingChat';

interface MetricsBarProps {
  messages: MessageState[];
  cancellations: number;
}

export function MetricsBar({ messages, cancellations }: MetricsBarProps) {
  const completedMessages = messages.filter((m) => m.status === 'done' && m.ttftMs);
  const avgTtft =
    completedMessages.length > 0
      ? completedMessages.reduce((sum, m) => sum + (m.ttftMs ?? 0), 0) / completedMessages.length
      : null;

  const completedWithTtfr = messages.filter((m) => m.ttfrMs);
  const avgTtfr =
    completedWithTtfr.length > 0
      ? completedWithTtfr.reduce((sum, m) => sum + (m.ttfrMs ?? 0), 0) / completedWithTtfr.length
      : null;

  const totalGenerations = messages.length;
  const cancelRate =
    totalGenerations > 0 ? Math.round((cancellations / totalGenerations) * 100) : 0;

  return (
    <div className="metrics-bar">
      <div className="metric">
        <span className="metric-label">Avg TTFT</span>
        <span className="metric-value">
          {avgTtft !== null ? `${Math.round(avgTtft)}ms` : '—'}
        </span>
      </div>
      <div className="metric">
        <span className="metric-label">Avg TTFR</span>
        <span className="metric-value">
          {avgTtfr !== null ? `${Math.round(avgTtfr)}ms` : '—'}
        </span>
      </div>
      <div className="metric">
        <span className="metric-label">Generations</span>
        <span className="metric-value">{totalGenerations}</span>
      </div>
      <div className="metric">
        <span className="metric-label">Cancel Rate</span>
        <span className="metric-value">{cancelRate}%</span>
      </div>
      <div className="metric">
        <span className="metric-label">Status</span>
        <span className={`metric-value status-dot ${messages.some((m) => m.status === 'streaming') ? 'streaming' : 'idle'}`}>
          {messages.some((m) => m.status === 'streaming') ? '● Streaming' : '○ Idle'}
        </span>
      </div>
    </div>
  );
}
