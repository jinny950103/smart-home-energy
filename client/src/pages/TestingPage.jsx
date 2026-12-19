import { useEffect, useRef, useState } from 'react';
import {
  RotateCcw, Sun, DoorOpen, ShowerHead, Snowflake, Flame, AirVent, Siren, FlaskConical,
  Clock, Thermometer, Zap, Wrench, Check, FastForward, Gauge, CalendarClock, Leaf, Factory, CircleStop,
} from 'lucide-react';
import SelfCheck from '../components/SelfCheck.jsx';
import { getJSON } from '../api.js';
import { ClockControls } from '../components/TopBar.jsx';
import { QueuePanel, ActivityFeed } from '../components/Feeds.jsx';
import ModeCard from '../components/ModeCard.jsx';
import { DeviceIcon, StateBadge, LevelBadge, Switch, AutoTag, shownWatts } from '../ui.jsx';
import { FlashContext } from '../autoFlash.js';
import { useContext } from 'react';
import { useLanguage } from '../i18n.jsx';

const SCENARIO_ICON = {
  'morning-departure': DoorOpen,
  'return-shower': ShowerHead,
  'return-cool': Snowflake,
  'heat-wave': Sun,
  'evening-peak': Flame,
  'ac-failure': AirVent,
  'fridge-failure': Siren,
  'scheduled-ac': CalendarClock,
  'reduced-level': Leaf,
  'demand-response': Factory,
};

// Range slider that sends its value when released, not on every pixel.
function Slider({ value, min, max, step, onCommit, format, marks = [], disabled = false }) {
  const [v, setV] = useState(value);
  const dragging = useRef(false);
  useEffect(() => {
    if (!dragging.current) setV(value);
  }, [value]);
  const commit = () => {
    if (!dragging.current) return;
    dragging.current = false;
    if (Number(v) !== Number(value)) onCommit(Number(v));
  };
  const pct = ((v - min) / (max - min)) * 100;
  return (
    <div className="slider">
      <div className="slider-track-wrap">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={v}
          disabled={disabled}
          style={{ '--pct': `${pct}%` }}
          onChange={(e) => {
            dragging.current = true;
            setV(Number(e.target.value));
          }}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
        {marks.filter((m) => m >= min && m <= max).map((m) => (
          <span key={m} className="slider-mark" style={{ left: `${((m - min) / (max - min)) * 100}%` }} />
        ))}
      </div>
      <span className="slider-value mono">{format(v)}</span>
    </div>
  );
}

