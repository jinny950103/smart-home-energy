import { useState } from 'react';
import { Plus, Pencil, Trash2, Check, X, Lock } from 'lucide-react';
import { DeviceIcon, RoomIcon, StateBadge, Modal } from '../ui.jsx';
import { SchedulesCard } from '../components/Schedules.jsx';
import { useLanguage } from '../i18n.jsx';

const POLICIES = [
  ['KEEP', 'Keep running'],
  ['TURN_OFF', 'Turn off'],
  ['FINISH_THEN_OFF', 'Finish job, then off'],
  ['CONDITIONAL', 'By temperature (fan)'],
];
const TYPES = [
  ['fridge', 'Refrigerator'],
  ['ac', 'Air conditioner'],
  ['light', 'Light'],
  ['washer', 'Washing machine'],
  ['water_heater', 'Water heater'],
  ['fan', 'Fan'],
  ['other', 'Other'],
];

function RoomCard({ room, run }) {
  const { t } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(room.name);
  const save = async () => {
    if (await run('PUT', `/api/rooms/${room.id}`, { name }, 'Room renamed')) setEditing(false);
  };
  return (
    <div className="room-card">
      <span className="room-icon"><RoomIcon name={room.name} size={16} /></span>
      {editing ? (
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
      ) : (
        <div className="room-card-text">
          <strong>{room.name}</strong>
          <span className="muted small">{room.deviceCount} {t(room.deviceCount === 1 ? 'device' : 'devices')}</span>
        </div>
      )}
      <div className="row-actions">
        {editing ? (
          <>
            <button className="icon-btn" onClick={save} title={t('Save')}><Check size={16} /></button>
            <button className="icon-btn" onClick={() => { setEditing(false); setName(room.name); }} title={t('Cancel')}><X size={16} /></button>
          </>
        ) : (
          <>
            <button className="icon-btn" onClick={() => setEditing(true)} title={t('Rename')}><Pencil size={15} /></button>
            <button
              className="icon-btn danger"
              title={t(room.deviceCount ? 'Move or delete its devices first' : 'Delete room')}
              onClick={() => run('DELETE', `/api/rooms/${room.id}`, null, 'Room deleted')}
            >
              <Trash2 size={15} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function DeviceForm({ initial, rooms, onSubmit, onCancel, submitLabel, powerLocked }) {
  const { t } = useLanguage();
  const [f, setF] = useState(initial);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <form
      className="form-grid"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          ...f,
          power: Number(f.power),
          priority: Number(f.priority),
          jobMinutes: f.jobMinutes === '' || f.jobMinutes == null ? null : Number(f.jobMinutes),
          ecoPower: f.ecoPower === '' || f.ecoPower == null ? null : Number(f.ecoPower),
        });
      }}
    >
      <label className="span2">{t('Name')}<input value={f.name} onChange={set('name')} required autoFocus /></label>
      <label>{t('Room')}
        <select value={f.roomId} onChange={set('roomId')}>
          {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </label>
      <label>{t('Type')}
        <select value={f.type} onChange={set('type')}>
          {TYPES.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
        </select>
      </label>
      <label>
        <span className="label-row">{t('Power (W)')} {powerLocked && <Lock size={12} />}</span>
        <input type="number" min="1" value={f.power} onChange={set('power')} />
      </label>
      <label>Priority
        <div className="seg wide">
          {[1, 2, 3, 4, 5].map((p) => (
            <button type="button" key={p} className={Number(f.priority) === p ? 'on' : ''} onClick={() => setF({ ...f, priority: p })}>{p}</button>
          ))}
        </div>
      </label>
      <label>{t('Away policy')}
        <select value={f.awayPolicy} onChange={set('awayPolicy')}>
          {POLICIES.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
        </select>
      </label>
      <label>
        <span className="label-row">{t('Reduced power (W)')} {powerLocked && <Lock size={12} />}</span>
        <input type="number" min="1" placeholder={t('None')} value={f.ecoPower ?? ''} onChange={set('ecoPower')} />
      </label>
      <label>{t('Job length (min)')}
        <input type="number" min="1" placeholder={t('Continuous')} value={f.jobMinutes ?? ''} onChange={set('jobMinutes')} />
      </label>
      {powerLocked && <p className="note span2"><Lock size={12} /> {t('Power can only be changed while the device is OFF (R9).')}</p>}
      <p className="muted small span2">{t('Priority 1 is the highest. When power is freed, waiting devices start in priority order. Reduced power (optional, R11): if full power does not fit, the device runs at this lower level instead of waiting.')}</p>
      <div className="form-actions span2">
        <button className="btn ghost" type="button" onClick={onCancel}>{t('Cancel')}</button>
        <button className="btn primary" type="submit">{t(submitLabel)}</button>
      </div>
    </form>
  );
}

export default function ConfigPage({ state, run }) {
  const { t } = useLanguage();
  const [roomName, setRoomName] = useState('');
  const [editing, setEditing] = useState(null); // device id or 'new'
  const editDevice = editing && editing !== 'new' ? state.devices.find((d) => d.id === editing) : null;

  return (
    <>
      <section className="card">
        <header className="card-head">
          <span className="card-title">{t('Rooms')}</span>
          <span className="muted small">{state.rooms.length} {t('rooms')}</span>
        </header>
        <div className="room-cards">
          {state.rooms.map((r) => <RoomCard key={r.id} room={r} run={run} />)}
          <form
            className="room-card add"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run('POST', '/api/rooms', { name: roomName }, t('Room added'))) setRoomName('');
            }}
          >
            <input placeholder={t('New room…')} value={roomName} onChange={(e) => setRoomName(e.target.value)} />
            <button className="icon-btn solid" type="submit" title={t('Add room')}><Plus size={16} /></button>
          </form>
        </div>
        <p className="muted small">{t('A room can be deleted only when it has no devices.')}</p>
      </section>

      <section className="card">
        <header className="card-head">
          <span className="card-title">{t('Devices')} <span className="count">{state.devices.length}</span></span>
          <button className="btn primary" onClick={() => setEditing('new')} disabled={!state.rooms.length}>
            <Plus size={14} /> {t('Add device')}
          </button>
        </header>
        <div className="table-wrap">
          <table className="dev-table stack-table">
            <thead>
              <tr><th>{t('Device')}</th><th>{t('Room')}</th><th>{t('Power')}</th><th>{t('Reduced')}</th><th>{t('Priority')}</th><th>{t('Away policy')}</th><th>{t('Job')}</th><th>{t('State')}</th><th /></tr>
            </thead>
            <tbody>
              {state.devices.map((d) => (
                <tr key={d.id}>
                  <td className="cell-primary">
                    <span className="dev-cell">
                      <span className={`mini-icon st-${d.state}`}><DeviceIcon type={d.type} size={15} /></span>
                      {d.name}
                    </span>
                  </td>
                  <td data-label={t('Room')}>{d.roomName}</td>
                  <td className="mono" data-label={t('Power')}>{d.power} W</td>
                  <td className="mono" data-label={t('Reduced')}>{d.ecoPower ? `${d.ecoPower} W` : <span className="muted">—</span>}</td>
                  <td data-label={t('Priority')}><span className={`prio p${d.priority}`}>P{d.priority}</span></td>
                  <td className="small" data-label={t('Away policy')}>{t(POLICIES.find(([v]) => v === d.awayPolicy)?.[1])}</td>
                  <td data-label={t('Job')}>{d.jobMinutes ? `${d.jobMinutes} ${t('min')}` : <span className="muted">—</span>}</td>
                  <td data-label={t('State')}><StateBadge state={d.state} /></td>
                  <td className="cell-actions">
                    <div className="row-actions">
                      <button className="icon-btn" title={t('Edit')} onClick={() => setEditing(d.id)}><Pencil size={15} /></button>
                      <button
                        className="icon-btn danger"
                        title={t('Delete')}
                        onClick={() => window.confirm(t('Delete {name}?', { name: t(d.name) })) && run('DELETE', `/api/devices/${d.id}`, null, t('Device deleted'))}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <SchedulesCard state={state} run={run} />

      {editing === 'new' && (
        <Modal title="Add device" onClose={() => setEditing(null)}>
          <DeviceForm
            initial={{ name: '', roomId: state.rooms[0]?.id ?? '', type: 'other', power: 100, ecoPower: '', priority: 3, awayPolicy: 'TURN_OFF', jobMinutes: '' }}
            rooms={state.rooms}
            submitLabel={t('Create device')}
            onCancel={() => setEditing(null)}
            onSubmit={async (body) => {
              if (await run('POST', '/api/devices', body, t('Device added'))) setEditing(null);
            }}
          />
        </Modal>
      )}
      {editDevice && (
        <Modal title={`${t('Edit')} ${t(editDevice.name)}`} onClose={() => setEditing(null)}>
          <DeviceForm
            initial={{ ...editDevice, jobMinutes: editDevice.jobMinutes ?? '', ecoPower: editDevice.ecoPower ?? '' }}
            rooms={state.rooms}
            submitLabel={t('Save changes')}
            powerLocked={editDevice.state !== 'OFF'}
            onCancel={() => setEditing(null)}
            onSubmit={async ({ name, roomId, type, power, ecoPower, priority, awayPolicy, jobMinutes }) => {
              const body = { name, roomId, type, priority, awayPolicy, jobMinutes };
              if (power !== editDevice.power) body.power = power;
              if (ecoPower !== editDevice.ecoPower) body.ecoPower = ecoPower;
              if (await run('PUT', `/api/devices/${editDevice.id}`, body, t('Device saved'))) setEditing(null);
            }}
          />
        </Modal>
      )}
    </>
  );
}
