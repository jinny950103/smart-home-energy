import { CircleCheck, TriangleAlert, Siren, Ban, X } from 'lucide-react';

const ICON = { ok: CircleCheck, warn: TriangleAlert, urgent: Siren, error: Ban };

export default function Toasts({ toasts, onDismiss }) {
  return (
    <div className="toasts">
      {toasts.map((t) => {
        const Icon = ICON[t.kind] ?? CircleCheck;
        return (
          <div key={t.id} className={`toast t-${t.kind}`} role="status">
            <Icon size={18} className="toast-icon" />
            <div className="toast-body">
              <strong>{t.title}</strong>
              {t.text && <span>{t.text}</span>}
            </div>
            <button className="icon-btn" onClick={() => onDismiss(t.id)} aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
