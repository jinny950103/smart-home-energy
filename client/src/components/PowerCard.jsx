import { Zap } from 'lucide-react';
import { useAnimatedNumber } from '../hooks.js';
import { deviceColor, isOn } from '../ui.jsx';

function Gauge({ usage, limit, ratio }) {
  const shown = useAnimatedNumber(usage);
  const pct = Math.max(0, Math.min(1, shown / limit));
  const R = 80;
  const len = Math.PI * R;
  const level = usage / limit >= 0.95 ? 'crit' : usage / limit >= ratio ? 'high' : 'ok';
  const a = Math.PI * (1 - ratio);
  const mark = { x1: 100 + (R - 12) * Math.cos(a), y1: 100 - (R - 12) * Math.sin(a), x2: 100 + (R + 12) * Math.cos(a), y2: 100 - (R + 12) * Math.sin(a) };
  return (
    <div className={`gauge g-${level}`}>
      <svg viewBox="0 0 200 112" width="100%">
        <defs>
          <linearGradient id="gaugeGrad" x1="0" x2="1">
            <stop offset="0%" stopColor="var(--g-from)" />
            <stop offset="100%" stopColor="var(--g-to)" />
          </linearGradient>
        </defs>
        <path d="M 20 100 A 80 80 0 0 1 180 100" className="gauge-track" />
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          className="gauge-fill"
          stroke="url(#gaugeGrad)"
          strokeDasharray={len}
          strokeDashoffset={len * (1 - pct)}
        />
        <line {...mark} className="gauge-mark" />
      </svg>
      <div className="gauge-center">
        <span className="gauge-value mono">{Math.round(shown).toLocaleString()}</span>
        <span className="gauge-unit">W of {limit.toLocaleString()} W</span>
      </div>
    </div>
  );
}

export default function PowerCard({ state, onSelect }) {
  const powered = state.devices.filter(isOn).sort((a, b) => b.draw - a.draw);
  const pct = Math.round((state.usage / state.powerLimit) * 100);
  return (
    <section className="card power-card">
      <header className="card-head">
        <span className="card-title"><Zap size={16} /> Household power</span>
        <span className={`pill ${state.highPower ? 'pill-warn' : 'pill-ok'}`}>{pct}% · {state.available.toLocaleString()} W free</span>
      </header>
      <Gauge usage={state.usage} limit={state.powerLimit} ratio={state.rules.WARNING_RATIO} />
      <div className="stack" aria-label="Power by device">
        {powered.map((d) => (
          <button
            key={d.id}
            className="stack-seg"
            style={{ width: `${(d.draw / state.powerLimit) * 100}%`, background: deviceColor(state.devices, d.id) }}
            title={`${d.name}: ${d.draw} W${d.level === 'ECO' ? ' (reduced level)' : ''}`}
            onClick={() => onSelect(d.id)}
          />
        ))}
        <span className="stack-mark" style={{ left: `${state.rules.WARNING_RATIO * 100}%` }} title={`Warning at ${state.warningThreshold} W`} />
      </div>
      <ul className="legend">
        {powered.map((d) => (
          <li key={d.id} onClick={() => onSelect(d.id)}>
            <i style={{ background: deviceColor(state.devices, d.id) }} />
            <span>{d.name}</span>
            <span className="mono">{d.draw} W</span>
          </li>
        ))}
        {!powered.length && <li className="muted">Nothing is using power.</li>}
      </ul>
    </section>
  );
}
