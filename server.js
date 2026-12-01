'use strict';
/**
 * Villa Explorer — game + multiplayer server (Phase 1: private-room foundation).
 *   npm install && npm start   ->   http://localhost:3000
 */
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { RoomManager } = require('./multiplayer/roomManager');
const { attachSocketHandlers } = require('./multiplayer/socketHandlers');

const PORT = Number.parseInt(process.env.PORT, 10) || 3000;
const MAX_PLAYERS = Number.parseInt(process.env.MAX_PLAYERS_PER_ROOM, 10) || 8;
const CORS_ORIGIN = process.env.CORS_ORIGIN || false; // same-origin by default; set e.g. "https://my-site.com" if hosting the page elsewhere

const app = express();
app.disable('x-powered-by');

// Never serve server-side source, config or dependencies as static files.
const PRIVATE_PATH = /^\/(server\.js|package(-lock)?\.json|node_modules(\/|$)|test(\/|$)|multiplayer\/(roomManager|socketHandlers|stateValidator)\.js|\.)/i;
app.use((req, res, next) => (PRIVATE_PATH.test(req.path) ? res.status(404).end() : next()));

app.get('/health', (req, res) => res.json({ ok: true, rooms: manager.roomCount, players: manager.playerCount }));
app.use(express.static(__dirname, { dotfiles: 'ignore', index: 'index.html', extensions: ['html'] }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: CORS_ORIGIN ? { origin: CORS_ORIGIN } : undefined,
  maxHttpBufferSize: 1e5, // 100 KB — game messages are tiny; rejects oversized payloads
  pingInterval: 10000,
  pingTimeout: 10000,
});

const manager = new RoomManager({ maxPlayers: MAX_PLAYERS });
const sync = attachSocketHandlers(io, manager);

server.on('error', err => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Try: PORT=3001 npm start` : err);
  process.exit(1);
});
server.listen(PORT, '0.0.0.0', () => {   // explicit IPv4 on all interfaces: what hosting platforms (Render…) scan for
  console.log(`Villa Explorer server running on http://localhost:${PORT}  (max ${MAX_PLAYERS} players per room)`);
});

function shutdown() {
  console.log('Shutting down…');
  sync.stop();
  io.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('unhandledRejection', err => console.error('Unhandled rejection:', err));
