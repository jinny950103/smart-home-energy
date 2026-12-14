import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

// Highlights devices that the SYSTEM changed (a rule), as opposed to the device the user just clicked.
// Each highlight carries the rule that caused it, e.g. "Auto · R4", and lasts FLASH_MS.

export const FLASH_MS = 2600;
export const FlashContext = createContext({});
export const useFlash = (id) => useContext(FlashContext)[id] ?? null;

// Which rule explains the latest log entry of a device.
function ruleOf(entry, state) {
  if (!entry) return null;
  const text = `${entry.decision} ${entry.reason}`;
  const explicit = text.match(/\bR(\d{1,2})\b/);
  if (explicit) return `R${explicit[1]}`;
  if (entry.type === 'FAULT') return 'R6';
  if (entry.type === 'SCHEDULE') return 'R10';
  if (/reduced level|full power|lower level/i.test(text)) return 'R11';
  if (/load shedding|paused/i.test(text)) return state.demand ? 'R12' : 'R4';
  if (/waiting queue|power released|not enough power/i.test(text) || entry.type === 'QUEUE') return 'R4';
  if (/away policy/i.test(text)) return 'R1';
  if (/job finished/i.test(text)) return 'R2';
  if (/by rule|ventilation/i.test(text)) return 'R3';
  if (/FINISHING → RUNNING/.test(text)) return 'R8';
  return null;
}

// What the user's request targets, from the API call it makes.
export function targetOf(method, url) {
  if (/^\/api\/sim\/(reset|scenario|check)/.test(url)) return { setup: true, ids: [] };
  const m = url.match(/^\/api\/(?:sim\/)?devices\/([^/]+)/);
  return { setup: false, ids: m ? [decodeURIComponent(m[1])] : [] };
}

export function useAutoFlash(state) {
  const [flash, setFlash] = useState({});
  const prev = useRef(null); // id -> "STATE/LEVEL"
  const lastLogId = useRef(0);
  const pending = useRef({ setup: false, ids: [], until: 0 });
  const seq = useRef(0);

  // Called by run() before and after an API request.
  const beginAction = useCallback((method, url) => {
    pending.current = { ...targetOf(method, url), until: Number.POSITIVE_INFINITY };
  }, []);
  const endAction = useCallback(() => {
    pending.current = { ...pending.current, until: Date.now() + 400 };
  }, []);

  useEffect(() => {
    if (!state) return;
    const snap = Object.fromEntries(state.devices.map((d) => [d.id, `${d.state}/${d.level ?? 'FULL'}`]));
    const newestLog = state.log[0]?.id ?? 0;
    const before = prev.current;
    const freshLog = state.log.filter((l) => l.id > lastLogId.current);
    prev.current = snap;
    lastLogId.current = newestLog;
    const p = pending.current;
    const active = Date.now() < p.until;
    // First load, a reset, a preset scenario or a loaded check: this is set-up, not behaviour.
    if (!before || (active && p.setup) || freshLog.some((l) => l.type === 'SYSTEM' && /reset|scenario|check/i.test(l.decision))) return;

    const now = Date.now();
    const add = {};
    for (const d of state.devices) {
      const was = before[d.id];
      const is = snap[d.id];
      if (!was || was === is) continue;
      const own = active && p.ids.includes(d.id);
      const entry = freshLog.find((l) => l.deviceId === d.id);
      const rule = ruleOf(entry, state);
      if (own) {
        // The user asked for this device; only flag it when a rule changed the outcome.
        if (d.state === 'WAITING') add[d.id] = { text: `${rule ?? 'R4'} · waits`, tone: 'warn', rule };
        else if (d.level === 'ECO' && d.state === 'RUNNING') add[d.id] = { text: `${rule ?? 'R11'} · eco`, tone: 'eco', rule };
        continue;
      }
      const tone = d.state === 'FAULT' ? 'danger' : d.state === 'WAITING' ? 'warn' : d.state === 'OFF' ? 'off' : 'ok';
      add[d.id] = { text: rule ? `Auto · ${rule}` : 'Auto', tone, rule };
    }
    const ids = Object.keys(add);
    if (!ids.length) return;
    seq.current += 1;
    const stamp = seq.current;
    setFlash((f) => {
      const next = { ...f };
      for (const id of ids) next[id] = { ...add[id], seq: stamp, until: now + FLASH_MS };
      return next;
    });
  }, [state]);

  // Drop highlights when they expire.
  useEffect(() => {
    const ends = Object.values(flash).map((v) => v.until);
    if (!ends.length) return;
    const t = setTimeout(
      () => setFlash((f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v.until > Date.now() + 20))),
      Math.max(0, Math.min(...ends) - Date.now()) + 30,
    );
    return () => clearTimeout(t);
  }, [flash]);

  return { flash, beginAction, endAction };
}
