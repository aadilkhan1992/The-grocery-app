import TcpSocket from 'react-native-tcp-socket';
import dgram from 'react-native-udp';
import { Buffer } from 'buffer';
import * as Network from 'expo-network';

export type LanPayload = {
  profiles: { id: string; name: string }[];
  activeProfileId: string | null;
  items: {
    id: string; name: string; store: string; quantity: string; note: string;
    addedBy: string; purchased: boolean; purchasedAt: number | null; createdAt: number;
  }[];
};

const PORT = 43127;
const DISCOVERY_PORT = 43128;
const DISCOVERY_MESSAGE = 'SMART_GROCERY_DISCOVER_V1';
let server: any = null;
let discoveryServer: any = null;
let hostPin = '';
let hostIp = '';
let hostSnapshot: LanPayload | null = null;
let onHostUpdate: ((data: LanPayload) => void) | null = null;

function reply(socket: any, value: unknown) {
  try { socket.end(JSON.stringify(value) + '\n'); } catch { socket.destroy(); }
}

function startDiscoveryServer(pin: string, ip: string) {
  try {
    const socket = dgram.createSocket({ type: 'udp4', reusePort: true });
    discoveryServer = socket;
    socket.on('message', (message: any, remote: any) => {
      if (message.toString() !== DISCOVERY_MESSAGE) return;
      const response = Buffer.from(JSON.stringify({ service: 'SMART_GROCERY_V1', host: ip, pin }));
      socket.send(response, 0, response.length, remote.port, remote.address, () => {});
    });
    socket.on('error', () => { try { socket.close(); } catch {} });
    socket.bind(DISCOVERY_PORT);
  } catch {
    discoveryServer = null;
  }
}

export async function discoverHousehold(timeoutMs = 3500): Promise<{ host: string; pin: string } | null> {
  return new Promise(resolve => {
    let settled = false;
    let socket: any;
    const finish = (value: { host: string; pin: string } | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket?.close(); } catch {}
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    try {
      socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      socket.on('error', () => finish(null));
      socket.on('message', (message: any, remote: any) => {
        try {
          const found = JSON.parse(message.toString());
          const host = typeof found.host === 'string' ? found.host : remote.address;
          if (found.service === 'SMART_GROCERY_V1' && host && /^\d{1,3}(\.\d{1,3}){3}$/.test(host) && /^\d{6}$/.test(found.pin)) {
            finish({ host, pin: found.pin });
          }
        } catch {}
      });
      socket.bind(0, () => {
        try { socket.setBroadcast(true); } catch {}
        const packet = Buffer.from(DISCOVERY_MESSAGE);
        socket.send(packet, 0, packet.length, DISCOVERY_PORT, '255.255.255.255', () => {});
      });
    } catch {
      finish(null);
    }
  });
}

export async function startLanHost(
  pin: string,
  initialData: LanPayload,
  onUpdate: (data: LanPayload) => void
): Promise<string> {
  stopLanHost();
  const ip = await Network.getIpAddressAsync();
  if (!ip || ip === '0.0.0.0' || ip === '127.0.0.1') {
    throw new Error('Connect this phone to your household Wi-Fi, then try again.');
  }
  hostPin = pin;
  hostIp = ip;
  hostSnapshot = initialData;
  onHostUpdate = onUpdate;
  await new Promise<void>((resolve, reject) => {
    const nextServer = TcpSocket.createServer(socket => {
      let buffer = '';
      socket.setEncoding('utf8');
      socket.on('data', (chunk: string | Buffer) => {
        buffer += chunk.toString();
        const newline = buffer.indexOf('\n');
        if (newline < 0) return;
        try {
          const request = JSON.parse(buffer.slice(0, newline));
          if (request.pin !== hostPin) {
            reply(socket, { ok: false, error: 'That pairing PIN is incorrect.' });
            return;
          }
          if (request.action === 'get') {
            reply(socket, { ok: true, data: hostSnapshot });
          } else if (request.action === 'set' && request.data) {
            hostSnapshot = request.data as LanPayload;
            onHostUpdate?.(hostSnapshot);
            reply(socket, { ok: true });
          } else {
            reply(socket, { ok: false, error: 'Unsupported sharing request.' });
          }
        } catch {
          reply(socket, { ok: false, error: 'Invalid sharing request.' });
        }
      });
      socket.on('error', () => socket.destroy());
    });
    server = nextServer;
    nextServer.once('error', (error: Error) => reject(error));
    nextServer.listen({ port: PORT, host: '0.0.0.0' }, () => resolve());
  });
  startDiscoveryServer(pin, ip);
  return ip;
}

function requestHost(host: string, pin: string, action: 'get' | 'set', data?: LanPayload): Promise<any> {
  return new Promise((resolve, reject) => {
    let finished = false;
    let buffer = '';
    let timer: ReturnType<typeof setTimeout>;
    const finish = (error?: Error, value?: any) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (error) reject(error); else resolve(value);
    };
    const socket = TcpSocket.createConnection(
      { host, port: PORT, connectTimeout: 5000 },
      () => socket.write(JSON.stringify({ pin, action, data }) + '\n')
    );
    timer = setTimeout(() => {
      socket.destroy();
      finish(new Error('Could not reach the household phone. Check that both phones are on the same Wi-Fi and that the router allows devices to communicate.'));
    }, 7000);
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string | Buffer) => {
      buffer += chunk.toString();
      const newline = buffer.indexOf('\n');
      if (newline < 0) return;
      try {
        const result = JSON.parse(buffer.slice(0, newline));
        if (!result.ok) finish(new Error(result.error || 'Sharing request failed.'));
        else finish(undefined, result);
      } catch {
        finish(new Error('The household phone sent an unreadable response.'));
      }
      socket.destroy();
    });
    socket.on('error', (error: Error) => finish(error));
  });
}

export async function joinLanHost(host: string, pin: string): Promise<LanPayload> {
  const result = await requestHost(host.trim(), pin.trim(), 'get');
  if (!result.data) throw new Error('The household list could not be loaded.');
  return result.data as LanPayload;
}

export async function pushLanData(host: string, pin: string, data: LanPayload): Promise<void> {
  await requestHost(host, pin, 'set', data);
}

export function stopLanHost() {
  if (server) {
    try { server.close(); } catch {}
  }
  if (discoveryServer) {
    try { discoveryServer.close(); } catch {}
  }
  server = null;
  discoveryServer = null;
  hostPin = '';
  hostIp = '';
  hostSnapshot = null;
  onHostUpdate = null;
}

export function updateLanHostData(data: LanPayload) {
  hostSnapshot = data;
}
