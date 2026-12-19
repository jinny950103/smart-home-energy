import { useEffect, useState } from 'react';
import { BookOpen, CircleCheck, CircleX, Radio } from 'lucide-react';
import { getJSON } from '../api.js';
import { useLanguage } from '../i18n.jsx';

// The behaviour rules as the specification states them, with what each one is doing right now.
const RULES = [
  {
    id: 'R1',
    title: 'Leaving home',
    when: 'The user presses "Leave Home" (from HOME or RETURNING).',
    then: 'Mode becomes AWAY. Each device follows its away policy: KEEP stays on, TURN_OFF turns off (also leaves the queue), FINISH_THEN_OFF finishes its running job (FINISHING), CONDITIONAL is decided by R3. Every action is logged with its reason.',
    live: (s) => (s.mode === 'AWAY' ? 'Mode is AWAY' : null),
  },
  {
    id: 'R2',
    title: 'Finish, then off',
    when: 'A FINISHING device’s remaining job time reaches 0.',
    then: 'It turns OFF and the log says "Job finished; turned off by away policy."',
    live: (s) => {
      const f = s.devices.filter((d) => d.state === 'FINISHING');
      return f.length ? f.map((d) => `${d.name}: ${d.remaining} min left`).join(', ') : null;
    },
  },
  {
    id: 'R3',
    title: 'Ventilation while away',
    when: 'Mode is AWAY and indoor temperature is above 32 °C / below 29 °C.',
    then: 'The ventilation fan starts / stops; between 29 and 32 °C it keeps its state. It turns off when AWAY ends. Indoor temperature changes every 10 simulated minutes (D2).',
    live: (s) => (s.mode === 'AWAY' ? `Indoor ${s.indoorTemp} °C · fan ${s.devices.find((d) => d.type === 'fan')?.state ?? '—'}` : null),
  },
  {
    id: 'R4',
    title: 'Power limit and waiting queue',
    when: 'Any device is asked to start, in any mode.',
    then: 'If current usage + its power fits under the limit it starts, otherwise it WAITS. When power is released, waiting devices are checked by priority (then arrival) and every one that fits starts. Usage never exceeds the limit.',
    live: (s) => (s.queue.length ? `${s.queue.length} device(s) waiting` : null),
  },
  {
    id: 'R5',
    title: 'Preparing to return',
    when: 'The user presses "Return Home" in AWAY mode and picks "Shower first" or "Cool first".',
    then: 'Mode becomes RETURNING. Shower first: water heater 20 min, then the AC runs. Cool first: AC 15 min, water heater 20 min, then AC again. "Arrived" sets HOME.',
    live: (s) => (s.returnPlan ? `${s.returnPlan.label} · phase ${s.returnPlan.phase}` : null),
  },
  {
    id: 'R6',
    title: 'Device failure',
    when: 'A fault is injected on a device.',
    then: 'It becomes FAULT, its power is cut, a warning is shown (URGENT for the refrigerator) and the freed power goes to waiting devices. "Repair" returns it to OFF without restarting it.',
    live: (s) => {
      const f = s.devices.filter((d) => d.state === 'FAULT');
      return f.length ? `${f.map((d) => d.name).join(', ')} in FAULT` : null;
    },
  },
  {
    id: 'R7',
    title: 'High power warning',
    when: 'Usage reaches 80% of the limit or more.',
    then: 'A yellow "High power usage" warning is shown and logged; it clears below 80%.',
    live: (s) => (s.highPower ? `${s.usage} W ≥ ${s.warningThreshold} W` : null),
  },
  {
    id: 'R8',
    title: 'Edge cases',
    when: 'Early arrival, manual stop while away, leaving with waiting devices, fault while waiting.',
    then: 'Arrived keeps device states; a FINISHING device turned off by the user stops at once; TURN_OFF devices leave the queue when leaving; a waiting device that fails leaves the queue.',
    live: () => null,
  },
  {
    id: 'R9',
    title: 'Configuration constraints',
    when: 'Rooms and devices are edited.',
    then: 'Power (and reduced power) can only change while the device is OFF. Deleting a device removes it from the queue and its schedules. A device that alone exceeds the limit is rejected, never queued. A room can be deleted only when empty.',
    live: () => null,
  },
  {
    id: 'R10',
    title: 'Schedules',
    when: 'The simulated clock reaches a schedule’s time (every day).',
    then: 'It acts like pressing on/off: "on" goes through R4 (start, wait, or reject). Skipped if the device is in FAULT, is controlled by the return plan, or — while AWAY — its policy is TURN_OFF or CONDITIONAL.',
    live: (s) => {
      const on = s.schedules.filter((x) => x.enabled).sort((a, b) => a.inMinutes - b.inMinutes);
      return on.length ? `Next: ${on[0].deviceName} at ${on[0].at}` : null;
    },
  },
  {
    id: 'R11',
    title: 'Reduced operating level',
    when: 'A device with a reduced level (the AC: 1500 W instead of 2500 W) does not fit at full power, or the limit is lowered.',
    then: 'It runs at the reduced level instead of waiting; on a lower limit, reducible devices drop to it before anything is paused. When nothing is waiting and the extra power fits, it returns to full. The AC cools 0.5 °C instead of 1 °C per step at the reduced level.',
    live: (s) => {
      const eco = s.devices.filter((d) => d.level === 'ECO' && d.draw > 0);
      return eco.length ? `${eco.map((d) => d.name).join(', ')} at reduced level` : null;
    },
  },
  {
    id: 'R12',
    title: 'Demand response',
    when: 'The utility (testing panel) asks to stay under a cap for N minutes.',
    then: 'The limit drops to the cap with R11 then load shedding; manual limit changes are blocked. When time is up (or it is ended) the normal limit returns and paused devices resume.',
    live: (s) => (s.demand ? `Cap ${s.demand.cap} W · ${s.demand.remaining} min left` : null),
  },
];

