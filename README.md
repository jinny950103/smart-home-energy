# Away & Return Home Assistant

Smart Home Energy & Comfort Automation System — Group 16 final project.

- Frontend: React (Vite) + lucide-react icons, polls the backend once per second
- Backend: Node.js + Express; simulation clock, rule engine (R1–R12) and REST API
- Data: in memory, loaded from `server/data/initial-state.json`; **Reset** reloads it

## How to run

Requirements: Node.js 20 or newer (tested with Node 24).

```bash
npm install      # install dependencies
npm start        # build the frontend and start the server
```

Then open:

- Web app: http://localhost:3000
- Testing panel: http://localhost:3000/#testing (or the "Testing Panel" tab)

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Run the rule-engine tests (`server/test/engine.test.js`) |
| `npm run dev` | Development mode with hot reload: API on :3000, web app on http://localhost:5173 |
| `npm run serve` | Start the server without rebuilding the frontend |

Configuration: set `PORT` to change the port (default 3000). Set `INITIAL_STATE` to a JSON file path to load a different initial state.

## Initial state (after Reset)

Mode HOME, simulated time 08:00, indoor 26 °C, outdoor 30 °C, power limit 5000 W, only the refrigerator RUNNING (150 W).
**The clock is paused after a reset**, so tests are reproducible: use "Skip forward 10 min", or press Resume.

## Web interface

| Page | What it shows |
|---|---|
| Dashboard | Mode flow with Leave / Return / Arrived, live power gauge with per-device breakdown, climate with fan thresholds, return-plan timeline, **power-over-time chart** (limit, 80% line, event markers, hover for details), rooms with device tiles (toggle switch, animated state, job progress ring), waiting queue, upcoming schedules, live activity |
| Rooms & Devices | Create / rename / delete rooms; create / edit / delete devices (power, reduced power, priority, away policy, job length); **schedules** (device, time, turn on/off, enable/disable, last result) |
| Event Log | Every state change, decision and reason; filter by type, warnings only, search; export CSV |
| Rules | Every behaviour rule R1–R12 (when / then), which ones are acting right now, and the scenarios that verify each |
| Testing Panel | **Self-check** (runs all Testing Guide scenarios T1–T23 and shows expected vs actual; "Load in live system" per scenario), reset, 10 preset scenarios, **demand response event**, clock control and skip, temperature and power-limit sliders, mode buttons, on/off and fault/repair for every device, live queue and activity |

Click any device to open its detail drawer (reason for its current state, settings, history, fault/repair).
Warnings (high power, faults, load shedding) also pop up as notifications.

Design decisions not fixed by the proposal are listed in [`docs/design-decisions.md`](docs/design-decisions.md).

## Project layout

```
server/
  engine.js                 rule engine (pure, no timers) — all behaviour rules live here
  checks.js                 Testing Guide scenarios T1–T23 as executable self-checks
  scenarios.js              preset scenarios for the testing panel
  index.js                  Express REST API + simulation clock
  data/initial-state.json   rooms, devices and starting values
  test/engine.test.js       automated tests (R1–R12, every self-check must pass)
client/src/
  App.jsx                   layout, polling, notifications, device drawer
  pages/                    Dashboard, ConfigPage, EventLogPage, TestingPage
  components/               PowerCard, ModeCard, ClimateCard, HouseMap, PlanTimeline, ...
  ui.jsx, hooks.js          shared icons, switch, modal, animation hooks
docs/design-decisions.md    final decisions for the specification
```

## REST API

| Method & path | Body | Purpose |
|---|---|---|
| GET `/api/state` | | Full system state |
| POST `/api/mode/leave` | | Leave Home (R1) |
| POST `/api/mode/return` | `{ "preference": "shower" \| "cool" }` | Return Home (R5) |
| POST `/api/mode/arrive` | | Arrived (R8) |
| POST `/api/devices/:id/on` · `/off` | | Manual control (R4) |
| POST / PUT / DELETE `/api/devices[/:id]` | device fields | Device configuration (R9) |
| POST / PUT / DELETE `/api/rooms[/:id]` | `{ "name" }` | Room configuration |
| POST `/api/schedules` | `{ "deviceId", "at": "HH:MM", "action": "ON" \| "OFF" }` | Add a schedule (R10) |
| PUT / DELETE `/api/schedules/:id` | `{ "at"?, "action"?, "enabled"? }` | Edit / remove a schedule |
| GET `/api/checks` | | Run the self-check on a fresh copy of the initial state |
| POST `/api/sim/check/:id` | | Load a check's initial condition into the live system |
| POST `/api/sim/reset` | | Reload the initial state |
| POST `/api/sim/scenario/:id` | | Run a preset scenario |
| POST `/api/sim/clock` | `{ "paused"?, "speed"?: 1 \| 10 }` | Clock control |
| POST `/api/sim/skip` | `{ "minutes" }` | Skip forward |
| POST `/api/sim/temperature` | `{ "indoor"?, "outdoor"? }` | Set temperatures |
| POST `/api/sim/power-limit` | `{ "limit" }` | Change the power limit |
| POST `/api/sim/demand` | `{ "cap", "minutes" }` | Start a demand response event (R12) |
| DELETE `/api/sim/demand` | | End it now |
| POST `/api/sim/devices/:id/fault` · `/repair` | | Inject / repair a fault (R6) |

Rejected requests return HTTP 400 with `{ "error": "<reason>" }`; the reason is shown on the page and written to the event log.
