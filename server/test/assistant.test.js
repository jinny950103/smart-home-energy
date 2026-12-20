import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AssistantError, assistantStatus, interpretRequest, normalizeActions } from '../assistant.js';

const state = {
  mode: 'HOME',
  time: '08:00',
  usage: 150,
  powerLimit: 5000,
  available: 4850,
  indoorTemp: 26,
  outdoorTemp: 30,
  demand: null,
  devices: [
    { id: 'ac', name: 'Air conditioner', roomName: 'Living room', type: 'ac', state: 'OFF', power: 2500, ecoPower: 1500 },
    { id: 'light-living', name: 'Light (living room)', roomName: 'Living room', type: 'light', state: 'OFF', power: 100 },
    { id: 'light-bedroom', name: 'Light (bedroom)', roomName: 'Bedroom', type: 'light', state: 'OFF', power: 100 },
  ],
  schedules: [{ id: 'schedule-1', deviceName: 'Air conditioner', at: '08:00', action: 'ON', enabled: true }],
};

test('normalizes only supported device, mode, and schedule actions', () => {
  const result = normalizeActions([
    { type: 'device_on', deviceId: 'ac' },
    { type: 'return_home', preference: 'cool' },
    { type: 'schedule_add', deviceId: 'ac', at: '07:30', scheduleAction: 'ON' },
  ], state);

  assert.deepEqual(result.map(({ method, path, body }) => [method, path, body]), [
    ['POST', '/api/devices/ac/on', null],
    ['POST', '/api/mode/return', { preference: 'cool' }],
    ['POST', '/api/schedules', { deviceId: 'ac', at: '07:30', action: 'ON', enabled: true }],
  ]);
  assert.match(result[2].label, /每日 07:30 開啟/);
});

test('rejects unknown devices, unsupported actions, and invalid limits', () => {
  assert.throws(() => normalizeActions([{ type: 'device_on', deviceId: 'made-up' }], state), AssistantError);
  assert.throws(() => normalizeActions([{ type: 'delete_everything' }], state), AssistantError);
  assert.throws(() => normalizeActions([{ type: 'set_power_limit', limit: 499 }], state), /500 到 20000/);
  assert.throws(() => normalizeActions([{ type: 'device_on_for', deviceId: 'light-living', minutes: 0 }], state), /運行時間必須介於 1 到 1440 分鐘/);
  assert.throws(() => normalizeActions([{ type: 'device_on_for', deviceId: 'light-living', minutes: 1441 }], state), /運行時間必須介於 1 到 1440 分鐘/);
  assert.throws(() => normalizeActions([{ type: 'schedule_add', deviceId: 'ac', at: '25:90', scheduleAction: 'ON' }], state), /HH:MM/);
  assert.throws(() => normalizeActions(Array(9).fill({ type: 'arrive' }), state), /最多只能提出 8 個操作/);
});

