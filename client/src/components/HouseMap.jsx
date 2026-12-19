import { House } from 'lucide-react';
import { DeviceIcon, RoomIcon, StateBadge, LevelBadge, Switch, JobRing, AutoTag, isOn, shownWatts } from '../ui.jsx';
import { useFlash } from '../autoFlash.js';
import { useLanguage } from '../i18n.jsx';

export function DeviceTile({ device: d, queuePos, run, onSelect }) {
  const { t } = useLanguage();
  const checked = d.state === 'RUNNING' || d.state === 'FINISHING' || d.state === 'WAITING';
  const toggle = (next) => run('POST', `/api/devices/${d.id}/${next ? 'on' : 'off'}`);
  const flash = useFlash(d.id);
  return (
    <div
      key={flash?.seq ?? 0}
      className={`tile st-${d.state} t-${d.type} ${flash ? `flash flash-${flash.tone}` : ''}`}
      onClick={() => onSelect(d.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onSelect(d.id)}
      title={t('Click for details')}
    >
      <div className="tile-icon">
        <JobRing remaining={d.remaining} total={d.jobTotal} />
        <DeviceIcon type={d.type} size={22} className="dev-icon" />
        {d.state === 'WAITING' && queuePos > 0 && <span className="queue-pos">#{queuePos}</span>}
      </div>
      <div className="tile-body">
        <div className="tile-name">{t(d.name)} <AutoTag flash={flash} /></div>
        <div className="tile-meta">
          <span className={isOn(d) ? 'watts on' : 'watts'}>{shownWatts(d)} W</span>
          <StateBadge state={d.state} />
          <LevelBadge device={d} />
          {d.remaining != null && <span className="mono muted">{d.remaining}m</span>}
        </div>
      </div>
      <Switch
        checked={checked}
        pending={d.state === 'WAITING'}
        disabled={d.state === 'FAULT'}
        onToggle={toggle}
        label={t(checked ? 'Turn {name} off' : 'Turn {name} on', { name: t(d.name) })}
      />
    </div>
  );
}

export default function HouseMap({ state, run, onSelect }) {
  const { t } = useLanguage();
  const on = state.devices.filter((d) => d.state !== 'OFF').length;
  return (
    <section className="card house-panel">
      <header className="card-head">
        <span className="card-title"><House size={16} /> {t('Rooms')}</span>
        <span className="muted small">{t('{active} of {total} devices active · tap a device for details', { active: on, total: state.devices.length })}</span>
      </header>
      <div className="house">
        {state.rooms.map((room) => {
          const devices = state.devices.filter((d) => d.roomId === room.id);
          const watts = devices.reduce((s, d) => s + (d.draw ?? 0), 0);
          const active = devices.some((d) => d.state !== 'OFF');
          return (
            <section key={room.id} className={`room ${active ? 'active' : ''}`}>
              <header className="room-head">
                <span className="room-icon"><RoomIcon name={room.name} size={15} /></span>
                <h3>{t(room.name)}</h3>
                <span className={`room-watts mono ${watts ? 'on' : ''}`}>{watts.toLocaleString()} W</span>
              </header>
              <div className="room-devices">
                {devices.length === 0 && <p className="muted small empty">{t('No devices in this room.')}</p>}
                {devices.map((d) => (
                  <DeviceTile key={d.id} device={d} run={run} onSelect={onSelect} queuePos={state.queue.indexOf(d.id) + 1} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}
