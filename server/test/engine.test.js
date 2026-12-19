import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HomeEngine, RuleError, RULES } from '../engine.js';
import { runScenario, SCENARIOS } from '../scenarios.js';
import { runChecks, CHECKS, loadCheck } from '../checks.js';

const initial = JSON.parse(fs.readFileSync(new URL('../data/initial-state.json', import.meta.url), 'utf8'));
const fresh = () => new HomeEngine(initial);
const st = (e, id) => e.device(id).state;
const logHas = (e, text) => e.log.some((l) => `${l.decision} ${l.reason}`.includes(text));

test('reset state', () => {
  const e = fresh();
  assert.equal(e.mode, 'HOME');
  assert.equal(e.getState().time, '08:00');
  assert.equal(e.usage(), 150);
  assert.equal(st(e, 'fridge'), 'RUNNING');
  assert.equal(e.indoorTemp, 26);
  assert.equal(e.outdoorTemp, 30);
  assert.equal(e.clock.paused, true);
});

test('a timed manual run stays on until its countdown finishes', () => {
  const e = fresh();
  e.turnOn('light-living', 30);
  assert.equal(st(e, 'light-living'), 'RUNNING');
  assert.equal(e.device('light-living').remaining, 30);
  assert.equal(e.device('light-living').jobTotal, 30);

  e.skip(29);
  assert.equal(st(e, 'light-living'), 'RUNNING');
  assert.equal(e.device('light-living').remaining, 1);
  e.skip(1);
  assert.equal(st(e, 'light-living'), 'OFF');
  assert.ok(logHas(e, 'Job finished; turned off.'));
});

test('a dependent timed run waits even when enough power is available', () => {
  const e = fresh();
  e.turnOn('light-living', 30);
  e.turnOn('light-bedroom', 50, 'light-living');
  assert.equal(st(e, 'light-living'), 'RUNNING');
  assert.equal(st(e, 'light-bedroom'), 'WAITING');
  assert.equal(e.device('light-bedroom').waitForDeviceId, 'light-living');
  assert.deepEqual(e.getState().queue, ['light-bedroom']);

  e.skip(29);
  assert.equal(st(e, 'light-bedroom'), 'WAITING');
  e.skip(1);
  assert.equal(st(e, 'light-living'), 'OFF');
  assert.equal(st(e, 'light-bedroom'), 'RUNNING');
  assert.equal(e.device('light-bedroom').remaining, 50);
  e.skip(50);
  assert.equal(st(e, 'light-bedroom'), 'OFF');
});

test('timed manual runs reject invalid durations', () => {
  const e = fresh();
  assert.throws(() => e.turnOn('light-living', 0), RuleError);
  assert.throws(() => e.turnOn('light-living', RULES.MAX_TIMED_RUN_MINUTES + 1), RuleError);
});

test('T1 leaving home (R1, R2)', () => {
  const e = fresh();
  e.turnOn('ac');
  e.turnOn('light-living');
  e.turnOn('washer');
  assert.equal(e.usage(), 3250);
  e.leaveHome();
  assert.equal(e.mode, 'AWAY');
  assert.equal(st(e, 'ac'), 'OFF');
  assert.equal(st(e, 'light-living'), 'OFF');
  assert.equal(st(e, 'fridge'), 'RUNNING');
  assert.equal(st(e, 'washer'), 'FINISHING');
  assert.equal(e.usage(), 650);
  e.skip(10);
  e.skip(10);
  assert.equal(st(e, 'washer'), 'FINISHING');
  e.skip(10);
  assert.equal(st(e, 'washer'), 'OFF');
  assert.ok(logHas(e, 'Job finished; turned off by away policy.'));
  assert.equal(e.usage(), 150);
});

