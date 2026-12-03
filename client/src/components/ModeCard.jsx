import { useState } from 'react';
import { ShowerHead, Snowflake, ArrowRight, House } from 'lucide-react';
import { MODE_META, Modal } from '../ui.jsx';

const FLOW = ['HOME', 'AWAY', 'RETURNING'];

function ReturnModal({ onPick, onClose }) {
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
    <Modal title="Return Home — what first?" onClose={onClose}>
      <p className="muted">
        The water heater (4000 W) and air conditioner (2500 W) cannot run together under the 5000 W limit. Pick the order.
      </p>
      <div className="choices">
        <Option
          id="shower"
          Icon={ShowerHead}
          title="Shower first"
          text="Hot water is ready first; cooling starts after."
          steps={[['Water heater 20m', 'wh', 20], ['AC →', 'ac', 14]]}
        />
        <Option
          id="cool"
          Icon={Snowflake}
          title="Cool first"
          text="Pre-cool the home, heat water, then keep cooling."
          steps={[['AC 15m', 'ac', 15], ['Water heater 20m', 'wh', 20], ['AC →', 'ac', 10]]}
        />
      </div>
    </Modal>
  );
}

export default function ModeCard({ state, run }) {
  const [picking, setPicking] = useState(false);
  const m = state.mode;
  const idx = FLOW.indexOf(m);

  return (
    <section className="card mode-card">
      <header className="card-head">
        <span className="card-title"><House size={16} /> Household mode</span>
      </header>
      <div className="flow">
        {FLOW.map((id, i) => {
          const { Icon, label } = MODE_META[id];
          return (
            <div key={id} className="flow-item-wrap">
              <div className={`flow-item ${id === m ? 'current' : ''} ${i < idx ? 'past' : ''} m-${id}`}>
                <span className="flow-icon"><Icon size={20} /></span>
                <span>{label}</span>
              </div>
              {i < FLOW.length - 1 && <ArrowRight size={14} className="flow-arrow" />}
            </div>
          );
        })}
      </div>
      <div className="mode-actions">
        {m === 'HOME' && (
          <button className="btn primary lg" onClick={() => run('POST', '/api/mode/leave')}>
            Leave Home
          </button>
        )}
        {m === 'AWAY' && (
          <>
            <button className="btn primary lg" onClick={() => setPicking(true)}>Return Home…</button>
            <button className="btn ghost" onClick={() => run('POST', '/api/mode/arrive')}>Arrived</button>
          </>
        )}
        {m === 'RETURNING' && (
          <>
            <button className="btn primary lg" onClick={() => run('POST', '/api/mode/arrive')}>Arrived</button>
            <button className="btn ghost" onClick={() => run('POST', '/api/mode/leave')}>Leave again</button>
          </>
        )}
      </div>
      <p className="muted small mode-hint">
        {m === 'HOME' && 'Leaving applies each device’s away policy: keep, turn off, or finish its job first.'}
        {m === 'AWAY' && 'The ventilation fan follows indoor temperature while you are away.'}
        {m === 'RETURNING' && 'Preparing the home. Press Arrived when you get in.'}
      </p>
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
