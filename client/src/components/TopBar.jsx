import { Play, Pause, FastForward } from 'lucide-react';
import { MODE_META } from '../ui.jsx';

export function ClockControls({ state, run, compact = false }) {
  const { paused, speed } = state.clock;
  return (
    <div className={`clock ${compact ? 'compact' : ''}`}>
      <div className="clock-time">
        <span className={`clock-dot ${paused ? '' : 'live'}`} />
        <span className="mono">{state.time}</span>
      </div>
      <button
        className="icon-btn solid"
        title={paused ? 'Resume clock' : 'Pause clock'}
        onClick={() => run('POST', '/api/sim/clock', { paused: !paused })}
      >
        {paused ? <Play size={16} /> : <Pause size={16} />}
      </button>
      <div className="seg">
        {[1, 10].map((s) => (
          <button key={s} className={speed === s ? 'on' : ''} onClick={() => run('POST', '/api/sim/clock', { speed: s })}>
            ×{s}
          </button>
        ))}
      </div>
      <button className="btn ghost sm skip-btn" title="Skip forward 10 simulated minutes" onClick={() => run('POST', '/api/sim/skip', { minutes: 10 })}>
        <FastForward size={14} /> <span>10 min</span>
      </button>
    </div>
  );
}

export default function TopBar({ title, hint, state, run }) {
  const { Icon, label } = MODE_META[state.mode];
  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="topbar-titles">
          <h1>{title}</h1>
          {hint && <p>{hint}</p>}
        </div>
        <span className={`mode-chip m-${state.mode} topbar-mode`}>
          <Icon size={14} /> {label}
        </span>
      </div>
      <ClockControls state={state} run={run} />
    </header>
  );
}
