const versions = new WeakMap();
const queues = new Map();

async function request(path, options, reportSkipped) {
  const response = await fetch('/api/' + path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error || 'Локальное хранилище недоступно.');
  const skipped = Number(response.headers.get('X-Skipped-Drafts'));
  if (skipped) reportSkipped?.(skipped);
  return data;
}

export function connect() {
  const stream = new EventSource('/api/live');
  window.addEventListener('pagehide', () => stream.close());
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      stream.close();
      reject(new Error('Запустите редактор через DOC Wizard.cmd.'));
    }, 5000);
    stream.addEventListener('message', () => {
      clearTimeout(timeout);
      resolve();
    }, {once: true});
  });
}

export function list(reportSkipped) {
  return request('projects', undefined, reportSkipped);
}

export async function open(id) {
  const {version, project} = await request('projects/' + id);
  versions.set(project, version);
  project.bytes = fromBase64(project.pdf);
  delete project.pdf;
  return project;
}

export function toBase64(bytes) {
  return bytes.toBase64 ? bytes.toBase64() : btoa(Array.from(
    {length: Math.ceil(bytes.length / 16384)},
    (_, chunk) => String.fromCharCode(...bytes.subarray(chunk * 16384, (chunk + 1) * 16384))
  ).join(''));
}

export function fromBase64(value) {
  return Uint8Array.fromBase64 ? Uint8Array.fromBase64(value) : Uint8Array.from(atob(value), c => c.charCodeAt(0));
}

export function save(document) {
  const id = document.id;
  const snapshot = {...structuredClone({...document, bytes: undefined}), pdf: toBase64(document.bytes)};
  const previous = queues.get(id) || Promise.resolve();
  const next = previous.catch(() => {}).then(async () => {
    const {version} = await request('projects/' + id, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({project: snapshot, version: versions.get(document) || null}),
      keepalive: false
    });
    versions.set(document, version);
  });
  queues.set(id, next);
  const tidy = () => { if (queues.get(id) === next) queues.delete(id); };
  next.then(tidy, tidy);
  return next;
}
