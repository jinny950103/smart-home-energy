import { useEffect, useState } from 'react';
import { ShieldCheck, Play, CircleCheck, CircleX, ChevronRight, Upload, LoaderCircle } from 'lucide-react';
import { getJSON } from '../api.js';

function CheckRow({ c, open, onToggle, run }) {
  return (
    <li className={`check ${c.pass ? 'pass' : 'fail'} ${open ? 'open' : ''}`}>
      <button className="check-head" onClick={onToggle} aria-expanded={open}>
        <ChevronRight size={16} className="chev" />
        {c.pass ? <CircleCheck size={18} className="ok-ic" /> : <CircleX size={18} className="bad-ic" />}
        <span className="check-id mono">{c.id}</span>
        <span className="check-title">{c.title}</span>
        <span className="check-rules">{c.rules.map((r) => <span key={r} className="rule-pill">{r}</span>)}</span>
        <span className="muted small check-count">
          {c.steps.reduce((n, s) => n + s.results.filter((r) => r.pass).length, 0)}/{c.steps.reduce((n, s) => n + s.results.length, 0)}
        </span>
      </button>
      {open && (
        <div className="check-body">
          <div className="check-initial">
            <span className="check-label">Initial condition</span>
            <span>{c.initial}</span>
            <button
              className="btn ghost sm"
              title="Apply this initial condition to the live system so you can do the steps yourself"
              onClick={() => run('POST', `/api/sim/check/${c.id}`, null, `${c.id} initial condition loaded`)}
            >
              <Upload size={13} /> Load in live system
            </button>
          </div>
          {c.setupError && <div className="check-error">Setup failed: {c.setupError}</div>}
          <ol className="check-steps">
            {c.steps.map((s, i) => (
              <li key={i}>
                <div className="check-action"><span className="step-no">{i + 1}</span> {s.action}</div>
                {s.error && <div className="check-error">Unexpected rejection: {s.error}</div>}
                <table className="expect-table">
                  <thead><tr><th>Expected behavior</th><th>Expected</th><th>Actual</th><th /></tr></thead>
                  <tbody>
                    {s.results.map((r, j) => (
                      <tr key={j} className={r.pass ? '' : 'miss'}>
                        <td>{r.label}</td>
                        <td className="mono">{r.expected}</td>
                        <td className="mono">{r.actual}</td>
                        <td>{r.pass ? <CircleCheck size={14} className="ok-ic" /> : <CircleX size={14} className="bad-ic" />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </li>
            ))}
          </ol>
        </div>
      )}
    </li>
  );
}

export default function SelfCheck({ run }) {
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState({});

  const runAll = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await getJSON('/api/checks');
      await new Promise((res) => setTimeout(res, 350)); // let the spinner register
      setReport(r);
      setOpen(Object.fromEntries(r.results.filter((c) => !c.pass).map((c) => [c.id, true])));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    runAll();
  }, []); // run once when the testing panel opens

  const allOpen = report && report.results.every((c) => open[c.id]);
  const ok = report && report.passed === report.total;

  return (
    <section className="card selfcheck">
      <header className="card-head wrap">
        <span className="card-title"><ShieldCheck size={16} /> Self-check · Testing Guide scenarios</span>
        <div className="inline tight">
          {report && (
            <button className="btn ghost sm" onClick={() => setOpen(allOpen ? {} : Object.fromEntries(report.results.map((c) => [c.id, true])))}>
              {allOpen ? 'Collapse all' : 'Expand all'}
            </button>
          )}
          <button className="btn primary" onClick={runAll} disabled={busy}>
            {busy ? <LoaderCircle size={15} className="spin" /> : <Play size={15} />} {report ? 'Run again' : 'Run all checks'}
          </button>
        </div>
      </header>
      <p className="muted small">
        Runs every scenario from the specification's Testing Guide on a fresh copy of the initial state and compares each expected behavior with what the
        system actually did. Your live system is not changed. Open a check and press <b>Load in live system</b> to do the same steps by hand.
      </p>
      {error && <div className="check-error">Could not run the checks: {error}</div>}
      {report && (
        <>
          <div className={`check-summary ${ok ? 'ok' : 'bad'}`}>
            {ok ? <CircleCheck size={22} /> : <CircleX size={22} />}
            <div>
              <strong>{report.passed} / {report.total} scenarios passed</strong>
              <span className="small">{report.expectations} expected behaviors checked</span>
            </div>
            <div className="check-bar"><div style={{ width: `${(report.passed / report.total) * 100}%` }} /></div>
          </div>
          <ul className="checks">
            {report.results.map((c) => (
              <CheckRow key={c.id} c={c} open={!!open[c.id]} onToggle={() => setOpen({ ...open, [c.id]: !open[c.id] })} run={run} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