test('T2 return home, shower first (R4, R5, R7)', () => {
  const e = fresh();
  e.leaveHome();
  e.returnHome('shower');
  assert.equal(e.mode, 'RETURNING');
  assert.equal(st(e, 'water-heater'), 'RUNNING');
  assert.equal(st(e, 'ac'), 'WAITING');
  assert.match(e.device('ac').note, /Not enough power/);
  assert.equal(e.usage(), 4150);
  assert.equal(e.highPower, true);
  e.skip(10);
  e.skip(10);
  assert.equal(st(e, 'water-heater'), 'OFF');
  assert.equal(st(e, 'ac'), 'RUNNING');
  assert.equal(e.usage(), 2650);
  assert.equal(e.highPower, false);
  assert.equal(e.returnPlan, null);
  e.skip(60);
  assert.equal(st(e, 'ac'), 'RUNNING', 'AC keeps running');
});

test('R5 cool first', () => {
  const e = fresh();
  e.leaveHome();
  e.returnHome('cool');
  assert.equal(st(e, 'ac'), 'RUNNING');
  assert.equal(st(e, 'water-heater'), 'WAITING');
  e.skip(15);
  assert.equal(st(e, 'ac'), 'OFF');
  assert.equal(st(e, 'water-heater'), 'RUNNING');
  e.skip(19);
  assert.equal(st(e, 'water-heater'), 'RUNNING');
  e.skip(1);
  assert.equal(st(e, 'water-heater'), 'OFF');
  assert.equal(st(e, 'ac'), 'RUNNING');
  e.skip(60);
  assert.equal(st(e, 'ac'), 'RUNNING');
});

test('T3 device failure releases power (R4, R6)', () => {
  const e = fresh();
  e.leaveHome();
  e.returnHome('shower');
  e.injectFault('water-heater');
  assert.equal(st(e, 'water-heater'), 'FAULT');
  assert.equal(st(e, 'ac'), 'RUNNING');
  assert.equal(e.usage(), 2650);
  assert.ok(e.getState().warnings.some((w) => w.message.includes('Water heater')));
  e.repair('water-heater');
  assert.equal(st(e, 'water-heater'), 'OFF');
  assert.equal(st(e, 'ac'), 'RUNNING');
  e.skip(30);
  assert.equal(st(e, 'water-heater'), 'OFF');
});

test('T4 power limit at home (R4, R7)', () => {
  const e = fresh();
  e.turnOn('ac');
  assert.equal(e.usage(), 2650);
  assert.equal(e.highPower, false);
  e.turnOn('water-heater');
  assert.equal(st(e, 'water-heater'), 'WAITING');
  assert.equal(e.usage(), 2650);
  e.turnOff('ac');
  assert.equal(st(e, 'water-heater'), 'RUNNING');
  assert.equal(e.usage(), 4150);
  assert.equal(e.highPower, true);
});

test('R4 queue order: priority first, then arrival order', () => {
  const e = fresh();
  e.turnOn('water-heater'); // 4150
  e.turnOn('washer'); // p3, queued first (needs 500, 850 free) -> fits? 4150+500=4650 fits
  assert.equal(st(e, 'washer'), 'RUNNING');
  e.turnOn('ac'); // p2 waits
  e.turnOn('light-living'); // 100 fits (4750)
  assert.equal(st(e, 'light-living'), 'RUNNING');
  e.turnOn('light-bedroom'); // 100 fits (4850)
  e.turnOn('fan'); // 100 fits (4950)
  assert.equal(e.usage(), 4950);
  e.turnOff('washer'); // frees 500, AC still does not fit
  assert.equal(st(e, 'ac'), 'WAITING');
  e.turnOff('water-heater');
  assert.equal(st(e, 'ac'), 'RUNNING');
});

test('R3 ventilation while away with hysteresis', () => {
  const e = fresh();
  e.leaveHome();
  e.setTemperature({ outdoor: 36, indoor: 31.5 });
  assert.equal(st(e, 'fan'), 'OFF');
  e.skip(10); // drifts to 32.0 — not above 32
  assert.equal(e.indoorTemp, 32);
  assert.equal(st(e, 'fan'), 'OFF');
  e.skip(10); // 32.5
  assert.equal(st(e, 'fan'), 'RUNNING');
  e.setTemperature({ indoor: 30 }); // between thresholds: keeps state
  assert.equal(st(e, 'fan'), 'RUNNING');
  e.setTemperature({ indoor: 28.5 });
  assert.equal(st(e, 'fan'), 'OFF');
  e.setTemperature({ indoor: 33 });
  assert.equal(st(e, 'fan'), 'RUNNING');
  e.returnHome('shower');
  assert.equal(st(e, 'fan'), 'OFF', 'fan turns off when AWAY ends');
});