function Scenarios({ run }) {
  const { t } = useLanguage();
  const [list, setList] = useState([]);
  const [last, setLast] = useState(null);
  useEffect(() => {
    getJSON('/api/scenarios').then(setList).catch(() => setList([]));
  }, []);
  return (
    <section className="card">
      <header className="card-head">
        <span className="card-title"><FlaskConical size={16} /> {t('Preset scenarios')}</span>
        <span className="muted small">{t('One click: resets, then sets up the situation. The clock stays paused.')}</span>
      </header>
      <div className="scenarios">
        {list.map((s) => {
          const Icon = SCENARIO_ICON[s.id] ?? FlaskConical;
          return (
            <button
              key={s.id}
              className={`scenario ${last === s.id ? 'loaded' : ''}`}
              onClick={async () => {
                if (await run('POST', `/api/sim/scenario/${s.id}`, null, `${t('Scenario loaded:')} ${t(s.name)}`)) setLast(s.id);
              }}
            >
              <span className="scenario-icon"><Icon size={18} /></span>
              <span className="scenario-text">
                <strong>{t(s.name)}</strong>
                <span className="muted small">{t(s.description)}</span>
              </span>
              {last === s.id && <span className="scenario-check"><Check size={14} /> {t('Loaded')}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function SkipBox({ run }) {
  const { t } = useLanguage();
  const [m, setM] = useState(30);
  return (
    <form
      className="inline"
      onSubmit={(e) => {
        e.preventDefault();
        run('POST', '/api/sim/skip', { minutes: Number(m) });
      }}
    >
      <span className="muted small">{t('Skip')}</span>
      {[1, 5, 15, 30, 60].map((x) => (
        <button type="button" key={x} className="chip" onClick={() => run('POST', '/api/sim/skip', { minutes: x })}>
          +{x}m
        </button>
      ))}
      <input className="narrow" type="number" min="1" max="1440" value={m} onChange={(e) => setM(e.target.value)} />
      <button className="btn ghost sm" type="submit"><FastForward size={14} /> {t('Go')}</button>
    </form>
  );
}

function DemandCard({ state, run }) {
  const { t } = useLanguage();
  const [cap, setCap] = useState(2000);
  const [minutes, setMinutes] = useState(30);
  const d = state.demand;
  return (
    <section className={`card demand-card ${d ? 'active' : ''}`}>
      <header className="card-head">
        <span className="card-title"><Factory size={16} /> {t('Demand response event (R12)')}</span>
        {d ? <span className="pill pill-warn">{t('Active')} · {d.remaining} {t('min left')}</span> : <span className="pill">{t('Idle')}</span>}
      </header>
      {d ? (
        <>
          <p className="demand-now">
            {t('The utility asks to stay under')} <b className="mono">{d.cap.toLocaleString()} W</b> {t('until')} <b className="mono">{d.untilTime}</b>.
            {t('Normal limit')} <span className="mono">{d.baseLimit.toLocaleString()} W</span> {t('returns automatically.')}
          </p>
          <div className="bar thin"><div className="bar-fill amber" style={{ width: `${100 - (d.remaining / d.minutes) * 100}%` }} /></div>
          <div className="inline">
            <button className="btn danger sm" onClick={() => run('DELETE', '/api/sim/demand', null, 'Demand response ended')}>
              <CircleStop size={14} /> {t('End now')}
            </button>
          </div>
        </>
      ) : (
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault();
            run('POST', '/api/sim/demand', { cap: Number(cap), minutes: Number(minutes) }, 'Demand response started');
          }}
        >
          <span className="muted small">{t('Cap')}</span>
          {[1500, 2000, 3000].map((x) => (
            <button type="button" key={x} className={`chip ${Number(cap) === x ? 'on' : ''}`} onClick={() => setCap(x)}>{x.toLocaleString()} W</button>
          ))}
          <input className="narrow" type="number" min={r(state).MIN_POWER_LIMIT} step="100" value={cap} onChange={(e) => setCap(e.target.value)} aria-label={t('Cap (W)')} />
          <span className="muted small">{t('for')}</span>
          <input className="narrow" type="number" min="1" max={r(state).MAX_DEMAND_MINUTES} value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-label={t('Minutes')} />
          <span className="muted small">{t('min')}</span>
          <button className="btn primary sm" type="submit"><Factory size={14} /> {t('Start')}</button>
        </form>
      )}
      <p className="muted small">
        {t('The limit drops to the cap: devices with a reduced level switch to it first (R11), then the lowest-priority devices pause (R4). Manual limit changes are blocked until the event ends; then the normal limit returns and paused devices resume.')}
      </p>
    </section>
  );
}
const r = (state) => state.rules;

// Exact value, for boundary tests (the API accepts 500–20000 W; anything else is rejected with a reason).
function LimitInput({ state, run }) {
  const { t } = useLanguage();
  const [v, setV] = useState(state.powerLimit);
  useEffect(() => setV(state.powerLimit), [state.powerLimit]);
  return (
    <form
      className="inline tight limit-input"
      onSubmit={(e) => {
        e.preventDefault();
        run('POST', '/api/sim/power-limit', { limit: Number(v) }, `Power limit set to ${Number(v).toLocaleString()} W`);
      }}
    >
      <input className="narrow" type="number" step="1" value={v} disabled={!!state.demand} onChange={(e) => setV(e.target.value)} aria-label={t('Exact power limit (W)')} />
      <button className="btn sm" type="submit" disabled={!!state.demand}>{t('Set W')}</button>
    </form>
  );
}

function DeviceMatrix({ state, run, onSelect }) {
  const { t } = useLanguage();
  const flashes = useContext(FlashContext);
  return (
    <section className="card">
      <header className="card-head">
        <span className="card-title"><Wrench size={16} /> {t('Devices · manual control & faults')}</span>
      </header>
      <div className="table-wrap">
        <table className="dev-table stack-table">
          <thead>
            <tr><th>{t('Device')}</th><th>{t('Power')}</th><th>{t('State')}</th><th>{t('Remaining')}</th><th>{t('On / off')}</th><th>{t('Fault')}</th></tr>
          </thead>
          <tbody>
            {state.devices.map((d) => {
              const checked = d.state === 'RUNNING' || d.state === 'FINISHING' || d.state === 'WAITING';
              return (
                <tr key={`${d.id}-${flashes[d.id]?.seq ?? 0}`} className={`row-st-${d.state} ${flashes[d.id] ? `flash flash-${flashes[d.id].tone}` : ''}`}>
                  <td className="cell-primary">
                    <button className="link dev-cell" onClick={() => onSelect(d.id)}>
                      <span className={`mini-icon st-${d.state}`}><DeviceIcon type={d.type} size={15} /></span>
                      {t(d.name)}
                    </button>
                    <AutoTag flash={flashes[d.id]} />
                  </td>
                  <td className="mono" data-label={t('Power')}>{shownWatts(d)} W</td>
                  <td data-label={t('State')}><span className="inline tight"><StateBadge state={d.state} /><LevelBadge device={d} /></span></td>
                  <td className="mono" data-label={t('Remaining')}>{d.remaining != null ? `${d.remaining} ${t('min')}` : <span className="muted">—</span>}</td>
                  <td data-label={t('On / off')}>
                    <Switch
                      checked={checked}
                      pending={d.state === 'WAITING'}
                      disabled={d.state === 'FAULT'}
                      onToggle={(next) => run('POST', `/api/devices/${d.id}/${next ? 'on' : 'off'}`)}
                      label={t('Toggle {name}', { name: t(d.name) })}
                    />
                  </td>
                  <td data-label={t('Fault')}>
                    {d.state === 'FAULT' ? (
                      <button className="btn ok sm" onClick={() => run('POST', `/api/sim/devices/${d.id}/repair`, null, `${t(d.name)} ${t('repaired')}`)}>{t('Repair')}</button>
                    ) : (
                      <button className="btn danger sm" onClick={() => run('POST', `/api/sim/devices/${d.id}/fault`)}>{t('Inject fault')}</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function TestingPage({ state, run, onSelect }) {
  const { t } = useLanguage();
  const r = state.rules;
  const usagePct = Math.round((state.usage / state.powerLimit) * 100);
  return (
    <>
      <section className="test-hero">
        <div>
          <span className="eyebrow"><FlaskConical size={14} /> {t('For the TA')}</span>
          <h2>{t('Testing & simulation')}</h2>
          <p className="muted">
            {t('Start from Reset, set up a situation, then watch the result in the queue and activity on the right. The self-check below runs every Testing Guide scenario automatically.')}
          </p>
        </div>
        <button className="btn primary lg" onClick={() => run('POST', '/api/sim/reset', null, 'System reset to initial state')}>
          <RotateCcw size={16} /> {t('Reset system')}
        </button>
      </section>

      <SelfCheck run={run} />

      <Scenarios run={run} />

      <div className="split">
        <div className="stack-col">
          <section className="card controls">
            <header className="card-head">
              <span className="card-title"><Gauge size={16} /> {t('Simulation controls')}</span>
            </header>
            <div className="control-grid">
              <div className="control">
                <h4><Clock size={14} /> {t('Simulated clock')}</h4>
                <ClockControls state={state} run={run} />
                <SkipBox run={run} />
                <p className="muted small">{t('1 tick = 1 simulated minute · ×1 = 1 tick/s · ×10 = 10 ticks/s')}</p>
              </div>

              <div className="control">
                <h4><Thermometer size={14} /> {t('Environment')}</h4>
                <label className="slider-label">{t('Indoor')}</label>
                <Slider
                  value={state.indoorTemp}
                  min={15}
                  max={45}
                  step={0.5}
                  marks={[r.FAN_OFF_BELOW, r.FAN_ON_ABOVE]}
                  format={(v) => `${Number(v).toFixed(1)} °C`}
                  onCommit={(v) => run('POST', '/api/sim/temperature', { indoor: v })}
                />
                <label className="slider-label">{t('Outdoor')}</label>
                <Slider
                  value={state.outdoorTemp}
                  min={15}
                  max={45}
                  step={0.5}
                  format={(v) => `${Number(v).toFixed(1)} °C`}
                  onCommit={(v) => run('POST', '/api/sim/temperature', { outdoor: v })}
                />
                <p className="muted small">{t('Marks: fan stops below {off} °C, starts above {on} °C (AWAY only).', { off: r.FAN_OFF_BELOW, on: r.FAN_ON_ABOVE })}</p>
              </div>

              <div className="control control-wide">
                <h4>
                  <Zap size={14} /> {t('Household power limit')}
                  <span className={`pill ${state.highPower ? 'pill-warn' : 'pill-ok'}`}>{state.usage.toLocaleString()} W {t('used')} · {usagePct}%</span>
                </h4>
                <Slider
                  value={state.powerLimit}
                  min={r.MIN_POWER_LIMIT}
                  max={10000}
                  step={100}
                  marks={[state.usage]}
                  disabled={!!state.demand}
                  format={(v) => `${Number(v).toLocaleString()} W`}
                  onCommit={(v) => run('POST', '/api/sim/power-limit', { limit: v })}
                />
                <div className="inline">
                  <LimitInput state={state} run={run} />
                  {[2000, 3000, 5000, 8000].map((x) => (
                    <button key={x} disabled={!!state.demand} className={`chip ${state.powerLimit === x ? 'on' : ''}`} onClick={() => run('POST', '/api/sim/power-limit', { limit: x })}>
                      {x.toLocaleString()} W
                    </button>
                  ))}
                </div>
                <p className="muted small">
                  {state.demand
                  ? t('Locked while the demand response event is active (R12).')
                  : t('Lowering the limit below current usage first switches devices with a reduced level to it (R11), then pauses the lowest-priority devices into the waiting queue.')}
                </p>
              </div>
            </div>
          </section>

          <DemandCard state={state} run={run} />
          <ModeCard state={state} run={run} />
          <DeviceMatrix state={state} run={run} onSelect={onSelect} />
        </div>

        <aside className="side sticky">
          <QueuePanel state={state} onSelect={onSelect} />
          <ActivityFeed log={state.log} limit={18} title="What the system did" />
        </aside>
      </div>
    </>
  );
}
