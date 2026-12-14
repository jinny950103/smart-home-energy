// Self-check: the Testing Guide scenarios as executable checks.
// Each check = an initial condition (setup), then steps; every step has an action and the
// expected observable results. The testing panel runs them on a fresh copy of the initial
// state (the live system is not touched), and `npm test` asserts that every check passes.
// "Load initial condition" applies the same setup to the live system so the TA can do the
// steps by hand and compare.

import { HomeEngine, RuleError } from './engine.js';

const state = (id) => (e) => e.device(id).state;
const watts = (e) => `${e.usage()} W`;
const warning = (e) => (e.highPower ? 'shown' : 'not shown');
const queueLen = (e) => e.queueOrder().length;
const level = (id) => (e) => e.device(id).level ?? '—';
const logged = (text) => (e) => (e.log.some((l) => `${l.decision} ${l.reason}`.includes(text)) ? 'yes' : 'no');
const request = (_e, ctx) => (ctx.error ? 'rejected' : 'accepted');

// [label, actual(engine, ctx), expected]
export const CHECKS = [
  {
    id: 'T1',
    title: 'Leaving home',
    rules: ['R1', 'R2'],
    initial: 'Reset. Turn on the air conditioner, the living room light and the washing machine (30-minute job). Total 3250 W.',
    setup(e) {
      e.turnOn('ac');
      e.turnOn('light-living');
      e.turnOn('washer');
    },
    steps: [
      {
        action: 'Press "Leave Home".',
        run: (e) => e.leaveHome(),
        expect: [
          ['Mode', (e) => e.mode, 'AWAY'],
          ['Air conditioner', state('ac'), 'OFF'],
          ['Light (living room)', state('light-living'), 'OFF'],
          ['Refrigerator', state('fridge'), 'RUNNING'],
          ['Washing machine', state('washer'), 'FINISHING'],
          ['Total power', watts, '650 W'],
        ],
      },
      {
        action: 'Skip forward 30 minutes.',
        run: (e) => e.skip(30),
        expect: [
          ['Washing machine', state('washer'), 'OFF'],
          ['Log: "Job finished; turned off by away policy."', logged('Job finished; turned off by away policy.'), 'yes'],
          ['Total power', watts, '150 W'],
        ],
      },
    ],
  },
  {
    id: 'T2',
    title: 'Return home — shower first',
    rules: ['R4', 'R5', 'R7'],
    initial: 'Reset, then press "Leave Home". Only the refrigerator is RUNNING (150 W).',
    setup(e) {
      e.leaveHome();
    },
    steps: [
      {
        action: 'Press "Return Home" and choose "Shower first".',
        run: (e) => e.returnHome('shower'),
        expect: [
          ['Mode', (e) => e.mode, 'RETURNING'],
          ['Water heater', state('water-heater'), 'RUNNING'],
          ['Air conditioner', state('ac'), 'WAITING'],
          ['Total power', watts, '4150 W'],
          ['High power warning', warning, 'shown'],
        ],
      },
      {
        action: 'Skip forward 20 minutes.',
        run: (e) => e.skip(20),
        expect: [
          ['Water heater', state('water-heater'), 'OFF'],
          ['Air conditioner', state('ac'), 'RUNNING'],
          ['Total power', watts, '2650 W'],
          ['High power warning', warning, 'not shown'],
        ],
      },
      {
        action: 'Skip forward 60 minutes.',
        run: (e) => e.skip(60),
        expect: [['Air conditioner (keeps running)', state('ac'), 'RUNNING']],
      },
    ],
  },
  {
    id: 'T3',
    title: 'Return home — cool first',
    rules: ['R5'],
    initial: 'Reset, then press "Leave Home".',
    setup(e) {
      e.leaveHome();
    },
    steps: [
      {
        action: 'Press "Return Home" and choose "Cool first".',
        run: (e) => e.returnHome('cool'),
        expect: [
          ['Air conditioner', state('ac'), 'RUNNING'],
          ['Water heater', state('water-heater'), 'WAITING'],
          ['Total power', watts, '2650 W'],
        ],
      },
      {
        action: 'Skip forward 15 minutes.',
        run: (e) => e.skip(15),
        expect: [
          ['Air conditioner', state('ac'), 'OFF'],
          ['Water heater', state('water-heater'), 'RUNNING'],
          ['Total power', watts, '4150 W'],
        ],
      },
      {
        action: 'Skip forward 20 minutes.',
        run: (e) => e.skip(20),
        expect: [
          ['Water heater', state('water-heater'), 'OFF'],
          ['Air conditioner', state('ac'), 'RUNNING'],
          ['Total power', watts, '2650 W'],
        ],
      },
    ],
  },
  {
    id: 'T4',
    title: 'Device failure releases power',
    rules: ['R4', 'R6'],
    initial: 'Reset → "Leave Home" → "Return Home" (Shower first): water heater RUNNING, air conditioner WAITING, 4150 W.',
    setup(e) {
      e.leaveHome();
      e.returnHome('shower');
    },
    steps: [
      {
        action: 'Inject a fault on the water heater.',
        run: (e) => e.injectFault('water-heater'),
        expect: [
          ['Water heater', state('water-heater'), 'FAULT'],
          ['Air conditioner (starts at once)', state('ac'), 'RUNNING'],
          ['Total power', watts, '2650 W'],
          ['Fault warning on screen', (e) => (e.getState().warnings.some((w) => w.deviceId === 'water-heater') ? 'shown' : 'not shown'), 'shown'],
        ],
      },
      {
        action: 'Press "Repair" on the water heater.',
        run: (e) => e.repair('water-heater'),
        expect: [
          ['Water heater (not restarted)', state('water-heater'), 'OFF'],
          ['Air conditioner', state('ac'), 'RUNNING'],
        ],
      },
    ],
  },
  {
    id: 'T5',
    title: 'Power limit while at home',
    rules: ['R4', 'R7'],
    initial: 'Reset (mode HOME, 150 W).',
    setup() {},
    steps: [
      {
        action: 'Turn on the air conditioner.',
        run: (e) => e.turnOn('ac'),
        expect: [
          ['Air conditioner', state('ac'), 'RUNNING'],
          ['Total power', watts, '2650 W'],
          ['High power warning', warning, 'not shown'],
        ],
      },
      {
        action: 'Turn on the water heater.',
        run: (e) => e.turnOn('water-heater'),
        expect: [
          ['Water heater', state('water-heater'), 'WAITING'],
          ['Total power', watts, '2650 W'],
        ],
      },
      {
        action: 'Turn off the air conditioner.',
        run: (e) => e.turnOff('ac'),
        expect: [
          ['Water heater (starts automatically)', state('water-heater'), 'RUNNING'],
          ['Total power', watts, '4150 W'],
          ['High power warning', warning, 'shown'],
        ],
      },
    ],
  },
  {
    id: 'T6',
    title: 'Waiting queue: smaller devices are not blocked',
    rules: ['R4'],
    initial: 'Reset. Turn on the water heater and the washing machine (4650 W).',
    setup(e) {
      e.turnOn('water-heater');
      e.turnOn('washer');
    },
    steps: [
      {
        action: 'Turn on the air conditioner.',
        run: (e) => e.turnOn('ac'),
        expect: [['Air conditioner', state('ac'), 'WAITING']],
      },
      {
        action: 'Turn on the living room light (100 W).',
        run: (e) => e.turnOn('light-living'),
        expect: [
          ['Light (living room) — fits, starts', state('light-living'), 'RUNNING'],
          ['Air conditioner', state('ac'), 'WAITING'],
          ['Total power', watts, '4750 W'],
        ],
      },
      {
        action: 'Turn off the washing machine (frees 500 W).',
        run: (e) => e.turnOff('washer'),
        expect: [['Air conditioner (still does not fit)', state('ac'), 'WAITING']],
      },
      {
        action: 'Turn off the water heater.',
        run: (e) => e.turnOff('water-heater'),
        expect: [
          ['Air conditioner', state('ac'), 'RUNNING'],
          ['Total power', watts, '2750 W'],
        ],
      },
    ],
  },
  {
    id: 'T7',
    title: 'Ventilation while away (hysteresis)',
    rules: ['R3'],
    initial: 'Reset → "Leave Home" → outdoor 36 °C, indoor 31.5 °C.',
    setup(e) {
      e.leaveHome();
      e.setTemperature({ outdoor: 36, indoor: 31.5 });
    },
    steps: [
      {
        action: 'Skip forward 10 minutes.',
        run: (e) => e.skip(10),
        expect: [
          ['Indoor temperature', (e) => `${e.indoorTemp} °C`, '32 °C'],
          ['Ventilation fan (32 is not above 32)', state('fan'), 'OFF'],
        ],
      },
      {
        action: 'Skip forward 10 minutes.',
        run: (e) => e.skip(10),
        expect: [
          ['Indoor temperature', (e) => `${e.indoorTemp} °C`, '32.5 °C'],
          ['Ventilation fan', state('fan'), 'RUNNING'],
        ],
      },
      {
        action: 'Set indoor temperature to 30 °C.',
        run: (e) => e.setTemperature({ indoor: 30 }),
        expect: [['Ventilation fan (between 29 and 32: keeps state)', state('fan'), 'RUNNING']],
      },
      {
        action: 'Set indoor temperature to 28.5 °C.',
        run: (e) => e.setTemperature({ indoor: 28.5 }),
        expect: [['Ventilation fan', state('fan'), 'OFF']],
      },
      {
        action: 'Set indoor temperature to 33 °C, then press "Return Home" (Shower first).',
        run: (e) => {
          e.setTemperature({ indoor: 33 });
          e.returnHome('shower');
        },
        expect: [['Ventilation fan (AWAY ended)', state('fan'), 'OFF']],
      },
    ],
  },
  {
    id: 'T8',
    title: 'Ventilation rule only applies while away',
    rules: ['R3'],
    initial: 'Reset (mode HOME).',
    setup() {},
    steps: [
      {
        action: 'Set indoor temperature to 35 °C.',
        run: (e) => e.setTemperature({ indoor: 35 }),
        expect: [['Ventilation fan', state('fan'), 'OFF']],
      },
    ],
  },
  {
    id: 'T9',
    title: 'Refrigerator failure is urgent',
    rules: ['R6'],
    initial: 'Reset.',
    setup() {},
    steps: [
      {
        action: 'Inject a fault on the refrigerator.',
        run: (e) => e.injectFault('fridge'),
        expect: [
          ['Refrigerator', state('fridge'), 'FAULT'],
          ['Total power', watts, '0 W'],
          ['URGENT warning', (e) => (e.getState().warnings.some((w) => w.level === 'URGENT') ? 'shown' : 'not shown'), 'shown'],
        ],
      },
      {
        action: 'Press "Repair" on the refrigerator.',
        run: (e) => e.repair('fridge'),
        expect: [
          ['Refrigerator (not restarted)', state('fridge'), 'OFF'],
          ['Warnings on screen', (e) => String(e.getState().warnings.length), '0'],
        ],
      },
    ],
  },
  {
    id: 'T10',
    title: 'Early arrival keeps device states',
    rules: ['R8'],
    initial: 'Reset → "Leave Home" → "Return Home" (Shower first) → skip 5 minutes.',
    setup(e) {
      e.leaveHome();
      e.returnHome('shower');
      e.skip(5);
    },
    steps: [
      {
        action: 'Press "Arrived".',
        run: (e) => e.arrive(),
        expect: [
          ['Mode', (e) => e.mode, 'HOME'],
          ['Water heater', state('water-heater'), 'RUNNING'],
          ['Air conditioner', state('ac'), 'WAITING'],
        ],
      },
      {
        action: 'Skip forward 15 minutes.',
        run: (e) => e.skip(15),
        expect: [
          ['Water heater (20-minute run done)', state('water-heater'), 'OFF'],
          ['Air conditioner', state('ac'), 'RUNNING'],
        ],
      },
    ],
  },
  {
    id: 'T11',
    title: 'Manual stop of a finishing device',
    rules: ['R8'],
    initial: 'Reset → turn on the washing machine → "Leave Home" (washing machine FINISHING).',
    setup(e) {
      e.turnOn('washer');
      e.leaveHome();
    },
    steps: [
      {
        action: 'Turn off the washing machine.',
        run: (e) => e.turnOff('washer'),
        expect: [
          ['Washing machine', state('washer'), 'OFF'],
          ['Log: "Turned off by user"', logged('Turned off by user'), 'yes'],
        ],
      },
    ],
  },
  {
    id: 'T12',
    title: 'Leaving with waiting devices',
    rules: ['R8'],
    initial: 'Reset → turn on the air conditioner, then the water heater (water heater WAITING).',
    setup(e) {
      e.turnOn('ac');
      e.turnOn('water-heater');
    },
    steps: [
      {
        action: 'Press "Leave Home".',
        run: (e) => e.leaveHome(),
        expect: [
          ['Water heater (removed from queue)', state('water-heater'), 'OFF'],
          ['Waiting queue length', (e) => String(queueLen(e)), '0'],
        ],
      },
    ],
  },
  {
    id: 'T13',
    title: 'Fault while waiting',
    rules: ['R8', 'R6'],
    initial: 'Reset → turn on the air conditioner, then the water heater (water heater WAITING).',
    setup(e) {
      e.turnOn('ac');
      e.turnOn('water-heater');
    },
    steps: [
      {
        action: 'Inject a fault on the water heater.',
        run: (e) => e.injectFault('water-heater'),
        expect: [
          ['Water heater', state('water-heater'), 'FAULT'],
          ['Waiting queue length', (e) => String(queueLen(e)), '0'],
        ],
      },
      {
        action: 'Turn off the air conditioner.',
        run: (e) => e.turnOff('ac'),
        expect: [['Water heater (does not start)', state('water-heater'), 'FAULT']],
      },
    ],
  },
  {
    id: 'T14',
    title: 'Power can only be edited while OFF',
    rules: ['R9'],
    initial: 'Reset → turn on the air conditioner.',
    setup(e) {
      e.turnOn('ac');
    },
    steps: [
      {
        action: 'Rooms & Devices → edit the air conditioner → set power to 2000 W → save.',
        expectError: true,
        run: (e) => e.updateDevice('ac', { power: 2000 }),
        expect: [
          ['Request', request, 'rejected'],
          ['Message', (_e, ctx) => ctx.error ?? '—', 'Turn the device off before editing its power'],
          ['Air conditioner power', (e) => `${e.device('ac').power} W`, '2500 W'],
        ],
      },
      {
        action: 'Turn off the air conditioner, then set its power to 2000 W again.',
        run: (e) => {
          e.turnOff('ac');
          e.updateDevice('ac', { power: 2000 });
        },
        expect: [
          ['Request', request, 'accepted'],
          ['Air conditioner power', (e) => `${e.device('ac').power} W`, '2000 W'],
        ],
      },
    ],
  },
  {
    id: 'T15',
    title: 'A device larger than the limit is never queued',
    rules: ['R9'],
    initial: 'Reset → add a device "Oven" (Kitchen, 6000 W).',
    setup(e) {
      e.addDevice({ name: 'Oven', roomId: 'kitchen', power: 6000, priority: 2, awayPolicy: 'TURN_OFF', type: 'other' });
    },
    steps: [
      {
        action: 'Turn on the Oven.',
        expectError: true,
        run: (e) => e.turnOn(e.devices.find((d) => d.name === 'Oven').id),
        expect: [
          ['Request', request, 'rejected'],
          ['Oven', (e) => e.devices.find((d) => d.name === 'Oven').state, 'OFF'],
          ['Waiting queue length', (e) => String(queueLen(e)), '0'],
          ['Reason shown', (_e, ctx) => (ctx.error?.includes('exceeds the household limit') ? 'yes' : 'no'), 'yes'],
        ],
      },
    ],
  },
  {
    id: 'T16',
    title: 'Deleting a waiting device',
    rules: ['R9'],
    initial: 'Reset → turn on the water heater, then the air conditioner (air conditioner WAITING).',
    setup(e) {
      e.turnOn('water-heater');
      e.turnOn('ac');
    },
    steps: [
      {
        action: 'Rooms & Devices → delete the air conditioner.',
        run: (e) => e.deleteDevice('ac'),
        expect: [['Waiting queue length', (e) => String(queueLen(e)), '0']],
      },
    ],
  },
  {
    id: 'T17',
    title: 'Lowering the power limit: reduce first, then pause',
    rules: ['R11', 'R4', 'R7'],
    initial: 'Reset → turn on the air conditioner (P2, full 2500 W) and the washing machine (P3). 3150 W.',
    setup(e) {
      e.turnOn('ac');
      e.turnOn('washer');
    },
    steps: [
      {
        action: 'Set the power limit to 3000 W.',
        run: (e) => e.setPowerLimit(3000),
        expect: [
          ['Air conditioner level (reduced to 1500 W)', level('ac'), 'ECO'],
          ['Washing machine (keeps running)', state('washer'), 'RUNNING'],
          ['Total power', watts, '2150 W'],
        ],
      },
      {
        action: 'Set the power limit to 2000 W.',
        run: (e) => e.setPowerLimit(2000),
        expect: [
          ['Washing machine (lowest priority, paused)', state('washer'), 'WAITING'],
          ['Air conditioner', state('ac'), 'RUNNING'],
          ['Total power', watts, '1650 W'],
        ],
      },
      {
        action: 'Set the power limit back to 5000 W.',
        run: (e) => e.setPowerLimit(5000),
        expect: [
          ['Washing machine (resumes its job)', state('washer'), 'RUNNING'],
          ['Washing machine remaining', (e) => `${e.device('washer').remaining} min`, '30 min'],
          ['Air conditioner level (back to full)', level('ac'), 'FULL'],
          ['Total power', watts, '3150 W'],
        ],
      },
    ],
  },
  {
    id: 'T18',
    title: 'Scheduled start waits for power',
    rules: ['R10', 'R4'],
    initial: 'Reset → turn on the water heater (4150 W) → add schedule "Air conditioner ON at 08:10".',
    setup(e) {
      e.turnOn('water-heater');
      e.addSchedule({ deviceId: 'ac', at: '08:10', action: 'ON' });
    },
    steps: [
      {
        action: 'Skip forward 9 minutes (08:09).',
        run: (e) => e.skip(9),
        expect: [['Air conditioner', state('ac'), 'OFF']],
      },
      {
        action: 'Skip forward 1 minute (08:10).',
        run: (e) => e.skip(1),
        expect: [
          ['Air conditioner (schedule fired, not enough power)', state('ac'), 'WAITING'],
          ['Total power', watts, '4150 W'],
        ],
      },
      {
        action: 'Turn off the water heater.',
        run: (e) => e.turnOff('water-heater'),
        expect: [['Air conditioner', state('ac'), 'RUNNING']],
      },
    ],
  },
  {
    id: 'T19',
    title: 'Schedules while away',
    rules: ['R10', 'R1'],
    initial: 'Reset → add schedules "Light (living room) ON at 08:05" and "Washing machine ON at 08:05" → "Leave Home".',
    setup(e) {
      e.addSchedule({ deviceId: 'light-living', at: '08:05', action: 'ON' });
      e.addSchedule({ deviceId: 'washer', at: '08:05', action: 'ON' });
      e.leaveHome();
    },
    steps: [
      {
        action: 'Skip forward 5 minutes (08:05).',
        run: (e) => e.skip(5),
        expect: [
          ['Light (living room) — TURN_OFF policy, skipped', state('light-living'), 'OFF'],
          ['Log: "Schedule skipped"', logged('Schedule skipped'), 'yes'],
          ['Washing machine — FINISH_THEN_OFF, runs its job', state('washer'), 'RUNNING'],
        ],
      },
      {
        action: 'Skip forward 30 minutes.',
        run: (e) => e.skip(30),
        expect: [['Washing machine (job done)', state('washer'), 'OFF']],
      },
    ],
  },
  {
    id: 'T20',
    title: 'Scheduled turn-off',
    rules: ['R10'],
    initial: 'Reset → turn on the bedroom light → add schedule "Light (bedroom) OFF at 08:05".',
    setup(e) {
      e.turnOn('light-bedroom');
      e.addSchedule({ deviceId: 'light-bedroom', at: '08:05', action: 'OFF' });
    },
    steps: [
      {
        action: 'Skip forward 5 minutes (08:05).',
        run: (e) => e.skip(5),
        expect: [
          ['Light (bedroom)', state('light-bedroom'), 'OFF'],
          ['Total power', watts, '150 W'],
        ],
      },
    ],
  },
  {
    id: 'T21',
    title: 'Mode buttons follow HOME → AWAY → RETURNING → HOME',
    rules: ['R1', 'R5'],
    initial: 'Reset (mode HOME).',
    setup() {},
    steps: [
      {
        action: 'Press "Return Home".',
        expectError: true,
        run: (e) => e.returnHome('shower'),
        expect: [
          ['Request', request, 'rejected'],
          ['Mode', (e) => e.mode, 'HOME'],
        ],
      },
      {
        action: 'Press "Arrived".',
        expectError: true,
        run: (e) => e.arrive(),
        expect: [['Request', request, 'rejected']],
      },
      {
        action: 'Press "Leave Home", then "Arrived".',
        run: (e) => {
          e.leaveHome();
          e.arrive();
        },
        expect: [
          ['Request', request, 'accepted'],
          ['Mode', (e) => e.mode, 'HOME'],
        ],
      },
    ],
  },
  {
    id: 'T22',
    title: 'Reduced operating level instead of waiting',
    rules: ['R11', 'R4'],
    initial: 'Reset → set the power limit to 3000 W → turn on the washing machine (650 W in use, 2350 W free).',
    setup(e) {
      e.setPowerLimit(3000);
      e.turnOn('washer');
    },
    steps: [
      {
        action: 'Turn on the air conditioner (full 2500 W does not fit).',
        run: (e) => e.turnOn('ac'),
        expect: [
          ['Air conditioner', state('ac'), 'RUNNING'],
          ['Air conditioner level', level('ac'), 'ECO'],
          ['Total power', watts, '2150 W'],
        ],
      },
      {
        action: 'Turn off the washing machine (frees 500 W; 1350 W free ≥ the 1000 W extra needed).',
        run: (e) => e.turnOff('washer'),
        expect: [
          ['Air conditioner level', level('ac'), 'FULL'],
          ['Total power', watts, '2650 W'],
          ['Log: "Back to full power"', logged('Back to full power'), 'yes'],
        ],
      },
      {
        action: 'Turn on the washing machine again (500 W; only 350 W free).',
        run: (e) => e.turnOn('washer'),
        expect: [
          ['Washing machine (waits; running devices are not reduced for it)', state('washer'), 'WAITING'],
          ['Air conditioner level', level('ac'), 'FULL'],
          ['Total power', watts, '2650 W'],
        ],
      },
    ],
  },
  {
    id: 'T23',
    title: 'Demand response event from the utility',
    rules: ['R12', 'R11', 'R4'],
    initial: 'Reset → turn on the air conditioner and the washing machine (3150 W).',
    setup(e) {
      e.turnOn('ac');
      e.turnOn('washer');
    },
    steps: [
      {
        action: 'Testing panel → Demand response: cap 2000 W for 30 minutes → Start.',
        run: (e) => e.startDemandResponse({ cap: 2000, minutes: 30 }),
        expect: [
          ['Power limit', (e) => `${e.powerLimit} W`, '2000 W'],
          ['Air conditioner level', level('ac'), 'ECO'],
          ['Washing machine (paused)', state('washer'), 'WAITING'],
          ['Total power', watts, '1650 W'],
          ['Demand response warning', (e) => (e.getState().warnings.some((w) => w.message.startsWith('Demand response')) ? 'shown' : 'not shown'), 'shown'],
        ],
      },
      {
        action: 'Try to set the power limit to 5000 W.',
        expectError: true,
        run: (e) => e.setPowerLimit(5000),
        expect: [
          ['Request', request, 'rejected'],
          ['Power limit', (e) => `${e.powerLimit} W`, '2000 W'],
        ],
      },
      {
        action: 'Skip forward 30 minutes.',
        run: (e) => e.skip(30),
        expect: [
          ['Power limit (restored)', (e) => `${e.powerLimit} W`, '5000 W'],
          ['Washing machine', state('washer'), 'RUNNING'],
          ['Air conditioner level', level('ac'), 'FULL'],
          ['Total power', watts, '3150 W'],
        ],
      },
    ],
  },
  // ── Boundary situations: each check tests both sides of one threshold. ──
  {
    id: 'T24',
    title: 'Boundary: usage exactly at the limit',
    rules: ['R4', 'R7'],
    initial: 'Reset → Rooms & Devices: set the washing machine’s power to 850 W → turn on the water heater (4150 W in use, 850 W free).',
    setup(e) {
      e.updateDevice('washer', { power: 850 });
      e.turnOn('water-heater');
    },
    steps: [
      {
        action: 'Turn on the washing machine (850 W: 4150 + 850 = exactly 5000 W).',
        run: (e) => e.turnOn('washer'),
        expect: [
          ['Washing machine (fits exactly)', state('washer'), 'RUNNING'],
          ['Total power', watts, '5000 W'],
          ['Available power', (e) => `${e.available()} W`, '0 W'],
          ['High power warning', warning, 'shown'],
        ],
      },
      {
        action: 'Turn on the living room light (100 W: would be 5100 W).',
        run: (e) => e.turnOn('light-living'),
        expect: [
          ['Light (living room), 1 step over', state('light-living'), 'WAITING'],
          ['Total power (never above the limit)', watts, '5000 W'],
        ],
      },
      {
        action: 'Turn off the washing machine.',
        run: (e) => e.turnOff('washer'),
        expect: [
          ['Light (living room), starts from the queue', state('light-living'), 'RUNNING'],
          ['Total power', watts, '4250 W'],
        ],
      },
    ],
  },
  {
    id: 'T25',
    title: 'Boundary: the 80% warning line (3999 W vs 4000 W)',
    rules: ['R7'],
    initial: 'Reset → Rooms & Devices: set the washing machine’s power to 1349 W → turn on the air conditioner (2650 W).',
    setup(e) {
      e.updateDevice('washer', { power: 1349 });
      e.turnOn('ac');
    },
    steps: [
      {
        action: 'Turn on the washing machine (2650 + 1349 = 3999 W, 1 W below 80%).',
        run: (e) => e.turnOn('washer'),
        expect: [
          ['Total power', watts, '3999 W'],
          ['High power warning', warning, 'not shown'],
        ],
      },
      {
        action: 'Turn off the washing machine, set its power to 1350 W, then turn it on again (exactly 4000 W = 80%).',
        run: (e) => {
          e.turnOff('washer');
          e.updateDevice('washer', { power: 1350 });
          e.turnOn('washer');
        },
        expect: [
          ['Total power', watts, '4000 W'],
          ['High power warning', warning, 'shown'],
          ['Log: "High power warning shown"', logged('High power warning shown'), 'yes'],
        ],
      },
    ],
  },
  {
    id: 'T26',
    title: 'Boundary: a device exactly as large as the limit',
    rules: ['R9', 'R4', 'R6'],
    initial: 'Reset → Rooms & Devices: add a device "Kiln" (Kitchen, 5000 W, priority 3).',
    setup(e) {
      e.addDevice({ name: 'Kiln', roomId: 'kitchen', power: 5000, priority: 3, awayPolicy: 'TURN_OFF', type: 'other' });
    },
    steps: [
      {
        action: 'Turn on the Kiln (5000 W is not above the 5000 W limit, but the refrigerator uses 150 W).',
        run: (e) => e.turnOn(e.devices.find((d) => d.name === 'Kiln').id),
        expect: [
          ['Request', request, 'accepted'],
          ['Kiln (queued, not rejected)', (e) => e.devices.find((d) => d.name === 'Kiln').state, 'WAITING'],
          ['Waiting queue length', (e) => String(queueLen(e)), '1'],
        ],
      },
      {
        action: 'Inject a fault on the refrigerator (frees 150 W: exactly 5000 W available).',
        run: (e) => e.injectFault('fridge'),
        expect: [
          ['Kiln', (e) => e.devices.find((d) => d.name === 'Kiln').state, 'RUNNING'],
          ['Total power', watts, '5000 W'],
        ],
      },
      {
        action: 'Turn off the Kiln, set its power to 5001 W, then turn it on.',
        expectError: true,
        run: (e) => {
          const k = e.devices.find((d) => d.name === 'Kiln');
          e.turnOff(k.id);
          e.updateDevice(k.id, { power: 5001 });
          e.turnOn(k.id);
        },
        expect: [
          ['Request', request, 'rejected'],
          ['Kiln (1 W over: never queued)', (e) => e.devices.find((d) => d.name === 'Kiln').state, 'OFF'],
          ['Waiting queue length', (e) => String(queueLen(e)), '0'],
        ],
      },
    ],
  },
  {
    id: 'T27',
    title: 'Boundary: power limit input range (500–20000 W)',
    rules: ['R4'],
    initial: 'Reset (limit 5000 W, refrigerator 150 W).',
    setup() {},
    steps: [
      {
        action: 'Testing Panel → Household power limit: type 499 in the box and press "Set W".',
        expectError: true,
        run: (e) => e.setPowerLimit(499),
        expect: [
          ['Request', request, 'rejected'],
          ['Power limit', (e) => `${e.powerLimit} W`, '5000 W'],
        ],
      },
      {
        action: 'Type 500 and press "Set W".',
        run: (e) => e.setPowerLimit(500),
        expect: [
          ['Request', request, 'accepted'],
          ['Power limit', (e) => `${e.powerLimit} W`, '500 W'],
          ['Refrigerator (150 W still fits)', state('fridge'), 'RUNNING'],
        ],
      },
      {
        action: 'Type 20000 and press "Set W", then type 20001 and press "Set W".',
        expectError: true,
        run: (e) => {
          e.setPowerLimit(20000);
          e.setPowerLimit(20001);
        },
        expect: [
          ['Second request', request, 'rejected'],
          ['Power limit (20000 accepted)', (e) => `${e.powerLimit} W`, '20000 W'],
        ],
      },
    ],
  },
];