test('R3 fan does not run by rule at home', () => {
  const e = fresh();
  e.setTemperature({ indoor: 35 });
  assert.equal(st(e, 'fan'), 'OFF');
});

test('R6 fridge failure is urgent; repair does not restart', () => {
  const e = fresh();
  e.injectFault('fridge');
  assert.equal(e.usage(), 0);
  assert.ok(e.getState().warnings.some((w) => w.level === 'URGENT'));
  e.repair('fridge');
  assert.equal(st(e, 'fridge'), 'OFF');
  assert.equal(e.getState().warnings.length, 0);
});

test('R8 early arrival keeps device states', () => {
  const e = fresh();
  e.leaveHome();
  e.returnHome('shower');
  e.skip(5);
  e.arrive();
  assert.equal(e.mode, 'HOME');
  assert.equal(st(e, 'water-heater'), 'RUNNING');
  assert.equal(st(e, 'ac'), 'WAITING');
  e.skip(15);
  assert.equal(st(e, 'water-heater'), 'OFF');
  assert.equal(st(e, 'ac'), 'RUNNING');
});

test('R8 manual stop of a FINISHING device', () => {
  const e = fresh();
  e.turnOn('washer');
  e.leaveHome();
  e.turnOff('washer');
  assert.equal(st(e, 'washer'), 'OFF');
  assert.ok(logHas(e, 'Turned off by user'));
});

test('R8 leaving with waiting devices', () => {
  const e = fresh();
  e.turnOn('ac');
  e.turnOn('water-heater');
  assert.equal(st(e, 'water-heater'), 'WAITING');
  e.leaveHome();
  assert.equal(st(e, 'water-heater'), 'OFF');
  assert.equal(e.queueOrder().length, 0);
});

test('R8 fault while waiting', () => {
  const e = fresh();
  e.turnOn('ac');
  e.turnOn('water-heater');
  e.injectFault('water-heater');
  assert.equal(st(e, 'water-heater'), 'FAULT');
  assert.equal(e.queueOrder().length, 0);
  e.turnOff('ac');
  assert.equal(st(e, 'water-heater'), 'FAULT');
});

test('R9 power edit only while OFF', () => {
  const e = fresh();
  e.turnOn('ac');
  assert.throws(() => e.updateDevice('ac', { power: 2000 }), /Turn the device off before editing its power/);
  e.updateDevice('ac', { name: 'Big AC' }); // other fields fine
  e.turnOff('ac');
  e.updateDevice('ac', { power: 2000 });
  assert.equal(e.device('ac').power, 2000);
});

test('R9 deleting a waiting device re-checks the queue', () => {
  const e = fresh();
  e.turnOn('water-heater'); // 4150
  e.turnOn('ac'); // waits
  e.deleteDevice('ac');
  assert.equal(e.queueOrder().length, 0);
  e.deleteDevice('water-heater');
  assert.equal(e.usage(), 150);
});

test('R9 device larger than the limit is rejected, never queued', () => {
  const e = fresh();
  const d = e.addDevice({ name: 'Oven', roomId: 'kitchen', power: 6000, priority: 2, awayPolicy: 'TURN_OFF' });
  assert.throws(() => e.turnOn(d.id), RuleError);
  assert.equal(st(e, d.id), 'OFF');
  assert.ok(logHas(e, 'exceeds the household limit'));
});

test('room deletion requires an empty room', () => {
  const e = fresh();
  assert.throws(() => e.deleteRoom('kitchen'), /still has/);
  const r = e.addRoom({ name: 'Garage' });
  e.deleteRoom(r.id);
});

