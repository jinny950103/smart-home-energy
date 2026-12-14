import { ListOrdered, Activity } from 'lucide-react';
import { DeviceIcon, LogIcon, minNeed } from '../ui.jsx';

export function QueuePanel({ state, onSelect }) {
  const byId = Object.fromEntries(state.devices.map((d) => [d.id, d]));
  return (
    <section className={`card queue-panel ${state.queue.length ? 'has-items' : 'is-empty'}`}>
      <header className="card-head">
        <span className="card-title"><ListOrdered size={16} /> Waiting queue</span>
        <span className={`pill ${state.queue.length ? 'pill-warn' : ''}`}>{state.queue.length}</span>
      </header>
      {state.queue.length === 0 ? (
        <p className="muted small empty">No device is waiting for power.</p>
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
                    needs {need} W{d.ecoPower ? ' (eco)' : ''} · P{d.priority} · {short > 0 ? `${short} W short` : 'fits now'}
                  </span>
                  <div className="bar thin">
                    <div className="bar-fill amber" style={{ width: `${Math.min(100, (Math.max(0, state.available) / need) * 100)}%` }} />
                  </div>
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
  return (
    <section className="card plain activity">
      <header className="card-head">
        <span className="card-title"><Activity size={16} /> {title}</span>
      </header>
      <ul className="feed">
        {log.slice(0, limit).map((l) => <FeedItem key={l.id} entry={l} />)}
      </ul>
    </section>
  );
}
