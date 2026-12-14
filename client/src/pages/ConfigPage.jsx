import { useState } from 'react';
import { Plus, Pencil, Trash2, Check, X, Lock } from 'lucide-react';
import { DeviceIcon, RoomIcon, StateBadge, Modal } from '../ui.jsx';
import { SchedulesCard } from '../components/Schedules.jsx';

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
          <span className="muted small">{room.deviceCount} device{room.deviceCount === 1 ? '' : 's'}</span>
        </div>
      )}
      <div className="row-actions">
        {editing ? (
          <>
            <button className="icon-btn" onClick={save} title="Save"><Check size={16} /></button>
            <button className="icon-btn" onClick={() => { setEditing(false); setName(room.name); }} title="Cancel"><X size={16} /></button>
          </>
        ) : (
          <>
            <button className="icon-btn" onClick={() => setEditing(true)} title="Rename"><Pencil size={15} /></button>
            <button
              className="icon-btn danger"
              title={room.deviceCount ? 'Move or delete its devices first' : 'Delete room'}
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
      <label className="span2">Name<input value={f.name} onChange={set('name')} required autoFocus /></label>
      <label>Room
        <select value={f.roomId} onChange={set('roomId')}>
          {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </label>
      <label>Type
        <select value={f.type} onChange={set('type')}>
          {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <label>
        <span className="label-row">Power (W) {powerLocked && <Lock size={12} />}</span>
        <input type="number" min="1" value={f.power} onChange={set('power')} />
      </label>
      <label>Priority
        <div className="seg wide">
          {[1, 2, 3, 4, 5].map((p) => (
            <button type="button" key={p} className={Number(f.priority) === p ? 'on' : ''} onClick={() => setF({ ...f, priority: p })}>{p}</button>
          ))}
        </div>
      </label>
      <label>Away policy
        <select value={f.awayPolicy} onChange={set('awayPolicy')}>
          {POLICIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <label>
        <span className="label-row">Reduced power (W) {powerLocked && <Lock size={12} />}</span>
        <input type="number" min="1" placeholder="None" value={f.ecoPower ?? ''} onChange={set('ecoPower')} />
      </label>
      <label>Job length (min)
        <input type="number" min="1" placeholder="Continuous" value={f.jobMinutes ?? ''} onChange={set('jobMinutes')} />
      </label>
      {powerLocked && <p className="note span2"><Lock size={12} /> Power can only be changed while the device is OFF (R9).</p>}
      <p className="muted small span2">Priority 1 is the highest. When power is freed, waiting devices start in priority order. Reduced power (optional, R11): if full power does not fit, the device runs at this lower level instead of waiting.</p>
      <div className="form-actions span2">
        <button className="btn ghost" type="button" onClick={onCancel}>Cancel</button>
        <button className="btn primary" type="submit">{submitLabel}</button>
      </div>
    </form>
  );
}

export default function ConfigPage({ state, run }) {
  const [roomName, setRoomName] = useState('');
  const [editing, setEditing] = useState(null); // device id or 'new'
  const editDevice = editing && editing !== 'new' ? state.devices.find((d) => d.id === editing) : null;

  return (
    <>
      <section className="card">
        <header className="card-head">
          <span className="card-title">Rooms</span>
          <span className="muted small">{state.rooms.length} rooms</span>
        </header>
        <div className="room-cards">
          {state.rooms.map((r) => <RoomCard key={r.id} room={r} run={run} />)}
          <form
            className="room-card add"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run('POST', '/api/rooms', { name: roomName }, 'Room added')) setRoomName('');
            }}
          >
            <input placeholder="New room…" value={roomName} onChange={(e) => setRoomName(e.target.value)} />
            <button className="icon-btn solid" type="submit" title="Add room"><Plus size={16} /></button>
          </form>
        </div>
        <p className="muted small">A room can be deleted only when it has no devices.</p>
      </section>

      <section className="card">
        <header className="card-head">
          <span className="card-title">Devices <span className="count">{state.devices.length}</span></span>
          <button className="btn primary" onClick={() => setEditing('new')} disabled={!state.rooms.length}>
            <Plus size={14} /> Add device
          </button>
        </header>
        <div className="table-wrap">
          <table className="dev-table stack-table">
            <thead>
              <tr><th>Device</th><th>Room</th><th>Power</th><th>Reduced</th><th>Priority</th><th>Away policy</th><th>Job</th><th>State</th><th /></tr>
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
                  <td data-label="Room">{d.roomName}</td>
                  <td className="mono" data-label="Power">{d.power} W</td>
                  <td className="mono" data-label="Reduced">{d.ecoPower ? `${d.ecoPower} W` : <span className="muted">—</span>}</td>
                  <td data-label="Priority"><span className={`prio p${d.priority}`}>P{d.priority}</span></td>
                  <td className="small" data-label="Away policy">{POLICIES.find(([v]) => v === d.awayPolicy)?.[1]}</td>
                  <td data-label="Job">{d.jobMinutes ? `${d.jobMinutes} min` : <span className="muted">—</span>}</td>
                  <td data-label="State"><StateBadge state={d.state} /></td>
                  <td className="cell-actions">
                    <div className="row-actions">
                      <button className="icon-btn" title="Edit" onClick={() => setEditing(d.id)}><Pencil size={15} /></button>
                      <button
                        className="icon-btn danger"
                        title="Delete"
                        onClick={() => window.confirm(`Delete ${d.name}?`) && run('DELETE', `/api/devices/${d.id}`, null, 'Device deleted')}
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
            submitLabel="Create device"
            onCancel={() => setEditing(null)}
            onSubmit={async (body) => {
              if (await run('POST', '/api/devices', body, 'Device added')) setEditing(null);
            }}
          />
        </Modal>
      )}
      {editDevice && (
        <Modal title={`Edit ${editDevice.name}`} onClose={() => setEditing(null)}>
          <DeviceForm
            initial={{ ...editDevice, jobMinutes: editDevice.jobMinutes ?? '', ecoPower: editDevice.ecoPower ?? '' }}
            rooms={state.rooms}
            submitLabel="Save changes"
            powerLocked={editDevice.state !== 'OFF'}
            onCancel={() => setEditing(null)}
            onSubmit={async ({ name, roomId, type, power, ecoPower, priority, awayPolicy, jobMinutes }) => {
              const body = { name, roomId, type, priority, awayPolicy, jobMinutes };
              if (power !== editDevice.power) body.power = power;
              if (ecoPower !== editDevice.ecoPower) body.ecoPower = ecoPower;
              if (await run('PUT', `/api/devices/${editDevice.id}`, body, 'Device saved')) setEditing(null);
            }}
          />
        </Modal>
      )}
    </>
  );
}