test('lowering the power limit: reduce (R11) before shedding lowest priority', () => {
  const e = fresh();
  e.turnOn('ac'); // p2
  e.turnOn('washer'); // p3 -> 3150
  e.setPowerLimit(3000);
  assert.equal(e.device('ac').level, 'ECO');
  assert.equal(st(e, 'washer'), 'RUNNING');
  e.setPowerLimit(2000);
  assert.equal(st(e, 'washer'), 'WAITING');
  assert.equal(st(e, 'ac'), 'RUNNING');
  e.setPowerLimit(5000);
  assert.equal(st(e, 'washer'), 'RUNNING');
  assert.equal(e.device('washer').remaining, 30);
  assert.equal(e.device('ac').level, 'FULL');
});

test('usage never exceeds the limit across scenarios', () => {
  for (const { id } of SCENARIOS) {
    const e = fresh();
    runScenario(e, id);
    for (let i = 0; i < 200; i++) {
      e.tick();
      assert.ok(e.usage() <= e.powerLimit, `${id} minute ${i}`);
    }
  }
});

test('scenarios: ac-failure starts the water heater', () => {
  const e = fresh();
  runScenario(e, 'ac-failure');
  assert.equal(st(e, 'ac'), 'FAULT');
  assert.equal(st(e, 'water-heater'), 'RUNNING');
});

test('self-check: every Testing Guide check passes', () => {
  const report = runChecks(initial);
  for (const r of report.results) {
    const failed = r.steps.flatMap((s) => [
      ...(s.error ? [`${s.action} threw: ${s.error}`] : []),
      ...s.results.filter((x) => !x.pass).map((x) => `${s.action} | ${x.label}: expected ${x.expected}, got ${x.actual}`),
    ]);
    assert.ok(r.pass, `${r.id} ${r.title}: ${r.setupError ?? failed.join('; ')}`);
  }
  assert.equal(report.passed, CHECKS.length);
});

test('self-check: loading a check sets up the live engine the same way', () => {
  const e = fresh();
  e.turnOn('ac');
  loadCheck(e, 'T2');
  assert.equal(e.mode, 'AWAY');
  assert.equal(st(e, 'ac'), 'OFF');
  assert.equal(e.clock.paused, true);
});

test('R10 schedule validation', () => {
  const e = fresh();
  assert.throws(() => e.addSchedule({ deviceId: 'ac', at: '25:00' }), /HH:MM/);
  assert.throws(() => e.addSchedule({ deviceId: 'nope', at: '08:00' }), /not found/);
  assert.throws(() => e.addSchedule({ deviceId: 'ac', at: '08:00', action: 'TOGGLE' }), /ON or OFF/);
  const x = e.addSchedule({ deviceId: 'ac', at: '08:00' });
  assert.throws(() => e.addSchedule({ deviceId: 'ac', at: '08:00', action: 'OFF' }), /already has a schedule/);
  e.updateSchedule(x.id, { enabled: false });
  e.skip(1440);
  assert.equal(st(e, 'ac'), 'OFF', 'disabled schedule does not fire');
  e.updateSchedule(x.id, { enabled: true });
  e.skip(1440);
  assert.equal(st(e, 'ac'), 'RUNNING', 'fires again the next day');
  e.deleteDevice('ac');
  assert.equal(e.schedules.length, 0, 'deleting a device removes its schedules');
});

test('R10 schedule skips FAULT, plan devices, and devices over the limit', () => {
  const e = fresh();
  e.addSchedule({ deviceId: 'washer', at: '08:01' });
  e.injectFault('washer');
  e.skip(1);
  assert.equal(st(e, 'washer'), 'FAULT');
  assert.ok(logHas(e, 'device is in FAULT'));

  const p = fresh();
  p.addSchedule({ deviceId: 'ac', at: '08:01', action: 'OFF' });
  p.leaveHome();
  p.returnHome('cool');
  p.skip(1);
  assert.equal(st(p, 'ac'), 'RUNNING', 'return plan keeps control');
  assert.ok(logHas(p, 'controlled by the return plan'));

  const big = fresh();
  big.setPowerLimit(3000);
  big.addSchedule({ deviceId: 'water-heater', at: '08:01' });
  big.skip(1);
  assert.equal(st(big, 'water-heater'), 'OFF');
  assert.equal(big.schedules[0].last.result, 'REJECTED');
});

