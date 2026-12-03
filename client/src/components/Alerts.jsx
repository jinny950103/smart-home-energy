import { TriangleAlert, Siren } from 'lucide-react';

export default function Alerts({ warnings, onSelect }) {
  if (!warnings.length) return null;
  return (
    <div className="alerts" aria-live="polite">
      {warnings.map((w) => (
        <div
          key={w.message}
          className={`alert ${w.level === 'URGENT' ? 'urgent' : 'warn'} ${w.deviceId ? 'clickable' : ''}`}
          onClick={() => w.deviceId && onSelect(w.deviceId)}
        >
          {w.level === 'URGENT' ? <Siren size={18} /> : <TriangleAlert size={18} />}
          <span>{w.message}</span>
        </div>
      ))}
    </div>
  );
}
