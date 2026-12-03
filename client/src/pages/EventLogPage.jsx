import { useMemo, useState } from 'react';
import { Search, ScrollText } from 'lucide-react';
import { LOG_META, LogIcon } from '../ui.jsx';

export default function EventLogPage({ log }) {
  const [type, setType] = useState('ALL');
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [q, setQ] = useState('');

  const counts = useMemo(() => {
    const c = {};
    for (const l of log) c[l.type] = (c[l.type] ?? 0) + 1;
    return c;
  }, [log]);

  const needle = q.trim().toLowerCase();
  const shown = log.filter(
    (l) =>
      (type === 'ALL' || l.type === type) &&
      (!onlyAlerts || l.level !== 'INFO') &&
      (!needle || `${l.deviceName ?? ''} ${l.decision} ${l.reason}`.toLowerCase().includes(needle)),
  );

  return (
    <section className="card">
      <header className="card-head wrap">
        <span className="card-title"><ScrollText size={16} /> Every state change, decision and reason · newest first</span>
        <label className="search">
          <Search size={14} />
          <input placeholder="Search device or reason…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </header>
      <div className="chips">
        <button className={`chip ${type === 'ALL' ? 'on' : ''}`} onClick={() => setType('ALL')}>All <span>{log.length}</span></button>
        {Object.keys(LOG_META).filter((t) => counts[t]).map((t) => (
          <button key={t} className={`chip ty-${t} ${type === t ? 'on' : ''}`} onClick={() => setType(t)}>
            <LogIcon type={t} size={12} /> {LOG_META[t].label} <span>{counts[t]}</span>
          </button>
        ))}
        <label className="chip toggle">
          <input type="checkbox" checked={onlyAlerts} onChange={(e) => setOnlyAlerts(e.target.checked)} /> Warnings only
        </label>
      </div>
      <div className="table-wrap">
        <table className="log-table">
          <thead>
            <tr><th>Time</th><th>Type</th><th>Device</th><th>Decision</th><th>Reason</th></tr>
          </thead>
          <tbody>
            {shown.map((l) => (
              <tr key={l.id} className={`lv-${l.level}`}>
                <td className="mono muted">{l.time}</td>
                <td><span className={`tag ty-${l.type}`}><LogIcon type={l.type} size={12} /> {l.type}</span></td>
                <td>{l.deviceName ?? <span className="muted">—</span>}</td>
                <td><strong>{l.decision}</strong></td>
                <td className="muted">{l.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="muted empty">No matching events.</p>}
      </div>
    </section>
  );
}