test('power history: one point per simulated minute, trimmed to the window', () => {
  const e = fresh();
  assert.equal(e.history.length, 1);
  e.turnOn('ac');
  assert.equal(e.history.length, 1, 'same minute replaces the point');
  assert.equal(e.history[0].usage, 2650);
  e.skip(10);
  assert.equal(e.history.length, 11);
  e.skip(300);
  assert.ok(e.history.length <= 241);
  assert.ok(e.history.every((h) => h.usage <= h.limit));
  e.reset();
  assert.equal(e.history.length, 1);
});

test('R11 reduced level: no upgrade while something waits; AC at ECO cools slower', () => {
  const e = fresh();
  e.setPowerLimit(3000);
  e.turnOn('washer'); // 650
  e.turnOn('ac'); // ECO 1500 -> 2150
  assert.equal(e.device('ac').level, 'ECO');
  e.turnOn('light-living'); // 2250
  e.turnOn('light-bedroom'); // 2350
  e.addDevice({ name: 'Kettle', roomId: 'kitchen', power: 1000, priority: 1, awayPolicy: 'TURN_OFF' });
  const kettle = e.devices.find((d) => d.name === 'Kettle');
  e.turnOn(kettle.id); // needs 1000, 650 free -> waits
  assert.equal(kettle.state, 'WAITING');
  e.turnOff('light-living'); // 750 free: kettle still waits, AC must not upgrade
  assert.equal(e.device('ac').level, 'ECO');
  e.turnOff('washer'); // 1250 free -> kettle starts (250 left), AC stays ECO
  assert.equal(kettle.state, 'RUNNING');
  assert.equal(e.device('ac').level, 'ECO');
  assert.ok(e.usage() <= e.powerLimit);
  e.setTemperature({ indoor: 30 });
  e.skip(10);
  assert.equal(e.indoorTemp, 29.5, 'ECO cools 0.5 °C per 10 min');
});

test('R11 validation: reduced power must be lower than full and is locked while on', () => {
  const e = fresh();
  assert.throws(() => e.addDevice({ name: 'X', roomId: 'kitchen', power: 500, ecoPower: 500, priority: 3, awayPolicy: 'TURN_OFF' }), /lower than full/);
  e.turnOn('ac');
  assert.throws(() => e.updateDevice('ac', { ecoPower: 1000 }), /Turn the device off/);
  e.turnOff('ac');
  e.updateDevice('ac', { ecoPower: null });
  e.setPowerLimit(3000);
  e.turnOn('washer');
  e.turnOn('ac');
  assert.equal(st(e, 'ac'), 'WAITING', 'without a reduced level the AC waits');
});

test('R12 demand response: validation, early end, removal of too-big waiting devices', () => {
  const e = fresh();
  assert.throws(() => e.startDemandResponse({ cap: 6000, minutes: 30 }), /below the current limit/);
  assert.throws(() => e.startDemandResponse({ cap: 3000, minutes: 0 }), /Duration/);
  e.turnOn('ac');
  e.turnOn('water-heater'); // waits (needs 4000)
  e.startDemandResponse({ cap: 3000, minutes: 60 });
  assert.equal(st(e, 'water-heater'), 'OFF', '4000 W alone exceeds the 3000 W cap');
  assert.throws(() => e.startDemandResponse({ cap: 2000, minutes: 10 }), /already active/);
  e.endDemandResponse();
  assert.equal(e.powerLimit, 5000);
  assert.equal(e.demand, null);
  assert.throws(() => e.endDemandResponse(), /No demand response/);
  for (let i = 0; i < 100; i++) {
    e.tick();
    assert.ok(e.usage() <= e.powerLimit);
  }
});
