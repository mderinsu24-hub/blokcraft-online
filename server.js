const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    fs.createReadStream(path.join(__dirname, 'index.html')).pipe(res);
  } else {
    res.writeHead(404); res.end();
  }
});

const wss = new WebSocket.Server({ server });

// players: { id, ws, x, y, z, yaw, pitch, name, hp }
const players = new Map();
let nextId = 1;

function broadcast(data, excludeId = null) {
  const msg = JSON.stringify(data);
  players.forEach((p, id) => {
    if (id !== excludeId && p.ws.readyState === WebSocket.OPEN)
      p.ws.send(msg);
  });
}

wss.on('connection', (ws) => {
  const id = nextId++;
  const name = 'Player' + (10000 + Math.floor(Math.random() * 89999));
  const spawnX = (Math.random() - 0.5) * 20;
  const spawnZ = (Math.random() - 0.5) * 20;

  const player = { id, ws, x: spawnX, y: 1.7, z: spawnZ, yaw: 0, pitch: 0, name, hp: 6 };
  players.set(id, player);

  // send this player their ID + all existing players
  ws.send(JSON.stringify({
    type: 'init',
    id,
    name,
    players: Array.from(players.values())
      .filter(p => p.id !== id)
      .map(p => ({ id: p.id, name: p.name, x: p.x, y: p.y, z: p.z, yaw: p.yaw, hp: p.hp }))
  }));

  // notify others of new player
  broadcast({ type: 'join', id, name, x: spawnX, y: 1.7, z: spawnZ, yaw: 0, hp: 6 }, id);

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw);
      if (msg.type === 'move') {
        player.x = msg.x; player.y = msg.y; player.z = msg.z;
        player.yaw = msg.yaw; player.pitch = msg.pitch;
        broadcast({ type: 'move', id, x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw }, id);
      } else if (msg.type === 'chat') {
        const text = String(msg.text).slice(0, 80);
        broadcast({ type: 'chat', id, name: player.name, text });
      } else if (msg.type === 'attack') {
        const target = players.get(msg.targetId);
        if (target) {
          target.hp = Math.max(0, target.hp - 1);
          broadcast({ type: 'hit', id: target.id, hp: target.hp });
          if (target.hp <= 0) {
            // respawn
            target.hp = 6;
            target.x = (Math.random() - 0.5) * 20;
            target.z = (Math.random() - 0.5) * 20;
            broadcast({ type: 'respawn', id: target.id, x: target.x, z: target.z, hp: 6 });
          }
        }
      }
    } catch (e) {}
  });

  ws.on('close', () => {
    players.delete(id);
    broadcast({ type: 'leave', id });
  });
});

server.listen(PORT, () => console.log('Blockmine server running on port ' + PORT));
