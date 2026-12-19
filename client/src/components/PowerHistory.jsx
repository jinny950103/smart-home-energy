import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Activity, House, Wrench, CalendarClock, Car, ListOrdered, Factory } from 'lucide-react';
import { useLanguage } from '../i18n.jsx';

const WINDOWS = [60, 120, 240];
const H = 230;
const PAD = { top: 16, right: 64, bottom: 28, left: 52 };

export function fmtMinute(minute) {
  const m = ((minute % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

// Events worth marking on the timeline, taken from the event log.
const EVENT_KIND = [
  [(l) => l.type === 'MODE', 'mode', House],
  [(l) => l.type === 'FAULT' && l.decision !== 'Repaired', 'fault', Wrench],
  [(l) => l.type === 'SCHEDULE' && l.decision !== 'Schedule skipped', 'schedule', CalendarClock],
  [(l) => l.type === 'PLAN' && l.decision.startsWith('Return plan started'), 'plan', Car],
  [(l) => l.type === 'QUEUE' && l.reason.startsWith('Load shedding'), 'shed', ListOrdered],
  [(l) => l.type === 'DEMAND', 'demand', Factory],
];
function eventKind(l) {
  const hit = EVENT_KIND.find(([test]) => test(l));
  return hit ? { kind: hit[1], Icon: hit[2] } : null;
}

// Step path: the value holds until the next sample.
function stepPath(points, x, y, key, endMinute) {
  if (!points.length) return '';
  let d = `M${x(points[0].minute)},${y(points[0][key])}`;
  for (let i = 1; i < points.length; i++) d += `H${x(points[i].minute)}V${y(points[i][key])}`;
  return `${d}H${x(endMinute)}`;
}

export default function PowerHistory({ state }) {
  const { t } = useLanguage();
  const [win, setWin] = useState(120);
  const [hover, setHover] = useState(null);
  const wrap = useRef(null);
  const [W, setW] = useState(800);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const now = state.minute;
  const hist = state.history;
  const first = hist[0]?.minute ?? now;
  const x0 = Math.max(now - win, first);
  const x1 = Math.max(now, x0 + 30);
  // Keep the last point before the window so the line starts at the left edge.
  const points = useMemo(() => {
    const inside = hist.filter((h) => h.minute >= x0);
    const before = hist.filter((h) => h.minute < x0).pop();
    return before ? [{ ...before, minute: x0 }, ...inside] : inside;
  }, [hist, x0]);

  const maxVal = Math.max(...points.map((p) => Math.max(p.usage, p.limit)), state.powerLimit);
  const yMax = Math.ceil((maxVal * 1.08) / 1000) * 1000;
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const x = (m) => PAD.left + ((m - x0) / (x1 - x0)) * iw;
  const y = (v) => PAD.top + ih - (v / yMax) * ih;

  const usageLine = stepPath(points, x, y, 'usage', now);
  const area = usageLine ? `${usageLine}V${y(0)}H${x(points[0].minute)}Z` : '';
  const limitLine = stepPath(points, x, y, 'limit', x1);
  const warnPoints = points.map((p) => ({ ...p, warn: p.limit * state.rules.WARNING_RATIO }));
  const warnLine = stepPath(warnPoints, x, y, 'warn', x1);

  const yTicks = [];
  const yStep = yMax <= 4000 ? 1000 : yMax <= 10000 ? 2000 : 5000;
  for (let v = 0; v <= yMax; v += yStep) yTicks.push(v);
  const xStep = win <= 60 ? 10 : win <= 120 ? 20 : 30;
  const xTicks = [];
  for (let m = Math.ceil(x0 / xStep) * xStep; m <= x1; m += xStep) xTicks.push(m);

  const events = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const l of [...state.log].reverse()) {
      if (l.minute < x0 || l.minute > now) continue;
      const k = eventKind(l);
      if (!k) continue;
      const key = `${l.minute}-${k.kind}-${l.deviceId ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...l, ...k });
    }
    return out;
  }, [state.log, x0, now]);

  const last = points[points.length - 1];
  // Right-hand labels for the two reference lines; keep them at least 13 px apart.
  const curLimit = last?.limit ?? state.powerLimit;
  const labelY = { limit: y(curLimit) + 4, warn: y(curLimit * state.rules.WARNING_RATIO) + 4 };
  if (labelY.warn - labelY.limit < 13) labelY.warn = labelY.limit + 13;
  const peak = points.reduce((m, p) => Math.max(m, p.usage), 0);

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const m = Math.round(x0 + ((px - PAD.left) / iw) * (x1 - x0));
    if (m < x0 || m > now) return setHover(null);
    const p = [...points].reverse().find((q) => q.minute <= m) ?? points[0];
    const evs = events.filter((ev) => ev.minute === m);
    setHover({ m, p, evs, px });
  };

  return (
    <section className="card history-card">
      <header className="card-head">
        <span className="card-title"><Activity size={16} /> {t('Household power over time')}</span>
        <div className="history-meta">
          <span className="muted small">{t('Peak')} <b className="mono">{peak.toLocaleString()} W</b></span>
          <div className="seg" role="group" aria-label={t('Time window')}>
            {WINDOWS.map((w) => (
              <button key={w} className={win === w ? 'on' : ''} onClick={() => setWin(w)}>{w / 60}h</button>
            ))}
          </div>
        </div>
      </header>
      <div className="history-plot" ref={wrap}>
        <svg
          width={W}
          height={H}
          role="img"
          aria-label={t('Household power from {start} to {end}: now {usage} W, peak {peak} W, limit {limit} W', { start: fmtMinute(x0), end: fmtMinute(now), usage: last?.usage ?? 0, peak, limit: state.powerLimit })}
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
        >
          <defs>
            <linearGradient id="histFill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={PAD.left + iw} y1={y(v)} y2={y(v)} className="h-grid" />
              <text x={PAD.left - 8} y={y(v) + 4} className="h-axis" textAnchor="end">{v === 0 ? '0' : `${v / 1000}k`}</text>
            </g>
          ))}
          {xTicks.map((m) => (
            <text key={m} x={x(m)} y={H - 8} className="h-axis" textAnchor="middle">{fmtMinute(m)}</text>
          ))}

          {events.map((ev) => (
            <line key={`l${ev.id}`} x1={x(ev.minute)} x2={x(ev.minute)} y1={PAD.top} y2={PAD.top + ih} className={`h-event ev-${ev.kind}`} />
          ))}

          <path d={area} fill="url(#histFill)" />
          <path d={warnLine} className="h-warn" />
          <path d={limitLine} className="h-limit" />
          <path d={usageLine} className="h-usage" />

          {last && <circle cx={x(now)} cy={y(last.usage)} r={4} className="h-now" />}
          <text x={PAD.left + iw + 6} y={labelY.limit} className="h-ref-label limit">{t('Limit')}</text>
          <text x={PAD.left + iw + 6} y={labelY.warn} className="h-ref-label warn">80%</text>

          {events.map((ev) => (
            <circle key={`d${ev.id}`} cx={x(ev.minute)} cy={PAD.top + ih} r={4} className={`h-event-dot ev-${ev.kind}`} />
          ))}

          {hover && (
            <g pointerEvents="none">
              <line x1={x(hover.m)} x2={x(hover.m)} y1={PAD.top} y2={PAD.top + ih} className="h-cross" />
              <circle cx={x(hover.m)} cy={y(hover.p.usage)} r={5} className="h-now" />
            </g>
          )}
        </svg>
        {hover && (
          <div className="h-tip" style={{ left: Math.min(Math.max(hover.px, 90), W - 120) }}>
            <div className="mono small muted">{fmtMinute(hover.m)}</div>
            <div><b className="mono">{hover.p.usage.toLocaleString()} W</b> <span className="muted small">{t('of {limit} W', { limit: hover.p.limit.toLocaleString() })}</span></div>
            {hover.evs.slice(0, 3).map((ev) => (
              <div key={ev.id} className="h-tip-ev small">
                <ev.Icon size={12} /> {ev.deviceName ? `${ev.deviceName}: ` : ''}{ev.decision}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="history-legend small muted">
        <span><i className="key usage" /> {t('Usage')}</span>
        <span><i className="key limit" /> {t('Power limit')}</span>
        <span><i className="key warn" /> {t('80% warning line')}</span>
        <span><i className="dot ev-mode" /> {t('Mode change')}</span>
        <span><i className="dot ev-plan" /> {t('Return plan')}</span>
        <span><i className="dot ev-schedule" /> {t('Schedule')}</span>
        <span><i className="dot ev-fault" /> {t('Fault')}</span>
        <span><i className="dot ev-shed" /> {t('Load shedding')}</span>
        <span><i className="dot ev-demand" /> {t('Demand response')}</span>
      </div>
    </section>
  );
}
