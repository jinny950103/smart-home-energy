import { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutDashboard, Settings, ScrollText, FlaskConical, Zap, WifiOff, BookOpen, Sparkles } from 'lucide-react';
import { getState, send } from './api.js';
import { MODE_META } from './ui.jsx';
import { FlashContext, useAutoFlash } from './autoFlash.js';
import TopBar from './components/TopBar.jsx';
import Alerts from './components/Alerts.jsx';
import Toasts from './components/Toasts.jsx';
import DeviceDrawer from './components/DeviceDrawer.jsx';
import Dashboard from './pages/Dashboard.jsx';
import ConfigPage from './pages/ConfigPage.jsx';
import EventLogPage from './pages/EventLogPage.jsx';
import TestingPage from './pages/TestingPage.jsx';
import RulesPage from './pages/RulesPage.jsx';
import AssistantPage from './pages/AssistantPage.jsx';
import { LanguageProvider, LanguageSwitch, useLanguage } from './i18n.jsx';

const PAGES = [
  { id: 'dashboard', label: 'Dashboard', short: 'Home', hint: 'Live status of the household', Icon: LayoutDashboard },
  { id: 'config', label: 'Rooms & Devices', short: 'Devices', hint: 'Rooms, devices and daily schedules', Icon: Settings },
  { id: 'log', label: 'Event Log', short: 'Log', hint: 'Every decision the system made, and why', Icon: ScrollText },
  { id: 'rules', label: 'Rules', short: 'Rules', hint: 'Behavior rules R1–R12 and what is acting now', Icon: BookOpen },
  { id: 'testing', label: 'Testing Panel', short: 'Testing', hint: 'Reproduce scenarios and verify behavior', Icon: FlaskConical },
  { id: 'assistant', label: 'AI Assistant', short: 'AI', hint: 'Control your home with natural language', Icon: Sparkles },
];

const pageFromHash = () => {
  const h = window.location.hash.slice(1);
  return PAGES.some((p) => p.id === h) ? h : 'dashboard';
};

let toastSeq = 0;
const TOAST_EXIT_MS = 240;

export default function App() {
  return (
    <LanguageProvider>
      <AppContent />
    </LanguageProvider>
  );
}

