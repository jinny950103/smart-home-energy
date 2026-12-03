// Small fetch wrapper. Errors carry the server's message and the latest state.
export async function getState() {
  const res = await fetch('/api/state');
  if (!res.ok) throw new Error(`Server returned ${res.status}`);
  return res.json();
}

export async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Server returned ${res.status}`);
  return res.json();
}

export async function send(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON response */
  }
  if (!res.ok || !data?.ok) {
    const err = new Error(data?.error ?? `Request failed (${res.status})`);
    err.state = data?.state;
    throw err;
  }
  return data;
}
