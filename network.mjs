import {Host, Guest, VERSION, GRACE} from './room.mjs';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => alphabet[x % 32]).join('');
// The relay grants a room name to just one host, even on simultaneous clicks.
export const SHARED_LAN = 'RYCHLE';
const CONNECT_TIMEOUT = 120000;
const HELLO_TIMEOUT = 15000;
const rtcError = 'WebRTC se nepřipojilo. Ve stejné síti zkuste připojení přes LAN.';

export function isLanAddress(value) {
  const parts = value.split('.');
  if (parts.length !== 4 || !parts.every(p => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255)) return false;
  const [a, b] = parts.map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

// PeerJS uses a single data m-line. Keep the port and ICE credentials of the
// room's answer. Add a local route alongside the browser's normal candidates.
export function lanCandidates(sdp, address) {
  if (!isLanAddress(address)) return [];
  const candidates = [];
  for (const line of sdp.split(/\r?\n/)) {
    if (!/^a=candidate:\S+ 1 udp \d+ [\w.-]+\.local \d+ typ host\b/i.test(line)) continue;
    const fields = line.slice(2).split(' ');
    fields[4] = address;
    candidates.push(fields.join(' '));
  }
  return candidates;
}

// Show only aggregate ICE data. Never print SDP, addresses, ports or peer IDs.
export function iceSummary(pc, stats) {
  const rows = [...stats.values()];
  const pairs = rows.filter(r => r.type === 'candidate-pair');
  const total = field => {
    if (pairs.some(p => !Number.isFinite(p[field]))) return '?';
    return pairs.reduce((n, p) => n + p[field], 0);
  };
  const local = rows.filter(r => r.type === 'local-candidate');
  const remote = rows.filter(r => r.type === 'remote-candidate');
  const offered = (pc.remoteDescription?.sdp || '').split(/\r?\n/).filter(l => l.startsWith('a=candidate:'));
  const mdns = offered.some(l => /\.local /i.test(l));
  const lan = remote.some(r => r.candidateType === 'host');
  const selected = pairs.some(p => p.state === 'succeeded');
  const hint = !pc.remoteDescription ? 'Čekám na popis spojení od druhého hráče.' :
    selected ? 'Síťová cesta funguje. Čekám na herní kanál.' :
    !offered.length && !remote.length ? 'Zatím nedorazila žádná adresa druhého hráče.' :
    mdns && !lan ? 'V prohlížeči zatím nevidím cestu přes místní jméno .local.' :
    total('requestsSent') > 0 && total('responsesReceived') === 0 ? 'Zkoušky spojení zatím zůstaly bez odpovědi.' :
    'Prohlížeč hledá průchozí cestu.';
  const types = values => ['host', 'srflx', 'prflx', 'relay']
    .filter(type => values.some(v => v.candidateType === type)).join(', ') || '–';
  return [
    hint,
    'ICE · ' + pc.iceConnectionState + ' / ' + pc.iceGatheringState,
    'Zde · ' + types(local),
    'Protějšek · ' + types(remote),
    'Nabídky protějšku · ' + offered.length + (mdns ? ' (mDNS)' : ''),
    'Dvojice adres · ' + pairs.length,
    'Odeslané zkoušky · ' + total('requestsSent'),
    'Přijaté zkoušky · ' + total('requestsReceived'),
    'Přijaté odpovědi · ' + total('responsesReceived'),
  ].join('\n');
}

// Keep PeerJS and its signalling entirely outside local Battle and campaign.
export async function connect(options) {
  if (document.body.hasAttribute('data-relay')) {
    const {LanPeer} = await import('./lan-client.mjs');
    return openRoom(options, window, LanPeer);
  }
  await import('./node_modules/peerjs/dist/peerjs.min.js');
  return openRoom(options, window);
}

export function openRoom({roomCode, shared, onClose, onEvents, onDiagnostics}, browser, Relay) {
  const now = () => browser.performance.now();
  const hosting = !roomCode;
  let name = roomCode || (Relay && shared ? SHARED_LAN : code(6));
  while (Relay && !shared && hosting && name === SHARED_LAN) name = code(6);
  const target = 'dynabattle-' + name;
  const peer = Relay ? new Relay(hosting ? target : undefined)
    : new browser.Peer(hosting ? target : undefined, browser.DYNA_PEER_OPTIONS || {});
  const serverError = Relay ? 'Místní server není dostupný. Ověřte, že běží, a obnovte stránku.'
    : 'Nelze se připojit k serveru PeerJS. Zkontrolujte připojení k internetu.';
  const links = new Map(), identities = new Map(), pending = new Map();
  const token = code(26);
  let link, opened = false, closed = false, recovering = 0, lastAttempt = 0, lastPing = 0;
  let deadline = now() + CONNECT_TIMEOUT, attempts = 0, answered = false;
  let lanAddress = '', lanFailed = false;
  const tried = new Set();
  let probe;
  function watch(c) {
    if (Relay || !onDiagnostics) return;
    probe = {channel: c, next: now() + 4000};
    c.on('open', () => {
      if (probe?.channel !== c) return;
      probe = undefined;
      onDiagnostics('');
    });
  }
  async function sample(current) {
    const pc = current.channel.peerConnection;
    if (!pc?.getStats || current.channel.open) return;
    try {
      const stats = await pc.getStats();
      if (!closed && probe === current && current.channel.peerConnection === pc) {
        onDiagnostics(iceSummary(pc, stats));
      }
    } catch { /* Diagnostics are optional and must not interrupt negotiation. */ }
  }
  const session = hosting
    ? new Host((id, message) => links.get(id)?.send(message))
    : new Guest(message => link?.send(message));

  function close(reason = '', type) {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    browser.removeEventListener('pagehide', leave);
    pending.clear();
    peer.destroy();
    onClose(reason, type);
  }

  function leave() {
    if (closed) return;
    if (hosting) session.all('closed');
    else if (link?.open) link.send({v: VERSION, type: 'leave'});
    close();
  }

  function accept(c) {
    if (!hosting || !c.reliable) return c.close();
    watch(c);
    let id, rejected = false;
    // PeerJS emits "connection" for the offer, before ICE or the data channel is ready.
    pending.set(c, now() + CONNECT_TIMEOUT);
    c.on('open', () => {
      if (pending.has(c)) pending.set(c, now() + HELLO_TIMEOUT);
    });
    function reject(reason) {
      rejected = true;
      c.send({v: VERSION, type: 'reject', reason});
      setTimeout(() => c.close(), 500);
    }
    function lost() {
      pending.delete(c);
      if (closed || !id || links.get(id) !== c) return;
      links.delete(id);
      session.disconnect(id, now());
      c.close();
    }
    c.on('close', lost);
    c.on('error', lost);
    c.on('data', m => {
      if (closed || rejected) return;
      if (!id) {
        pending.delete(c);
        if (m?.v !== VERSION) return reject('Neshodná verze hry. Obnovte stránku.');
        if (m.type !== 'hello' || typeof m.token !== 'string' || m.token.length !== 26) return c.close();
        if (m.resume) {
          id = identities.get(m.token);
          if (!id || !session.players.some(p => p.id === id)) return reject('Platnost připojení vypršela.');
          const old = links.get(id);
          if (old) {
            links.delete(id);
            old.close();
            session.disconnect(id, now());
          }
          links.set(id, c);
          if (!session.reconnect(id, now())) {
            links.delete(id);
            return reject('Čas pro návrat vypršel.');
          }
        } else {
          if (identities.has(m.token)) return reject('Hráč už je připojen.');
          id = session.nextId + 1;
          links.set(id, c);
          const result = session.join();
          if (typeof result === 'string') {
            links.delete(id);
            return reject(result);
          }
          identities.set(m.token, id);
        }
        c.lastSeen = now();
        c.send({v: VERSION, type: 'ping', time: now()});
        return;
      }
      if (links.get(id) !== c || m?.v !== VERSION) return;
      c.lastSeen = now();
      if (m.type === 'pong' && Number.isFinite(m.time)) {
        const p = session.players.find(player => player.id === id);
        if (p) {
          p.ping = Math.max(0, Math.round(now() - m.time));
          session.publish();
        }
      } else if (m.type === 'leave') {
        links.delete(id);
        session.remove(id);
        c.close();
      } else session.receive(id, m, now());
    });
  }

  function joinError() {
    if (Relay) return serverError;
    if (link?.open) return 'WebRTC je připojeno, ale hostitel nepotvrdil vstup do hry.';
    if (lanAddress && tried.size) return 'Spojení přes LAN selhalo. Ověřte IPv4 hostitele a propojení zařízení v síti.';
    if (answered || link?.peerConnection?.remoteDescription) return rtcError;
    return 'Hostitel neodpověděl. Ověřte, že má místnost stále otevřenou.';
  }

  function progress() {
    if (Relay) return 'Připojuji se k místnímu serveru…';
    if (!opened) return 'Připojuji se k serveru PeerJS…';
    if (link?.open) return 'Čekám na potvrzení vstupu do hry…';
    if (link?.peerConnection?.remoteDescription) {
      if (lanFailed) return 'Prohlížeč odmítl adresu LAN. Zkouším běžné spojení…';
      if (tried.size) return 'Zkouším přímé spojení přes LAN…';
      if (now() - lastAttempt > 6000) return lanAddress
        ? 'Hostitel zatím nenabídl místní adresu .local. Čekám na WebRTC…'
        : 'Čekám na WebRTC. Ve stejné síti zkuste níže zadat IPv4 hostitele.';
      return 'Hostitel odpověděl. Navazuji spojení WebRTC…';
    }
    return attempts > 1 ? 'Zkouším se znovu spojit s hostitelem…' : 'Čekám na odpověď hostitele…';
  }

  function tryLan() {
    const pc = link?.peerConnection;
    if (!lanAddress || !pc?.remoteDescription || link.open || pc.signalingState === 'closed') return;
    for (const candidate of lanCandidates(pc.remoteDescription.sdp, lanAddress)) {
      if (tried.has(candidate)) continue;
      tried.add(candidate);
      pc.addIceCandidate({candidate, sdpMLineIndex: 0}).catch(() => {
        if (link?.peerConnection === pc && tried.has(candidate)) lanFailed = true;
      });
    }
  }

  function setLanAddress(address) {
    if (hosting || !isLanAddress(address)) return;
    lanAddress = address;
    lanFailed = false;
    tried.clear();
    tryLan();
  }

  function lostLink(c) {
    if (link !== c || closed) return;
    if (session.id) {
      recovering ||= now();
      session.phase = 'offline';
    } else {
      answered ||= Boolean(c.peerConnection?.remoteDescription);
      if (attempts >= 2) return close(joinError());
    }
    link = null;
    c.close();
  }

  function dial() {
    if (!peer.open || closed || link) return;
    lastAttempt = now();
    // Binary serialization lets PeerJS split large replay logs on resync.
    const c = peer.connect(target, {reliable: true});
    if (!c) return;
    attempts++;
    tried.clear();
    lanFailed = false;
    link = c;
    watch(c);
    c.on('error', () => lostLink(c));
    c.on('close', () => lostLink(c));
    c.on('open', () => {
      if (link !== c) return;
      c.lastSeen = now();
      if (!session.id) deadline = c.lastSeen + HELLO_TIMEOUT;
      c.send({v: VERSION, type: 'hello', token, resume: Boolean(session.id)});
    });
    c.on('data', m => {
      if (link !== c || closed) return;
      c.lastSeen = now();
      if (m?.v !== VERSION) return close('Neshodná verze hry. Obnovte stránku.');
      if (m.type === 'reject') return close(m.reason);
      if (m.type === 'closed') return close('Hostitel ukončil místnost.');
      if (m.type === 'ping') return c.send({v: VERSION, type: 'pong', time: m.time});
      if (m.type === 'welcome') recovering = 0;
      const events = session.receive(m);
      if (events) onEvents(session.sim.state);
    });
  }

  peer.on('connection', accept);
  peer.on('open', () => {
    if (!opened) deadline = now() + CONNECT_TIMEOUT;
    opened = true;
    if (!hosting) dial();
  });
  peer.on('error', error => {
    if (closed) return;
    if (error.type === 'peer-unavailable' && !hosting) {
      if (!session.id) return close(Relay
        ? 'Na tomto serveru místnost není. Oba otevřete ' + browser.location.host + ' a zvolte Hrát spolu bez kódu.'
        : 'Místnost nebyla nalezena. Zkontrolujte kód.');
      if (link) lostLink(link);
      return;
    }
    if (error.type === 'unavailable-id') return close('Kód je obsazený. Založte místnost znovu.', error.type);
    if (error.type === 'host-closed') return close('Hostitel ukončil místnost.');
    if (error.type === 'full') return close('Místnost je plná.');
    // PeerJS can report a single rejected ICE candidate while others still work.
    // The data connection emits its own error if negotiation actually fails.
    if (error.type === 'webrtc') return;
    if (error.type === 'network' && peer.id && !peer.destroyed) return;
    close(serverError);
  });

  // Independent of requestAnimationFrame so a background tab can still
  // answer keepalives and acknowledge a shared pause.
  const timer = setInterval(() => {
    const time = now();
    if (probe && time >= probe.next) {
      probe.next = time + 2000;
      sample(probe);
    }
    if (!opened && time >= deadline) return close(serverError);
    if (peer.disconnected && !peer.destroyed && peer.id) peer.reconnect();
    if (hosting) {
      for (const [c, expires] of pending) {
        if (time >= expires || (!Relay && !c.peerConnection)) {
          pending.delete(c);
          c.close();
        }
      }
      for (const [identity, id] of identities) {
        if (!session.players.some(p => p.id === id)) identities.delete(identity);
      }
      for (const c of links.values()) {
        if (time - c.lastSeen > 4500) c.close();
        else if (time - lastPing > 1500) c.send({v: VERSION, type: 'ping', time});
      }
      if (time - lastPing > 1500) lastPing = time;
    } else {
      if (opened && !session.id && time >= deadline) return close(joinError());
      if (lanAddress && !link?.open) tryLan();
      if (recovering && time - recovering > GRACE) return close('Spojení s hostitelem se nepodařilo obnovit.');
      // PeerJS close() before "open" does not emit "close".
      if (link && session.id && time - (link.lastSeen ?? lastAttempt) > 4500) lostLink(link);
      if (!link && time - lastAttempt > 800) dial();
    }
  }, 400);
  browser.addEventListener('pagehide', leave);
  return {session, hosting, name, leave, progress, setLanAddress, get connected() { return opened; }};
}
