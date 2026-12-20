# Away & Return Home Assistant

Smart Home Energy & Comfort Automation System — **Group 16** final project

Team: 113502501 李欣垣 · 113502530 張豫謙

> **Quick start:** `npm install` → `npm start` → open http://localhost:3000 (testing interface: http://localhost:3000/#testing). Details in [Section 5](#5-how-to-run).

## TA quick verification route (about 5 minutes)

Every step starts from a known state, so the numbers below are always the same. Full scenarios are in [Section 4](#4-testing-guide).

| # | Do this | You should see |
| --- | --- | --- |
| 1 | `npm install` → `npm start`, then open **http://localhost:3000/#testing**. | The Self-check runs by itself: **27 / 27 scenarios passed**. |
| 2 | Press **Reset system**, open **Dashboard**. Turn on the **air conditioner**, then the **water heater**. | Mode HOME. The water heater **waits** (tag "R4 · waits"): 2650 + 4000 W would pass the 5000 W limit. It is #1 in the Waiting queue. |
| 3 | Turn **off** the air conditioner. | The system starts the water heater by itself (glow + tag **"Auto · R4"**), the queue entry slides out as "Started". Usage 4150 W ≥ 80% → yellow **High power usage** warning (R7). |
| 4 | Testing Panel → **Reset system**. Dashboard → **Leave Home**, then **Return Home… → Shower first**. | Mode RETURNING. Water heater RUNNING for 20 min, air conditioner WAITING (R5). |
| 5 | Testing Panel → device table → **Inject fault** on the water heater. | Water heater FAULT, power cut, warning shown; the air conditioner starts at once (R6 → R4). |
| 6 | Testing Panel → preset **"Demand response: 2000 W for 30 min"**, then press **+30m**. | During the event the AC drops to its reduced level (Eco, 1500 W) and the washing machine pauses (R12, R11). After 30 min the limit returns to 5000 W, the AC is back at full power and the washing machine resumes. |
| 7 | Open **Event Log** and **Rules**. | Every decision with its reason; the Rules page marks which rules are acting now and links each to its scenarios. |

## About this document

This README is the project specification. It specifies the system as it is implemented in the submitted source code (repository `smart-home-energy`, branch `main`). Every behavior it describes is observable in the web interface and reproducible from the Testing Panel.

- **Rules R1–R12** (Section 3) are the behavior rules. R1–R9 come from our proposal; R10–R12 were added during implementation.
- **Design decisions D1–D15** (Section 3.5) settle what the proposal left open.
- **Scenarios T1–T27** (Section 4) verify the rules; T24–T27 test boundary situations (exactly at a threshold, and one step past it). Each one has an Initial Condition, Test Actions and Expected Behavior.
- The same T1–T27 are built into the Testing Panel as an executable **Self-check**, and `npm test` fails if any of them fails. The scenarios in this document and the code therefore cannot drift apart.

All times are simulated time (1 tick = 1 simulated minute). Power is in watts (W), temperature in °C.

## 1. Problem & Scope

### 1.1 Problem

A household has a limited power capacity (5000 W by default), but its residents switch devices on without knowing how much is already in use. Three situations cause trouble:

- **Leaving home:** the air conditioner and lights stay on and waste power.
- **Coming home:** the water heater (4000 W) and the air conditioner (2500 W) are wanted at the same time, but together with the refrigerator they need 6650 W.
- **Abnormal events:** a device fails, the outdoor temperature rises, or the utility asks the home to use less power for a while.

The **Away & Return Home Assistant** is a web-based simulation that manages these situations automatically. It controls devices by occupancy mode (HOME, AWAY, RETURNING), never lets usage exceed the limit, and shows every decision with its reason.

### 1.2 Target users

| User | Need |
| --- | --- |
| Residents | Leave home without checking every device; find the home warm water or cool air when they return; see why a device is not running. |
| TA / testers | Reproduce any situation from the Testing Panel and check the result against this specification. |

### 1.3 Major features

| Feature | Where | Rules |
| --- | --- | --- |
| Dashboard: mode, power meter, climate, return plan, rooms and devices, waiting queue, upcoming schedules, live activity | Dashboard | all |
| Compact power usage meter in the fixed top bar on narrow screens | All pages | R7 |
| Power-over-time chart with the limit, the 80% line and event markers | Dashboard | R4, R7, R12 |
| Occupancy modes: Leave Home, Return Home (Shower first / Cool first), Arrived | Dashboard, Testing Panel | R1, R5, R8 |
| Power limit with a waiting queue; no device starts if it would exceed the limit | everywhere | R4 |
| Reduced operating level: the AC runs at 1500 W instead of waiting | everywhere | R11 |
| High power warning at 80% of the limit | Dashboard, notifications | R7 |
| Ventilation fan controlled by indoor temperature while away | automatic | R3 |
| Device faults with warnings (URGENT for the refrigerator) and repair | Testing Panel, device drawer | R6 |
| Daily schedules (turn a device on or off at a time) | Rooms & Devices | R10 |
| Demand response event from the utility | Testing Panel | R12 |
| Room and device configuration (power, reduced power, priority, away policy, job length) | Rooms & Devices | R9 |
| Event log of every decision and its reason; filter, search, CSV export | Event Log | all |
| Rules page: R1–R12, which ones are acting now, and the scenarios that verify them | Rules | all |
| Testing Panel: self-check, preset scenarios, clock control, temperatures, power limit, faults, reset | Testing Panel | all |
| Gemini AI Assistant: Traditional Chinese status queries and device, mode, power, temperature, schedule and demand-response commands; sequential timed device runs with automatic shutoff; context-aware follow-up answers; collapsible running-device attributes and priority queue sidebar with timed-job progress; Agent online/offline status; preview before execution | AI Assistant | supported actions use existing rules |
| Bring your own Gemini API key: enter a key in the Assistant, which is held in page memory and cleared when leaving or reloading; an optional server key remains available as a default | AI Assistant | user key is sent to the app server for Gemini requests; use only with a trusted server |
| English (default) and Traditional Chinese interface toggle; language preference is saved without resetting the current page or Assistant conversation, and Assistant replies follow the user's message language | Sidebar / top bar | all |

### 1.4 Scope

**In scope**

- One household: 4 rooms (Living room, Bedroom, Kitchen, Bathroom) and 7 default devices. Users can add, edit and delete rooms and devices.
- Simulated devices and a simulated clock, so every scenario is reproducible.
- Three occupancy modes and the 12 rules in Section 3.

**Intentionally out of scope**

- Real hardware or real smart appliances.
- User accounts and login, more than one household, mobile apps, push notifications (warnings appear only in the web page).
- Electricity prices, time-of-use tariffs and cost calculation.
- Weather APIs (temperatures are set from the Testing Panel).
- Persistence: state is kept in memory. A server restart or Reset returns to the initial state.

## 2. System Architecture & Domain Model

The system is a React single-page app talking to one Node.js + Express server. All behavior lives in one pure rule engine on the server; the web client only displays state and sends user actions.

### 2.1 Components

```mermaid
flowchart LR
  subgraph Browser
    UI["Web client (React + Vite)<br/>Dashboard · Rooms & Devices · Event Log · Rules · Testing Panel"]
  end
  subgraph Server["Node.js + Express server"]
    API["REST API<br/>server/index.js"]
    CLK["Simulation clock<br/>1 tick = 1 simulated minute"]
    ENG["Rule engine (HomeEngine)<br/>server/engine.js · R1–R12"]
    SCN["Preset scenarios<br/>server/scenarios.js"]
    CHK["Self-check T1–T27<br/>server/checks.js"]
  end
  DATA[("Initial data<br/>server/data/initial-state.json")]
  UI -- "actions (POST/PUT/DELETE)" --> API
  UI -- "GET /api/state every 1 s" --> API
  API --> ENG
  CLK -- "tick()" --> ENG
  API --> SCN --> ENG
  API --> CHK
  DATA -- "load on start / Reset" --> ENG
```

The browser sends actions and receives the new state; the clock and the API both drive the same rule engine, which loads its starting state from the initial data.

| Component | File(s) | Responsibility |
| --- | --- | --- |
| Web client | `client/src/` (React + Vite) | Five pages: Dashboard, Rooms & Devices, Event Log, Rules, Testing Panel. Polls `GET /api/state` once per second; sends every user action as a REST call; shows rejections and warnings as notifications. Holds no rules. |
| REST API | `server/index.js` (Express) | Maps each route to one engine method. A rule violation becomes HTTP 400 with `{ error: <reason> }`. Every response carries the full new state. Serves the built web client. |
| Simulation clock | `server/index.js` | Calls `engine.tick()` once per simulated minute: every 1 s at ×1, every 0.1 s at ×10, never while paused. "Skip forward" runs N ticks at once. |
| Rule engine | `server/engine.js` (`HomeEngine`) | Pure state machine with no timers or I/O. Implements R1–R12, the waiting queue, the return plan, schedules, demand response, the event log and the power history. |
| Preset scenarios | `server/scenarios.js` | 10 one-click scenarios. Each one resets first. |
| Self-check | `server/checks.js` | T1–T27 from Section 4 as executable checks, run on a fresh copy of the initial state. |
| Initial data | `server/data/initial-state.json` | Rooms, devices, power limit, temperatures and start time. Reset reloads it. |
| Automated tests | `server/test/engine.test.js` | 29 tests, including "every self-check passes". |

### 2.2 Entities

| Entity | Attributes | Notes |
| --- | --- | --- |
| Home | mode (HOME / AWAY / RETURNING), simulated time, power limit (default 5000 W), indoor and outdoor temperature (°C), high-power flag, clock (paused, speed ×1 / ×10) | One per system. |
| Room | id, name | Contains devices. A name is unique and at most 40 characters. |
| Device | id, name, room, type, power (W), reduced power (W or none), priority (1 = highest … 5), away policy, job length (min or continuous), state, level (FULL / ECO), remaining job time, note (reason for its current state) | Types: fridge, ac, light, washer, water\_heater, fan, other. |
| Waiting queue | ordered list of WAITING devices | Order: priority, then the time the device joined (R4). |
| Return plan | preference (shower / cool), phase, water heater, air conditioner | Exists only during R5. |
| Schedule | id, device, time (HH:MM), action (ON / OFF), enabled, last result | Fires every simulated day (R10). At most 30. |
| Demand response event | cap (W), duration (min), normal limit, end time | At most one at a time (R12). |
| Event log entry | time, type, level (INFO / WARNING / URGENT), device, decision, reason | Newest first; the last 500 are kept. |
| Power history point | simulated minute, usage (W), limit (W) | One per simulated minute, last 240 minutes. |


**Domain model (class diagram)**

```mermaid
classDiagram
  direction LR
  class HomeEngine {
    +tick()
    +leaveHome() / returnHome(pref) / arrive()
    +turnOn(id) / turnOff(id)
    +injectFault(id) / repair(id)
    +setPowerLimit(W) / startDemandResponse(cap, min)
  }
  class Home {
    mode: HOME | AWAY | RETURNING
    time: simulated minute
    powerLimit: W
    indoorTemp / outdoorTemp: °C
    highPower: boolean
    clock: paused, speed
    usage() W
    available() W
  }
  class Room {
    id
    name
  }
  class Device {
    id, name, type
    power: W
    ecoPower: W or none
    priority: 1..5
    awayPolicy: KEEP | TURN_OFF | FINISH_THEN_OFF | CONDITIONAL
    jobMinutes: min or continuous
    state: OFF | RUNNING | WAITING | FINISHING | FAULT
    level: FULL | ECO
    remaining: min
    note: reason
  }
  class WaitingQueue {
    order: priority, then time joined
  }
  class ReturnPlan {
    preference: shower | cool
    phase
  }
  class Schedule {
    at: HH:MM
    action: ON | OFF
    enabled
    last result
  }
  class DemandResponse {
    cap: W
    minutes
    baseLimit: W
    until
  }
  class EventLogEntry {
    time, type, level
    decision, reason
  }
  class PowerHistoryPoint {
    minute, usage, limit
  }
  HomeEngine --> Home : owns the state of
  Home "1" *-- "1..*" Room
  Room "1" *-- "0..*" Device
  Device "1" *-- "0..*" Schedule
  Home "1" *-- "1" WaitingQueue
  WaitingQueue o-- "0..*" Device : WAITING devices
  Home "1" *-- "0..1" ReturnPlan
  ReturnPlan --> "2" Device : water heater, AC
  Home "1" *-- "0..1" DemandResponse
  Home "1" *-- "0..500" EventLogEntry
  EventLogEntry --> "0..1" Device
  Home "1" *-- "0..240" PowerHistoryPoint
```

A Home has many Rooms; a Room has many Devices; a Device has 0…n Schedules. The waiting queue, the return plan and the demand response event refer to devices; every rule writes Event log entries.

**Total power usage** = the sum, over devices in RUNNING or FINISHING, of their power (or their reduced power when their level is ECO). OFF, WAITING and FAULT devices use 0 W.

### 2.3 Default devices (initial state)

| Device | Room | Power | Reduced power | Priority | Away policy | Job length | State after Reset |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Refrigerator | Kitchen | 150 W | — | 1 | KEEP | continuous | RUNNING |
| Air conditioner | Living room | 2500 W | 1500 W | 2 | TURN\_OFF | continuous | OFF |
| Light (living room) | Living room | 100 W | — | 2 | TURN\_OFF | continuous | OFF |
| Light (bedroom) | Bedroom | 100 W | — | 2 | TURN\_OFF | continuous | OFF |
| Washing machine | Bathroom | 500 W | — | 3 | FINISH\_THEN\_OFF | 30 min | OFF |
| Water heater | Bathroom | 4000 W | — | 2 | TURN\_OFF | continuous (20 min in a return plan) | OFF |
| Ventilation fan | Living room | 100 W | — | 3 | CONDITIONAL | continuous | OFF |

After Reset: mode HOME, time 08:00, indoor 26 °C, outdoor 30 °C, limit 5000 W, usage 150 W, clock paused, no schedules.

### 2.4 States and transitions

**Household mode**

```mermaid
stateDiagram-v2
  [*] --> HOME
  HOME --> AWAY: Leave Home (R1)
  AWAY --> RETURNING: Return Home — Shower first / Cool first (R5)
  RETURNING --> HOME: Arrived (R8)
  AWAY --> HOME: Arrived (R8)
  RETURNING --> AWAY: Leave Home (R1, plan cancelled)
```

**Device state**

```mermaid
stateDiagram-v2
  [*] --> OFF
  OFF --> RUNNING: start, power fits (R4 / R11)
  OFF --> WAITING: start, not enough power (R4)
  WAITING --> RUNNING: power released (R4)
  WAITING --> OFF: cancelled / leaving home (R1, R8)
  RUNNING --> OFF: turned off / job finished (R2)
  RUNNING --> WAITING: paused when the limit drops (R12, D4)
  RUNNING --> FINISHING: Leave Home with a job in progress (R1)
  FINISHING --> OFF: job finished / turned off (R2, R8)
  FINISHING --> RUNNING: Arrived (D7)
  OFF --> FAULT: inject fault (R6)
  RUNNING --> FAULT: inject fault (R6)
  WAITING --> FAULT: inject fault (R6, R8)
  FINISHING --> FAULT: inject fault (R6)
  FAULT --> OFF: Repair (R6)
```

Every transition goes through a rule: starting always passes the power check (R4), and any state can fall into FAULT (R6), which only Repair leaves.

| Device state | Meaning | Uses power |
| --- | --- | --- |
| OFF | Not running. | no |
| RUNNING | Running, at FULL or ECO level. | yes |
| WAITING | Asked to start, but not enough power; in the queue. | no |
| FINISHING | Was running a timed job when the user left (FINISH\_THEN\_OFF); turns off when the job ends. | yes |
| FAULT | Failed; power cut; must be repaired. | no |

### 2.5 How the parts interact

**A user action** (for example "turn on the water heater"): the client sends `POST /api/devices/water-heater/on` → the API calls `engine.turnOn()` → the engine applies the rules (R4 decides start or wait), writes log entries, re-checks the warning (R7) and records a history point → the API returns the new state, or HTTP 400 with the reason. The client shows it immediately.

**One clock tick** (one simulated minute) runs these steps in this order:

1. Time advances by 1 minute; running timed jobs count down by 1.
2. Jobs that reach 0 turn OFF (R2), and the return plan moves to its next phase (R5). Released power goes to the waiting queue (R4).
3. A demand response event whose time is over ends (R12).
4. Schedules due at this minute fire (R10).
5. Every 10th minute, the indoor temperature changes (D2).
6. While AWAY, the ventilation rule runs (R3).
7. The high power warning is updated (R7) and a history point is recorded.

### 2.6 REST API

| Method & path | Body | Purpose |
| --- | --- | --- |
| GET `/api/state` |  | Full system state |
| GET `/api/assistant/status` · POST `/api/assistant/interpret` | interpret: `{ text, history?, apiKey? }` | Check server Gemini configuration · convert natural language into a validated action preview (does not execute it); an optional user key is used for this request only |
| POST `/api/mode/leave` · `/return` · `/arrive` | return: `{ preference: "shower" or "cool" }` | Leave Home (R1), Return Home (R5), Arrived (R8) |
| POST `/api/devices/:id/on` · `/off` | on: optional `{ minutes, afterDeviceId }` | Manual control (R4, R11); timed on-runs can wait for a prior device to finish and automatically shut off after the requested simulated minutes |
| POST / PUT / DELETE `/api/devices[/:id]` | device fields | Device configuration (R9) |
| POST / PUT / DELETE `/api/rooms[/:id]` | `{ name }` | Room configuration |
| POST / PUT / DELETE `/api/schedules[/:id]` | `{ deviceId, at, action, enabled }` | Schedules (R10) |
| POST `/api/sim/reset` |  | Reload the initial state |
| POST `/api/sim/scenario/:id` |  | Run a preset scenario |
| GET `/api/checks` · POST `/api/sim/check/:id` |  | Run the self-check · load a scenario's initial condition |
| POST `/api/sim/clock` · `/skip` | `{ paused, speed }` · `{ minutes }` | Clock control |
| POST `/api/sim/temperature` · `/power-limit` | `{ indoor, outdoor }` · `{ limit }` | Environment and limit |
| POST / DELETE `/api/sim/demand` | `{ cap, minutes }` | Start / end demand response (R12) |
| POST `/api/sim/devices/:id/fault` · `/repair` |  | Inject / repair a fault (R6) |

## 3. Behavior Specification

The system follows 12 rules. The most important is that **total usage never exceeds the power limit**: every rule that starts a device goes through the power check (R4), and every rule that lowers the limit first reduces, then pauses devices. Every decision is written to the event log with its reason, and every rejected request returns a message that the page shows.

### 3.1 Definitions and constants

| Name | Value |
| --- | --- |
| Usage | Sum of the power drawn by RUNNING and FINISHING devices (reduced power when the level is ECO) |
| Available power | Power limit − usage |
| Power limit | 5000 W after Reset; 500–20000 W from the Testing Panel |
| High power threshold (R7) | 80% of the limit (4000 W at 5000 W) |
| Fan thresholds (R3) | starts above 32 °C, stops below 29 °C |
| Temperature step (D2) | every 10 simulated minutes: AC at full power −1.0 °C, AC at reduced level −0.5 °C (neither below 24 °C); else fan running −0.5 °C; else 0.5 °C toward the outdoor temperature |
| Return plan times (R5) | water heater 20 min; "Cool first" AC phase 15 min |
| Priority | 1 (highest) to 5 |
| Clock | 1 tick = 1 simulated minute; ×1 = 1 tick/s, ×10 = 10 ticks/s; paused after Reset, a preset scenario or a loaded check (D1) |
| Input ranges | names 1–40 characters; device power 1–20000 W; job length 1–600 min or continuous; temperatures −20 to 50 °C; skip 1–1440 min; schedule time HH:MM; demand response 1–240 min |

### 3.2 Household modes

| From | Button | To | Notes |
| --- | --- | --- | --- |
| HOME | Leave Home | AWAY | R1 |
| RETURNING | Leave Home | AWAY | R1; the return plan is cancelled |
| AWAY | Return Home (Shower first / Cool first) | RETURNING | R5 |
| AWAY | Arrived | HOME | R8 (arriving without preparation) |
| RETURNING | Arrived | HOME | R8 (early arrival) |

Any other press is rejected and logged: "Already in AWAY mode", ""Return Home" is only available in AWAY mode (current mode: …)", "Already in HOME mode" (D8).

### 3.3 Rules

#### R1 — Leaving home

**Trigger:** the user presses "Leave Home" in HOME or RETURNING.

**Response:** the mode becomes AWAY and an active return plan is cancelled. Each device is then handled by its away policy, and each action is logged with its reason:

| Away policy | Device RUNNING | Device WAITING |
| --- | --- | --- |
| KEEP | keeps running ("Kept running") | stays in the queue |
| TURN\_OFF | turns OFF | leaves the queue, becomes OFF |
| FINISH\_THEN\_OFF | with a job in progress → FINISHING (keeps its remaining time); without one → OFF | leaves the queue, becomes OFF |
| CONDITIONAL | decided by R3 | decided by R3 |

OFF and FAULT devices are not changed. After all devices are handled, R3 runs once, then released power goes to the waiting queue (R4).

#### R2 — Finish, then off

**Trigger:** a running timed job's remaining time reaches 0. Remaining time counts down by 1 every simulated minute, in every mode (D7).

**Response:** the device turns OFF. A FINISHING device logs "Job finished; turned off by away policy."; a RUNNING one logs "Job finished; turned off." The released power goes to the queue (R4).

#### R3 — Ventilation while away

**Applies to:** fan devices with away policy CONDITIONAL, **only in AWAY mode**. It is evaluated on leaving, after every tick and after every temperature change.

- Indoor temperature **above 32 °C** and the fan OFF → the fan is asked to start (through R4, so it may wait).
- Indoor temperature **below 29 °C** and the fan running or waiting → the fan turns OFF ("Turned off by rule").
- From 29 °C to 32 °C inclusive, the fan keeps its state (hysteresis, so it does not switch on and off repeatedly).
- When AWAY ends (Return Home or Arrived), a running or waiting fan turns OFF.
- In HOME and RETURNING the rule does not run; the fan can still be switched manually.

#### R4 — Power limit and waiting queue

**Trigger:** any request to start a device, in any mode: manual, R3, R5, R10, or the queue itself.

**Response:**

1. A device in FAULT is rejected: "… is in FAULT; repair it before turning it on".
2. A device that alone (at its lowest level) needs more than the limit is rejected and **never queued** (R9).
3. If its full power ≤ available power, it starts (RUNNING, level FULL).
4. Otherwise, if it has a reduced power ≤ available power, it starts at the reduced level (R11).
5. Otherwise it becomes WAITING, with the reason "Not enough power: needs X W, only Y W available".

**Queue order:** smaller priority number first; equal priority → the device that joined first. During a return plan, the two plan devices share the better of their two priorities and the chosen preference orders them (R5).

**Release:** whenever power is released (a device turns off, finishes, fails or is deleted, or the limit rises), the queue is checked in order and **every device that now fits starts**, even if a device ahead of it still does not fit (D3). Turning off a WAITING device removes it from the queue ("Cancelled by user").

**Invariant:** usage ≤ limit at all times.

#### R5 — Preparing to return

**Trigger:** the user presses "Return Home" in AWAY mode and chooses a preference.

**Response:** the mode becomes RETURNING, the fan turns off (R3), and a return plan starts for the water heater and the air conditioner, which cannot run together (150 + 4000 + 2500 = 6650 W > 5000 W):

| Preference | Order |
| --- | --- |
| Shower first | Water heater runs 20 min while the AC waits → water heater OFF → AC starts and keeps running. |
| Cool first | AC runs 15 min while the water heater waits → AC OFF → water heater runs 20 min → water heater OFF → AC starts again and keeps running. |

Each plan device is requested through R4 in that order: one already running joins the plan with the new run time, one already waiting keeps waiting with it, and one in FAULT is skipped. If the water heater is missing or in FAULT, the plan ends at once and the AC simply runs.

**Exceptional situations:**

- Water heater fails or is deleted during the plan → the plan ends; the AC keeps running without a time limit, or starts if it was off (D5).
- AC fails or is deleted → the plan is cancelled; the water heater finishes its run (D5).
- The user turns either plan device on or off by hand → the plan is cancelled; the user took over (D6).
- "Leave Home" during RETURNING → the plan is cancelled and R1 applies.
- "Arrived" → the mode becomes HOME and the plan continues to its end (R8).

#### R6 — Device failure

**Trigger:** "Inject fault" on a device that is not already in FAULT (Testing Panel or device drawer).

**Response:**

- The device becomes FAULT immediately: its power is cut, its job is lost, and a waiting device leaves the queue.
- A warning banner and notification appear: "… is in FAULT; its power is cut until it is repaired." For the **refrigerator** the level is **URGENT**: "URGENT: Refrigerator has failed — food may spoil. Repair it as soon as possible."
- The released power goes to the waiting queue at once (R4); the return plan reacts as in R5.
- While in FAULT the device cannot be turned on or off and its schedules are skipped.
- **Repair** returns it to OFF. It is **not** restarted automatically, and its warning disappears.

#### R7 — High power warning

**Trigger:** checked after every action and every tick.

**Response:** when usage reaches **80% of the limit or more**, a yellow "High power usage: X W of Y W (≥ 80%)" banner appears, a notification pops up, and "High power warning shown" is logged. When usage drops below 80%, the banner disappears and "High power warning cleared" is logged. The threshold follows the current limit (for example 1600 W during a 2000 W demand response). Because of R4, usage never goes above 100%.

#### R8 — Edge cases

| Situation | Behavior |
| --- | --- |
| Early arrival: "Arrived" in RETURNING | Mode becomes HOME at once. Running and waiting devices keep their states, and the return plan continues to its end (for example the water heater keeps heating and the AC keeps waiting). |
| "Arrived" in AWAY | Mode becomes HOME; the fan rule stops (R3); FINISHING devices become RUNNING and finish their job normally. |
| Manual stop while away | Turning off a FINISHING device (for example the washing machine) makes it OFF at once; the log says "Turned off by user". |
| Leaving with waiting devices | A WAITING device with policy TURN\_OFF or FINISH\_THEN\_OFF leaves the queue and becomes OFF (R1). |
| Fault while waiting | A WAITING device that fails leaves the queue and becomes FAULT; it does not start when power is released (R6). |

#### R9 — Configuration constraints

- **Power and reduced power can only be changed while the device is OFF.** Otherwise the edit is rejected with "Turn the device off before editing its power". Name, room, type, priority, away policy and job length can change at any time.
- Reduced power must be lower than full power.
- **Deleting a device** works in any state. It also removes the device from the waiting queue and deletes its schedules; released power goes to the queue (R4); a plan device follows R5.
- **A device that alone exceeds the limit** (at its lowest level) is rejected when it is turned on, with the reason shown, and is never queued, so no device waits forever. If the limit later drops below what a waiting device needs, that device leaves the queue and becomes OFF.
- **Rooms:** names are unique (case-insensitive); a room can be deleted only when it has no devices ("… still has N device(s); move or delete them first").

#### R10 — Schedules

A schedule = device + time (HH:MM) + action (turn ON or OFF). It repeats every simulated day and can be disabled. Each device has at most one schedule per time; there are at most 30 schedules.

**Trigger:** the simulated clock reaches the schedule's time and the schedule is enabled.

**Response:** it acts like the user pressing on or off, and its result is shown as "Last run" and logged:

| Situation at that minute | Result |
| --- | --- |
| ON, device OFF, fits at full power | Started (R4) |
| ON, fits only at the reduced level | Started at reduced level (R11) |
| ON, does not fit | WAITING in the queue (R4) |
| ON, device alone exceeds the limit | Rejected, not queued (R9) |
| ON, mode AWAY and away policy TURN\_OFF or CONDITIONAL | **Skipped**: nobody is home |
| OFF, device running or waiting | Turned off / removed from the queue |
| Device already in the requested state | Skipped |
| Device in FAULT | Skipped (warning) |
| Device is part of an active return plan | Skipped: the plan keeps control |

A device started by a schedule while AWAY shows RUNNING; FINISHING is only for jobs that were running at the moment of leaving.

#### R11 — Reduced operating level

A device may have a reduced power. By default only the air conditioner has one: **1500 W instead of 2500 W**.

- **Starting:** full power if it fits; otherwise the reduced level if that fits ("Started at reduced level"); otherwise WAITING. This applies to manual starts, the return plan, schedules and the queue.
- **Lowering the limit** (Testing Panel or R12): devices with a reduced level switch to it first, lowest priority first. Only if usage still exceeds the limit are devices paused (D4).
- **Back to full power:** when **no device is waiting** and the extra power fits, a reduced device returns to full ("Back to full power"). Waiting devices therefore always get released power first.
- A new request never pushes a running device down to its reduced level; the new device waits instead.
- At the reduced level the AC cools 0.5 °C per 10 minutes instead of 1.0 °C.
- The UI shows an **Eco** badge and the power actually drawn.

#### R12 — Demand response

**Trigger:** the utility asks the home to stay under a cap for N minutes. This is started from the Testing Panel: the cap must be below the current limit (and at least 500 W), and N must be 1–240.

**Response:**

1. The event is logged and a banner shows "Demand response: the utility asks to stay under X W until HH:MM (N min left)".
2. The limit drops to the cap: reducible devices switch to their reduced level (R11), then the lowest-priority, most recently started devices are paused into the queue until usage fits. Waiting devices that alone exceed the cap leave the queue.
3. While the event is active, manual limit changes are rejected and a second event cannot start.
4. When the time is over (or "End now" is pressed) the previous limit returns, paused devices resume (R4), and reduced devices return to full power (R11).

### 3.4 Rejected requests

Every rejected request leaves the system unchanged, returns HTTP 400 and shows its message in a red notification; rule-related ones are also logged as REJECTED.

| Request | Message |
| --- | --- |
| Turn on a device in FAULT | … is in FAULT; repair it before turning it on |
| Turn on a device bigger than the limit | … needs X W, which alone exceeds the household limit of Y W; it is not queued |
| Turn off / on a device already OFF / on | … is already OFF / RUNNING / WAITING / FINISHING |
| Turn off a device in FAULT | … is in FAULT; use "Repair" in the testing panel |
| Edit power while the device is on | Turn the device off before editing its power |
| Reduced power ≥ power | Reduced power must be lower than full power |
| Delete a room that has devices | "…" still has N device(s); move or delete them first |
| Duplicate room name | A room named "…" already exists |
| Invalid mode button | Already in AWAY mode · "Return Home" is only available in AWAY mode · Already in HOME mode |
| Change the limit during demand response | A demand response event is active (cap X W); end it before changing the limit |
| Second schedule for the same device and time | … already has a schedule at HH:MM |
| Out-of-range values | Each names the allowed range (for example "Power limit must be an integer between 500 and 20000 W") |

### 3.5 Design decisions

The proposal left these points open; they were decided during implementation.

| # | Topic | Decision |
| --- | --- | --- |
| D1 | Clock after reset | The clock is paused after every Reset, preset scenario and loaded check; Resume or Skip moves time. The TA always gets the same result. |
| D2 | Indoor temperature | Every 10 minutes: AC at full power −1.0 °C, at reduced level −0.5 °C (not below 24 °C); else fan −0.5 °C; else 0.5 °C toward outdoor. Applies in every mode. |
| D3 | Queue release | Every waiting device that fits starts, even if one ahead of it does not; no power is left idle. |
| D4 | Lowering the limit | Reduce reducible devices first (R11); then pause the lowest priority, most recently started devices until usage fits; then remove waiting devices that alone exceed the new limit. Raising the limit re-checks the queue. |
| D5 | Plan device fails | Water heater fails → plan ends, AC takes over. AC fails → plan cancelled, water heater finishes. |
| D6 | Manual control while AWAY / RETURNING | Allowed, always through R4. Manual control of a plan device cancels the plan. |
| D7 | Timed jobs | Job time counts down in every mode; FINISHING only labels a job that was running when the user left. Arrived turns FINISHING back into RUNNING. |
| D8 | Mode buttons | Leave Home: from HOME or RETURNING. Return Home: only from AWAY. Arrived: from AWAY or RETURNING. |
| D9 | Room deletion | Only when the room has no devices. |
| D10 | Schedules (R10) | Daily, ON/OFF, through R4, with the skip cases in R10. Deleting a device deletes its schedules. |
| D11 | Power history | One point per simulated minute, last 240 minutes, drawn with the limit, the 80% line and event markers. |
| D12 | Self-check | T1–T27 are executable; the Testing Panel shows expected vs actual; `npm test` fails if one fails. |
| D13 | Reduced level (R11) | Back to full only when nothing waits; new requests never reduce running devices. |
| D14 | Demand response (R12) | One event at a time; limit changes blocked meanwhile; restored automatically. |
| D15 | Rules page, CSV | The Rules page maps R1–R12 to their scenarios; the event log exports as CSV. |

## 4. Testing Guide

Every major behavior has at least one reproducible scenario: **27 scenarios (T1–T27) with 157 expected results**, covering all 12 rules (Section 4.6). T24–T27 are boundary scenarios: each one checks a threshold exactly and one step past it. The same scenarios are built into the Testing Panel as the Self-check, which currently shows **27 / 27 passed**.

### 4.1 Starting point

Every scenario starts from **Reset** (Testing Panel → "Reset system"): mode HOME, time **08:00**, indoor 26 °C, outdoor 30 °C, limit 5000 W, only the refrigerator RUNNING (150 W), no schedules, **clock paused**. Keep the clock paused and move time only with **Skip**, so the times in T18–T20 line up.

### 4.2 Three ways to run a scenario

1. **Automatic:** open the Testing Panel. The Self-check runs all scenarios on a fresh copy of the initial state (the live system is not changed) and lists expected vs actual for every step. Press "Run again" to repeat.
2. **By hand from a prepared state (recommended):** in the Self-check, open a scenario and press **Load in live system**. This applies Reset plus the Initial Condition. Then do the Test Actions yourself and compare.
3. **Completely by hand:** press Reset, set up the Initial Condition yourself, then do the Test Actions.

### 4.3 Where each action is

| Action | Where |
| --- | --- |
| Leave Home / Return Home (Shower first, Cool first) / Arrived | "Household mode" section at the top of the Dashboard, or the Testing Panel |
| Turn a device on or off | Its switch on the Dashboard, or the device table in the Testing Panel |
| Inject fault / Repair | Device table in the Testing Panel, or click a device to open its drawer |
| Skip forward N minutes | Testing Panel → Simulated clock: the +1m … +60m chips, or type N and press Go |
| Set indoor / outdoor temperature | Testing Panel → Environment sliders (0.5 °C steps) |
| Set the power limit | Testing Panel → Household power limit: the slider, the 2000 / 3000 / 5000 / 8000 W chips, or type an exact value in the box and press **Set W** |
| Start / end demand response | Testing Panel → Demand response event: cap, minutes, Start / End now |
| Add, edit, delete devices; add schedules | Rooms & Devices (pencil = edit, bin = delete; Schedules section at the bottom) |

### 4.4 Where to read the result

| Expected item | Where it shows |
| --- | --- |
| Device state (OFF, RUNNING, WAITING, FINISHING, FAULT) | Badge on the device tile and in the Testing Panel device table |
| Level ECO / FULL | An **Eco** badge next to RUNNING means ECO; no badge means FULL |
| Total power | The large number in "Household power" (Dashboard), and the pill in "Household power limit" (Testing Panel) |
| Waiting queue | "Waiting queue" panel (number of devices and their order) |
| Which changes the system made by itself | For about 2.5 s after a change, a device that a rule changed (not the one you clicked) glows and shows a tag such as **Auto · R4**; a device you turned on that had to wait shows **R4 · waits**. A device leaving the queue shows where it went (Started / Removed / Fault). |
| Warnings | Banners at the top of every page, plus pop-up notifications |
| Rejected request | Red "Not allowed" notification with the message |
| Log entries | Event Log page (search box), or "Live activity" / "What the system did" |
| Mode, time, indoor temperature | Top bar, and the Household mode and Climate sections of the Dashboard |

### 4.5 Scenarios

#### T1 — Leaving home (R1, R2)

**Initial Condition:** Reset. Turn on the air conditioner, the living room light and the washing machine (30-minute job). Total 3250 W.

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Press "Leave Home". | Mode: **AWAY**; Air conditioner: **OFF**; Light (living room): **OFF**; Refrigerator: **RUNNING**; Washing machine: **FINISHING**; Total power: **650 W** |
| 2 | Skip forward 30 minutes. | Washing machine: **OFF**; Event log shows "Job finished; turned off by away policy."; Total power: **150 W** |

#### T2 — Return home, shower first (R4, R5, R7)

**Initial Condition:** Reset, then press "Leave Home". Only the refrigerator is RUNNING (150 W).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Press "Return Home" and choose "Shower first". | Mode: **RETURNING**; Water heater: **RUNNING**; Air conditioner: **WAITING**; Total power: **4150 W**; High power warning: **shown** |
| 2 | Skip forward 20 minutes. | Water heater: **OFF**; Air conditioner: **RUNNING**; Total power: **2650 W**; High power warning: **not shown** |
| 3 | Skip forward 60 minutes. | Air conditioner (keeps running): **RUNNING** |

#### T3 — Return home, cool first (R5)

**Initial Condition:** Reset, then press "Leave Home".

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Press "Return Home" and choose "Cool first". | Air conditioner: **RUNNING**; Water heater: **WAITING**; Total power: **2650 W** |
| 2 | Skip forward 15 minutes. | Air conditioner: **OFF**; Water heater: **RUNNING**; Total power: **4150 W** |
| 3 | Skip forward 20 minutes. | Water heater: **OFF**; Air conditioner: **RUNNING**; Total power: **2650 W** |

#### T4 — Device failure releases power (R4, R6)

**Initial Condition:** Reset → "Leave Home" → "Return Home" (Shower first): water heater RUNNING, air conditioner WAITING, 4150 W.

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Inject a fault on the water heater. | Water heater: **FAULT**; Air conditioner (starts at once): **RUNNING**; Total power: **2650 W**; Fault warning: **shown** |
| 2 | Press "Repair" on the water heater. | Water heater (not restarted): **OFF**; Air conditioner: **RUNNING** |

#### T5 — Power limit while at home (R4, R7)

**Initial Condition:** Reset (mode HOME, 150 W).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Turn on the air conditioner. | Air conditioner: **RUNNING**; Total power: **2650 W**; High power warning: **not shown** |
| 2 | Turn on the water heater. | Water heater: **WAITING**; Total power: **2650 W** |
| 3 | Turn off the air conditioner. | Water heater (starts automatically): **RUNNING**; Total power: **4150 W**; High power warning: **shown** |

#### T6 — Waiting queue: smaller devices are not blocked (R4)

**Initial Condition:** Reset. Turn on the water heater and the washing machine (4650 W).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Turn on the air conditioner. | Air conditioner: **WAITING** |
| 2 | Turn on the living room light (100 W). | Light (living room), fits: **RUNNING**; Air conditioner: **WAITING**; Total power: **4750 W** |
| 3 | Turn off the washing machine (frees 500 W). | Air conditioner (still does not fit): **WAITING** |
| 4 | Turn off the water heater. | Air conditioner: **RUNNING**; Total power: **2750 W** |

#### T7 — Ventilation while away, with hysteresis (R3)

**Initial Condition:** Reset → "Leave Home" → outdoor 36 °C, indoor 31.5 °C.

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Skip forward 10 minutes. | Indoor temperature: **32 °C**; Ventilation fan (32 is not above 32): **OFF** |
| 2 | Skip forward 10 minutes. | Indoor temperature: **32.5 °C**; Ventilation fan: **RUNNING** |
| 3 | Set indoor temperature to 30 °C. | Ventilation fan (between 29 and 32, keeps its state): **RUNNING** |
| 4 | Set indoor temperature to 28.5 °C. | Ventilation fan: **OFF** |
| 5 | Set indoor temperature to 33 °C, then press "Return Home" (Shower first). | Ventilation fan (AWAY ended): **OFF** |

#### T8 — Ventilation rule only applies while away (R3)

**Initial Condition:** Reset (mode HOME).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Set indoor temperature to 35 °C. | Ventilation fan: **OFF** |

#### T9 — Refrigerator failure is urgent (R6)

**Initial Condition:** Reset.

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Inject a fault on the refrigerator. | Refrigerator: **FAULT**; Total power: **0 W**; URGENT warning: **shown** |
| 2 | Press "Repair" on the refrigerator. | Refrigerator (not restarted): **OFF**; Warnings on screen: **none** |

#### T10 — Early arrival keeps device states (R8)

**Initial Condition:** Reset → "Leave Home" → "Return Home" (Shower first) → skip 5 minutes.

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Press "Arrived". | Mode: **HOME**; Water heater: **RUNNING**; Air conditioner: **WAITING** |
| 2 | Skip forward 15 minutes. | Water heater (20-minute run done): **OFF**; Air conditioner: **RUNNING** |

#### T11 — Manual stop of a finishing device (R8)

**Initial Condition:** Reset → turn on the washing machine → "Leave Home" (washing machine FINISHING).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Turn off the washing machine. | Washing machine: **OFF**; Event log shows "Turned off by user" |

#### T12 — Leaving with waiting devices (R8)

**Initial Condition:** Reset → turn on the air conditioner, then the water heater (water heater WAITING).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Press "Leave Home". | Water heater (removed from queue): **OFF**; Waiting queue: **empty** |

#### T13 — Fault while waiting (R8, R6)

**Initial Condition:** Reset → turn on the air conditioner, then the water heater (water heater WAITING).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Inject a fault on the water heater. | Water heater: **FAULT**; Waiting queue: **empty** |
| 2 | Turn off the air conditioner. | Water heater (does not start): **FAULT** |

#### T14 — Power can only be edited while OFF (R9)

**Initial Condition:** Reset → turn on the air conditioner.

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Rooms & Devices → edit the air conditioner → set power to 2000 W → save. | Request: **rejected**; Message: **Turn the device off before editing its power**; Air conditioner power: **2500 W** |
| 2 | Turn off the air conditioner, then set its power to 2000 W again. | Request: **accepted**; Air conditioner power: **2000 W** |

#### T15 — A device larger than the limit is never queued (R9)

**Initial Condition:** Reset → Rooms & Devices → add a device "Oven" (Kitchen, 6000 W).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Turn on the Oven. | Request: **rejected** with the reason "… alone exceeds the household limit …"; Oven: **OFF**; Waiting queue: **empty** |

#### T16 — Deleting a waiting device (R9)

**Initial Condition:** Reset → turn on the water heater, then the air conditioner (air conditioner WAITING).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Rooms & Devices → delete the air conditioner. | Waiting queue: **empty** |

#### T17 — Lowering the power limit: reduce first, then pause (R11, R4, R7)

**Initial Condition:** Reset → turn on the air conditioner (priority 2, full 2500 W) and the washing machine (priority 3). 3150 W.

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Set the power limit to 3000 W. | Air conditioner level (reduced to 1500 W): **ECO**; Washing machine (keeps running): **RUNNING**; Total power: **2150 W** |
| 2 | Set the power limit to 2000 W. | Washing machine (lowest priority, paused): **WAITING**; Air conditioner: **RUNNING**; Total power: **1650 W** |
| 3 | Set the power limit back to 5000 W. | Washing machine (resumes its job): **RUNNING** with **30 min** remaining; Air conditioner level (back to full): **FULL**; Total power: **3150 W** |

#### T18 — Scheduled start waits for power (R10, R4)

**Initial Condition:** Reset → turn on the water heater (4150 W) → add schedule "Air conditioner, Turn on, 08:10".

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Skip forward 9 minutes (08:09). | Air conditioner: **OFF** |
| 2 | Skip forward 1 minute (08:10). | Air conditioner (schedule fired, not enough power): **WAITING**; Total power: **4150 W** |
| 3 | Turn off the water heater. | Air conditioner: **RUNNING** |

#### T19 — Schedules while away (R10, R1)

**Initial Condition:** Reset → add schedules "Light (living room), Turn on, 08:05" and "Washing machine, Turn on, 08:05" → "Leave Home".

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Skip forward 5 minutes (08:05). | Light (living room), policy TURN\_OFF, skipped: **OFF**; Event log shows "Schedule skipped"; Washing machine, policy FINISH\_THEN\_OFF, runs its job: **RUNNING** |
| 2 | Skip forward 30 minutes. | Washing machine (job done): **OFF** |

#### T20 — Scheduled turn-off (R10)

**Initial Condition:** Reset → turn on the bedroom light → add schedule "Light (bedroom), Turn off, 08:05".

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Skip forward 5 minutes (08:05). | Light (bedroom): **OFF**; Total power: **150 W** |

#### T21 — Mode buttons follow HOME → AWAY → RETURNING → HOME (R1, R5)

**Initial Condition:** Reset (mode HOME).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Press "Return Home". | Request: **rejected**; Mode: **HOME** |
| 2 | Press "Arrived". | Request: **rejected** |
| 3 | Press "Leave Home", then "Arrived". | Both accepted; Mode: **HOME** |

#### T22 — Reduced operating level instead of waiting (R11, R4)

**Initial Condition:** Reset → set the power limit to 3000 W → turn on the washing machine (650 W in use, 2350 W free).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Turn on the air conditioner (full 2500 W does not fit). | Air conditioner: **RUNNING** at level **ECO**; Total power: **2150 W** |
| 2 | Turn off the washing machine (frees 500 W; 1350 W free ≥ the 1000 W extra needed). | Air conditioner level: **FULL**; Total power: **2650 W**; Event log shows "Back to full power" |
| 3 | Turn on the washing machine again (500 W; only 350 W free). | Washing machine (waits; running devices are not reduced for it): **WAITING**; Air conditioner level: **FULL**; Total power: **2650 W** |

#### T23 — Demand response event from the utility (R12, R11, R4)

**Initial Condition:** Reset → turn on the air conditioner and the washing machine (3150 W).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Testing Panel → Demand response: cap 2000 W for 30 minutes → Start. | Power limit: **2000 W**; Air conditioner level: **ECO**; Washing machine (paused): **WAITING**; Total power: **1650 W**; Demand response warning: **shown** |
| 2 | Try to set the power limit to 5000 W. | Request: **rejected**; Power limit: **2000 W** |
| 3 | Skip forward 30 minutes. | Power limit (restored): **5000 W**; Washing machine: **RUNNING**; Air conditioner level: **FULL**; Total power: **3150 W** |

#### T24 — Boundary: usage exactly at the limit (R4, R7)

**Initial Condition:** Reset → Rooms & Devices: set the washing machine's power to 850 W → turn on the water heater (4150 W in use, 850 W free).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Turn on the washing machine (4150 + 850 = exactly 5000 W). | Washing machine (fits exactly): **RUNNING**; Total power: **5000 W**; Available power: **0 W**; High power warning: **shown** |
| 2 | Turn on the living room light (100 W: would be 5100 W). | Light (living room), one step over: **WAITING**; Total power (never above the limit): **5000 W** |
| 3 | Turn off the washing machine. | Light (living room), starts from the queue: **RUNNING**; Total power: **4250 W** |

#### T25 — Boundary: the 80% warning line, 3999 W vs 4000 W (R7)

**Initial Condition:** Reset → Rooms & Devices: set the washing machine's power to 1349 W → turn on the air conditioner (2650 W).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Turn on the washing machine (2650 + 1349 = 3999 W, 1 W below 80%). | Total power: **3999 W**; High power warning: **not shown** |
| 2 | Turn off the washing machine, set its power to 1350 W, then turn it on again (exactly 4000 W = 80%). | Total power: **4000 W**; High power warning: **shown**; Event log shows "High power warning shown" |

#### T26 — Boundary: a device exactly as large as the limit (R9, R4, R6)

**Initial Condition:** Reset → Rooms & Devices: add a device "Kiln" (Kitchen, 5000 W, priority 3).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Turn on the Kiln (5000 W is not above the 5000 W limit, but the refrigerator uses 150 W). | Request: **accepted**; Kiln (queued, not rejected): **WAITING**; Waiting queue: **1** device |
| 2 | Inject a fault on the refrigerator (frees 150 W: exactly 5000 W available). | Kiln: **RUNNING**; Total power: **5000 W** |
| 3 | Turn off the Kiln, set its power to 5001 W, then turn it on. | Request: **rejected** ("… alone exceeds the household limit …"); Kiln (1 W over, never queued): **OFF**; Waiting queue: **empty** |

#### T27 — Boundary: power limit input range, 500–20000 W (R4)

**Initial Condition:** Reset (limit 5000 W, refrigerator 150 W).

| Step | Test Actions | Expected Behavior |
| --- | --- | --- |
| 1 | Testing Panel → Household power limit: type 499 in the box and press "Set W". | Request: **rejected** ("Power limit must be an integer between 500 and 20000 W"); Power limit: **5000 W** |
| 2 | Type 500 and press "Set W". | Request: **accepted**; Power limit: **500 W**; Refrigerator (150 W still fits): **RUNNING** |
| 3 | Type 20000 and press "Set W", then type 20001 and press "Set W". | Second request: **rejected**; Power limit (20000 accepted): **20000 W** |

### 4.6 Rule coverage

| Rule | Verified by |
| --- | --- |
| R1 Leaving home | T1, T19, T21 |
| R2 Finish, then off | T1 |
| R3 Ventilation while away | T7, T8 |
| R4 Power limit and queue | T2, T4, T5, T6, T17, T18, T22, T23, T24, T26, T27 |
| R5 Preparing to return | T2, T3, T21 |
| R6 Device failure | T4, T9, T13, T26 |
| R7 High power warning | T2, T5, T17, T24, T25 |
| R8 Edge cases | T10, T11, T12, T13 |
| R9 Configuration constraints | T14, T15, T16, T26 |
| R10 Schedules | T18, T19, T20 |
| R11 Reduced operating level | T17, T22, T23 |
| R12 Demand response | T23 |

### 4.7 Preset scenarios for quick demos

The Testing Panel also has 10 one-click scenarios. Each resets first and leaves the clock paused.

| Preset | What it shows |
| --- | --- |
| Morning departure | AC, living room light and washing machine on, then Leave Home (R1, R2) |
| Return home (shower first) | Water heater runs, AC waits (R5, R4, R7) |
| Return home (cool first) | AC runs, water heater waits (R5) |
| Heat wave: outdoor 36 °C | Away, indoor 32.5 °C: the fan starts (R3) |
| Evening at home: AC + water heater | The water heater waits (R4) |
| Air conditioner failure | The AC fails and the waiting water heater starts (R6, R4) |
| Scheduled AC during a shower | Skip 10 min: the scheduled AC waits for power (R10, R4) |
| AC at reduced level | Limit 3000 W: the AC runs at 1500 W (R11) |
| Demand response: 2000 W for 30 min | AC reduces, washing machine pauses; skip 30 min to recover (R12, R11) |
| Refrigerator failure (urgent) | URGENT warning (R6) |

## 5. How to Run

Two commands start everything: `npm install`, then `npm start`. The web app and the testing interface are then at http://localhost:3000. No database or other configuration is needed.

### 5.1 Requirements

- **Node.js 20 or newer** (tested with Node 24), which includes npm. Check with `node --version`.
- A modern browser (Chrome, Edge, Firefox or Safari).
- Internet access for `npm install`; the optional AI Assistant also needs access to the Gemini API.

### 5.2 Install and start

1. Unzip the submission (or clone the repository) and open a terminal in the project folder, the one that contains `package.json`.
2. Install the dependencies:

   ```bash
   npm install
   ```
3. Build the web client and start the server:

   ```bash
   npm start
   ```

   To enable the AI Assistant, set `GEMINI_API_KEY` in the server process environment before starting it. In PowerShell:

   ```powershell
   $env:GEMINI_API_KEY="your Gemini API key"
   npm start
   ```

   The key stays on the server and is never sent to the browser. The AI Assistant sends the user's instruction and the current household/device state to the Gemini API. It only proposes supported actions; the user must review and confirm each proposal, and the existing rule engine validates the operation. Optionally set `GEMINI_MODEL` (default: `gemini-3.5-flash-lite`; uses minimal thinking).

   Alternatively, users can enter their own Gemini API key in the AI Assistant. A personal key is kept only in the page's memory, sent to this app's server for each Gemini request, and cleared when the user leaves the Assistant page or reloads. It is not written to browser storage or saved by the app. Only enter a personal key when running the app locally or when you trust the server operator; a hosted server receives the key to make the Gemini request. A personal key takes precedence over the optional server key for that request.

   The terminal prints `Smart Home server running at http://localhost:3000`.
4. Open **http://localhost:3000** in the browser.

Stop the server with Ctrl + C. To start again without rebuilding, use `npm run serve`.

### 5.3 Configuration (optional)

| Setting | Default | How to change |
| --- | --- | --- |
| Port | 3000 | Environment variable `PORT`. macOS / Linux: `PORT=3001 npm start`. Windows PowerShell: `$env:PORT=3001; npm start`. |
| Initial data file | `server/data/initial-state.json` | Environment variable `INITIAL_STATE` = path to another JSON file with the same structure. |

### 5.4 Initial data

Nothing has to be initialized. On start, and on every Reset, the server loads `server/data/initial-state.json`: 4 rooms, 7 devices (Section 2.3), limit 5000 W, time 08:00, indoor 26 °C, outdoor 30 °C. All state is in memory, so restarting the server also returns to this state.

### 5.5 Accessing the web application and the testing interface

| Page | Address |
| --- | --- |
| Dashboard | http://localhost:3000 |
| Rooms & Devices | http://localhost:3000/#config |
| Event Log | http://localhost:3000/#log |
| Rules | http://localhost:3000/#rules |
| **Testing Panel** (testing interface, Self-check) | **http://localhost:3000/#testing** |

All pages are also in the left sidebar (on a phone or narrow window: the tab bar at the bottom). The Testing Panel runs the Self-check as soon as it opens; Section 4 explains the rest.

### 5.6 Automated tests

```bash
npm test
```

This runs 29 rule-engine tests, including one that runs all 27 Testing Guide scenarios. Expected output ends with `pass 29` and `fail 0`.

For development, `npm run dev` starts the API on port 3000 and a hot-reloading web client on http://localhost:5173.

### 5.7 Troubleshooting

| Problem | Fix |
| --- | --- |
| "Port 3000 is already in use" | Another program uses the port. Stop it, or start on another port (5.3) and open that port in the browser. |
| The page says "Frontend not built" | You ran `npm run serve` before building. Run `npm start` (or `npm run build`). |
| A red "Cannot reach the server" bar | The server is not running. Start it again with `npm start`. |
| `npm install` fails | Check `node --version` is 20 or newer, then retry. |
| Results differ from Section 4 | Press Reset first and move time only with Skip (the clock must stay paused), or use "Load in live system". |

### 5.8 Project layout

```
server/
  engine.js                 rule engine (pure, no timers) — all behavior rules R1–R12
  checks.js                 Testing Guide scenarios T1–T27 as executable self-checks
  scenarios.js              10 preset scenarios for the Testing Panel
  index.js                  Express REST API + simulation clock
  data/initial-state.json   rooms, devices and starting values (loaded on start and Reset)
  test/engine.test.js       29 automated tests
client/src/
  App.jsx                   layout, polling, notifications, device drawer
  pages/                    Dashboard, ConfigPage, EventLogPage, RulesPage, TestingPage
  components/               PowerCard, ModeCard, ClimateCard, HouseMap, PlanTimeline, PowerHistory, ...
docs/design-decisions.md    design decisions D1–D15 with their reasons
package.json                dependencies and scripts
vite.config.js              web client build configuration
```
