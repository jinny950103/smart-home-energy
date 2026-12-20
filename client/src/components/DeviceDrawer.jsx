import { X, Wrench, Zap, Power } from 'lucide-react';
import { useEscape } from '../hooks.js';
import { DeviceIcon, StateBadge, LevelBadge, JobRing, minNeed } from '../ui.jsx';
import { FeedItem } from './Feeds.jsx';
import { useLanguage } from '../i18n.jsx';

const POLICY_TEXT = {
  KEEP: 'Keeps running when everyone leaves.',
  TURN_OFF: 'Turned off immediately when everyone leaves.',
  FINISH_THEN_OFF: 'Finishes its current job, then turns off.',
  CONDITIONAL: 'While away, runs by indoor temperature (R3).',
};

export default function DeviceDrawer({ device: d, state, run, onClose }) {
  const { t } = useLanguage();
  useEscape(onClose);
  const history = state.log.filter((l) => l.deviceId === d.id).slice(0, 12);
  const queuePos = state.queue.indexOf(d.id) + 1;
  const room = state.rooms.find((r) => r.id === d.roomId);

  return (
    <div className="drawer-wrap" onMouseDown={onClose}>
      <aside className="drawer" onMouseDown={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <div className={`drawer-icon tile st-${d.state} t-${d.type}`}>
            <div className="tile-icon big">
              <JobRing remaining={d.remaining} total={d.jobTotal} size={64} />
              <DeviceIcon type={d.type} size={28} className="dev-icon" />
            </div>
          </div>
          <div>
            <h2>{t(d.name)}</h2>
            <span className="muted small">{room?.name ?? '—'}</span>
            <div className="inline tight"><StateBadge state={d.state} /><LevelBadge device={d} /></div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t('Close')}><X size={18} /></button>
        </header>

        {d.note && <div className={`reason st-${d.state}`}>{d.note}</div>}

        <dl className="facts">
          <div><dt>{t('Power')}</dt><dd className="mono">{d.power} W{d.ecoPower ? <span className="muted small"> · {t('reduced level')} {d.ecoPower} W (R11)</span> : ''}</dd></div>
          {d.draw > 0 && <div><dt>{t('Drawing now')}</dt><dd className="mono">{d.draw} W{d.level === 'ECO' ? ` (${t('reduced level')})` : ''}</dd></div>}
          <div><dt>{t('Priority')}</dt><dd>{d.priority} <span className="muted small">{t('(1 = highest)')}</span></dd></div>
          <div><dt>{t('Away policy')}</dt><dd>{t(d.awayPolicy)}<div className="muted small">{t(POLICY_TEXT[d.awayPolicy])}</div></dd></div>
          <div><dt>{t('Job length')}</dt><dd>{d.jobMinutes ? `${d.jobMinutes} ${t('min')}` : t('Continuous')}</dd></div>
          {d.remaining != null && <div><dt>{t('Remaining')}</dt><dd className="mono">{d.remaining} {t('min')}</dd></div>}
          {queuePos > 0 && <div><dt>{t('Queue')}</dt><dd>{t('#{position} — waiting for {watts} W more', { position: queuePos, watts: minNeed(d) - state.available })}</dd></div>}
        </dl>

        <div className="drawer-actions">
          <button className="btn primary" disabled={d.state !== 'OFF'} onClick={() => run('POST', `/api/devices/${d.id}/on`)}>
            <Zap size={14} /> {t('Turn on')}
          </button>
          <button className="btn ghost" disabled={d.state === 'OFF' || d.state === 'FAULT'} onClick={() => run('POST', `/api/devices/${d.id}/off`)}>
            <Power size={14} /> {t(d.state === 'WAITING' ? 'Cancel' : 'Turn off')}
          </button>
        </div>
        <div className="drawer-sim">
          <span className="muted small">{t('Simulation')}</span>
          {d.state === 'FAULT' ? (
            <button className="btn ok" onClick={() => run('POST', `/api/sim/devices/${d.id}/repair`, null, `${d.name} repaired`)}>
              <Wrench size={14} /> {t('Repair')}
            </button>
          ) : (
            <button className="btn danger" onClick={() => run('POST', `/api/sim/devices/${d.id}/fault`)}>
              <Wrench size={14} /> {t('Inject fault')}
            </button>
          )}
        </div>

        <h4>{t('History')}</h4>
        <ul className="feed">
          {history.length ? history.map((l) => <FeedItem key={l.id} entry={l} />) : <li className="muted small">{t('No events yet.')}</li>}
        </ul>
      </aside>
    </div>
  );
}