export default function RulesPage({ state }) {
  const { t } = useLanguage();
  const [checks, setChecks] = useState(null);
  useEffect(() => {
    getJSON('/api/checks').then(setChecks).catch(() => setChecks(null));
  }, []);
  const byRule = (id) => checks?.results.filter((c) => c.rules.includes(id)) ?? [];

  return (
    <>
      <section className="rules-hero">
        <div>
          <span className="eyebrow"><BookOpen size={14} /> {t('Specification')}</span>
          <h2>{t('Behavior rules')}</h2>
          <p className="muted">
            {t('Every rule the system follows, as written in the specification. Live marks rules acting right now; the chips are the Testing Guide scenarios that verify each rule (green = passing). Open the Testing Panel to run or load them.')}
          </p>
        </div>
        {checks && (
          <div className={`rules-score ${checks.passed === checks.total ? 'ok' : 'bad'}`}>
            <strong className="mono">{checks.passed}/{checks.total}</strong>
            <span className="small">{t('scenarios pass')}</span>
          </div>
        )}
      </section>
      <div className="card rules-list">
        {RULES.map((r) => {
          const live = r.live(state);
          return (
            <article key={r.id} className={`rule ${live ? 'live' : ''}`}>
              <span className="rule-id mono">{r.id}</span>
              <div className="rule-main">
                <header className="rule-head">
                  <h3>{t(r.title)}</h3>
                  {live && <span className="rule-live"><Radio size={12} /> {t('Live')}</span>}
                </header>
                <dl className="rule-body">
                  <dt>{t('When')}</dt><dd>{r.when}</dd>
                  <dt>{t('Then')}</dt><dd>{r.then}</dd>
                </dl>
                {live && <div className="rule-now small">{live}</div>}
              </div>
              <div className="rule-checks">
                {byRule(r.id).map((c) => (
                  <a key={c.id} href="#testing" className={`rule-check ${c.pass ? 'ok' : 'bad'}`} title={c.title}>
                    {c.pass ? <CircleCheck size={12} /> : <CircleX size={12} />} {c.id}
                  </a>
                ))}
                {checks && !byRule(r.id).length && <span className="muted small">{t('No scenario')}</span>}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
