// Downloads with a shared progress readout, so a slow connection shows a percentage instead of looking stuck.
// Sizes are the uncompressed file sizes in bytes (the server sends them compressed, so its own length does not match).
const parts = new Map();
const label = () => document.querySelector('#hint span');

function show() {
  let loaded = 0, total = 0;
  for (const part of parts.values()) { loaded += part.loaded; total += part.total; }
  const el = label();
  if (el && total) el.textContent = `${Math.min(99, Math.floor((100 * loaded) / total))}%`;
  window.dispatchEvent(new CustomEvent('load-progress', { detail: { loaded, total } }));
}

export async function fetchBytes(url, size) {
  const part = { loaded: 0, total: size };
  parts.set(url, part);
  show();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status} ${response.statusText}`);
  if (!response.body) { const all = await response.arrayBuffer(); part.loaded = part.total; show(); return all; }
  const reader = response.body.getReader(), chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); part.loaded += value.length; show();
  }
  const out = new Uint8Array(part.loaded);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  part.total = part.loaded; show();
  return out.buffer;
}
