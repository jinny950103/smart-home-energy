// Preset scenarios for the testing panel. Every scenario starts with a reset,
// so the result is the same no matter what state the system was in before.

export const SCENARIOS = [
  {
    id: 'morning-departure',
    name: 'Morning departure',
    description: 'Reset → turn on air conditioner, living room light and washing machine → press "Leave Home".',
    run(e) {
      e.turnOn('ac');
      e.turnOn('light-living');
      e.turnOn('washer');
      e.leaveHome();
    },
  },
  {
    id: 'return-shower',
    name: 'Return home (shower first)',
    description: 'Reset → "Leave Home" → "Return Home" with "Shower first".',
    run(e) {
      e.leaveHome();
      e.returnHome('shower');
    },
  },
  {
    id: 'return-cool',
    name: 'Return home (cool first)',
    description: 'Reset → "Leave Home" → "Return Home" with "Cool first".',
    run(e) {
      e.leaveHome();
      e.returnHome('cool');
    },
  },
  {
    id: 'heat-wave',
    name: 'Heat wave: outdoor 36 °C',
    description: 'Reset → "Leave Home" → outdoor 36 °C, indoor 32.5 °C. The ventilation fan starts (R3).',
    run(e) {
      e.leaveHome();
      e.setTemperature({ indoor: 32.5, outdoor: 36 });
    },
  },
  {
    id: 'evening-peak',
    name: 'Evening at home: AC + water heater',
    description: 'Reset → turn on air conditioner, both lights, then the water heater. The water heater waits (R4).',
    run(e) {
      e.turnOn('ac');
      e.turnOn('light-living');
      e.turnOn('light-bedroom');
      e.turnOn('water-heater');
    },
  },
  {
    id: 'ac-failure',
    name: 'Air conditioner failure',
    description: 'Evening peak, then the air conditioner fails. Its power is released and the water heater starts (R6 + R4).',
    run(e) {
      e.turnOn('ac');
      e.turnOn('water-heater');
      e.injectFault('ac');
    },
  },
  {
    id: 'scheduled-ac',
    name: 'Scheduled AC during a shower',
    description: 'Reset → water heater on → schedule "Air conditioner ON at 08:10". Skip 10 min: the AC waits for power (R10 + R4).',
    run(e) {
      e.turnOn('water-heater');
      e.addSchedule({ deviceId: 'ac', at: '08:10', action: 'ON' });
    },
  },
  {
    id: 'reduced-level',
    name: 'AC at reduced level',
    description: 'Reset → limit 3000 W → washing machine on → AC on. Full 2500 W does not fit, so the AC runs at 1500 W (R11). Turn the washer off: AC goes back to full.',
    run(e) {
      e.setPowerLimit(3000);
      e.turnOn('washer');
      e.turnOn('ac');
    },
  },
  {
    id: 'demand-response',
    name: 'Demand response: 2000 W for 30 min',
    description: 'Reset → AC + washing machine on → the utility caps power at 2000 W for 30 min. AC reduces, washer pauses (R12, R11). Skip 30 min to see recovery.',
    run(e) {
      e.turnOn('ac');
      e.turnOn('washer');
      e.startDemandResponse({ cap: 2000, minutes: 30 });
    },
  },
  {
    id: 'fridge-failure',
    name: 'Refrigerator failure (urgent)',
    description: 'Reset → the refrigerator fails. An URGENT warning is shown (R6).',
    run(e) {
      e.injectFault('fridge');
    },
  },
];

export function runScenario(engine, id) {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) return null;
  engine.reset();
  s.run(engine);
  return s;
}
