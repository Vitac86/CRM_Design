const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {spawn} = require('node:child_process');

const root = path.dirname(__dirname);
const storage = process.env.DOC_WIZARD_DATA || path.join(process.env.LOCALAPPDATA || require('node:os').homedir(), 'CRMDesign', 'DOC Wizard', 'projects');
const page = '/tools/document-template-builder.html';
const clients = new Set();
const idleMs = 12000;
const initialMs = 90000;
const maximum = 128 * 1024 * 1024;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript',
  '.mjs': 'application/javascript', '.css': 'text/css; charset=utf-8',
  '.pdf': 'application/pdf', '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf'
};
const allowed = /^\/(?:tools\/document-template-builder\.html$|assets\/(?:js|css|fonts|vendor|document-pdf-templates|document-manager-samples)\/)/;
const projectId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
fs.mkdirSync(storage, {recursive: true});

function readProject(id) {
  try {
    return JSON.parse(fs.readFileSync(path.join(storage, id + '.json'), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

function writeProject(id, project, version) {
  const file = path.join(storage, id + '.json');
  const lock = file + '.lock';
  try {
    fs.mkdirSync(lock);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (Date.now() - fs.statSync(lock).mtimeMs < 120000) return null;
    fs.rmdirSync(lock);
    fs.mkdirSync(lock);
  }
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    const current = readProject(id);
    if ((current?.version || null) !== version) return null;
    const record = {version: randomUUID(), project};
    fs.writeFileSync(temp, JSON.stringify(record), {flag: 'wx', flush: true});
    fs.renameSync(temp, file);
    return record.version;
  } finally {
    fs.rmSync(temp, {force: true});
    fs.rmdirSync(lock);
  }
}

function send(res, status, value) {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8'});
  res.end(JSON.stringify(value));
}

function resetIdle(ms = idleMs) {
  clearTimeout(idle);
  if (!clients.size) idle = setTimeout(() => {
    clearInterval(ping);
    server.close();
    server.closeIdleConnections();
  }, ms);
}

async function body(req) {
  let total = 0;
  const chunks = [];
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maximum) throw new Error('Файл слишком большой.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const server = http.createServer(async (req, res) => {
  const host = '127.0.0.1:' + server.address().port;
  const origin = 'http://' + host;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; connect-src 'self' blob:; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'");
  if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin) ||
      req.headers['sec-fetch-site'] === 'cross-site') return send(res, 403, {});
  try {
    const route = decodeURIComponent(new URL(req.url, origin).pathname);
    if (route === '/api/live' && req.method === 'GET') {
      res.writeHead(200, {'Content-Type': 'text/event-stream', Connection: 'keep-alive'});
      res.write('data: ready\n\n');
      clients.add(res);
      resetIdle();
      res.on('close', () => { clients.delete(res); resetIdle(); });
      return;
    }
    if (route === '/api/projects' && req.method === 'GET') {
      const summaries = [];
      let skipped = 0;
      // Discard each base64 PDF before reading the next draft. A damaged
      // file must neither hide valid projects nor be overwritten on startup.
      for (const file of fs.readdirSync(storage)) {
        const id = file.slice(0, -5);
        if (!file.endsWith('.json') || !projectId.test(id)) continue;
        try {
          const draft = readProject(id)?.project;
          if (draft?.id !== id || !Array.isArray(draft.fields) || typeof draft.pdf !== 'string' ||
              typeof draft.name !== 'string' || !Number.isInteger(draft.n) || !Number.isInteger(draft.rev)) {
            skipped++;
            continue;
          }
          const {name, rev, when, n, fields} = draft;
          summaries.push({id, name, rev, when, n, count: fields.length});
        } catch {
          skipped++;
        }
      }
      res.setHeader('X-Skipped-Drafts', String(skipped));
      return send(res, 200, summaries);
    }
    const parts = route.match(/^\/api\/projects\/([^/]+)$/);
    if (parts && projectId.test(parts[1])) {
      const id = parts[1];
      if (req.method === 'GET') {
        const record = readProject(id);
        return send(res, record ? 200 : 404, record);
      }
      if (req.method === 'PUT' && req.headers['content-type'] === 'application/json') {
        const {project, version} = await body(req);
        if (!project || project.id !== id || !Array.isArray(project.fields) || typeof project.pdf !== 'string') {
          return send(res, 400, {error: 'Неверный формат проекта.'});
        }
        const next = writeProject(id, project, version);
        return send(res, next ? 200 : 409, next ? {version: next} : {
          error: 'Другая вкладка уже сохранила эту редакцию. Сохраните переносимую копию или откройте актуальную редакцию.'
        });
      }
    }
    if ((route === '/' || route === '/tools/document-manager.html') && req.method === 'GET') {
      res.writeHead(302, {Location: page});
      return res.end();
    }
    if (!allowed.test(route) || !['HEAD', 'GET'].includes(req.method)) return send(res, 404, {});
    const file = path.resolve(root, '.' + route);
    if (!file.startsWith(root + path.sep) || !allowed.test('/' + path.relative(root, file).split(path.sep).join('/'))) {
      return send(res, 404, {});
    }
    const type = types[path.extname(file)];
    const stat = type && fs.statSync(file, {throwIfNoEntry: false});
    if (!stat?.isFile()) return send(res, 404, {});
    res.writeHead(200, {'Content-Type': type, 'Content-Length': stat.size});
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(file);
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  } catch (error) {
    if (!res.headersSent) send(res, 500, {error: 'Локальная операция не выполнена: ' + (error.code || error.message)});
    else res.destroy();
  }
});

let idle;
const ping = setInterval(() => {
  for (const client of clients) client.write(': ping\n\n');
}, 4000);
server.listen(0, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + server.address().port + page;
  console.log(url);
  resetIdle(initialMs);
  if (process.argv.includes('--open')) {
    const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], {
      detached: true, stdio: 'ignore', windowsHide: true
    });
    browser.on('error', error => console.error(error.message));
    browser.unref();
  }
});