function AppContent() {
  const { t } = useLanguage();
  const [state, setState] = useState(null);
  const [offline, setOffline] = useState(false);
  const [page, setPage] = useState(pageFromHash);
  const [toasts, setToasts] = useState([]);
  const [drawerId, setDrawerId] = useState(null);
  const lastLogId = useRef(null);
  const { flash, beginAction, endAction } = useAutoFlash(state);

  const pushToast = useCallback((t) => {
    const id = ++toastSeq;
    setToasts((list) => [...list.slice(-3), { id, ...t }]);
    setTimeout(() => {
      setToasts((list) => list.map((item) => item.id === id ? { ...item, exiting: true } : item));
      setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), TOAST_EXIT_MS);
    }, t.kind === 'urgent' ? 9000 : 5000);
  }, []);
  const dismissToast = useCallback((id) => {
    setToasts((list) => list.map((item) => item.id === id ? { ...item, exiting: true } : item));
    setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), TOAST_EXIT_MS);
  }, []);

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

  // Notify for new warnings, queued starts, and completed device jobs.
  useEffect(() => {
    if (!state) return;
    const maxId = state.log[0]?.id ?? 0;
    if (lastLogId.current === null || maxId < lastLogId.current) {
      lastLogId.current = maxId; // first load or after reset: don't replay history
      return;
    }
    const fresh = state.log.filter((l) => {
      const startedFromQueue = l.reason.includes('started from the waiting queue');
      return (
        l.id > lastLogId.current &&
        l.type !== 'REJECTED' &&
        (l.decision === 'Job finished' || startedFromQueue || l.level !== 'INFO')
      );
    });
    lastLogId.current = maxId;
    fresh.reverse().forEach((l) => {
      const completed = l.decision === 'Job finished';
      const startedFromQueue = l.reason.includes('started from the waiting queue');
      pushToast({
        kind: completed || startedFromQueue ? 'ok' : l.level === 'URGENT' ? 'urgent' : 'warn',
        title: completed
          ? `${t(l.deviceName ?? 'Device')} ${t('運行完成')}`
          : startedFromQueue
            ? `${t(l.deviceName ?? 'Device')} ${t('已開啟')}`
            : l.deviceName ? `${t(l.deviceName)}: ${t(l.decision)}` : t(l.decision),
        text: completed
          ? t('已完成設定的運行時間並自動關閉。')
          : startedFromQueue ? t('已從等待序列啟動。') : l.reason,
      });
    });
  }, [state, pushToast, t]);

  // Run an API action. Rule rejections show up as an error notification with the server's reason.
  const run = useCallback(
    async (method, url, body, okText) => {
      beginAction(method, url);
      try {
        const data = await send(method, url, body);
        setState(data.state);
        const waitingDevice = method === 'POST' && data.result === 'WAITING'
          ? data.state.devices.find((device) => `/api/devices/${encodeURIComponent(device.id)}/on` === url)
          : null;
        const queuePosition = waitingDevice ? data.state.queue.indexOf(waitingDevice.id) + 1 : 0;
        if (waitingDevice && queuePosition > 0) {
          pushToast({
            kind: 'warn',
            title: `${t(waitingDevice.name)} ${t('已進入等待序列')}`,
            text: t('目前排序第 {position} 位，待條件符合後將自動啟動。', { position: queuePosition }),
          });
        } else if (okText) {
          pushToast({ kind: 'ok', title: t(okText) });
        }
        return data;
      } catch (e) {
        if (e.state) setState(e.state);
        pushToast({ kind: 'error', title: t('Not allowed'), text: e.message });
        return null;
      } finally {
        endAction();
      }
    },
    [pushToast, beginAction, endAction, t],
  );

  const go = (id) => {
    window.location.hash = id;
    setPage(id);
  };

  const current = PAGES.find((p) => p.id === page);
  const drawerDevice = state?.devices.find((d) => d.id === drawerId) ?? null;

  return (
    <FlashContext.Provider value={flash}>
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Zap size={18} strokeWidth={2.4} /></div>
          <div className="brand-text">
            <strong>Away &amp; Return</strong>
            <span>Home Assistant</span>
          </div>
        </div>
        <nav aria-label={t('Pages')}>
          {PAGES.map(({ id, label, Icon }) => (
            <button key={id} className={`nav-item ${page === id ? 'active' : ''}`} onClick={() => go(id)} aria-current={page === id ? 'page' : undefined}>
              <Icon size={18} />
              <span>{t(label)}</span>
              {id === 'log' && state && state.warnings.length > 0 && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        {state && <SidebarStatus state={state} />}
        <div className="sidebar-foot">{t('Group 16 · Smart Home Energy & Comfort Automation')}</div>
        <LanguageSwitch className="language-switch-desktop" />
      </aside>

      <div className="main">
        {state && <TopBar title={t(current.label)} hint={t(current.hint)} state={state} run={run} />}
        {offline && (
          <div className="offline">
            <WifiOff size={16} /> {t('Cannot reach the server. Is it still running? Start it with')} <code>npm start</code>.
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
            {page === 'assistant' && <AssistantPage state={state} run={run} />}
          </div>
        ) : (
          !offline && <div className="loading"><span className="spinner" /> {t('Connecting…')}</div>
        )}
      </div>

      <nav className="tabbar" aria-label={t('Pages')}>
        {PAGES.map(({ id, short, Icon }) => (
          <button key={id} className={`tab ${page === id ? 'active' : ''}`} onClick={() => go(id)} aria-current={page === id ? 'page' : undefined}>
            <Icon size={20} />
            <span>{t(short)}</span>
            {id === 'log' && state && state.warnings.length > 0 && <span className="nav-dot" />}
          </button>
        ))}
      </nav>

      {drawerDevice && <DeviceDrawer device={drawerDevice} state={state} run={run} onClose={() => setDrawerId(null)} />}
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
    </FlashContext.Provider>
  );
}

// Always-visible summary under the navigation (desktop).
function SidebarStatus({ state }) {
  const { t } = useLanguage();
  const { Icon, label } = MODE_META[state.mode];
  const pct = Math.min(100, (state.usage / state.powerLimit) * 100);
  return (
    <div className={`side-status ${state.highPower ? 'high' : ''}`}>
      <div className="side-status-row">
        <span className={`mode-chip m-${state.mode}`}><Icon size={13} /> {t(label)}</span>
        <span className="mono side-status-time">{state.time}</span>
      </div>
      <div className="side-status-power">
        <span className="mono"><b>{state.usage.toLocaleString()}</b> / {state.powerLimit.toLocaleString()} W</span>
        <span>{Math.round(pct)}%</span>
      </div>
      <div className="mini-meter"><div style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
