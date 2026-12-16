import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {WebSocket} from 'ws';
import {allowed, attach, localInterface} from '../lan-server.mjs';

test('LAN server accepts only its own host and subnet', () => {
  const bind = {address: '192.168.10.2', netmask: '255.255.255.0'};
  const check = (remoteAddress, host = '192.168.10.2:8080') =>
    allowed({headers: {host}, socket: {remoteAddress, localPort: 8080}}, bind);
  assert.ok(check('192.168.10.20'));
  assert.ok(!check('192.168.11.20'));
  assert.ok(!check('192.168.10.20', 'other.example:8080'));
});

test('LAN relay separates guest channels and rooms and cleans up on host exit', {timeout: 5000}, async t => {
  const server = createServer();
  const bind = localInterface('127.0.0.1');
  attach(server, bind);
  server.listen(0, bind.address);
  await once(server, 'listening');
  const host = bind.address + ':' + server.address().port;
  const clients = [];
  t.after(() => {
    for (const socket of clients) socket.terminate();
    server.close();
  });
  function connect(role, room = 'ABCDE2', origin = 'http://' + host) {
    const socket = new WebSocket('ws://' + host + '/lan/' + role + '/' + room, {origin});
    clients.push(socket);
    return socket;
  }
  async function message(socket) {
    const [data] = await once(socket, 'message');
    return JSON.parse(data);
  }
  const first = connect('host');
  assert.equal(await message(first), 'ready');
  assert.equal((await once(connect('host'), 'close'))[0], 4001);
  assert.equal((await once(connect('join', 'ABCDEX'), 'close'))[0], 4002);
  await once(connect('join', 'ABCDE2', 'http://other.example'), 'error');
  const guests = [];
  for (let id = 1; id <= 3; id++) {
    const guest = connect('join');
    guests.push(guest);
    assert.deepEqual(await Promise.all([message(first), message(guest)]), [['open', id], 'ready']);
  }
  guests[1].send(JSON.stringify({type: 'hello', id: 3}));
  assert.deepEqual(await message(first), ['data', 2, {type: 'hello', id: 3}]);
  const replay = {type: 'sync', log: Array(4400).fill([31, 31, 31, 31])};
  first.send(JSON.stringify([2, replay]));
  assert.deepEqual(await message(guests[1]), replay);
  guests[1].close();
  assert.deepEqual(await message(first), ['close', 2]);
  const remaining = [guests[0], guests[2]].map(socket => once(socket, 'close'));
  first.close();
  for (const [code] of await Promise.all(remaining)) assert.equal(code, 4003);
});
