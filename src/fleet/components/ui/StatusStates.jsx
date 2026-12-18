// Shared loading / empty states (demo polish A, items 1, 10, 13).
//   <SkeletonBlock width height />   a pulsing placeholder while the first sync has not landed
//   <EmptyState icon title hint action compact />   a list or table with nothing to show, with a one-line hint
//   <ChartEmpty height label />   a chart whose series is empty (instead of a blank box or a flat line)
// Styles are inline and scoped (the keyframes are injected once), so nothing here touches global CSS.
import { Inbox, BarChart3 } from 'lucide-react';

const KEYFRAMES_ID = 'ssc-status-states-keyframes';
function ensureKeyframes() {
  if (typeof document === 'undefined' || document.getElementById(KEYFRAMES_ID)) return;
  const el = document.createElement('style');
  el.id = KEYFRAMES_ID;
  el.textContent = '@keyframes ssc-skeleton-pulse { 0%, 100% { opacity: 0.55 } 50% { opacity: 1 } }';
  document.head.appendChild(el);
}

export function SkeletonBlock({ width = '100%', height = 16, radius = 6, style }) {
  ensureKeyframes();
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block',
        width,
        height,
        borderRadius: radius,
        background: 'var(--border-light, rgba(127,127,127,0.18))',
        animation: 'ssc-skeleton-pulse 1.4s ease-in-out infinite',
        verticalAlign: 'middle',
        ...style,
      }}
    />
  );
}

// "Loading…" text for screen readers next to skeletons
export function LoadingNote({ label = 'Loading data…' }) {
  return <span role="status" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{label}</span>;
}

export function EmptyState({ icon: Icon = Inbox, title, hint, action, compact = false, style }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: compact ? 4 : 8,
        padding: compact ? '18px 12px' : '36px 16px',
        color: 'var(--text-secondary)',
        width: '100%',
        boxSizing: 'border-box',
        ...style,
      }}
    >
      <Icon size={compact ? 22 : 30} style={{ color: 'var(--text-muted)', opacity: 0.8 }} aria-hidden="true" />
      {title && <div style={{ fontSize: compact ? 13 : 14, fontWeight: 600, color: 'var(--text-primary)' }}>{title}</div>}
      {hint && <div style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 460, lineHeight: 1.5 }}>{hint}</div>}
      {action && <div style={{ marginTop: 6 }}>{action}</div>}
    </div>
  );
}

// a <tr> wrapper for tables: one cell spanning every column
export function EmptyTableRow({ colSpan, ...props }) {
  return (
    <tr>
      <td colSpan={colSpan} style={{ padding: 0, border: 'none' }}>
        <EmptyState compact {...props} />
      </td>
    </tr>
  );
}

export function ChartEmpty({ height = 260, label = 'No data for this period yet.', hint }) {
  return (
    <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <EmptyState icon={BarChart3} title={label} hint={hint} compact />
    </div>
  );
}
