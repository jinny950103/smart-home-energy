import { Car, Check } from 'lucide-react';
import { DeviceIcon } from '../ui.jsx';
import { useLanguage } from '../i18n.jsx';

// Visualises the R5 return plan as a sequence of steps with live progress.
export default function PlanTimeline({ state }) {
  const { t } = useLanguage();
  const plan = state.returnPlan;
  if (!plan) return null;
  const byId = (id) => state.devices.find((d) => d.id === id);
  const wh = byId(plan.waterHeaterId);
  const ac = byId(plan.acId);
  const { SHOWER_MINUTES: S, COOL_MINUTES: C } = state.rules;

  const steps =
    plan.preference === 'shower'
      ? [
          { dev: wh, label: `${t('Water heater')} · ${S} ${t('min')}`, status: plan.phase === 'SHOWER' ? 'active' : 'done', timed: true },
          { dev: ac, label: `${t('Air conditioner')} · ${t('keeps running')}`, status: 'next' },
        ]
      : [
          { dev: ac, label: `${t('Air conditioner')} · ${C} ${t('min')}`, status: plan.phase === 'COOL' ? 'active' : 'done', timed: true },
          { dev: wh, label: `${t('Water heater')} · ${S} ${t('min')}`, status: plan.phase === 'SHOWER' ? 'active' : 'next', timed: true },
          { dev: ac, label: `${t('Air conditioner')} · ${t('keeps running')}`, status: 'next' },
        ];

  return (
    <section className="card plan">
      <header className="card-head">
        <span className="card-title"><Car size={16} /> {t('Return plan')} · {t(plan.label)}</span>
        <span className="pill pill-info">{t('Preparing home')}</span>
      </header>
      <ol className="plan-steps">
        {steps.map((s, i) => {
          const d = s.dev;
          const progress =
            s.status === 'done' ? 1 : s.status === 'active' && d?.jobTotal ? 1 - (d.remaining ?? 0) / d.jobTotal : 0;
          return (
            <li key={i} className={`plan-step ${s.status}`}>
              <span className="plan-dot">{s.status === 'done' ? <Check size={14} /> : d ? <DeviceIcon type={d.type} size={14} /> : i + 1}</span>
              <div className="plan-info">
                <strong>{s.label}</strong>
                <span className="muted small">
                  {s.status === 'done' && t('Done')}
                  {s.status === 'active' && d && (d.state === 'RUNNING' ? `${d.remaining ?? '—'} ${t('min left')}` : t(d.state))}
                  {s.status === 'next' && d && `${t('Now:')} ${t(d.state)}`}
                </span>
                {s.timed && (
                  <div className="bar"><div className="bar-fill" style={{ width: `${progress * 100}%` }} /></div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