test('previews separate timed device runs as auto-off actions', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    const prompt = request.systemInstruction.parts[0].text;
    assert.match(prompt, /device_on_for/);
    assert.match(prompt, /不可用 device_on 接著 device_off/);
    assert.match(prompt, /限時運轉要依序進行，不可同時開啟/);
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              reply: '開啟兩盞燈，並依照各自時間自動關閉。',
              actions: [
                { type: 'device_on_for', deviceId: 'light-living', minutes: 30 },
                { type: 'device_on_for', deviceId: 'light-bedroom', minutes: 50 },
              ],
            }),
          }],
        },
      }],
    }), { status: 200 });
  };

  try {
    const result = await interpretRequest('開客廳的燈30分鐘後關閉，之後再開臥室的燈50分鐘', state, { apiKey: 'test-key' });
    assert.deepEqual(result.actions.map(({ path, body, label }) => ({ path, body, label })), [
      {
        path: '/api/devices/light-living/on',
        body: { minutes: 30 },
        label: '開啟「Light (living room)」並運行 30 分鐘後關閉',
      },
      {
        path: '/api/devices/light-bedroom/on',
        body: { minutes: 50, afterDeviceId: 'light-living' },
        label: '開啟「Light (bedroom)」並運行 50 分鐘後關閉（前一項完成後開始）',
      },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('requires a non-empty API key', async () => {
  await assert.rejects(interpretRequest('開啟冷氣', state, { apiKey: '' }), {
    name: 'AssistantError',
    status: 503,
  });
  await assert.rejects(interpretRequest('開啟冷氣', state, { apiKey: '   ' }), {
    name: 'AssistantError',
    status: 503,
  });
});

test('assistant status reports configuration without exposing the server key', () => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousModel = process.env.GEMINI_MODEL;
  process.env.GEMINI_API_KEY = 'server-secret-test-key';
  process.env.GEMINI_MODEL = 'gemini-test-model';

  try {
    const status = assistantStatus();
    assert.deepEqual(status, { configured: true, model: 'gemini-test-model' });
    assert.equal(JSON.stringify(status).includes('server-secret-test-key'), false);
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    if (previousModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = previousModel;
  }
});

test('uses the request API key for a validated preview without exposing it in the request URL or prompt', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url).includes('test-key'), false);
    assert.equal(options.headers['x-goog-api-key'], 'test-key');
    const request = JSON.parse(options.body);
    assert.equal(JSON.stringify(request).includes('test-key'), false);
    assert.equal(request.generationConfig.responseMimeType, 'application/json');
    assert.equal(request.generationConfig.thinkingConfig.thinkingLevel, 'low');
    assert.deepEqual(request.contents.slice(0, 2).map((item) => item.role), ['user', 'model']);
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({ reply: '準備開啟冷氣。', actions: [{ type: 'device_on', deviceId: 'ac' }] }),
          }],
        },
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const result = await interpretRequest('開啟冷氣', state, {
      apiKey: 'test-key',
      model: 'gemini-4-hydrogen',
      history: [
        { role: 'user', text: '我要回家' },
        { role: 'assistant', text: '哪個設備要開啟？' },
      ],
    });
    assert.equal(result.reply, '準備開啟冷氣。');
    assert.equal(result.actions[0].path, '/api/devices/ac/on');
    assert.equal(JSON.stringify(result).includes('test-key'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('redacts a user API key from Gemini error details', async () => {
  const originalFetch = globalThis.fetch;
  const apiKey = 'user-provided-test-key';
  globalThis.fetch = async () => new Response(
    JSON.stringify({ error: { message: `Invalid key ${apiKey}` } }),
    { status: 400 },
  );

  try {
    await assert.rejects(
      interpretRequest('現在是什麼模式？', state, { apiKey }),
      (error) => {
        assert.ok(error instanceof AssistantError);
        assert.equal(error.message.includes(apiKey), false);
        assert.match(error.message, /\[redacted\]/);
        return true;
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('maps a short shower reply to the pending return-home preference', async () => {
  const result = await interpretRequest('洗澡', state, {
    apiKey: 'test-key',
    history: [
      { role: 'user', text: '我到家了' },
      { role: 'assistant', text: '回家準備想先準備洗澡用熱水，還是先開冷氣？' },
    ],
  });

  assert.equal(result.reply, '了解，回家時先準備洗澡用熱水。請確認以下操作。');
  assert.deepEqual(
    { path: result.actions[0].path, body: result.actions[0].body },
    { path: '/api/mode/return', body: { preference: 'shower' } },
  );
});

test('preserves English for a short return-home preference reply', async () => {
  const result = await interpretRequest('Shower', state, {
    apiKey: 'test-key',
    history: [
      { role: 'user', text: 'I am home' },
      { role: 'assistant', text: 'Would you like to shower first or turn on the air conditioner?' },
    ],
  });

  assert.equal(result.reply, 'Got it. I’ll prepare hot water first when you get home. Please confirm the proposed action.');
  assert.deepEqual(result.actions[0].body, { preference: 'shower' });
});

test('uses minimal thinking with the default Flash-Lite model', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    assert.equal(request.generationConfig.thinkingConfig.thinkingLevel, 'minimal');
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: '目前在家。', actions: [] }) }] } }],
    }), { status: 200 });
  };
  const priorModel = process.env.GEMINI_MODEL;
  delete process.env.GEMINI_MODEL;

  try {
    const result = await interpretRequest('現在是什麼模式？', state, { apiKey: 'test-key' });
    assert.equal(result.reply, '目前在家。');
  } finally {
    globalThis.fetch = originalFetch;
    if (priorModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = priorModel;
  }
});

test('retries one temporary Gemini 503 and reports a clear diagnosis if it persists', async () => {
  const originalFetch = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = async () => {
    attempts += 1;
    if (attempts === 1) {
      return new Response(JSON.stringify({ error: { message: 'Temporarily overloaded' } }), { status: 503 });
    }
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: '目前在家。', actions: [] }) }] } }],
    }), { status: 200 });
  };

  try {
    const result = await interpretRequest('現在是什麼模式？', state, { apiKey: 'test-key' });
    assert.equal(result.reply, '目前在家。');
    assert.equal(attempts, 2);

    globalThis.fetch = async () => new Response(
      JSON.stringify({ error: { message: 'Model is overloaded' } }),
      { status: 503 },
    );
    await assert.rejects(interpretRequest('現在是什麼模式？', state, { apiKey: 'test-key' }), /HTTP 503.*暫時無法處理.*Model is overloaded/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
