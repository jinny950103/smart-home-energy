import { useState } from 'react';
import { CalendarClock, Plus, Trash2, Power, Zap } from 'lucide-react';
import { DeviceIcon, Switch } from '../ui.jsx';

const RESULT_TEXT = {
  RUNNING: ['Started', 'ok'],
  WAITING: ['Queued (not enough power)', 'warn'],
  OFF: ['Turned off', 'ok'],
  SKIPPED: ['Skipped', 'muted'],
  REJECTED: ['Rejected', 'danger'],
};

const inText = (min) => (min >= 60 ? `in ${Math.floor(min / 60)} h ${min % 60} min` : `in ${min} min`);

function LastRun({ last }) {
  if (!last) return <span className="muted small">Not run yet</span>;
  const [text, tone] = RESULT_TEXT[last.result] ?? [last.result, 'muted'];
  return (
    <span className={`sched-last tone-${tone} small`} title={last.reason}>
      {last.time} · {text}
    </span>
  );
}

// Full editor (Rooms & Devices page).
export function SchedulesCard({ state, run }) {
  const [form, setForm] = useState({ deviceId: state.devices[0]?.id ?? '', at: '08:30', action: 'ON' });
  const byId = Object.fromEntries(state.devices.map((d) => [d.id, d]));
  const submit = async (e) => {
    e.preventDefault();
    await run('POST', '/api/schedules', form, 'Schedule added');
  };
  return (
    <section className="card">
      <header className="card-head">
        <span className="card-title"><CalendarClock size={16} /> Schedules</span>
        <span className="muted small">Run every simulated day at the given time (R10)</span>
      </header>

      <form className="sched-form" onSubmit={submit}>
        <select value={form.deviceId} onChange={(e) => setForm({ ...form, deviceId: e.target.value })} aria-label="Device">
          {state.devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <div className="seg" role="group" aria-label="Action">
          {['ON', 'OFF'].map((a) => (
            <button type="button" key={a} className={form.action === a ? 'on' : ''} onClick={() => setForm({ ...form, action: a })}>
              Turn {a.toLowerCase()}
            </button>
          ))}
        </div>
        <span className="muted small">at</span>
        <input type="time" value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} aria-label="Time" required />
        <button className="btn primary sm" type="submit" disabled={!form.deviceId}><Plus size={14} /> Add schedule</button>
      </form>

      {state.schedules.length === 0 ? (
        <p className="muted small empty">No schedules yet. Example: "Washing machine · Turn on · 06:00".</p>
      ) : (
        <div className="table-wrap">
          <table className="dev-table stack-table">
            <thead>
              <tr><th>Time</th><th>Device</th><th>Action</th><th>Next run</th><th>Last run</th><th>Enabled</th><th /></tr>
            </thead>
            <tbody>
              {state.schedules.map((s) => (
                <tr key={s.id} className={s.enabled ? '' : 'row-disabled'}>
                  <td className="mono" data-label="Time">{s.at}</td>
                  <td data-label="Device" className="cell-primary">
                    <span className="dev-cell">
                      <span className={`mini-icon st-${byId[s.deviceId]?.state ?? 'OFF'}`}><DeviceIcon type={byId[s.deviceId]?.type} size={15} /></span>
                      {s.deviceName}
                    </span>
                  </td>
                  <td data-label="Action">
                    <span className={`pill ${s.action === 'ON' ? 'pill-info' : ''}`}>
                      {s.action === 'ON' ? <Zap size={11} /> : <Power size={11} />} Turn {s.action.toLowerCase()}
                    </span>
                  </td>
                  <td className="small" data-label="Next run">{s.enabled ? inText(s.inMinutes) : <span className="muted">—</span>}</td>
                  <td data-label="Last run"><LastRun last={s.last} /></td>
                  <td data-label="Enabled">
                    <Switch
                      checked={s.enabled}
                      onToggle={(next) => run('PUT', `/api/schedules/${s.id}`, { enabled: next })}
                      label={`${s.enabled ? 'Disable' : 'Enable'} schedule`}
                    />
                  </td>
                  <td className="cell-actions">
                    <button className="icon-btn danger" title="Delete schedule" onClick={() => run('DELETE', `/api/schedules/${s.id}`, null, 'Schedule deleted')}>
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">
        A scheduled start still goes through the power check (R4): it starts, waits in the queue, or is rejected if the device alone exceeds the limit.
        It is skipped if the device is in FAULT, is part of the return plan, or — while AWAY — its away policy is "Turn off" or "By temperature".
      </p>
    </section>
  );
}

// Compact list for the dashboard.
export function UpcomingSchedules({ state, onSelect }) {
  const next = state.schedules.filter((s) => s.enabled).sort((a, b) => a.inMinutes - b.inMinutes).slice(0, 4);
  return (
    <section className="card plain">
      <header className="card-head">
        <span className="card-title"><CalendarClock size={16} /> Upcoming schedules</span>
        <a className="muted small link" href="#config">Edit</a>
      </header>
      {next.length === 0 ? (
        <p className="muted small empty">No active schedules. Add one in Rooms &amp; Devices.</p>
      ) : (
        <ul className="sched-list">
          {next.map((s) => (
            <li key={s.id} onClick={() => onSelect(s.deviceId)}>
              <span className="mono sched-time">{s.at}</span>
              <span className="sched-name">{s.deviceName} <span className="muted">· turn {s.action.toLowerCase()}</span></span>
              <span className="muted small">{inText(s.inMinutes)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
