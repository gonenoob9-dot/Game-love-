'use strict';
// Minimal in-memory stand-in for Socket.IO (server side), used to test the real event handlers.
const { EventEmitter } = require('events');
class FakeIO extends EventEmitter {
  constructor() { super(); this.channels = new Map(); }
  members(ch) { return this.channels.get(ch) || new Set(); }
  to(ch) { return { emit: (ev, d) => this.members(ch).forEach(s => s.inbox.push([ev, clone(d)])) }; }
  /** A new client connection. Returns a socket with helpers: send(ev,data) (client->server), last(ev), all(ev), disconnect(). */
  connect(id) {
    const io = this, s = new EventEmitter();
    s.id = id; s.inbox = [];
    s.emit = (ev, d) => { s.inbox.push([ev, clone(d)]); return true; };
    s.join = ch => { if (!io.channels.has(ch)) io.channels.set(ch, new Set()); io.channels.get(ch).add(s); };
    s.leave = ch => { const c = io.channels.get(ch); if (c) { c.delete(s); if (!c.size) io.channels.delete(ch); } };
    s.to = ch => ({ emit: (ev, d) => io.members(ch).forEach(o => { if (o !== s) o.inbox.push([ev, clone(d)]); }) });
    s.send = (ev, d) => EventEmitter.prototype.emit.call(s, ev, d);
    s.join(id);   // like real Socket.IO: every socket is in a room named after its own id
    s.all = ev => s.inbox.filter(x => x[0] === ev).map(x => x[1]);
    s.last = ev => { const a = s.all(ev); return a[a.length - 1]; };
    s.clear = () => { s.inbox.length = 0; };
    s.disconnect = () => { s.send('disconnect'); for (const [ch, set] of io.channels) { set.delete(s); if (!set.size) io.channels.delete(ch); } };   // a disconnected socket leaves all rooms
    this.emit('connection', s);
    return s;
  }
}
// messages are serialised like on a real socket (no shared references between server and clients)
const clone = d => (d === undefined ? undefined : JSON.parse(JSON.stringify(d)));
module.exports = { FakeIO };
