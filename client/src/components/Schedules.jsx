import { useState } from 'react';
import { CalendarClock, Plus, Trash2, Power, Zap } from 'lucide-react';
import { DeviceIcon, Switch } from '../ui.jsx';
import { useLanguage } from '../i18n.jsx';

const RESULT_TEXT = {
  RUNNING: ['Started', 'ok'],
  WAITING: ['Queued (not enough power)', 'warn'],
  OFF: ['Turned off', 'ok'],
  SKIPPED: ['Skipped', 'muted'],
  REJECTED: ['Rejected', 'danger'],
};

const inText = (min, t) => (min >= 60
  ? t('in {hours} h {minutes} min', { hours: Math.floor(min / 60), minutes: min % 60 })
  : t('in {minutes} min', { minutes: min }));

function LastRun({ last }) {
  const { t } = useLanguage();
  if (!last) return <span className="muted small">Not run yet</span>;
  const [resultText, tone] = RESULT_TEXT[last.result] ?? [last.result, 'muted'];
  return (
    <span className={`sched-last tone-${tone} small`} title={last.reason}>
      {last.time} · {t(resultText)}
    </span>
  );
}

// Full editor (Rooms & Devices page).
export function SchedulesCard({ state, run }) {
  const { t } = useLanguage();
  const [form, setForm] = useState({ deviceId: state.devices[0]?.id ?? '', at: '08:30', action: 'ON' });
  const byId = Object.fromEntries(state.devices.map((d) => [d.id, d]));
  const submit = async (e) => {
    e.preventDefault();
    await run('POST', '/api/schedules', form, 'Schedule added');
  };
  return (
    <section className="card">
      <header className="card-head">
        <span className="card-title"><CalendarClock size={16} /> {t('Schedules')}</span>
        <span className="muted small">{t('Run every simulated day at the given time (R10)')}</span>
      </header>

      <form className="sched-form" onSubmit={submit}>
        <select value={form.deviceId} onChange={(e) => setForm({ ...form, deviceId: e.target.value })} aria-label={t('Device')}>
          {state.devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <div className="seg" role="group" aria-label={t('Action')}>
          {['ON', 'OFF'].map((a) => (
            <button type="button" key={a} className={form.action === a ? 'on' : ''} onClick={() => setForm({ ...form, action: a })}>
              {t(a === 'ON' ? 'Turn on' : 'Turn off')}
            </button>
          ))}
        </div>
        <span className="muted small">{t('at')}</span>
        <input type="time" value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} aria-label={t('Time')} required />
        <button className="btn primary sm" type="submit" disabled={!form.deviceId}><Plus size={14} /> {t('Add schedule')}</button>
      </form>

      {state.schedules.length === 0 ? (
        <p className="muted small empty">{t('No schedules yet. Example: "Washing machine · Turn on · 06:00".')}</p>
      ) : (
        <div className="table-wrap">
          <table className="dev-table stack-table">
            <thead>
              <tr><th>{t('Time')}</th><th>{t('Device')}</th><th>{t('Action')}</th><th>{t('Next run')}</th><th>{t('Last run')}</th><th>{t('Enabled')}</th><th /></tr>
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
                      {s.action === 'ON' ? <Zap size={11} /> : <Power size={11} />} {t(s.action === 'ON' ? 'Turn on' : 'Turn off')}
                    </span>
                  </td>
                  <td className="small" data-label="Next run">{s.enabled ? inText(s.inMinutes, t) : <span className="muted">—</span>}</td>
                  <td data-label="Last run"><LastRun last={s.last} /></td>
                  <td data-label="Enabled">
                    <Switch
                      checked={s.enabled}
                      onToggle={(next) => run('PUT', `/api/schedules/${s.id}`, { enabled: next })}
                      label={t(s.enabled ? 'Disable schedule' : 'Enable schedule')}
                    />
                  </td>
                  <td className="cell-actions">
                    <button className="icon-btn danger" title={t('Delete schedule')} onClick={() => run('DELETE', `/api/schedules/${s.id}`, null, 'Schedule deleted')}>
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
        {t('A scheduled start still goes through the power check (R4): it starts, waits in the queue, or is rejected if the device alone exceeds the limit. It is skipped if the device is in FAULT, is part of the return plan, or — while AWAY — its away policy is "Turn off" or "By temperature".')}
      </p>
    </section>
  );
}

// Compact list for the dashboard.
export function UpcomingSchedules({ state, onSelect }) {
  const { t } = useLanguage();
  const next = state.schedules.filter((s) => s.enabled).sort((a, b) => a.inMinutes - b.inMinutes).slice(0, 4);
  return (
    <section className="card plain">
      <header className="card-head">
        <span className="card-title"><CalendarClock size={16} /> {t('Upcoming schedules')}</span>
        <a className="muted small link" href="#config">{t('Edit')}</a>
      </header>
      {next.length === 0 ? (
        <p className="muted small empty">{t('No active schedules. Add one in Rooms & Devices.')}</p>
      ) : (
        <ul className="sched-list">
          {next.map((s) => (
            <li key={s.id} onClick={() => onSelect(s.deviceId)}>
              <span className="mono sched-time">{s.at}</span>
              <span className="sched-name">{t(s.deviceName)} <span className="muted">· {t(s.action === 'ON' ? 'Turn on' : 'Turn off')}</span></span>
              <span className="muted small">{inText(s.inMinutes, t)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
