import {networkInterfaces} from 'node:os';
import {WebSocketServer, WebSocket} from 'ws';
import {isLanAddress} from './network.mjs';

export function localInterface(address) {
  const choices = Object.values(networkInterfaces()).flat().filter(i =>
    i.family === 'IPv4' && (isLanAddress(i.address) || (i.internal && address === '127.0.0.1')));
  const bind = address ? choices.find(i => i.address === address) : choices[0];
  if (!bind) throw new Error('Zadejte místní IPv4 adresu síťového adaptéru jako parametr npm run lan -- ADRESA.');
  return bind;
}

export function allowed(req, bind) {
  const {remoteAddress, localPort} = req.socket;
  if (req.headers.host !== bind.address + ':' + localPort) return false;
  const mask = bind.netmask.split('.').map(Number);
  const parts = bind.address.split('.');
  return remoteAddress.split('.').every((part, i) => (part & mask[i]) === (parts[i] & mask[i]));
}

function send(socket, message) {
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > 1024 * 1024) return socket.terminate();
  socket.send(JSON.stringify(message));
}

// Each guest gets its own ordered channel to the host. The server assigns the
// channel ID and never accepts a destination or player identity from a guest.
export function attach(server, bind) {
  const rooms = new Map();
  const ws = new WebSocketServer({noServer: true, maxPayload: 128 * 1024});
  // Don't leave a temporary LAN game running indefinitely after everyone leaves.
  let idle;
  function scheduleShutdown() {
    clearTimeout(idle);
    if (!ws.clients.size) idle = setTimeout(() => server.close(), 60 * 60 * 1000).unref();
  }
  server.on('listening', scheduleShutdown);
  server.on('close', () => clearTimeout(idle));
  server.on('upgrade', (req, socket, head) => {
    const match = /^\/lan\/(host|join)\/([A-HJ-NP-Z2-9]{6})$/.exec(req.url);
    if (!match || !allowed(req, bind) || req.headers.origin !== 'http://' + req.headers.host) {
      return socket.destroy();
    }
    ws.handleUpgrade(req, socket, head, client => {
      clearTimeout(idle);
      client.on('close', scheduleShutdown);
      client.on('error', () => client.terminate());
      const [, role, name] = match;
      const room = rooms.get(name);
      if (role === 'host') {
        if (room) return client.close(4001);
        const guests = new Map();
        rooms.set(name, {host: client, guests, next: 0});
        client.on('close', () => {
          rooms.delete(name);
          for (const guest of guests.values()) guest.close(4003);
        });
        client.on('message', raw => {
          let packet;
          try { packet = JSON.parse(raw); } catch { return client.close(1007); }
          if (!Array.isArray(packet)) return client.close(1008);
          const [id, data] = packet;
          const guest = guests.get(id);
          if (!guest) return;
          if (data === null) guest.close();
          else send(guest, data);
        });
        send(client, 'ready');
      } else {
        if (!room) return client.close(4002);
        // Leave space for a reconnect while the old socket is closing.
        if (room.guests.size >= 6) return client.close(4004);
        const id = ++room.next;
        room.guests.set(id, client);
        client.on('close', () => {
          room.guests.delete(id);
          send(room.host, ['close', id]);
        });
        client.on('message', raw => {
          let data;
          try { data = JSON.parse(raw); } catch { return client.close(1007); }
          send(room.host, ['data', id, data]);
        });
        send(room.host, ['open', id]);
        send(client, 'ready');
      }
    });
  });
}
