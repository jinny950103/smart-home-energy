import { useMemo, useState } from 'react';
import { Search, ScrollText, Download } from 'lucide-react';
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

  const exportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['id', 'time', 'type', 'level', 'device', 'decision', 'reason']].concat(
      [...shown].reverse().map((l) => [l.id, l.time, l.type, l.level, l.deviceName ?? '', l.decision, l.reason]),
    );
    const BOM = String.fromCharCode(0xfeff); // lets Excel open the UTF-8 file correctly
    const csv = rows.map((r) => r.map(esc).join(",")).join(String.fromCharCode(13, 10));
    const blob = new Blob([BOM + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'event-log.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className="card">
      <header className="card-head wrap">
        <span className="card-title"><ScrollText size={16} /> Events <span className="count">{shown.length}</span><span className="muted small title-note">newest first</span></span>
        <label className="search">
          <Search size={14} />
          <input placeholder="Search device or reason…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button className="btn ghost sm" onClick={exportCsv} disabled={!shown.length} title="Download the events shown below as CSV">
          <Download size={14} /> Export CSV
        </button>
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
        <table className="log-table stack-table">
          <thead>
            <tr><th>Time</th><th>Type</th><th>Device</th><th>Decision</th><th>Reason</th></tr>
          </thead>
          <tbody>
            {shown.map((l) => (
              <tr key={l.id} className={`lv-${l.level}`}>
                <td className="mono muted" data-label="Time">{l.time}</td>
                <td data-label="Type"><span className={`tag ty-${l.type}`}><LogIcon type={l.type} size={12} /> {l.type}</span></td>
                <td data-label="Device">{l.deviceName ?? <span className="muted">—</span>}</td>
                <td className="cell-primary"><strong>{l.decision}</strong></td>
                <td className="muted cell-wide">{l.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="muted empty">No matching events.</p>}
      </div>
    </section>
  );
}
