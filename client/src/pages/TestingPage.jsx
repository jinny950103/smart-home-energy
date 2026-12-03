import { useEffect, useRef, useState } from 'react';
import {
  RotateCcw, Sun, DoorOpen, ShowerHead, Snowflake, Flame, AirVent, Siren, FlaskConical,
  Clock, Thermometer, Zap, Wrench, Check, FastForward, Gauge, CalendarClock,
} from 'lucide-react';
import SelfCheck from '../components/SelfCheck.jsx';
import { getJSON } from '../api.js';
import { ClockControls } from '../components/TopBar.jsx';
import { QueuePanel, ActivityFeed } from '../components/Feeds.jsx';
import ModeCard from '../components/ModeCard.jsx';
import { DeviceIcon, StateBadge, Switch } from '../ui.jsx';

const SCENARIO_ICON = {
  'morning-departure': DoorOpen,
  'return-shower': ShowerHead,
  'return-cool': Snowflake,
  'heat-wave': Sun,
  'evening-peak': Flame,
  'ac-failure': AirVent,
  'fridge-failure': Siren,
  'scheduled-ac': CalendarClock,
};

// Range slider that sends its value when released, not on every pixel.
function Slider({ value, min, max, step, onCommit, format, marks = [] }) {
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
  const [list, setList] = useState([]);
  const [last, setLast] = useState(null);
  useEffect(() => {
    getJSON('/api/scenarios').then(setList).catch(() => setList([]));
  }, []);
  return (
    <section className="card">
      <header className="card-head">
        <span className="card-title"><FlaskConical size={16} /> Preset scenarios</span>
        <span className="muted small">Each one resets first, so results are always the same. Clock stays paused.</span>
      </header>
      <div className="scenarios">
        {list.map((s) => {
          const Icon = SCENARIO_ICON[s.id] ?? FlaskConical;
          return (
            <button
              key={s.id}
              className={`scenario ${last === s.id ? 'loaded' : ''}`}
              onClick={async () => {
                if (await run('POST', `/api/sim/scenario/${s.id}`, null, `Scenario loaded: ${s.name}`)) setLast(s.id);
              }}
            >
              <span className="scenario-icon"><Icon size={20} /></span>
              <strong>{s.name}</strong>
              <span className="muted small">{s.description}</span>
              {last === s.id && <span className="scenario-check"><Check size={14} /> Loaded</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function SkipBox({ run }) {
  const [m, setM] = useState(30);
  return (
    <form
      className="inline"
      onSubmit={(e) => {
        e.preventDefault();
        run('POST', '/api/sim/skip', { minutes: Number(m) });
      }}
    >
      <span className="muted small">Skip</span>
      {[1, 5, 15, 30, 60].map((x) => (
        <button type="button" key={x} className="chip" onClick={() => run('POST', '/api/sim/skip', { minutes: x })}>
          +{x}m
        </button>
      ))}
      <input className="narrow" type="number" min="1" max="1440" value={m} onChange={(e) => setM(e.target.value)} />
      <button className="btn ghost sm" type="submit"><FastForward size={14} /> Go</button>
    </form>
  );
}

function DeviceMatrix({ state, run, onSelect }) {
  return (
    <section className="card">
      <header className="card-head">
        <span className="card-title"><Wrench size={16} /> Devices · manual control &amp; faults</span>
      </header>
      <div className="table-wrap">
        <table className="dev-table">
          <thead>
            <tr><th>Device</th><th>Power</th><th>State</th><th>Remaining</th><th>On / off</th><th>Fault</th></tr>
          </thead>
          <tbody>
            {state.devices.map((d) => {
              const checked = d.state === 'RUNNING' || d.state === 'FINISHING' || d.state === 'WAITING';
              return (
                <tr key={d.id} className={`row-st-${d.state}`}>
                  <td>
                    <button className="link dev-cell" onClick={() => onSelect(d.id)}>
                      <span className={`mini-icon st-${d.state}`}><DeviceIcon type={d.type} size={15} /></span>
                      {d.name}
                    </button>
                  </td>
                  <td className="mono">{d.power} W</td>
                  <td><StateBadge state={d.state} /></td>
                  <td className="mono">{d.remaining != null ? `${d.remaining} min` : <span className="muted">—</span>}</td>
                  <td>
                    <Switch
                      checked={checked}
                      pending={d.state === 'WAITING'}
                      disabled={d.state === 'FAULT'}
                      onToggle={(next) => run('POST', `/api/devices/${d.id}/${next ? 'on' : 'off'}`)}
                      label={`Toggle ${d.name}`}
                    />
                  </td>
                  <td>
                    {d.state === 'FAULT' ? (
                      <button className="btn ok sm" onClick={() => run('POST', `/api/sim/devices/${d.id}/repair`, null, `${d.name} repaired`)}>Repair</button>
                    ) : (
                      <button className="btn danger sm" onClick={() => run('POST', `/api/sim/devices/${d.id}/fault`)}>Inject fault</button>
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
  const r = state.rules;
  const usagePct = Math.round((state.usage / state.powerLimit) * 100);
  return (
    <>
      <section className="card test-hero">
        <div>
          <h2>Testing &amp; simulation</h2>
          <p className="muted">Reproduce any scenario: trigger events, change conditions, inject faults, then watch the results on the right.</p>
        </div>
        <button className="btn danger lg" onClick={() => run('POST', '/api/sim/reset', null, 'System reset to initial state')}>
          <RotateCcw size={16} /> Reset system
        </button>
      </section>

      <SelfCheck run={run} />

      <Scenarios run={run} />

      <div className="split">
        <div className="stack-col">
          <div className="two-col">
            <section className="card">
              <header className="card-head"><span className="card-title"><Clock size={16} /> Simulated clock</span></header>
              <ClockControls state={state} run={run} />
              <SkipBox run={run} />
              <p className="muted small">1 tick = 1 simulated minute · ×1 = 1 tick/s · ×10 = 10 ticks/s</p>
            </section>

            <section className="card">
              <header className="card-head"><span className="card-title"><Thermometer size={16} /> Environment</span></header>
              <label className="slider-label">Indoor</label>
              <Slider
                value={state.indoorTemp}
                min={15}
                max={45}
                step={0.5}
                marks={[r.FAN_OFF_BELOW, r.FAN_ON_ABOVE]}
                format={(v) => `${Number(v).toFixed(1)} °C`}
                onCommit={(v) => run('POST', '/api/sim/temperature', { indoor: v })}
              />
              <label className="slider-label">Outdoor</label>
              <Slider
                value={state.outdoorTemp}
                min={15}
                max={45}
                step={0.5}
                format={(v) => `${Number(v).toFixed(1)} °C`}
                onCommit={(v) => run('POST', '/api/sim/temperature', { outdoor: v })}
              />
              <p className="muted small">Marks: fan stops below {r.FAN_OFF_BELOW} °C, starts above {r.FAN_ON_ABOVE} °C (AWAY only).</p>
            </section>
          </div>

          <section className="card">
            <header className="card-head">
              <span className="card-title"><Zap size={16} /> Household power limit</span>
              <span className={`pill ${state.highPower ? 'pill-warn' : 'pill-ok'}`}><Gauge size={12} /> {state.usage} W used · {usagePct}%</span>
            </header>
            <Slider
              value={state.powerLimit}
              min={r.MIN_POWER_LIMIT}
              max={10000}
              step={100}
              marks={[state.usage]}
              format={(v) => `${Number(v).toLocaleString()} W`}
              onCommit={(v) => run('POST', '/api/sim/power-limit', { limit: v })}
            />
            <div className="inline">
              {[2000, 3000, 5000, 8000].map((x) => (
                <button key={x} className={`chip ${state.powerLimit === x ? 'on' : ''}`} onClick={() => run('POST', '/api/sim/power-limit', { limit: x })}>
                  {x.toLocaleString()} W
                </button>
              ))}
            </div>
            <p className="muted small">Lowering the limit below current usage pauses the lowest-priority devices into the waiting queue.</p>
          </section>

          <ModeCard state={state} run={run} />
          <DeviceMatrix state={state} run={run} onSelect={onSelect} />
        </div>

        <div className="side sticky">
          <QueuePanel state={state} onSelect={onSelect} />
          <ActivityFeed log={state.log} limit={18} title="What the system did" />
        </div>
      </div>
    </>
  );
}
