import { Play, Pause, FastForward } from 'lucide-react';
import { MODE_META } from '../ui.jsx';
import { LanguageSwitch, useLanguage } from '../i18n.jsx';

export function ClockControls({ state, run, compact = false }) {
  const { t } = useLanguage();
  const { paused, speed } = state.clock;
  return (
    <div className={`clock ${compact ? 'compact' : ''}`}>
      <div className="clock-time">
        <span className={`clock-dot ${paused ? '' : 'live'}`} />
        <span className="mono">{state.time}</span>
      </div>
      <button
        className="icon-btn solid"
        title={t(paused ? 'Resume clock' : 'Pause clock')}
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
      <button className="btn ghost sm skip-btn" title={t('Skip forward 10 simulated minutes')} onClick={() => run('POST', '/api/sim/skip', { minutes: 10 })}>
        <FastForward size={14} /> <span>{t('10 min')}</span>
      </button>
    </div>
  );
}

export default function TopBar({ title, hint, state, run }) {
  const { t } = useLanguage();
  const { Icon, label } = MODE_META[state.mode];
  const powerPct = Math.min(100, (state.usage / state.powerLimit) * 100);
  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="topbar-titles">
          <h1>{title}</h1>
          {hint && <p>{hint}</p>}
        </div>
        <span className={`mode-chip m-${state.mode} topbar-mode`}>
          <Icon size={14} /> {t(label)}
        </span>
      </div>
      <ClockControls state={state} run={run} />
      <div className={`topbar-mobile-power ${state.highPower ? 'high' : ''}`} aria-label={t('目前用電 {usage} W，共 {limit} W，{percent}%', { usage: state.usage, limit: state.powerLimit, percent: Math.round(powerPct) })}>
        <span>{t('用電')}</span>
        <strong className="mono">{state.usage.toLocaleString()} W</strong>
        <span className="topbar-power-limit">/ {state.powerLimit.toLocaleString()} W</span>
        <span className="topbar-power-track" aria-hidden="true"><span style={{ width: `${powerPct}%` }} /></span>
        <span className="topbar-power-percent">{Math.round(powerPct)}%</span>
      </div>
      <LanguageSwitch className="language-switch-mobile" />
    </header>
  );
}
