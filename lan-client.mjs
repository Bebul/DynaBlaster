// Adapt the local relay to the ordered channels used by the room protocol.
// The host has one socket with a separate channel ID for each guest.
class Events extends EventTarget {
  on(type, listener) {
    this.addEventListener(type, event => listener(event.detail));
  }
  emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, {detail}));
  }
}

class Channel extends Events {
  reliable = true;
  open = false;
  constructor(send, disconnect) {
    super();
    this.send = send;
    this.disconnect = disconnect;
  }
  start() {
    this.open = true;
    this.emit('open');
  }
  close() {
    this.disconnect();
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }
}

export class LanPeer extends Events {
  channels = new Map();
  constructor(id) {
    super();
    if (!id) {
      queueMicrotask(() => this.ready());
      return;
    }
    const socket = this.socket = this.createSocket('host', id);
    socket.onmessage = event => {
      const packet = JSON.parse(event.data);
      if (packet === 'ready') return this.ready();
      const [type, key, data] = packet;
      if (type === 'open') {
        const channel = new Channel(
          message => socket.send(JSON.stringify([key, message])),
          () => {
            if (this.channels.delete(key) && socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify([key, null]));
            }
          });
        this.channels.set(key, channel);
        this.emit('connection', channel);
        channel.start();
      } else if (type === 'close') this.channels.get(key)?.close();
      else if (type === 'data') this.channels.get(key)?.emit('data', data);
    };
    socket.onclose = e => this.fail(e.code);
  }
  ready() {
    this.open = true;
    this.emit('open');
  }
  createSocket(role, target) {
    const name = target.slice('dynabattle-'.length);
    return new WebSocket('ws://' + location.host + '/lan/' + role + '/' + name);
  }
  connect(target) {
    const socket = this.socket = this.createSocket('join', target);
    const channel = new Channel(message => socket.send(JSON.stringify(message)), () => socket.close());
    socket.onmessage = event => {
      const data = JSON.parse(event.data);
      if (channel.open) channel.emit('data', data);
      else if (data === 'ready') channel.start();
    };
    socket.onclose = e => {
      if (this.destroyed || this.socket !== socket) return;
      if (e.code >= 4000) this.fail(e.code);
      else if (channel.open) channel.close();
      else channel.emit('error');
    };
    return channel;
  }
  fail(code) {
    if (this.destroyed) return;
    this.emit('error', {type: ({
      4001: 'unavailable-id', 4002: 'peer-unavailable', 4003: 'host-closed', 4004: 'full',
    })[code] || 'server-error'});
  }
  destroy() {
    this.destroyed = true;
    this.socket?.close();
    this.channels.clear();
  }
}
