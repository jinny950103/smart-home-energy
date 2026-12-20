import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HomeEngine, RuleError } from './engine.js';
import { SCENARIOS, runScenario } from './scenarios.js';
import { runChecks, loadCheck } from './checks.js';
import { AssistantError, assistantStatus, interpretRequest } from './assistant.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const initialFile = process.env.INITIAL_STATE ?? path.join(here, 'data', 'initial-state.json');
const PORT = Number(process.env.PORT ?? 3000);

const engine = new HomeEngine(JSON.parse(fs.readFileSync(initialFile, 'utf8')));

// ── simulation clock: 1 tick = 1 simulated minute; ×1 = 1 tick/s, ×10 = 10 ticks/s ──
let timer = null;
function scheduleClock() {
  if (timer) clearInterval(timer);
  timer = null;
  if (!engine.clock.paused) {
    timer = setInterval(() => engine.tick(), 1000 / engine.clock.speed);
  }
}

const app = express();
app.use(express.json());

// Wrap a handler: rule violations become 400 with a readable message; every response carries the new state.
const handle = (fn) => (req, res) => {
  try {
    const result = fn(req);
    res.json({ ok: true, result: result ?? null, state: engine.getState() });
  } catch (err) {
    if (err instanceof RuleError) {
      res.status(400).json({ ok: false, error: err.message, state: engine.getState() });
    } else {
      console.error(err);
      res.status(500).json({ ok: false, error: 'Internal server error', state: engine.getState() });
    }
  }
};

app.get('/api/state', (req, res) => res.json(engine.getState()));
app.get('/api/assistant/status', (req, res) => res.json(assistantStatus()));
app.post('/api/assistant/interpret', async (req, res) => {
  try {
    const result = await interpretRequest(req.body?.text, engine.getState(), {
      apiKey: req.body?.apiKey,
      history: req.body?.history,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof AssistantError) {
      res.status(err.status).json({ ok: false, error: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ ok: false, error: '無法處理 AI 指令。' });
  }
});
app.get('/api/scenarios', (req, res) =>
  res.json(SCENARIOS.map(({ id, name, description }) => ({ id, name, description }))),
);

// Household mode
app.post('/api/mode/leave', handle(() => engine.leaveHome()));
app.post('/api/mode/return', handle((req) => engine.returnHome(req.body?.preference)));
app.post('/api/mode/arrive', handle(() => engine.arrive()));

// Devices
app.post('/api/devices/:id/on', handle((req) => engine.turnOn(req.params.id, req.body?.minutes, req.body?.afterDeviceId)));
app.post('/api/devices/:id/off', handle((req) => engine.turnOff(req.params.id)));
app.post('/api/devices', handle((req) => engine.addDevice(req.body ?? {})));
app.put('/api/devices/:id', handle((req) => engine.updateDevice(req.params.id, req.body ?? {})));
app.delete('/api/devices/:id', handle((req) => engine.deleteDevice(req.params.id)));

// Rooms
app.post('/api/rooms', handle((req) => engine.addRoom(req.body ?? {})));
app.put('/api/rooms/:id', handle((req) => engine.updateRoom(req.params.id, req.body ?? {})));
app.delete('/api/rooms/:id', handle((req) => engine.deleteRoom(req.params.id)));

// Schedules (R10)
app.post('/api/schedules', handle((req) => engine.addSchedule(req.body ?? {})));
app.put('/api/schedules/:id', handle((req) => engine.updateSchedule(req.params.id, req.body ?? {})));
app.delete('/api/schedules/:id', handle((req) => engine.deleteSchedule(req.params.id)));

// Self-check: run every Testing Guide scenario on a fresh copy of the initial state (live system untouched)
app.get('/api/checks', (req, res) => res.json(runChecks(engine.initialState)));
app.post('/api/sim/check/:id', handle((req) => {
  const c = loadCheck(engine, req.params.id);
  scheduleClock();
  if (!c) throw new RuleError(`Unknown check "${req.params.id}"`);
  return c.title;
}));

// Testing / simulation
app.post('/api/sim/reset', handle(() => {
  engine.reset();
  scheduleClock();
}));
app.post('/api/sim/scenario/:id', handle((req) => {
  const s = runScenario(engine, req.params.id);
  scheduleClock();
  if (!s) throw new RuleError(`Unknown scenario "${req.params.id}"`);
  return s.name;
}));
app.post('/api/sim/clock', handle((req) => {
  engine.setClock(req.body ?? {});
  scheduleClock();
}));
app.post('/api/sim/skip', handle((req) => engine.skip(req.body?.minutes ?? 10)));
app.post('/api/sim/temperature', handle((req) => engine.setTemperature(req.body ?? {})));
app.post('/api/sim/power-limit', handle((req) => engine.setPowerLimit(req.body?.limit)));
app.post('/api/sim/demand', handle((req) => engine.startDemandResponse(req.body ?? {})));
app.delete('/api/sim/demand', handle(() => engine.endDemandResponse()));
app.post('/api/sim/devices/:id/fault', handle((req) => engine.injectFault(req.params.id)));
app.post('/api/sim/devices/:id/repair', handle((req) => engine.repair(req.params.id)));

app.use('/api', (req, res) => res.status(404).json({ ok: false, error: `No API route ${req.method} ${req.path}` }));

// Built frontend
const dist = path.join(here, '..', 'dist');
if (fs.existsSync(path.join(dist, 'index.html'))) {
  app.use(express.static(dist));
  app.get(/.*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  app.get('/', (req, res) =>
    res.type('text').send('Frontend not built. Run "npm run build" (or "npm start"), or use "npm run dev" and open http://localhost:5173'),
  );
}

app.listen(PORT, (err) => {
  if (err) {
    console.error(
      err.code === 'EADDRINUSE'
        ? `Port ${PORT} is already in use. Stop the other program or start on another port, e.g. PORT=3001 npm start`
        : `Could not start the server: ${err.message}`,
    );
    process.exit(1);
  }
  console.log(`Smart Home server running at http://localhost:${PORT}`);
  console.log(`Testing panel:                http://localhost:${PORT}/#testing`);
});
