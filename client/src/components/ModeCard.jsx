import { useState } from 'react';
import { ShowerHead, Snowflake, ArrowRight, House } from 'lucide-react';
import { MODE_META, Modal } from '../ui.jsx';
import { useLanguage } from '../i18n.jsx';

const FLOW = ['HOME', 'AWAY', 'RETURNING'];

function ReturnModal({ onPick, onClose }) {
  const { t } = useLanguage();
  const Option = ({ id, Icon, title, steps, text }) => (
    <button className="choice" onClick={() => onPick(id)}>
      <span className={`choice-icon c-${id}`}><Icon size={26} /></span>
      <strong>{title}</strong>
      <span className="muted small">{text}</span>
      <span className="mini-timeline">
        {steps.map(([label, cls, flex], i) => (
          <span key={i} className={`mini-step ${cls}`} style={{ flex }}>{label}</span>
        ))}
      </span>
    </button>
  );
  return (
    <Modal title={t('Return Home — what first?')} onClose={onClose}>
      <p className="muted">
        {t('The water heater (4000 W) and air conditioner (2500 W) cannot run together under the 5000 W limit. Pick the order.')}
      </p>
      <div className="choices">
        <Option
          id="shower"
          Icon={ShowerHead}
          title={t('Shower first')}
          text={t('Hot water is ready first; cooling starts after.')}
          steps={[[`${t('Water heater')} 20m`, 'wh', 20], ['AC →', 'ac', 14]]}
        />
        <Option
          id="cool"
          Icon={Snowflake}
          title={t('Cool first')}
          text={t('Pre-cool the home, heat water, then keep cooling.')}
          steps={[[`AC 15m`, 'ac', 15], [`${t('Water heater')} 20m`, 'wh', 20], ['AC →', 'ac', 10]]}
        />
      </div>
    </Modal>
  );
}

const HEADLINE = {
  HOME: 'Everyone is home',
  AWAY: 'The house is empty',
  RETURNING: 'Getting the house ready',
};

export default function ModeCard({ state, run }) {
  const { t } = useLanguage();
  const [picking, setPicking] = useState(false);
  const m = state.mode;
  const idx = FLOW.indexOf(m);

  return (
    <section className={`card mode-card m-${m}`}>
      <div className="eyebrow"><House size={14} /> {t('Household mode')}</div>
      <h2 key={`t-${m}`} className="mode-title swap-in">{t(HEADLINE[m])}</h2>
      <p key={`h-${m}`} className="mode-hint swap-in delay-1">
        {m === 'HOME' && t('Leaving applies each device’s away policy: keep, turn off, or finish its job first.')}
        {m === 'AWAY' && t('The ventilation fan follows indoor temperature while you are away.')}
        {m === 'RETURNING' && t('Preparing the home. Press Arrived when you get in.')}
      </p>
      <ol className="flow" aria-label={t('Mode sequence')}>
        {FLOW.map((id, i) => {
          const { Icon, label } = MODE_META[id];
          return (
            <li key={id === m ? `${id}-now` : id} className={`flow-item ${id === m ? 'current' : ''} ${i < idx ? 'past' : ''} m-${id}`} aria-current={id === m ? 'step' : undefined}>
              <span className="flow-icon"><Icon size={15} /></span>
              <span className="flow-label">{t(label)}</span>
              {i < FLOW.length - 1 && <ArrowRight size={13} className="flow-arrow" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
      <div key={`a-${m}`} className="mode-actions swap-in delay-2">
        {m === 'HOME' && (
          <button className="btn primary lg" onClick={() => run('POST', '/api/mode/leave')}>
            {t('Leave Home')} <ArrowRight size={16} />
          </button>
        )}
        {m === 'AWAY' && (
          <>
            <button className="btn primary lg" onClick={() => setPicking(true)}>{t('Return Home…')} <ArrowRight size={16} /></button>
            <button className="btn ghost lg" onClick={() => run('POST', '/api/mode/arrive')}>{t('Arrived')}</button>
          </>
        )}
        {m === 'RETURNING' && (
          <>
            <button className="btn primary lg" onClick={() => run('POST', '/api/mode/arrive')}>{t('Arrived')} <ArrowRight size={16} /></button>
            <button className="btn ghost lg" onClick={() => run('POST', '/api/mode/leave')}>{t('Leave again')}</button>
          </>
        )}
      </div>
      {picking && (
        <ReturnModal
          onClose={() => setPicking(false)}
          onPick={async (preference) => {
            setPicking(false);
            await run('POST', '/api/mode/return', { preference });
          }}
        />
      )}
    </section>
  );
}

export { ReturnModal };
