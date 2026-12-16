import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {openRoom, isLanAddress, lanCandidates, iceSummary} from '../network.mjs';
import {VERSION} from '../room.mjs';

class Channel extends EventEmitter {
  reliable = true;
  peerConnection = {};
  sent = [];
  start() {
    this.open = true;
    this.emit('open');
  }
  send(message) {
    assert.ok(this.open);
    this.sent.push(message);
  }
  close() {
    this.peerConnection = null;
    // PeerJS does not emit close for a channel that never opened.
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }
}

const mdns = 'candidate:123 1 udp 2122260223 example.local 50123 typ host generation 0 ufrag abc';

test('ICE diagnostics distinguish unanswered checks without revealing addresses or credentials', () => {
  const pc = {remoteDescription: {sdp: 'a=' + mdns}, iceConnectionState: 'checking', iceGatheringState: 'complete'};
  const stats = [
    {type: 'local-candidate', candidateType: 'host', address: '10.0.0.2'},
    {type: 'remote-candidate', candidateType: 'host', address: '10.0.0.3'},
    {type: 'candidate-pair', requestsSent: 6, requestsReceived: 0, responsesReceived: 0},
    {type: 'candidate-pair', requestsSent: 2, requestsReceived: 1, responsesReceived: 0},
  ];
  const report = iceSummary(pc, stats);
  assert.match(report, /bez odpovědi/);
  assert.match(report, /Odeslané zkoušky · 8/);
  assert.match(report, /Přijaté zkoušky · 1/);
  assert.doesNotMatch(report, /10\.0|example|50123|abc/);
  assert.match(iceSummary(pc, []), /\.local/);
  stats[2].state = 'succeeded';
  assert.match(iceSummary(pc, stats), /cesta funguje/);
});

test('LAN accepts only private IPv4 addresses and preserves the advertised UDP port', () => {
  for (const address of ['10.0.0.1', '172.16.0.1', '172.31.1.1', '192.168.10.2']) {
    assert.ok(isLanAddress(address));
  }
  for (const address of ['127.0.0.1', '172.32.0.1', '192.169.0.1', '10.0.0.256', '10.1.001.1',
    '10.0.0', '8.8.8.8', 'example.com', '192.168.1.1 5555', '']) {
    assert.equal(isLanAddress(address), false);
  }
  const sdp = [mdns, mdns.replace('udp', 'tcp'), mdns.replace('host', 'relay'),
    mdns.replace('example.local', '192.0.2.1')].map(line => 'a=' + line).join('\r\n');
  assert.deepEqual(lanCandidates(sdp, '10.0.0.2'), [mdns.replace('example.local', '10.0.0.2')]);
  assert.deepEqual(lanCandidates(sdp, '8.8.8.8'), []);
});

function setup(t, hosting = false) {
  t.mock.timers.enable({apis: ['setInterval', 'Date']});
  const peer = new EventEmitter();
  peer.connect = () => peer.channel = new Channel();
  peer.destroy = () => { peer.destroyed = true; };
  const browser = Object.assign(new EventTarget(), {
    Peer: class { constructor() { return peer; } },
    performance: {now: Date.now},
  });
  const room = openRoom({
    roomCode: hosting ? undefined : 'ABCDEF',
    onClose: reason => { peer.reason = reason; },
  }, browser);
  function open() {
    peer.open = true;
    peer.emit('open');
  }
  return {peer, room, open, tick: ms => t.mock.timers.tick(ms)};
}

test('manual LAN route is opt-in, applies locally once per candidate and follows a retry', t => {
  const {peer, open, room, tick} = setup(t);
  const added = [];
  const description = {sdp: 'a=' + mdns};
  open();
  const channel = peer.channel;
  channel.peerConnection.remoteDescription = description;
  channel.peerConnection.addIceCandidate = async ice => added.push(ice);
  tick(8000);
  assert.deepEqual(added, []);
  room.setLanAddress('192.168.1.10');
  tick(2000);
  assert.deepEqual(added, [{candidate: mdns.replace('example.local', '192.168.1.10'), sdpMLineIndex: 0}]);
  assert.deepEqual(channel.sent, []);
  channel.emit('error', {type: 'negotiation-failed'});
  tick(1200);
  peer.channel.peerConnection.addIceCandidate = async ice => added.push(ice);
  tick(400);
  assert.equal(added.length, 1);
  peer.channel.peerConnection.remoteDescription = description;
  tick(800);
  assert.equal(added.length, 2);
});

test('host waits for WebRTC before starting the hello timeout', t => {
  const {peer, room, open, tick} = setup(t, true);
  open();
  tick(150000);
  const channel = new Channel();
  peer.emit('connection', channel);
  tick(119200);
  assert.ok(channel.peerConnection);
  channel.start();
  tick(4000);
  assert.ok(channel.open);
  channel.emit('data', {type: 'hello', v: VERSION, token: 'X'.repeat(26)});
  assert.equal(channel.sent[0].type, 'welcome');
  assert.equal(room.session.players.length, 2);
});

test('host cleans up both unanswered offers and silent open channels', t => {
  const {peer, open, tick} = setup(t, true);
  open();
  const offer = new Channel(), silent = new Channel();
  peer.emit('connection', offer);
  peer.emit('connection', silent);
  silent.start();
  tick(16000);
  assert.equal(silent.open, false);
  assert.ok(offer.peerConnection);
  tick(104000);
  assert.equal(offer.peerConnection, null);
});

test('guest has separate signalling and ICE budgets, then only 15 s to recover', t => {
  const {peer, room, open, tick} = setup(t);
  tick(80000);
  assert.match(room.progress(), /PeerJS/);
  open();
  peer.channel.peerConnection.remoteDescription = {};
  peer.emit('error', {type: 'webrtc'});
  tick(80000);
  assert.match(room.progress(), /WebRTC/);
  assert.equal(peer.reason, undefined);
  peer.channel.start();
  assert.equal(peer.channel.sent[0].type, 'hello');
  peer.channel.emit('data', {v: VERSION, epoch: 0, type: 'welcome', id: 1});
  assert.equal(room.session.id, 1);
  peer.channel.close();
  tick(1200);
  const stalled = peer.channel;
  tick(4800);
  assert.notEqual(peer.channel, stalled);
  tick(8800);
  assert.equal(peer.reason, undefined);
  tick(400);
  assert.match(peer.reason, /obnovit/);
});

test('retry a failed ICE negotiation once and distinguish it from a missing room', t => {
  const {peer, open, tick} = setup(t);
  open();
  const first = peer.channel;
  first.peerConnection.remoteDescription = {};
  first.emit('error', {type: 'negotiation-failed'});
  tick(1200);
  assert.notEqual(first, peer.channel);
  peer.channel.emit('error', {type: 'negotiation-failed'});
  assert.match(peer.reason, /WebRTC/);
});

for (const [phase, expected] of [['server', /PeerJS/], ['missing', /kód/],
  ['offer', /neodpověděl/], ['hello', /nepotvrdil/]]) {
  test('connection failure during ' + phase, t => {
    const {peer, open, tick} = setup(t);
    if (phase !== 'server') open();
    if (phase === 'missing') peer.emit('error', {type: 'peer-unavailable'});
    else if (phase === 'hello') {
      peer.channel.start();
      tick(16000);
    } else tick(120000);
    assert.match(peer.reason, expected);
    assert.ok(peer.destroyed);
  });
}
