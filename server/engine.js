// Rule engine for the Away & Return Home Assistant.
// Pure simulation: no timers, no I/O. The server drives it with tick().

export const DEVICE_STATES = ['OFF', 'RUNNING', 'WAITING', 'FINISHING', 'FAULT'];
export const AWAY_POLICIES = ['KEEP', 'TURN_OFF', 'FINISH_THEN_OFF', 'CONDITIONAL'];
export const DEVICE_TYPES = ['fridge', 'ac', 'light', 'washer', 'water_heater', 'fan', 'other'];
export const MODES = ['HOME', 'AWAY', 'RETURNING'];
export const SCHEDULE_ACTIONS = ['ON', 'OFF'];

export const RULES = {
  WARNING_RATIO: 0.8, // R7
  FAN_ON_ABOVE: 32, // R3
  FAN_OFF_BELOW: 29, // R3
  TEMP_STEP_MINUTES: 10, // temperature changes every 10 simulated minutes
  DRIFT_STEP: 0.5, // no cooling: indoor moves 0.5 °C toward outdoor
  FAN_COOL_STEP: 0.5, // fan running: indoor drops 0.5 °C
  AC_COOL_STEP: 1.0, // AC running: indoor drops 1.0 °C toward the AC target
  AC_TARGET: 24,
  SHOWER_MINUTES: 20, // R5
  COOL_MINUTES: 15, // R5
  MIN_POWER_LIMIT: 500,
  MAX_POWER_LIMIT: 20000,
  MAX_SKIP_MINUTES: 1440,
  LOG_LIMIT: 500,
  HISTORY_MINUTES: 240, // power history kept for the chart (simulated minutes)
  MAX_SCHEDULES: 30,
};

export class RuleError extends Error {}

const isPowered = (d) => d.state === 'RUNNING' || d.state === 'FINISHING';
const round1 = (x) => Math.round(x * 10) / 10;

export function formatTime(minute) {
  const m = ((minute % 1440) + 1440) % 1440;
  const day = Math.floor(minute / 1440) + 1;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return day > 1 ? `Day ${day} ${hh}:${mm}` : `${hh}:${mm}`;
}

export class HomeEngine {
  #deferQueue = false;

  constructor(initialState) {
    this.initialState = structuredClone(initialState);
    this.reset();
  }

  // ───────────────────────── setup ─────────────────────────

  reset() {
    const s = structuredClone(this.initialState);
    this.minute = s.startMinute ?? 480;
    this.mode = 'HOME';
    this.powerLimit = s.powerLimit;
    this.indoorTemp = s.indoorTemp;
    this.outdoorTemp = s.outdoorTemp;
    this.clock = { paused: true, speed: 1 };
    this.seq = 0;
    this.idCounter = 1;
    this.logSeq = 0;
    this.log = [];
    this.highPower = false;
    this.returnPlan = null;
    this.rooms = s.rooms.map((r) => ({ id: r.id, name: r.name }));
    this.devices = s.devices.map((d) => this.#makeDevice(d));
    for (const d of this.devices) {
      if (d.state === 'RUNNING') d.startedSeq = ++this.seq;
    }
    this.schedules = [];
    this.history = [];
    for (const x of s.schedules ?? []) this.#insertSchedule(this.#validateSchedule(x, false));
    this.#log('SYSTEM', { decision: 'System reset', reason: 'Initial state loaded from initial-state.json' });
    this.#checkPowerWarning();
    this.#sample();
  }

  #makeDevice(d) {
    return {
      id: d.id,
      name: d.name,
      roomId: d.roomId,
      type: d.type ?? 'other',
      power: d.power,
      priority: d.priority ?? 3,
      awayPolicy: d.awayPolicy ?? 'TURN_OFF',
      jobMinutes: d.jobMinutes ?? null,
      state: d.state ?? 'OFF',
      remaining: null,
      jobTotal: null,
      queuedSeq: null,
      waitJob: null,
      startedSeq: null,
      note: '',
    };
  }

  // ───────────────────────── queries ─────────────────────────

  usage() {
    return this.devices.filter(isPowered).reduce((sum, d) => sum + d.power, 0);
  }

  available() {
    return this.powerLimit - this.usage();
  }

  device(id) {
    const d = this.devices.find((x) => x.id === id);
    if (!d) throw new RuleError(`Device "${id}" not found`);
    return d;
  }

