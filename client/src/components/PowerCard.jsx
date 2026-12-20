import { useEffect, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import { useAnimatedNumber } from '../hooks.js';
import { deviceColor, isOn } from '../ui.jsx';
import { useLanguage } from '../i18n.jsx';

// Household power: one big number and a capacity meter split by device.
export default function PowerCard({ state, onSelect }) {
  const { t } = useLanguage();
  const powered = state.devices.filter(isOn).sort((a, b) => b.draw - a.draw);
  const ratio = state.usage / state.powerLimit;
  const level = ratio >= 0.95 ? 'crit' : state.highPower ? 'high' : 'ok';
  const shown = useAnimatedNumber(state.usage);
  const warnAt = state.rules.WARNING_RATIO * 100;
  // Count each time usage crosses the 80% line upward, to replay a short pulse.
  const [crossings, setCrossings] = useState(0);
  const wasHigh = useRef(state.highPower);
  useEffect(() => {
    if (state.highPower && !wasHigh.current) setCrossings((n) => n + 1);
    wasHigh.current = state.highPower;
  }, [state.highPower]);

  return (
    <section className={`card power-card lvl-${level}`}>
      <div className="eyebrow">
        <Zap size={14} /> {t('Household power')}
        <span className={`pill ${state.highPower ? 'pill-warn' : 'pill-ok'}`}>{state.available.toLocaleString()} W {t('free')}</span>
      </div>
      <div className="power-figure">
        <span key={`n-${crossings}`} className={`big-num ${crossings ? 'num-bump' : ''}`}>{Math.round(shown).toLocaleString()}</span>
        <span className="big-unit">W</span>
        <span className="power-of">of {state.powerLimit.toLocaleString()} W · {Math.round(ratio * 100)}%</span>
      </div>
      <div className="meter" role="img" aria-label={t('Using {usage} of {limit} watts', { usage: state.usage, limit: state.powerLimit })}>
        <div className="meter-track">
          {powered.map((d) => (
            <button
              key={d.id}
              className="meter-seg"
              style={{ width: `${(d.draw / state.powerLimit) * 100}%`, background: deviceColor(state.devices, d.id) }}
              title={`${t(d.name)}: ${d.draw} W${d.level === 'ECO' ? ` (${t('reduced level')})` : ''}`}
              onClick={() => onSelect(d.id)}
            />
          ))}
        </div>
        <span key={`m-${crossings}`} className={`meter-mark ${crossings ? 'mark-pulse' : ''}`} style={{ left: `${warnAt}%` }} title={t('Warning at {watts} W', { watts: state.warningThreshold })} />
      </div>
      <div className="meter-scale">
        <span>0</span>
        <span className="meter-scale-warn" style={{ left: `${warnAt}%` }}>80% · {state.warningThreshold.toLocaleString()}</span>
        <span>{state.powerLimit.toLocaleString()} W</span>
      </div>
      <ul className="legend">
        {powered.map((d) => (
          <li key={d.id} onClick={() => onSelect(d.id)}>
            <i style={{ background: deviceColor(state.devices, d.id) }} />
            <span>{t(d.name)}</span>
            <span className="mono">{d.draw.toLocaleString()} W</span>
          </li>
        ))}
        {!powered.length && <li className="muted">{t('Nothing is using power.')}</li>}
      </ul>
    </section>
  );
}
