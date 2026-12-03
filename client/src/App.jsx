import { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutDashboard, Settings, ScrollText, FlaskConical, Zap, WifiOff, BookOpen } from 'lucide-react';
import { getState, send } from './api.js';
import TopBar from './components/TopBar.jsx';
import Alerts from './components/Alerts.jsx';
import Toasts from './components/Toasts.jsx';
import DeviceDrawer from './components/DeviceDrawer.jsx';
import Dashboard from './pages/Dashboard.jsx';
import ConfigPage from './pages/ConfigPage.jsx';
import EventLogPage from './pages/EventLogPage.jsx';
import TestingPage from './pages/TestingPage.jsx';
import RulesPage from './pages/RulesPage.jsx';

const PAGES = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { id: 'config', label: 'Rooms & Devices', Icon: Settings },
  { id: 'log', label: 'Event Log', Icon: ScrollText },
  { id: 'rules', label: 'Rules', Icon: BookOpen },
  { id: 'testing', label: 'Testing Panel', Icon: FlaskConical },
];

const pageFromHash = () => {
  const h = window.location.hash.slice(1);
  return PAGES.some((p) => p.id === h) ? h : 'dashboard';
};

let toastSeq = 0;

export default function App() {
  const [state, setState] = useState(null);
  const [offline, setOffline] = useState(false);
  const [page, setPage] = useState(pageFromHash);
  const [toasts, setToasts] = useState([]);
  const [drawerId, setDrawerId] = useState(null);
  const lastLogId = useRef(null);

  const pushToast = useCallback((t) => {
    const id = ++toastSeq;
    setToasts((list) => [...list.slice(-3), { id, ...t }]);
    setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), t.kind === 'urgent' ? 9000 : 5000);
  }, []);
  const dismissToast = useCallback((id) => setToasts((list) => list.filter((x) => x.id !== id)), []);

  // Poll the backend once per second.
  const refresh = useCallback(async () => {
    try {
      setState(await getState());
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 1000);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Pop a notification for new system warnings (power warning, faults, load shedding…).
  useEffect(() => {
    if (!state) return;
    const maxId = state.log[0]?.id ?? 0;
    if (lastLogId.current === null || maxId < lastLogId.current) {
      lastLogId.current = maxId; // first load or after reset: don't replay history
      return;
    }
    const fresh = state.log.filter((l) => l.id > lastLogId.current && l.level !== 'INFO' && l.type !== 'REJECTED');
    lastLogId.current = maxId;
    fresh.reverse().forEach((l) =>
      pushToast({
        kind: l.level === 'URGENT' ? 'urgent' : 'warn',
        title: l.deviceName ? `${l.deviceName}: ${l.decision}` : l.decision,
        text: l.reason,
      }),
    );
  }, [state, pushToast]);

  // Run an API action. Rule rejections show up as an error notification with the server's reason.
  const run = useCallback(
    async (method, url, body, okText) => {
      try {
        const data = await send(method, url, body);
        setState(data.state);
        if (okText) pushToast({ kind: 'ok', title: okText });
        return data;
      } catch (e) {
        if (e.state) setState(e.state);
        pushToast({ kind: 'error', title: 'Not allowed', text: e.message });
        return null;
      }
    },
    [pushToast],
  );

  const go = (id) => {
    window.location.hash = id;
    setPage(id);
  };

  const current = PAGES.find((p) => p.id === page);
  const drawerDevice = state?.devices.find((d) => d.id === drawerId) ?? null;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Zap size={20} /></div>
          <div className="brand-text">
            <strong>Away &amp; Return</strong>
            <span>Home Assistant</span>
          </div>
        </div>
        <nav>
          {PAGES.map(({ id, label, Icon }) => (
            <button key={id} className={`nav-item ${page === id ? 'active' : ''}`} onClick={() => go(id)}>
              <Icon size={18} />
              <span>{label}</span>
              {id === 'log' && state && state.warnings.length > 0 && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">Group 16 · Smart Home Energy &amp; Comfort Automation</div>
      </aside>

      <div className="main">
        {state && <TopBar title={current.label} state={state} run={run} />}
        {offline && (
          <div className="offline">
            <WifiOff size={16} /> Cannot reach the server. Is it running on port 3000?
          </div>
        )}
        {state ? (
          <div className="content" key={page}>
            <Alerts warnings={state.warnings} onSelect={setDrawerId} />
            {page === 'dashboard' && <Dashboard state={state} run={run} onSelect={setDrawerId} />}
            {page === 'config' && <ConfigPage state={state} run={run} />}
            {page === 'log' && <EventLogPage log={state.log} />}
            {page === 'rules' && <RulesPage state={state} />}
            {page === 'testing' && <TestingPage state={state} run={run} onSelect={setDrawerId} />}
          </div>
        ) : (
          !offline && <div className="loading"><span className="spinner" /> Connecting…</div>
        )}
      </div>

      {drawerDevice && <DeviceDrawer device={drawerDevice} state={state} run={run} onClose={() => setDrawerId(null)} />}
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
