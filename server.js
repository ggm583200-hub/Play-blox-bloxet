// Minimal PLAYBLOX Bloxet signaling server. It relays WebRTC offer/answer/ICE only.
// Install: npm init -y && npm install ws
// Run: node bloxet-signaling-server.js
// Set PORT if needed; use a TLS reverse proxy for public deployment (wss://).
const WebSocket = require('ws');
const http = require('http');
const port = Number(process.env.PORT || 8787);
const server = http.createServer((req, res) => {
  res.writeHead(200, {'content-type':'text/plain; charset=utf-8'});
  res.end('PLAYBLOX Bloxet signaling server is running.');
});
const wss = new WebSocket.Server({ server, maxPayload: 16 * 1024 });
const users = new Map();
const send = (ws, data) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); };
function broadcastUsers() {
  const list = [...users.values()].map(u => ({id:u.id, name:u.name}));
  for (const u of users.values()) send(u.ws, {type:'users', users:list});
}
wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => ws.isAlive = true);
  ws.on('message', raw => {
    let msg; try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'register') {
      const id = String(msg.id || '').slice(0,40);
      if (!/^PB-[A-Z0-9]+$/i.test(id)) return ws.close(1008, 'Invalid user id');
      const previous = users.get(id);
      if (previous && previous.ws !== ws) previous.ws.close(4001, 'Session replaced');
      ws.userId = id;
      users.set(id, {id, name:String(msg.name || 'Player').slice(0,24), ws});
      broadcastUsers();
    } else if (msg.type === 'list') {
      send(ws, {type:'users', users:[...users.values()].map(u => ({id:u.id,name:u.name}))});
    } else if (msg.type === 'signal') {
      if (!ws.userId || typeof msg.to !== 'string' || !msg.payload || typeof msg.payload !== 'object') return;
      const target = users.get(msg.to);
      if (!target) return send(ws, {type:'peer-unavailable', id:msg.to});
      // Only signaling payloads are forwarded; chat content is never handled here.
      const kind = msg.payload.kind;
      if (!['offer','answer','ice'].includes(kind)) return;
      send(target.ws, {type:'signal', from:ws.userId, payload:msg.payload});
    }
  });
  ws.on('close', () => {
    if (ws.userId && users.get(ws.userId)?.ws === ws) { users.delete(ws.userId); broadcastUsers(); }
  });
});
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false; ws.ping();
  }
}, 30000);
wss.on('close', () => clearInterval(heartbeat));
server.listen(port, '0.0.0.0', () => console.log(`Bloxet signaling listening on :${port}`));
