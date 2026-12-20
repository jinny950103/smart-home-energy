import { useMemo, useState } from 'react';
import { Search, ScrollText, Download } from 'lucide-react';
import { LOG_META, LogIcon } from '../ui.jsx';
import { useLanguage } from '../i18n.jsx';

export default function EventLogPage({ log }) {
  const { t } = useLanguage();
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
        <span className="card-title"><ScrollText size={16} /> {t('Events')} <span className="count">{shown.length}</span><span className="muted small title-note">{t('newest first')}</span></span>
        <label className="search">
          <Search size={14} />
          <input placeholder={t('Search device or reason…')} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button className="btn ghost sm" onClick={exportCsv} disabled={!shown.length} title={t('Download the events shown below as CSV')}>
          <Download size={14} /> {t('Export CSV')}
        </button>
      </header>
      <div className="chips">
        <button className={`chip ${type === 'ALL' ? 'on' : ''}`} onClick={() => setType('ALL')}>{t('All')} <span>{log.length}</span></button>
        {Object.keys(LOG_META).filter((typeKey) => counts[typeKey]).map((typeKey) => (
          <button key={typeKey} className={`chip ty-${typeKey} ${type === typeKey ? 'on' : ''}`} onClick={() => setType(typeKey)}>
            <LogIcon type={typeKey} size={12} /> {t(LOG_META[typeKey].label)} <span>{counts[typeKey]}</span>
          </button>
        ))}
        <label className="chip toggle">
          <input type="checkbox" checked={onlyAlerts} onChange={(e) => setOnlyAlerts(e.target.checked)} /> {t('Warnings only')}
        </label>
      </div>
      <div className="table-wrap">
        <table className="log-table stack-table">
          <thead>
            <tr><th>{t('Time')}</th><th>{t('Type')}</th><th>{t('Device')}</th><th>{t('Decision')}</th><th>{t('Reason')}</th></tr>
          </thead>
          <tbody>
            {shown.map((l) => (
              <tr key={l.id} className={`lv-${l.level}`}>
                <td className="mono muted" data-label={t('Time')}>{l.time}</td>
                <td data-label={t('Type')}><span className={`tag ty-${l.type}`}><LogIcon type={l.type} size={12} /> {t(l.type)}</span></td>
                <td data-label={t('Device')}>{l.deviceName ? t(l.deviceName) : <span className="muted">—</span>}</td>
                <td className="cell-primary"><strong>{l.decision}</strong></td>
                <td className="muted cell-wide">{l.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="muted empty">{t('No matching events.')}</p>}
      </div>
    </section>
  );
}