export function findCheck(id) {
  return CHECKS.find((c) => c.id === id) ?? null;
}

// Apply a check's initial condition to an engine (used for the live system).
export function loadCheck(engine, id) {
  const c = findCheck(id);
  if (!c) return null;
  engine.reset();
  c.setup(engine);
  return c;
}

function runOne(initialState, c) {
  const e = new HomeEngine(initialState);
  const out = { id: c.id, title: c.title, rules: c.rules, initial: c.initial, pass: true, steps: [] };
  try {
    c.setup(e);
  } catch (err) {
    out.pass = false;
    out.setupError = err.message;
    return out;
  }
  for (const step of c.steps) {
    const ctx = { error: null };
    const s = { action: step.action, results: [], error: null };
    try {
      step.run(e);
    } catch (err) {
      if (!(err instanceof RuleError)) throw err;
      ctx.error = err.message;
      if (!step.expectError) s.error = err.message;
    }
    for (const [label, actualFn, expected] of step.expect) {
      const actual = String(actualFn(e, ctx));
      s.results.push({ label, expected, actual, pass: actual === expected });
    }
    if (s.error || s.results.some((r) => !r.pass)) out.pass = false;
    out.steps.push(s);
  }
  return out;
}

export function runChecks(initialState) {
  const results = CHECKS.map((c) => runOne(initialState, c));
  return {
    total: results.length,
    passed: results.filter((r) => r.pass).length,
    expectations: results.reduce((n, r) => n + r.steps.reduce((m, s) => m + s.results.length, 0), 0),
    results,
  };
}
