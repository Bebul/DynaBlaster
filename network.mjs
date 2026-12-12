import {Host, Guest, VERSION, GRACE} from './room.mjs';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => alphabet[x % 32]).join('');
const now = () => performance.now();
const connectionError = 'Spojení se nezdařilo. Ověřte kód místnosti a připojení k síti.';

// Keep PeerJS and its signalling entirely outside local Battle and campaign.
export async function connect({roomCode, onClose, onEvents}) {
  await import('./node_modules/peerjs/dist/peerjs.min.js');
  const hosting = !roomCode;
  const name = roomCode || code(6);
  const target = 'dynabattle-' + name;
  const peer = new window.Peer(hosting ? target : undefined, window.DYNA_PEER_OPTIONS || {});
  const links = new Map(), identities = new Map();
  const token = code(26);
  let link, opened = false, closed = false, recovering = 0, lastAttempt = 0, lastPing = 0;
  const started = now();
  const session = hosting
    ? new Host((id, message) => links.get(id)?.send(message))
    : new Guest(message => link?.send(message));

  function close(reason = '') {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    window.removeEventListener('pagehide', leave);
    peer.destroy();
    onClose(reason);
  }

  function leave() {
    if (closed) return;
    if (hosting) session.all('closed');
    else if (link?.open) link.send({v: VERSION, type: 'leave'});
    close();
  }

  function accept(c) {
    if (!hosting || !c.reliable) return c.close();
    let id, rejected = false;
    const timeout = setTimeout(() => { if (!id) c.close(); }, 6000);
    function reject(reason) {
      rejected = true;
      c.send({v: VERSION, type: 'reject', reason});
      setTimeout(() => c.close(), 500);
    }
    function lost() {
      clearTimeout(timeout);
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
        clearTimeout(timeout);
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

  function dial() {
    if (!peer.open || closed || link) return;
    lastAttempt = now();
    const c = peer.connect(target, {reliable: true});
    if (!c) return;
    link = c;
    function lost() {
      if (link !== c || closed) return;
      link = null;
      if (session.id) {
        recovering ||= now();
        session.phase = 'offline';
      }
      c.close();
    }
    c.on('error', lost);
    c.on('close', lost);
    c.on('open', () => {
      if (link !== c) return;
      c.lastSeen = now();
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
    opened = true;
    if (!hosting) dial();
  });
  peer.on('error', error => {
    if (closed) return;
    if (error.type === 'peer-unavailable' && !hosting) {
      if (!session.id) return close('Místnost nebyla nalezena. Zkontrolujte kód.');
      return link?.close();
    }
    if (error.type === 'unavailable-id') return close('Kód je obsazený. Založte místnost znovu.');
    if (error.type === 'webrtc' && (hosting || session.id)) return;
    if (error.type === 'network' && peer.id && !peer.destroyed) return;
    close(connectionError);
  });

  // Independent of requestAnimationFrame so a background tab can still
  // answer keepalives and acknowledge a shared pause.
  const timer = setInterval(() => {
    const time = now();
    if (peer.disconnected && !peer.destroyed && peer.id) peer.reconnect();
    if (hosting) {
      if (!opened && time - started > GRACE) return close(connectionError);
      for (const [identity, id] of identities) {
        if (!session.players.some(p => p.id === id)) identities.delete(identity);
      }
      for (const c of links.values()) {
        if (time - c.lastSeen > 4500) c.close();
        else if (time - lastPing > 1500) c.send({v: VERSION, type: 'ping', time});
      }
      if (time - lastPing > 1500) lastPing = time;
    } else {
      if (!session.id && time - started > GRACE) return close(connectionError);
      if (recovering && time - recovering > GRACE) return close('Spojení s hostitelem se nepodařilo obnovit.');
      if (link && time - (link.lastSeen ?? lastAttempt) > (session.id ? 4500 : GRACE)) link.close();
      if (!link && time - lastAttempt > 800) dial();
    }
  }, 400);
  window.addEventListener('pagehide', leave);
  return {session, hosting, name, leave, get connected() { return opened; }};
}
