import { Thermometer, ArrowUp, ArrowDown, Fan, Sun } from 'lucide-react';
import { usePrevious } from '../hooks.js';

const MIN = 15;
const MAX = 45;
const pos = (t) => `${((Math.max(MIN, Math.min(MAX, t)) - MIN) / (MAX - MIN)) * 100}%`;

export default function ClimateCard({ state }) {
  const prev = usePrevious(state.indoorTemp);
  const trend = state.indoorTemp > prev ? 'up' : state.indoorTemp < prev ? 'down' : null;
  const fan = state.devices.find((d) => d.type === 'fan');
  const { FAN_ON_ABOVE: on, FAN_OFF_BELOW: off } = state.rules;
  const hot = state.indoorTemp > on;

  return (
    <section className="card climate-card">
      <header className="card-head">
        <span className="card-title"><Thermometer size={16} /> Climate</span>
        {fan && (
          <span className={`pill ${fan.state === 'RUNNING' ? 'pill-info' : ''}`}>
            <Fan size={12} className={fan.state === 'RUNNING' ? 'spin' : ''} /> Fan {fan.state.toLowerCase()}
          </span>
        )}
      </header>
      <div className="temps">
        <div className={`temp-big ${hot ? 'hot' : ''}`}>
          <span className="mono">{state.indoorTemp.toFixed(1)}</span>
          <small>°C</small>
          {trend === 'up' && <ArrowUp size={18} className="trend up" />}
          {trend === 'down' && <ArrowDown size={18} className="trend down" />}
          <div className="muted small">Indoor</div>
        </div>
        <div className="temp-small">
          <Sun size={16} />
          <span className="mono">{state.outdoorTemp.toFixed(1)} °C</span>
          <div className="muted small">Outdoor</div>
        </div>
      </div>
      <div className="thermo">
        <div className="thermo-band" style={{ left: pos(off), width: `calc(${pos(on)} - ${pos(off)})` }} title="Fan hysteresis band" />
        <span className="thermo-tick lo" style={{ left: pos(off) }}><b>{off}°</b></span>
        <span className="thermo-tick hi" style={{ left: pos(on) }}><b>{on}°</b></span>
        <span className="thermo-dot outdoor" style={{ left: pos(state.outdoorTemp) }} title="Outdoor" />
        <span className="thermo-dot indoor" style={{ left: pos(state.indoorTemp) }} title="Indoor" />
      </div>
      <p className="muted small">While away, the fan starts above {on} °C and stops below {off} °C.</p>
    </section>
  );
}