  #firstOfType(type) {
    return this.devices.find((d) => d.type === type) ?? null;
  }

  // R4 order: priority (smaller first), then the order devices joined the queue.
  // R5: during a return plan the two plan devices share the better of their two
  // priorities and the user's preference decides which of them goes first.
  queueOrder() {
    const plan = this.returnPlan;
    const planIds = plan ? plan.order : [];
    const planDevices = planIds.map((id) => this.devices.find((d) => d.id === id)).filter(Boolean);
    const planPriority = planDevices.length ? Math.min(...planDevices.map((d) => d.priority)) : null;
    const key = (d) => {
      const idx = planIds.indexOf(d.id);
      return idx >= 0 ? [planPriority, idx, d.queuedSeq] : [d.priority, planIds.length, d.queuedSeq];
    };
    return this.devices
      .filter((d) => d.state === 'WAITING')
      .sort((a, b) => {
        const ka = key(a);
        const kb = key(b);
        return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2];
      });
  }

  getState() {
    const roomName = (id) => this.rooms.find((r) => r.id === id)?.name ?? '(no room)';
    const usage = this.usage();
    const warnings = [];
    if (this.highPower) {
      warnings.push({
        level: 'WARNING',
        message: `High power usage: ${usage} W of ${this.powerLimit} W (≥ ${RULES.WARNING_RATIO * 100}%)`,
      });
    }
    for (const d of this.devices.filter((x) => x.state === 'FAULT')) {
      warnings.push(
        d.type === 'fridge'
          ? { level: 'URGENT', message: `URGENT: ${d.name} has failed — food may spoil. Repair it as soon as possible.`, deviceId: d.id }
          : { level: 'WARNING', message: `${d.name} is in FAULT; its power is cut until it is repaired.`, deviceId: d.id },
      );
    }
    return {
      time: formatTime(this.minute),
      minute: this.minute,
      mode: this.mode,
      clock: { ...this.clock },
      powerLimit: this.powerLimit,
      usage,
      available: this.powerLimit - usage,
      warningThreshold: this.powerLimit * RULES.WARNING_RATIO,
      highPower: this.highPower,
      indoorTemp: this.indoorTemp,
      outdoorTemp: this.outdoorTemp,
      rooms: this.rooms.map((r) => ({ ...r, deviceCount: this.devices.filter((d) => d.roomId === r.id).length })),
      devices: this.devices.map((d) => ({ ...d, roomName: roomName(d.roomId) })),
      queue: this.queueOrder().map((d) => d.id),
      warnings,
      returnPlan: this.returnPlan ? { ...this.returnPlan } : null,
      schedules: this.schedules
        .map((x) => ({
          ...x,
          deviceName: this.devices.find((d) => d.id === x.deviceId)?.name ?? '(deleted)',
          inMinutes: (((x.minuteOfDay - this.minute) % 1440) + 1440) % 1440 || 1440,
        }))
        .sort((a, b) => a.minuteOfDay - b.minuteOfDay || a.id.localeCompare(b.id)),
      history: this.history.map((h) => ({ ...h })),
      log: this.log.slice(-RULES.LOG_LIMIT).reverse(),
      rules: RULES,
    };
  }

  // ───────────────────────── internals ─────────────────────────

  #log(type, { device = null, decision, reason = '', level = 'INFO' }) {
    this.log.push({
      id: ++this.logSeq,
      minute: this.minute,
      time: formatTime(this.minute),
      type,
      level,
      deviceId: device?.id ?? null,
      deviceName: device?.name ?? null,
      decision,
      reason,
    });
    if (this.log.length > RULES.LOG_LIMIT * 2) this.log = this.log.slice(-RULES.LOG_LIMIT);
  }

  #reject(reason, device = null) {
    this.#log('REJECTED', { device, decision: 'Request rejected', reason, level: 'WARNING' });
    return new RuleError(reason);
  }

  #start(d, job, reason) {
    d.state = 'RUNNING';
    d.remaining = job ?? null;
    d.jobTotal = job ?? null;
    d.queuedSeq = null;
    d.waitJob = null;
    d.startedSeq = ++this.seq;
    d.note = reason;
    this.#log('DEVICE', { device: d, decision: 'Started', reason });
  }

  #enqueue(d, job, reason) {
    d.state = 'WAITING';
    d.remaining = null;
    d.jobTotal = job ?? null;
    d.queuedSeq = ++this.seq;
    d.waitJob = job ?? null;
    d.note = reason;
    this.#log('QUEUE', { device: d, decision: 'Waiting', reason });
  }

  #setOff(d, reason, { type = 'DEVICE', decision = 'Turned off', level = 'INFO' } = {}) {
    const released = isPowered(d);
    d.state = 'OFF';
    d.remaining = null;
    d.jobTotal = null;
    d.queuedSeq = null;
    d.waitJob = null;
    d.note = reason;
    this.#log(type, { device: d, decision, reason, level });
    if (released) this.#processQueue();
  }

  // R4: try to start a device; queue it if it does not fit.
  #request(d, { job = d.jobMinutes, reason = 'User turned it on' } = {}) {
    if (d.state === 'FAULT') throw this.#reject(`${d.name} is in FAULT; repair it before turning it on`, d);
    if (d.state !== 'OFF') return d.state;
    if (d.power > this.powerLimit) {
      throw this.#reject(
        `${d.name} needs ${d.power} W, which alone exceeds the household limit of ${this.powerLimit} W; it is not queued`,
        d,
      );
    }
    const avail = this.available();
    if (d.power <= avail) {
      this.#start(d, job, `${reason}; ${d.power} W fits (${avail} W available)`);
    } else {
      this.#enqueue(d, job, `Not enough power: needs ${d.power} W, only ${avail} W available`);
    }
    return d.state;
  }

  // R4: whenever power is released, start waiting devices that now fit, in queue order.
  #processQueue() {
    if (this.#deferQueue) return;
    for (const d of this.queueOrder()) {
      if (d.state !== 'WAITING') continue;
      const avail = this.available();
      if (d.power <= avail) {
        this.#start(d, d.waitJob, `Power released; started from the waiting queue (${avail} W available)`);
      }
    }
  }

  // R7
  #checkPowerWarning() {
    const usage = this.usage();
    const threshold = this.powerLimit * RULES.WARNING_RATIO;
    if (usage >= threshold && !this.highPower) {
      this.highPower = true;
      this.#log('POWER', {
        decision: 'High power warning shown',
        reason: `Usage ${usage} W ≥ ${threshold} W (80% of ${this.powerLimit} W)`,
        level: 'WARNING',
      });
    } else if (usage < threshold && this.highPower) {
      this.highPower = false;
      this.#log('POWER', {
        decision: 'High power warning cleared',
        reason: `Usage ${usage} W < ${threshold} W (80% of ${this.powerLimit} W)`,
      });
    }
  }

  #act(fn) {
    try {
      return fn();
    } finally {
      this.#checkPowerWarning();
      this.#sample();
    }
  }

  // Power history for the chart: one point per simulated minute (the last value in that minute).
  #sample() {
    const point = { minute: this.minute, usage: this.usage(), limit: this.powerLimit, indoor: this.indoorTemp };
    const last = this.history[this.history.length - 1];
    if (last && last.minute === this.minute) this.history[this.history.length - 1] = point;
    else this.history.push(point);
    const from = this.minute - RULES.HISTORY_MINUTES;
    while (this.history.length && this.history[0].minute < from) this.history.shift();
  }

  // R3
  #evaluateFans() {
    if (this.mode !== 'AWAY') return;
    const t = this.indoorTemp;
    for (const d of this.devices.filter((x) => x.type === 'fan' && x.awayPolicy === 'CONDITIONAL')) {
      if (t > RULES.FAN_ON_ABOVE && d.state === 'OFF') {
        try {
          this.#request(d, { job: null, reason: `R3: indoor ${t} °C > ${RULES.FAN_ON_ABOVE} °C while away` });
        } catch (e) {
          if (!(e instanceof RuleError)) throw e;
        }
      } else if (t < RULES.FAN_OFF_BELOW && (isPowered(d) || d.state === 'WAITING')) {
        this.#setOff(d, `R3: indoor ${t} °C < ${RULES.FAN_OFF_BELOW} °C while away`, { decision: 'Turned off by rule' });
      }
    }
  }

  #fansOffLeavingAway() {
    for (const d of this.devices.filter((x) => x.type === 'fan' && x.awayPolicy === 'CONDITIONAL')) {
      if (isPowered(d) || d.state === 'WAITING') {
        this.#setOff(d, 'R3: AWAY mode ended; ventilation rule no longer applies', { decision: 'Turned off by rule' });
      }
    }
  }

  #updateTemperature() {
    const acOn = this.devices.some((d) => d.type === 'ac' && isPowered(d));
    const fanOn = this.devices.some((d) => d.type === 'fan' && isPowered(d));
    let t = this.indoorTemp;
    if (acOn) {
      if (t > RULES.AC_TARGET) t = Math.max(RULES.AC_TARGET, t - RULES.AC_COOL_STEP);
    } else if (fanOn) {
      t -= RULES.FAN_COOL_STEP;
    } else if (t < this.outdoorTemp) {
      t = Math.min(this.outdoorTemp, t + RULES.DRIFT_STEP);
    } else if (t > this.outdoorTemp) {
      t = Math.max(this.outdoorTemp, t - RULES.DRIFT_STEP);
    }
    this.indoorTemp = round1(t);
  }

  // ───────── R5 return plan ─────────

  #isPlanDevice(d) {
    return !!this.returnPlan && this.returnPlan.order.includes(d.id);
  }

  #cancelPlan(reason) {
    if (!this.returnPlan) return;
    this.returnPlan = null;
    this.#log('PLAN', { decision: 'Return plan cancelled', reason });
  }

  // The water heater part is over (finished or unavailable): the AC keeps running.
  #completePlan(reason) {
    const plan = this.returnPlan;
    if (!plan) return;
    this.returnPlan = null;
    this.#log('PLAN', { decision: 'Return plan completed', reason });
    const ac = this.devices.find((d) => d.id === plan.acId);
    if (!ac) return;
    if (isPowered(ac)) {
      ac.remaining = null;
      ac.jobTotal = null;
    } else if (ac.state === 'WAITING') {
      ac.waitJob = null;
      ac.jobTotal = null;
    } else if (ac.state === 'OFF') {
      try {
        this.#request(ac, { job: null, reason: 'R5: shower done, air conditioner resumes and keeps running' });
      } catch (e) {
        if (!(e instanceof RuleError)) throw e;
      }
    }
  }

  #planOnJobFinished(d) {
    const plan = this.returnPlan;
    if (!plan) return;
    if (plan.phase === 'COOL' && d.id === plan.acId) {
      const wh = this.devices.find((x) => x.id === plan.waterHeaterId);
      if (wh && (wh.state === 'WAITING' || isPowered(wh))) {
        plan.phase = 'SHOWER';
        this.#log('PLAN', { decision: 'Cooling phase done', reason: 'R5 cool first: water heater runs next' });
      } else {
        this.#completePlan('R5 cool first: water heater unavailable, air conditioner keeps running');
      }
    } else if (plan.phase === 'SHOWER' && d.id === plan.waterHeaterId) {
      this.#completePlan('R5: water heater finished its 20-minute run');
    }
  }

  #planOnDeviceLost(d, what) {
    const plan = this.returnPlan;
    if (!plan) return;
    if (d.id === plan.waterHeaterId) {
      this.#completePlan(`Water heater ${what}; the air conditioner takes over`);
    } else if (d.id === plan.acId) {
      this.#cancelPlan(`Air conditioner ${what}`);
    }
  }

  // ───────────────────────── clock ─────────────────────────

  tick() {
    return this.#act(() => {
      this.minute += 1;
      const finished = [];
      for (const d of this.devices) {
        if (isPowered(d) && d.remaining != null) {
          d.remaining -= 1;
          if (d.remaining <= 0) finished.push(d);
        }
      }
      for (const d of finished) {
        if (!isPowered(d)) continue;
        if (d.state === 'FINISHING') {
          this.#setOff(d, 'Job finished; turned off by away policy.', { decision: 'Job finished' });
        } else {
          this.#setOff(d, 'Job finished; turned off.', { decision: 'Job finished' });
        }
        this.#planOnJobFinished(d);
      }
      this.#runSchedules();
      if (this.minute % RULES.TEMP_STEP_MINUTES === 0) this.#updateTemperature();
      this.#evaluateFans();
    });
  }

  skip(minutes) {
    const n = Number(minutes);
    if (!Number.isInteger(n) || n < 1 || n > RULES.MAX_SKIP_MINUTES) {
      throw new RuleError(`Minutes must be an integer between 1 and ${RULES.MAX_SKIP_MINUTES}`);
    }
    this.#log('SYSTEM', { decision: `Skipped forward ${n} min`, reason: 'Testing panel' });
    for (let i = 0; i < n; i++) this.tick();
  }

  setClock({ paused, speed }) {
    if (paused !== undefined) this.clock.paused = !!paused;
    if (speed !== undefined) {
      if (![1, 10].includes(Number(speed))) throw new RuleError('Speed must be 1 or 10');
      this.clock.speed = Number(speed);
    }
  }

  // ───────────────────────── mode (R1, R5, R8) ─────────────────────────

  leaveHome() {
    return this.#act(() => {
      if (this.mode === 'AWAY') throw this.#reject('Already in AWAY mode');
      const prev = this.mode;
      this.mode = 'AWAY';
      this.#log('MODE', { decision: `Mode ${prev} → AWAY`, reason: 'User pressed "Leave Home"' });
      this.#cancelPlan('User left home again');
      this.#deferQueue = true;
      try {
        for (const d of this.devices) {
          switch (d.awayPolicy) {
            case 'KEEP':
              if (isPowered(d)) {
                d.note = 'Away policy KEEP: keeps running';
                this.#log('DEVICE', { device: d, decision: 'Kept running', reason: 'Away policy KEEP' });
              }
              break;
            case 'TURN_OFF':
              if (isPowered(d)) this.#setOff(d, 'Away policy TURN_OFF');
              else if (d.state === 'WAITING') {
                this.#setOff(d, 'Away policy TURN_OFF; removed from the waiting queue', { decision: 'Removed from queue' });
              }
              break;
            case 'FINISH_THEN_OFF':
              if (d.state === 'RUNNING' && d.remaining != null && d.remaining > 0) {
                d.state = 'FINISHING';
                d.note = `Away policy FINISH_THEN_OFF: finishing current job (${d.remaining} min left)`;
                this.#log('DEVICE', {
                  device: d,
                  decision: 'Finishing job',
                  reason: `Away policy FINISH_THEN_OFF: ${d.remaining} min left, turns off when done`,
                });
              } else if (isPowered(d)) {
                this.#setOff(d, 'Away policy FINISH_THEN_OFF: no job in progress');
              } else if (d.state === 'WAITING') {
                this.#setOff(d, 'Away policy FINISH_THEN_OFF: job not started; removed from the waiting queue', {
                  decision: 'Removed from queue',
                });
              }
              break;
            case 'CONDITIONAL':
              // decided by R3 below
              break;
          }
        }
      } finally {
        this.#deferQueue = false;
      }
      this.#evaluateFans();
      this.#processQueue();
    });
  }

  returnHome(preference) {
    return this.#act(() => {
      if (this.mode !== 'AWAY') throw this.#reject(`"Return Home" is only available in AWAY mode (current mode: ${this.mode})`);
      if (preference !== 'shower' && preference !== 'cool') {
        throw new RuleError('Preference must be "shower" or "cool"');
      }
      this.mode = 'RETURNING';
      const label = preference === 'shower' ? 'Shower first' : 'Cool first';
      this.#log('MODE', { decision: 'Mode AWAY → RETURNING', reason: `User pressed "Return Home" (${label})` });
      this.#fansOffLeavingAway();

      const wh = this.#firstOfType('water_heater');
      const ac = this.#firstOfType('ac');
      const steps =
        preference === 'shower'
          ? [[wh, RULES.SHOWER_MINUTES], [ac, null]]
          : [[ac, RULES.COOL_MINUTES], [wh, RULES.SHOWER_MINUTES]];
      this.returnPlan = {
        preference,
        label,
        phase: preference === 'shower' ? 'SHOWER' : 'COOL',
        waterHeaterId: wh?.id ?? null,
        acId: ac?.id ?? null,
        order: steps.map(([d]) => d?.id).filter(Boolean),
      };
      this.#log('PLAN', {
        decision: `Return plan started: ${label}`,
        reason:
          preference === 'shower'
            ? `Water heater runs ${RULES.SHOWER_MINUTES} min, then the air conditioner runs`
            : `Air conditioner runs ${RULES.COOL_MINUTES} min, then the water heater runs ${RULES.SHOWER_MINUTES} min, then the air conditioner runs again`,
      });

      for (const [d, job] of steps) {
        if (!d) continue;
        if (d.state === 'FAULT') {
          this.#log('PLAN', { device: d, decision: 'Skipped', reason: 'Device is in FAULT', level: 'WARNING' });
          continue;
        }
        if (isPowered(d)) {
          d.state = 'RUNNING';
          d.remaining = job;
          d.jobTotal = job;
          d.note = `R5 ${label}: already running, now part of the return plan`;
          this.#log('DEVICE', { device: d, decision: 'Joined return plan', reason: d.note });
          continue;
        }
        if (d.state === 'WAITING') {
          d.waitJob = job;
          d.jobTotal = job;
          continue;
        }
        try {
          this.#request(d, { job, reason: `R5 ${label}` });
        } catch (e) {
          if (!(e instanceof RuleError)) throw e;
        }
      }
      const whOk = wh && wh.state !== 'FAULT' && wh.state !== 'OFF';
      if (!whOk) this.#completePlan('Water heater unavailable');
    });
  }

  arrive() {
    return this.#act(() => {
      if (this.mode === 'HOME') throw this.#reject('Already in HOME mode');
      const prev = this.mode;
      this.mode = 'HOME';
      this.#log('MODE', {
        decision: `Mode ${prev} → HOME`,
        reason: prev === 'RETURNING' ? 'User pressed "Arrived"; devices keep their current states' : 'User pressed "Arrived"',
      });
      if (prev === 'AWAY') this.#fansOffLeavingAway();
      for (const d of this.devices.filter((x) => x.state === 'FINISHING')) {
        d.state = 'RUNNING';
        d.note = 'Resident is home: continues its job normally';
        this.#log('DEVICE', { device: d, decision: 'FINISHING → RUNNING', reason: d.note });
      }
    });
  }

  // ───────────────────────── manual device control ─────────────────────────

  turnOn(id) {
    return this.#act(() => {
      const d = this.device(id);
      if (d.state === 'FAULT') throw this.#reject(`${d.name} is in FAULT; repair it before turning it on`, d);
      if (d.state !== 'OFF') throw new RuleError(`${d.name} is already ${d.state}`);
      if (this.#isPlanDevice(d)) this.#cancelPlan(`User manually controlled ${d.name}`);
      return this.#request(d, { reason: 'User turned it on' });
    });
  }

  turnOff(id) {
    return this.#act(() => {
      const d = this.device(id);
      if (d.state === 'OFF') throw new RuleError(`${d.name} is already OFF`);
      if (d.state === 'FAULT') throw new RuleError(`${d.name} is in FAULT; use "Repair" in the testing panel`);
      if (this.#isPlanDevice(d)) this.#cancelPlan(`User manually controlled ${d.name}`);
      if (d.state === 'WAITING') this.#setOff(d, 'Cancelled by user; removed from the waiting queue', { decision: 'Removed from queue' });
      else this.#setOff(d, 'Turned off by user');
      return d.state;
    });
  }

  // ───────────────────────── faults (R6) ─────────────────────────

  injectFault(id) {
    return this.#act(() => {
      const d = this.device(id);
      if (d.state === 'FAULT') throw new RuleError(`${d.name} is already in FAULT`);
      const was = d.state;
      const released = isPowered(d);
      d.state = 'FAULT';
      d.remaining = null;
      d.jobTotal = null;
      d.queuedSeq = null;
      d.waitJob = null;
      d.note = was === 'WAITING' ? 'Failed while waiting; removed from the queue' : 'Failed; power cut';
      const urgent = d.type === 'fridge';
      this.#log('FAULT', {
        device: d,
        decision: urgent ? 'URGENT: device failed' : 'Device failed',
        reason: `${d.note} (was ${was})`,
        level: urgent ? 'URGENT' : 'WARNING',
      });
      this.#planOnDeviceLost(d, 'failed');
      if (released) this.#processQueue();
    });
  }

  repair(id) {
    return this.#act(() => {
      const d = this.device(id);
      if (d.state !== 'FAULT') throw new RuleError(`${d.name} is not in FAULT`);
      d.state = 'OFF';
      d.note = 'Repaired; stays OFF until turned on';
      this.#log('FAULT', { device: d, decision: 'Repaired', reason: 'Returns to OFF and is not restarted automatically' });
    });
  }

  // ───────────────────────── environment / limits ─────────────────────────

  setTemperature({ indoor, outdoor }) {
    return this.#act(() => {
      const check = (v, name) => {
        const n = Number(v);
        if (!Number.isFinite(n) || n < -20 || n > 50) throw new RuleError(`${name} temperature must be between -20 and 50 °C`);
        return round1(n);
      };
      const parts = [];
      if (indoor !== undefined && indoor !== null && indoor !== '') {
        this.indoorTemp = check(indoor, 'Indoor');
        parts.push(`indoor ${this.indoorTemp} °C`);
      }
      if (outdoor !== undefined && outdoor !== null && outdoor !== '') {
        this.outdoorTemp = check(outdoor, 'Outdoor');
        parts.push(`outdoor ${this.outdoorTemp} °C`);
      }
      if (!parts.length) throw new RuleError('Give an indoor or outdoor temperature');
      this.#log('ENV', { decision: 'Temperature set', reason: `Testing panel: ${parts.join(', ')}` });
      this.#evaluateFans();
    });
  }

  setPowerLimit(limit) {
    return this.#act(() => {
      const n = Number(limit);
      if (!Number.isInteger(n) || n < RULES.MIN_POWER_LIMIT || n > RULES.MAX_POWER_LIMIT) {
        throw new RuleError(`Power limit must be an integer between ${RULES.MIN_POWER_LIMIT} and ${RULES.MAX_POWER_LIMIT} W`);
      }
      const prev = this.powerLimit;
      this.powerLimit = n;
      this.#log('POWER', { decision: `Power limit ${prev} W → ${n} W`, reason: 'Testing panel' });
      this.#deferQueue = true;
      try {
        // Load shedding: pause the lowest-priority, most recently started devices until usage fits.
        while (this.usage() > this.powerLimit) {
          const victim = this.devices
            .filter(isPowered)
            .sort((a, b) => b.priority - a.priority || b.startedSeq - a.startedSeq)[0];
          const job = victim.remaining;
          victim.state = 'RUNNING'; // FINISHING devices lose that status when paused
          this.#enqueue(victim, job, `Load shedding: power limit lowered to ${n} W; paused (priority ${victim.priority})`);
        }
        for (const d of this.devices.filter((x) => x.state === 'WAITING' && x.power > this.powerLimit)) {
          this.#setOff(d, `Removed from queue: ${d.power} W alone exceeds the new limit of ${n} W`, {
            decision: 'Removed from queue',
            level: 'WARNING',
          });
        }
      } finally {
        this.#deferQueue = false;
      }
      this.#processQueue();
    });
  }

  // ───────────────────────── configuration (R9) ─────────────────────────

  #newId(prefix) {
    let id;
    do id = `${prefix}-${this.idCounter++}`;
    while (this.rooms.some((r) => r.id === id) || this.devices.some((d) => d.id === id));
    return id;
  }

  #room(id) {
    const r = this.rooms.find((x) => x.id === id);
    if (!r) throw new RuleError(`Room "${id}" not found`);
    return r;
  }

  #cleanName(name, what) {
    const s = String(name ?? '').trim();
    if (!s) throw new RuleError(`${what} name is required`);
    if (s.length > 40) throw new RuleError(`${what} name must be at most 40 characters`);
    return s;
  }

  addRoom({ name }) {
    const n = this.#cleanName(name, 'Room');
    if (this.rooms.some((r) => r.name.toLowerCase() === n.toLowerCase())) throw new RuleError(`A room named "${n}" already exists`);
    const room = { id: this.#newId('room'), name: n };
    this.rooms.push(room);
    this.#log('CONFIG', { decision: 'Room added', reason: n });
    return room;
  }

  updateRoom(id, { name }) {
    const r = this.#room(id);
    const n = this.#cleanName(name, 'Room');
    if (this.rooms.some((x) => x.id !== id && x.name.toLowerCase() === n.toLowerCase())) {
      throw new RuleError(`A room named "${n}" already exists`);
    }
    this.#log('CONFIG', { decision: 'Room renamed', reason: `${r.name} → ${n}` });
    r.name = n;
    return r;
  }

  deleteRoom(id) {
    const r = this.#room(id);
    const count = this.devices.filter((d) => d.roomId === id).length;
    if (count) throw new RuleError(`"${r.name}" still has ${count} device(s); move or delete them first`);
    this.rooms = this.rooms.filter((x) => x.id !== id);
    this.#log('CONFIG', { decision: 'Room deleted', reason: r.name });
  }

  #validateDeviceFields(input, partial) {
    const out = {};
    const has = (k) => input[k] !== undefined;
    if (!partial || has('name')) out.name = this.#cleanName(input.name, 'Device');
    if (!partial || has('roomId')) out.roomId = this.#room(input.roomId).id;
    if (!partial || has('power')) {
      const p = Number(input.power);
      if (!Number.isInteger(p) || p < 1 || p > RULES.MAX_POWER_LIMIT) throw new RuleError(`Power must be an integer between 1 and ${RULES.MAX_POWER_LIMIT} W`);
      out.power = p;
    }
    if (!partial || has('priority')) {
      const p = Number(input.priority);
      if (!Number.isInteger(p) || p < 1 || p > 5) throw new RuleError('Priority must be an integer from 1 (highest) to 5');
      out.priority = p;
    }
    if (!partial || has('awayPolicy')) {
      if (!AWAY_POLICIES.includes(input.awayPolicy)) throw new RuleError(`Away policy must be one of ${AWAY_POLICIES.join(', ')}`);
      out.awayPolicy = input.awayPolicy;
    }
    if (!partial || has('type')) {
      const t = input.type ?? 'other';
      if (!DEVICE_TYPES.includes(t)) throw new RuleError(`Type must be one of ${DEVICE_TYPES.join(', ')}`);
      out.type = t;
    }
    if (!partial || has('jobMinutes')) {
      const j = input.jobMinutes;
      if (j === null || j === undefined || j === '' || j === 0 || j === '0') out.jobMinutes = null;
      else {
        const n = Number(j);
        if (!Number.isInteger(n) || n < 1 || n > 600) throw new RuleError('Job length must be empty (continuous) or 1–600 minutes');
        out.jobMinutes = n;
      }
    }
    return out;
  }

  addDevice(input) {
    return this.#act(() => {
      const fields = this.#validateDeviceFields(input, false);
      const d = this.#makeDevice({ id: this.#newId('device'), ...fields });
      this.devices.push(d);
      this.#log('CONFIG', { device: d, decision: 'Device added', reason: `${d.power} W, priority ${d.priority}, ${d.awayPolicy}` });
      return d;
    });
  }

  updateDevice(id, patch) {
    return this.#act(() => {
      const d = this.device(id);
      const fields = this.#validateDeviceFields(patch, true);
      if (fields.power !== undefined && fields.power !== d.power && d.state !== 'OFF') {
        throw this.#reject('Turn the device off before editing its power', d);
      }
      const changes = Object.entries(fields)
        .filter(([k, v]) => d[k] !== v)
        .map(([k, v]) => `${k}: ${d[k] ?? '—'} → ${v ?? '—'}`);
      Object.assign(d, fields);
      if (changes.length) this.#log('CONFIG', { device: d, decision: 'Device edited', reason: changes.join('; ') });
      return d;
    });
  }

  deleteDevice(id) {
    return this.#act(() => {
      const d = this.device(id);
      const released = isPowered(d);
      this.devices = this.devices.filter((x) => x.id !== id);
      this.#log('CONFIG', {
        device: d,
        decision: 'Device deleted',
        reason: d.state === 'WAITING' ? 'Also removed from the waiting queue' : `Was ${d.state}`,
      });
      this.#planOnDeviceLost(d, 'was deleted');
      const removed = this.schedules.filter((x) => x.deviceId === id).length;
      if (removed) {
        this.schedules = this.schedules.filter((x) => x.deviceId !== id);
        this.#log('CONFIG', { device: d, decision: 'Schedules removed', reason: `${removed} schedule(s) of the deleted device` });
      }
      if (released) this.#processQueue();
    });
  }

  // ───────────────────────── schedules (R10) ─────────────────────────

  #validateSchedule(input, partial) {
    const out = {};
    const has = (k) => input[k] !== undefined;
    if (!partial || has('deviceId')) out.deviceId = this.device(input.deviceId).id;
    if (!partial || has('at')) {
      const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(input.at ?? '').trim());
      if (!m) throw new RuleError('Time must be HH:MM (00:00–23:59)');
      out.at = `${m[1]}:${m[2]}`;
      out.minuteOfDay = Number(m[1]) * 60 + Number(m[2]);
    }
    if (!partial || has('action')) {
      const a = input.action ?? 'ON';
      if (!SCHEDULE_ACTIONS.includes(a)) throw new RuleError('Action must be ON or OFF');
      out.action = a;
    }
    if (!partial || has('enabled')) out.enabled = input.enabled === undefined ? true : !!input.enabled;
    return out;
  }

  #insertSchedule(fields) {
    const dup = this.schedules.find(
      (x) => x.deviceId === fields.deviceId && x.minuteOfDay === fields.minuteOfDay && x.id !== fields.id,
    );
    if (dup) throw new RuleError(`${this.device(fields.deviceId).name} already has a schedule at ${fields.at}`);
    if (!fields.id) {
      if (this.schedules.length >= RULES.MAX_SCHEDULES) throw new RuleError(`At most ${RULES.MAX_SCHEDULES} schedules`);
      const x = { id: this.#newId('schedule'), ...fields, last: null };
      this.schedules.push(x);
      return x;
    }
    return fields;
  }

  addSchedule(input) {
    return this.#act(() => {
      const x = this.#insertSchedule(this.#validateSchedule(input ?? {}, false));
      const d = this.device(x.deviceId);
      this.#log('CONFIG', { device: d, decision: 'Schedule added', reason: `Turn ${x.action} every day at ${x.at}` });
      return x;
    });
  }

  updateSchedule(id, patch) {
    return this.#act(() => {
      const x = this.#schedule(id);
      const fields = this.#validateSchedule(patch ?? {}, true);
      this.#insertSchedule({ ...x, ...fields }); // duplicate check
      Object.assign(x, fields);
      const d = this.devices.find((v) => v.id === x.deviceId);
      this.#log('CONFIG', {
        device: d,
        decision: x.enabled ? 'Schedule updated' : 'Schedule disabled',
        reason: `Turn ${x.action} every day at ${x.at}${x.enabled ? '' : ' (disabled)'}`,
      });
      return x;
    });
  }

  deleteSchedule(id) {
    return this.#act(() => {
      const x = this.#schedule(id);
      this.schedules = this.schedules.filter((v) => v.id !== id);
      const d = this.devices.find((v) => v.id === x.deviceId);
      this.#log('CONFIG', { device: d, decision: 'Schedule deleted', reason: `Turn ${x.action} at ${x.at}` });
    });
  }

  #schedule(id) {
    const x = this.schedules.find((v) => v.id === id);
    if (!x) throw new RuleError(`Schedule "${id}" not found`);
    return x;
  }

  #runSchedules() {
    const now = ((this.minute % 1440) + 1440) % 1440;
    for (const x of this.schedules.filter((v) => v.enabled && v.minuteOfDay === now)) this.#fireSchedule(x);
  }

  // R10: a schedule acts like the user pressing on/off at that time, with three exceptions:
  // FAULT devices and return-plan devices are skipped, and while AWAY a device whose away
  // policy is TURN_OFF or CONDITIONAL is not turned on (nobody is home).
  #fireSchedule(x) {
    const d = this.devices.find((v) => v.id === x.deviceId);
    if (!d) return;
    const tag = `R10 schedule ${x.at}`;
    const done = (result, reason, level = 'INFO') => {
      x.last = { time: formatTime(this.minute), result, reason };
      this.#log('SCHEDULE', {
        device: d,
        decision: result === 'SKIPPED' ? 'Schedule skipped' : `Schedule: turn ${x.action}`,
        reason: `${tag}: ${reason}`,
        level,
      });
    };
    if (d.state === 'FAULT') return done('SKIPPED', 'device is in FAULT', 'WARNING');
    if (this.#isPlanDevice(d)) return done('SKIPPED', 'device is controlled by the return plan (R5)');
    if (x.action === 'ON') {
      if (this.mode === 'AWAY' && (d.awayPolicy === 'TURN_OFF' || d.awayPolicy === 'CONDITIONAL')) {
        return done('SKIPPED', `nobody is home and its away policy is ${d.awayPolicy}`);
      }
      if (d.state !== 'OFF') return done('SKIPPED', `already ${d.state}`);
      if (d.power > this.powerLimit) {
        return done('REJECTED', `${d.power} W alone exceeds the household limit of ${this.powerLimit} W; not queued`, 'WARNING');
      }
      const avail = this.available();
      if (d.power <= avail) {
        done('RUNNING', `${d.power} W fits (${avail} W available)`);
        this.#start(d, d.jobMinutes, `${tag}: started`);
      } else {
        done('WAITING', `not enough power (needs ${d.power} W, ${avail} W available); joins the waiting queue (R4)`);
        this.#enqueue(d, d.jobMinutes, `${tag}: not enough power: needs ${d.power} W, only ${avail} W available`);
      }
    } else {
      if (d.state === 'OFF') return done('SKIPPED', 'already OFF');
      const wasWaiting = d.state === 'WAITING';
      done('OFF', wasWaiting ? 'removed from the waiting queue' : 'turned off');
      this.#setOff(d, `${tag}: turned off`, { decision: wasWaiting ? 'Removed from queue' : 'Turned off by schedule' });
    }
  }
}
