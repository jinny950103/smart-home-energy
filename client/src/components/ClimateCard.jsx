import { Thermometer, ArrowUp, ArrowDown, Fan, Sun } from 'lucide-react';
import { usePrevious } from '../hooks.js';
import { useLanguage } from '../i18n.jsx';

const MIN = 15;
const MAX = 45;
const pos = (t) => `${((Math.max(MIN, Math.min(MAX, t)) - MIN) / (MAX - MIN)) * 100}%`;

export default function ClimateCard({ state }) {
  const { t } = useLanguage();
  const prev = usePrevious(state.indoorTemp);
  const trend = state.indoorTemp > prev ? 'up' : state.indoorTemp < prev ? 'down' : null;
  const fan = state.devices.find((d) => d.type === 'fan');
  const { FAN_ON_ABOVE: on, FAN_OFF_BELOW: off } = state.rules;
  const hot = state.indoorTemp > on;

  return (
    <section className="card climate-card">
      <div className="eyebrow">
        <Thermometer size={14} /> {t('Climate')}
        {fan && (
          <span className={`pill ${fan.state === 'RUNNING' ? 'pill-info' : ''}`}>
            <Fan size={12} className={fan.state === 'RUNNING' ? 'spin' : ''} /> {t('Fan')} {t(fan.state === 'RUNNING' ? 'Running' : 'Off')}
          </span>
        )}
      </div>
      <div className="temps">
        <div className={`temp-big ${hot ? 'hot' : ''}`}>
          <span className="mono">{state.indoorTemp.toFixed(1)}</span>
          <small>°C</small>
          {trend === 'up' && <ArrowUp size={18} className="trend up" />}
          {trend === 'down' && <ArrowDown size={18} className="trend down" />}
          <div className="muted small">{t('Indoor')}</div>
        </div>
        <div className="temp-small">
          <Sun size={16} />
          <span className="mono">{state.outdoorTemp.toFixed(1)} °C</span>
          <div className="muted small">{t('Outdoor')}</div>
        </div>
      </div>
      <div className="thermo">
        <div className="thermo-band" style={{ left: pos(off), width: `calc(${pos(on)} - ${pos(off)})` }} title={t('Fan hysteresis band')} />
        <span className="thermo-tick lo" style={{ left: pos(off) }}><b>{off}°</b></span>
        <span className="thermo-tick hi" style={{ left: pos(on) }}><b>{on}°</b></span>
        <span className="thermo-dot outdoor" style={{ left: pos(state.outdoorTemp) }} title={t('Outdoor')} />
        <span className="thermo-dot indoor" style={{ left: pos(state.indoorTemp) }} title={t('Indoor')} />
      </div>
      <p className="muted small climate-note">{t('While away, the fan starts above {on} °C and stops below {off} °C.', { on, off })}</p>
    </section>
  );
}
