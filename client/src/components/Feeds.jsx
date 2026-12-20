import { useEffect, useRef, useState } from 'react';
import { ListOrdered, Activity, Check } from 'lucide-react';
import { DeviceIcon, LogIcon, minNeed } from '../ui.jsx';
import { useLanguage } from '../i18n.jsx';

const LEAVE_MS = 1400;
const LEFT_AS = {
  RUNNING: ['Started', 'ok'],
  FINISHING: ['Started', 'ok'],
  OFF: ['Removed', 'off'],
  FAULT: ['Fault', 'danger'],
};

// Keeps devices that just left the queue on screen for a moment, so you can see where they went.
function useLeaving(queue) {
  const [leaving, setLeaving] = useState([]); // [{ id, at }]
  const prev = useRef(queue);
  useEffect(() => {
    const gone = prev.current.filter((id) => !queue.includes(id));
    prev.current = queue;
    if (!gone.length) return;
    const at = Date.now();
    setLeaving((l) => [...l.filter((x) => !gone.includes(x.id) && !queue.includes(x.id)), ...gone.map((id) => ({ id, at }))]);
  }, [queue]);
  useEffect(() => {
    if (!leaving.length) return;
    const t = setTimeout(() => setLeaving((l) => l.filter((x) => Date.now() - x.at < LEAVE_MS)), LEAVE_MS + 30);
    return () => clearTimeout(t);
  }, [leaving]);
  return leaving.filter((x) => !queue.includes(x.id)).map((x) => x.id);
}

export function QueuePanel({ state, onSelect }) {
  const { t } = useLanguage();
  const byId = Object.fromEntries(state.devices.map((d) => [d.id, d]));
  const leaving = useLeaving(state.queue).filter((id) => byId[id]);
  const busy = state.queue.length > 0 || leaving.length > 0;
  return (
    <section className={`card queue-panel ${busy ? 'has-items' : 'is-empty'}`}>
      <header className="card-head">
        <span className="card-title"><ListOrdered size={16} /> {t('Waiting queue')}</span>
        <span key={state.queue.length} className={`pill count-pop ${state.queue.length ? 'pill-warn' : ''}`}>{state.queue.length}</span>
      </header>
      {!busy ? (
        <p className="muted small empty queue-empty">{t('No device is waiting for power.')}</p>
      ) : (
        <ol className="queue">
          {state.queue.map((id, i) => {
            const d = byId[id];
            const need = minNeed(d);
            const short = need - state.available;
            return (
              <li key={id} onClick={() => onSelect(id)}>
                <span className="queue-num">{i + 1}</span>
                <span className="queue-icon"><DeviceIcon type={d.type} size={16} /></span>
                <div className="queue-info">
                  <strong>{d.name}</strong>
                  <span className="muted small">
                    {t('needs {need} W', { need })}{d.ecoPower ? ` (${t('eco')})` : ''} · P{d.priority} · {short > 0 ? `${short} W ${t('short')}` : t('fits now')}
                  </span>
                  <div className="bar thin">
                    <div className="bar-fill amber" style={{ width: `${Math.min(100, (Math.max(0, state.available) / need) * 100)}%` }} />
                  </div>
                </div>
              </li>
            );
          })}
          {leaving.map((id) => {
            const d = byId[id];
            const [label, tone] = LEFT_AS[d.state] ?? ['Left the queue', 'off'];
            return (
              <li key={`left-${id}`} className={`leaving tone-${tone}`} aria-hidden="true">
                <span className="queue-num"><Check size={13} strokeWidth={3} /></span>
                <span className="queue-icon"><DeviceIcon type={d.type} size={16} /></span>
                <div className="queue-info">
                  <strong>{d.name}</strong>
                  <span className="small leave-label">{label}{d.state === 'RUNNING' ? ` · ${d.draw} W` : ''}</span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export function FeedItem({ entry: l }) {
  return (
    <li className={`feed-item lv-${l.level} ty-${l.type}`}>
      <span className="feed-icon"><LogIcon type={l.type} size={14} /></span>
      <div className="feed-body">
        <div className="feed-title">
          {l.deviceName && <b>{l.deviceName}</b>} {l.decision}
        </div>
        {l.reason && <div className="feed-reason">{l.reason}</div>}
      </div>
      <span className="feed-time mono">{l.time}</span>
    </li>
  );
}

export function ActivityFeed({ log, limit = 14, title = 'Live activity' }) {
  const { t } = useLanguage();
  return (
    <section className="card plain activity">
      <header className="card-head">
        <span className="card-title"><Activity size={16} /> {t(title)}</span>
      </header>
      <ul className="feed">
        {log.slice(0, limit).map((l) => <FeedItem key={l.id} entry={l} />)}
      </ul>
    </section>
  );
}
