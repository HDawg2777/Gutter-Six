// Gutter Six server: serves the game and runs live matches + saved records.
// Run: npm install && npm start   ->   http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const DIR = __dirname;
const REC_FILE = process.env.RECORDS_FILE || path.join(DIR, 'records.json');
const MAX_PLAYERS = 16;
const MAX_MSG = 6000;          // bytes per message
const MAX_RATE = 90;           // messages per second per player

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(DIR, p));
  if (!file.startsWith(DIR) || !['index.html', 'favicon.ico'].includes(path.basename(file))) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---- records (player-vs-player only), kept in a JSON file ----
let records = {};
try { records = JSON.parse(fs.readFileSync(REC_FILE, 'utf8')) || {}; } catch (e) { records = {}; }
const SAVE_FILE = process.env.SAVES_FILE || path.join(DIR, 'saves.json');
let saves = {};
try { saves = JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8')) || {}; } catch (e) { saves = {}; }
let savesTimer = null;
function savesSoon() { clearTimeout(savesTimer); savesTimer = setTimeout(() => fs.writeFile(SAVE_FILE, JSON.stringify(saves), () => {}), 1000); }
let saveTimer = null;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFile(REC_FILE, JSON.stringify(records), () => {}), 1000);
}
const cleanId = s => typeof s === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(s) ? s : null;
function cleanRec(d) {
  if (!d || typeof d !== 'object') return null;
  const n = v => Math.max(0, Math.min(1e7, Math.floor(+v || 0)));
  const out = { n: String(d.n || '').replace(/[^A-Za-z0-9 _.\-]/g, '').slice(0, 16), k: n(d.k), d: n(d.d), best: n(d.best), vs: {} };
  if (d.vs && typeof d.vs === 'object') for (const id of Object.keys(d.vs).slice(0, 200)) { const c = cleanId(id); if (c) out.vs[c] = { k: n(d.vs[id] && d.vs[id].k), d: n(d.vs[id] && d.vs[id].d) }; }
  return out;
}

// ---- live room ----
const wss = new WebSocketServer({ server, maxPayload: MAX_MSG });
const clients = new Map(); // ws -> {peer, uid, presence, n, t}
let nextPeer = 1;
const send = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
const broadcast = (m, except) => { const s = JSON.stringify(m); for (const ws of clients.keys()) if (ws !== except && ws.readyState === 1) ws.send(s); };
const peerList = () => [...clients.values()].filter(c => c.uid).map(c => ({ peer: c.peer, by: c.uid, presence: c.presence }));

wss.on('connection', ws => {
  if (clients.size >= MAX_PLAYERS) { send(ws, { t: 'full' }); return ws.close(); }
  const c = { peer: 'p' + (nextPeer++).toString(36) + Math.random().toString(36).slice(2, 6), uid: null, presence: {}, n: 0, t: Date.now() };
  clients.set(ws, c);
  ws.on('message', raw => {
    const now = Date.now();
    if (now - c.t > 1000) { c.t = now; c.n = 0; }
    if (++c.n > MAX_RATE) return;
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') {
      if (c.uid) return;
      c.uid = cleanId(m.uid) || ('u' + Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 8));
      send(ws, { t: 'welcome', peer: c.peer, uid: c.uid, peers: peerList(), recs: records, save: saves[c.uid] || {} });
      broadcast({ t: 'join', peer: c.peer, by: c.uid, presence: c.presence }, ws);
    } else if (!c.uid) return;
    else if (m.t === 'pres') {
      if (!m.p || typeof m.p !== 'object' || Array.isArray(m.p)) return;
      c.presence = m.p;
      broadcast({ t: 'pres', peer: c.peer, p: m.p }, ws);
    } else if (m.t === 'ev') {
      if (typeof m.topic !== 'string' || !/^[a-z][a-z0-9_.-]{0,47}$/.test(m.topic)) return;
      broadcast({ t: 'ev', peer: c.peer, by: c.uid, topic: m.topic, data: m.data }, ws);
    } else if (m.t === 'save') {
      // a player's own skins and keys; the game validates them again on load
      if (typeof m.k !== 'string' || !/^[a-z0-9_-]{1,24}$/i.test(m.k)) return;
      const json = JSON.stringify(m.data || null); if (json.length > 8000) return;
      (saves[c.uid] = saves[c.uid] || {})[m.k] = JSON.parse(json); savesSoon();
    } else if (m.t === 'rec') {
      const d = cleanRec(m.data); if (!d) return;
      records[c.uid] = d; saveSoon();                       // you can only write your own record
      broadcast({ t: 'rec', id: c.uid, data: d });
    }
  });
  ws.on('close', () => { clients.delete(ws); if (c.uid) broadcast({ t: 'leave', peer: c.peer }); });
  ws.on('error', () => {});
});

// keep idle connections alive behind proxies
setInterval(() => { for (const ws of clients.keys()) { try { ws.ping(); } catch (e) {} } }, 25000);

server.listen(PORT, () => console.log(`Gutter Six running on http://localhost:${PORT}`));
