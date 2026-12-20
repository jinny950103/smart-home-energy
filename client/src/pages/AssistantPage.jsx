import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Bot, Check, ChevronDown, ChevronLeft, ChevronRight, KeyRound, LoaderCircle, ListOrdered, Send, Sparkles, X } from 'lucide-react';
import { getJSON } from '../api.js';
import { useLanguage } from '../i18n.jsx';

const EXAMPLES = [
  '幫我關掉所有燈',
  '我要回家，先把熱水準備好',
  '每天早上 7 點開冷氣',
  '目前家裡用電和溫度如何？',
];

async function interpret(text, history, apiKey) {
  const response = await fetch('/api/assistant/interpret', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, history, ...(apiKey ? { apiKey } : {}) }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) throw new Error(data?.error ?? `Request failed (${response.status})`);
  return data;
}

function JobProgress({ device }) {
  const { t } = useLanguage();
  if (!Number.isFinite(device.remaining) || !Number.isFinite(device.jobTotal) || device.jobTotal <= 0) return null;

  const remaining = Math.max(0, Math.min(device.remaining, device.jobTotal));
  const completedPercent = Math.round(((device.jobTotal - remaining) / device.jobTotal) * 100);
  return (
    <div className="assistant-job-progress">
      <div className="assistant-job-label">
        <span>{t('剩餘 {remaining} 分鐘', { remaining })}</span>
        <span>{t('共 {total} 分鐘', { total: device.jobTotal })}</span>
      </div>
      <div
        className="assistant-job-track"
        role="progressbar"
        aria-label={`${device.name} ${t('工作進度，剩餘 {remaining} 分鐘', { remaining })}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={completedPercent}
      >
        <span style={{ width: `${completedPercent}%` }} />
      </div>
    </div>
  );
}

function DeviceAttributes({ device, state }) {
  const { t } = useLanguage();
  const attributes = [
    [t('目前功率'), `${device.draw.toLocaleString()} W`],
    [t('優先權'), `P${device.priority}`],
  ];

  if (device.level) attributes.push([t('運轉等級'), t(device.level === 'ECO' ? '節能' : '標準')]);
  if (device.type === 'ac') {
    attributes.push(
      [t('目前室溫'), `${state.indoorTemp} °C`],
      [t('目標溫度'), `${state.rules.AC_TARGET} °C`],
    );
  }
  if (Number.isFinite(device.remaining) && Number.isFinite(device.jobTotal)) {
    attributes.push([t('工作剩餘'), `${device.remaining} / ${device.jobTotal} ${t('分鐘')}`]);
  }

  return (
    <dl className="assistant-device-attributes">
      {attributes.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

function AssistantStatusSidebar({ state, collapsed, onToggle }) {
  const { t } = useLanguage();
  const [expandedDeviceIds, setExpandedDeviceIds] = useState(() => new Set());
  const running = state.devices
    .filter((device) => device.state === 'RUNNING' || device.state === 'FINISHING')
    .sort((a, b) => a.priority - b.priority || (a.startedSeq ?? 0) - (b.startedSeq ?? 0));
  const queued = state.queue
    .map((id) => state.devices.find((device) => device.id === id))
    .filter(Boolean);
  const toggleDevice = (id) => setExpandedDeviceIds((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  return (
    <aside className={`assistant-sidebar ${collapsed ? 'collapsed' : ''}`}>
      <header className="assistant-sidebar-head">
        <div className="assistant-sidebar-title" aria-hidden={collapsed}>
          <strong>{t('設備狀態')}</strong>
          <span>{running.length} {t('運行中')} · {queued.length} {t('排隊中')}</span>
        </div>
        <span className="assistant-sidebar-count" aria-hidden={!collapsed}>{running.length + queued.length}</span>
        <button
          className="icon-btn"
          onClick={onToggle}
          aria-label={collapsed ? t('展開設備狀態側欄') : t('收合設備狀態側欄')}
          aria-expanded={!collapsed}
          title={collapsed ? t('展開設備狀態') : t('收合設備狀態')}
        >
          {collapsed ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
        </button>
      </header>
        <div className={`assistant-sidebar-content ${collapsed ? 'collapsed' : ''}`} aria-hidden={collapsed} inert={collapsed}>
          <section className="assistant-device-group">
            <h3><span className="assistant-state-dot" />{t('正在運行')} <span>{running.length}</span></h3>
            {running.length ? (
              <ol className="assistant-device-list running">
                {running.map((device) => {
                  const expanded = expandedDeviceIds.has(device.id);
                  return (
                    <li key={device.id}>
                      <button
                        type="button"
                        className="assistant-running-device"
                        aria-expanded={expanded}
                        aria-controls={`assistant-device-attributes-${device.id}`}
                        onClick={() => toggleDevice(device.id)}
                      >
                        <span className="assistant-device-priority">P{device.priority}</span>
                        <span className="assistant-device-info">
                          <strong>{t(device.name)}</strong>
                          <span>{t(device.state === 'FINISHING' ? '工作收尾中' : '運行中')} · {device.draw.toLocaleString()} W</span>
                        </span>
                        <ChevronDown className="assistant-running-device-chevron" size={16} />
                      </button>
                      <div className="assistant-running-device-extra">
                        <JobProgress device={device} />
                        <div
                          id={`assistant-device-attributes-${device.id}`}
                          className={`assistant-device-attributes-panel ${expanded ? 'expanded' : ''}`}
                          aria-hidden={!expanded}
                        >
                          <div className="assistant-device-attributes-inner">
                            <DeviceAttributes device={device} state={state} />
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : <p className="assistant-sidebar-empty">{t('目前沒有運行中的設備')}</p>}
          </section>

          <section className="assistant-device-group queued">
            <h3><ListOrdered size={15} />{t('等待佇列')} <span>{queued.length}</span></h3>
            {queued.length ? (
              <ol className="assistant-device-list">
                {queued.map((device, index) => {
                  const predecessor = state.devices.find((item) => item.id === device.waitForDeviceId);
                  return (
                    <li key={device.id}>
                      <span className="assistant-queue-position">{index + 1}</span>
                      <div className="assistant-device-info">
                        <strong>{t(device.name)}</strong>
                        <span>
                          {predecessor ? `${t('等待 {name} 完成後啟動 · ', { name: t(predecessor.name) })}` : ''}
                          {t('優先權')} P{device.priority} · {t('需求')} {device.power.toLocaleString()} W
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : <p className="assistant-sidebar-empty">{t('目前沒有排隊設備')}</p>}
            <p className="assistant-queue-note">{t('依系統佇列順序排列；優先權數字越小越高。')}</p>
          </section>
        </div>
    </aside>
  );
}

function CommandPreview({ actions, status, onApprove, onCancel, disabled }) {
  const { t } = useLanguage();
  return (
    <div className={`assistant-plan ${status === 'done' ? 'complete' : ''}`}>
      <div className="assistant-plan-head">
        <strong>{status === 'done' ? <><Check size={15} /> {t('已執行')}</> : t('操作預覽')}</strong>
        {status === 'pending' && <span className="muted small">{t('尚未執行')}</span>}
      </div>
      <ol>
        {actions.map((action, index) => <li key={`${action.path}-${index}`}>{action.label}</li>)}
      </ol>
      {status === 'pending' && (
        <div className="assistant-plan-actions">
          <button className="btn ghost sm" onClick={onCancel} disabled={disabled}><X size={14} /> {t('取消')}</button>
          <button className="btn primary sm" onClick={onApprove} disabled={disabled}><Check size={14} /> {t('確認執行')}</button>
        </div>
      )}
      {status === 'cancelled' && <p className="muted small">{t('已取消，沒有執行操作。')}</p>}
      {status === 'partial' && <p className="assistant-error small">{t('部分操作已執行；後續操作因錯誤而停止。')}</p>}
    </div>
  );
}

export default function AssistantPage({ state, run }) {
  const { language, t } = useLanguage();
  const [serverConfigured, setServerConfigured] = useState(null);
  const [apiKey, setApiKey] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [agentOnline, setAgentOnline] = useState(null);
  const [setupError, setSetupError] = useState('');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 860px)').matches,
  );
  const endRef = useRef(null);
  const nextId = useRef(0);

  useEffect(() => {
    getJSON('/api/assistant/status')
      .then((status) => {
        setServerConfigured(status.configured);
        setAgentOnline((online) => Boolean(online || status.configured));
      })
      .catch((error) => {
        setServerConfigured(false);
        setAgentOnline(false);
        setSetupError(error.message);
      });
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const ask = async (value = input) => {
    const text = value.trim();
    if (!text || busy) return;
    const history = messages
      .filter((message) => message.role === 'user' || message.role === 'assistant')
      .slice(-8)
      .map(({ role, text: messageText }) => ({ role, text: messageText }));
    const userId = ++nextId.current;
    setMessages((items) => [...items, { id: userId, role: 'user', text }]);
    setInput('');
    setBusy(true);
    try {
      const result = await interpret(text, history, apiKey);
      setAgentOnline(true);
      setMessages((items) => [...items, {
        id: ++nextId.current,
        role: 'assistant',
        text: result.reply,
        actions: result.actions,
        actionStatus: result.actions.length ? 'pending' : null,
      }]);
    } catch (error) {
      setAgentOnline(false);
      setMessages((items) => [...items, { id: ++nextId.current, role: 'assistant', text: error.message, error: true }]);
    } finally {
      setBusy(false);
    }
  };

  const assistantAvailable = serverConfigured === true || Boolean(apiKey);

  const updateMessage = (id, patch) => setMessages((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));

  const approve = async (message) => {
    if (busy || message.actionStatus !== 'pending') return;
    setBusy(true);
    for (const action of message.actions) {
      const result = await run(action.method, action.path, action.body, action.label);
      if (!result) {
        updateMessage(message.id, { actionStatus: 'partial' });
        setBusy(false);
        return;
      }
    }
    updateMessage(message.id, { actionStatus: 'done' });
    setBusy(false);
  };

  return (
    <div className="assistant-page">
      <section className="assistant-intro">
        <span className="assistant-orb"><Sparkles size={22} /></span>
        <div>
          <h2>{t('用文字管理智慧家庭')}</h2>
          <p>{t('描述你想做的事，AI 會先整理成操作清單，確認後才會執行。')}</p>
        </div>
        <span className={`pill ${agentOnline ? 'pill-ok' : 'pill-warn'}`}>
          <span className={`assistant-status-dot ${agentOnline ? 'ready' : ''}`} />
          {t(agentOnline === null ? 'Agent checking…' : agentOnline ? 'Agent online' : 'Agent offline')}
        </span>
      </section>

      {setupError && <div className="assistant-notice error"><AlertCircle size={17} /> {t('無法讀取 Gemini 設定：')}{setupError}</div>}
      <form
        className="assistant-key-setup card"
        onSubmit={(event) => {
          event.preventDefault();
          const nextKey = keyInput.trim();
          if (!nextKey) return;
          setApiKey(nextKey);
          setKeyInput('');
          setAgentOnline(true);
          setSetupError('');
        }}
      >
        <div className="assistant-key-copy">
          <strong><KeyRound size={16} /> {t('Gemini API key')}</strong>
          <span className="muted small">
            {serverConfigured
              ? t('A server key is available. You can optionally use your own key for this page session.')
              : apiKey
                ? t('Your key is active for this page session.')
                : t('Enter your own Gemini API key to use the Assistant.')}
          </span>
          <span className="muted small">{t('Your key is sent to this app server for Gemini requests, is not saved, and is cleared when you leave this page or reload. Only enter it on a server you trust, over HTTPS.')}</span>
        </div>
        <div className="assistant-key-controls">
          <input
            type="password"
            autoComplete="off"
            spellCheck="false"
            value={keyInput}
            onChange={(event) => setKeyInput(event.target.value)}
            placeholder={t('Paste your Gemini API key')}
            aria-label={t('Gemini API key')}
            disabled={busy}
          />
          <button className="btn sm" type="submit" disabled={!keyInput.trim() || busy}>
            {t(apiKey ? 'Replace key' : 'Use key')}
          </button>
          {apiKey && (
            <button
              className="btn ghost sm"
              type="button"
              disabled={busy}
              onClick={() => {
                setApiKey('');
                setAgentOnline(Boolean(serverConfigured));
              }}
            >
              {t('Forget my key')}
            </button>
          )}
          <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">
            {t('Get a Gemini API key')}
          </a>
        </div>
      </form>

      <div className={`assistant-layout ${sidebarCollapsed ? 'sidebar-collapsed' : 'sidebar-expanded'}`}>
      <section className="assistant-chat card" aria-label={t('AI 助理對話')}>
        <div className="assistant-messages" aria-live="polite">
          {!messages.length && (
            <div className="assistant-empty">
              <span className="assistant-empty-icon"><Bot size={28} /></span>
              <strong>{t('你好！我可以幫你操作家中的模擬設備。')}</strong>
              <span className="muted">{t('你可以直接輸入需求，也可以試試：')}</span>
              <div className="assistant-examples">
                {EXAMPLES.map((example) => (
                  <button className="chip" key={example} onClick={() => ask(language === 'en' ? t(example) : example)} disabled={busy || !assistantAvailable}>
                    {t(example)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((message) => (
            <article key={message.id} className={`assistant-message ${message.role} ${message.error ? 'failed' : ''}`}>
              {message.role === 'assistant' && <span className="assistant-avatar"><Sparkles size={15} /></span>}
              <div className="assistant-message-body">
                <p>{message.text}</p>
                {message.actions?.length > 0 && (
                  <CommandPreview
                    actions={message.actions}
                    status={message.actionStatus}
                    onApprove={() => approve(message)}
                    onCancel={() => updateMessage(message.id, { actionStatus: 'cancelled' })}
                    disabled={busy}
                  />
                )}
              </div>
            </article>
          ))}
          {busy && <div className="assistant-thinking"><LoaderCircle size={16} className="spin" /> {t('正在處理…')}</div>}
          <div ref={endRef} />
        </div>

        <form className="assistant-compose" onSubmit={(event) => { event.preventDefault(); ask(); }}>
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                ask();
              }
            }}
            placeholder={t('例如：回家前先準備熱水，並把冷氣設為 24 度…')}
            aria-label={t('輸入智慧家庭指令')}
            maxLength={1000}
            rows={2}
            disabled={busy || !assistantAvailable}
          />
          <button className="btn primary assistant-send" type="submit" disabled={!input.trim() || busy || !assistantAvailable} aria-label={t('送出指令')}>
            {busy ? <LoaderCircle size={17} className="spin" /> : <Send size={17} />}
          </button>
          <span className="assistant-disclaimer">
            {t('目前 {usage} / {limit} W · 指令與目前狀態會傳送至 Gemini API', { usage: state.usage.toLocaleString(), limit: state.powerLimit.toLocaleString() })}
            {' · '}{t('Interface language changes labels only; chat in any language.')}
          </span>
        </form>
      </section>
      <AssistantStatusSidebar
        state={state}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((collapsed) => !collapsed)}
      />
      </div>
    </div>
  );
}
