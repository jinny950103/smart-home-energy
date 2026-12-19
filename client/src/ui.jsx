import {
  Refrigerator, AirVent, Lightbulb, WashingMachine, Flame, Fan, Plug,
  Sofa, Bed, CookingPot, Bath, DoorClosed,
  House, DoorOpen, Car, Zap, ListOrdered, Wrench, Thermometer, Settings,
  TriangleAlert, ScrollText, Sparkles, X, CalendarClock, Gauge,
} from 'lucide-react';
import { useEscape } from './hooks.js';
import { useLanguage } from './i18n.jsx';

export const DEVICE_ICON = {
  fridge: Refrigerator,
  ac: AirVent,
  light: Lightbulb,
  washer: WashingMachine,
  water_heater: Flame,
  fan: Fan,
  other: Plug,
};

export function DeviceIcon({ type, ...props }) {
  const Icon = DEVICE_ICON[type] ?? Plug;
  return <Icon {...props} />;
}

const ROOM_ICONS = [
  [/living|lounge|客廳/i, Sofa],
  [/bed|臥/i, Bed],
  [/kitchen|廚/i, CookingPot],
  [/bath|浴/i, Bath],
];
export function RoomIcon({ name, ...props }) {
  const Icon = ROOM_ICONS.find(([re]) => re.test(name))?.[1] ?? DoorClosed;
  return <Icon {...props} />;
}

export const MODE_META = {
  HOME: { label: 'At home', Icon: House },
  AWAY: { label: 'Away', Icon: DoorOpen },
  RETURNING: { label: 'Returning', Icon: Car },
};

export const LOG_META = {
  MODE: { Icon: House, label: 'Mode' },
  DEVICE: { Icon: Zap, label: 'Device' },
  QUEUE: { Icon: ListOrdered, label: 'Queue' },
  PLAN: { Icon: Car, label: 'Return plan' },
  POWER: { Icon: Zap, label: 'Power' },
  FAULT: { Icon: Wrench, label: 'Fault' },
  ENV: { Icon: Thermometer, label: 'Environment' },
  SCHEDULE: { Icon: CalendarClock, label: 'Schedule' },
  DEMAND: { Icon: Gauge, label: 'Demand response' },
  CONFIG: { Icon: Settings, label: 'Config' },
  REJECTED: { Icon: TriangleAlert, label: 'Rejected' },
  SYSTEM: { Icon: ScrollText, label: 'System' },
};
export const LogIcon = ({ type, ...p }) => {
  const Icon = LOG_META[type]?.Icon ?? Sparkles;
  return <Icon {...p} />;
};

export const STATE_LABEL = {
  OFF: 'Off',
  RUNNING: 'Running',
  WAITING: 'Waiting',
  FINISHING: 'Finishing',
  FAULT: 'Fault',
};

// Remounts (and pops) whenever the state changes.
export function StateBadge({ state }) {
  const { t } = useLanguage();
  return <span key={state} className={`badge st-${state} badge-pop`}>{t(STATE_LABEL[state])}</span>;
}

// "Auto · R4" tag shown for a moment when a rule changed the device (see autoFlash.js).
export function AutoTag({ flash }) {
  const { t } = useLanguage();
  if (!flash) return null;
  return <span key={flash.seq} className={`auto-tag tone-${flash.tone}`} title={t('Changed by the system, not by you')}>{flash.text}</span>;
}

// R11: shown next to the state when a device runs at its reduced level.
export function LevelBadge({ device: d }) {
  const { t } = useLanguage();
  if (d.level !== 'ECO' || !(d.state === 'RUNNING' || d.state === 'FINISHING')) return null;
  return <span className="badge lvl-eco" title={t('Reduced level: {eco} W instead of {power} W (R11)', { eco: d.ecoPower, power: d.power })}>{t('Eco')}</span>;
}

// Watts a device draws now (reduced level counts), or its full power when off.
export const shownWatts = (d) => (d.draw ? d.draw : d.power);
export const minNeed = (d) => d.ecoPower ?? d.power;

export const isOn = (d) => d.state === 'RUNNING' || d.state === 'FINISHING';

// Toggle switch: on = running/finishing/waiting. Clicking calls onToggle(next).
export function Switch({ checked, pending, disabled, onToggle, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`switch ${checked ? 'on' : ''} ${pending ? 'pending' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle(!checked);
      }}
    >
      <span className="knob" />
    </button>
  );
}

// Circular progress ring around a device icon for timed jobs.
export function JobRing({ remaining, total, size = 52 }) {
  if (remaining == null || !total) return null;
  const r = size / 2 - 3;
  const c = 2 * Math.PI * r;
  const done = Math.max(0, Math.min(1, 1 - remaining / total));
  return (
    <svg className="job-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={size / 2} cy={size / 2} r={r} className="job-ring-bg" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        className="job-ring-fg"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - done)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

export function Modal({ title, onClose, children, wide = false }) {
  const { t } = useLanguage();
  useEscape(onClose);
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className={`modal ${wide ? 'wide' : ''}`} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label={t('Close')}><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const DEVICE_COLORS = ['#2ba471', '#3a72d6', '#f0a12b', '#e2642f', '#8a63e0', '#1b93a3', '#e0679b', '#7bb03a', '#6b7280', '#c25fd0'];
export const deviceColor = (devices, id) => DEVICE_COLORS[Math.max(0, devices.findIndex((d) => d.id === id)) % DEVICE_COLORS.length];
