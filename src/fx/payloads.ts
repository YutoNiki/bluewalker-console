// The files on the wire, built the way the real formats are laid out. The first bytes are the ones
// the terminal prints, so the hex window and the shell never contradict each other.

export interface Field {
  from: number;
  /** Exclusive */
  to: number;
  name: string;
  value: string;
  color: string;
}

export interface Payload {
  bytes: Uint8Array;
  /** Field each byte belongs to, -1 for opaque data */
  fieldAt: Int16Array;
  fields: Field[];
  format: string;
  /** One pixel per byte, coloured by what kind of byte it is */
  map: HTMLCanvasElement;
}

export const PAYLOAD_SIZE = 4096;
export const MAP_COLS = 32;

const MAGIC = '#00f0ff';
const LENGTH = '#ffb020';
const ADDRESS = '#00ff88';
const TEXT = '#ffffff';
const KEY = '#ff758f';

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
/** Big and little endian numbers */
const be = (value: number, size: number) => Array.from({ length: size }, (_, i) => Math.floor(value / 256 ** (size - 1 - i)) & 255);
const le = (value: number, size: number) => be(value, size).reverse();
const hex = (value: number, digits: number) => value.toString(16).padStart(digits, '0');

class Writer {
  data: number[] = [];
  fields: Field[] = [];
  private seed: number;

  constructor(seed: number) {
    this.seed = seed;
  }

  get full() {
    return this.data.length >= PAYLOAD_SIZE;
  }

  put(name: string, value: string, color: string, bytes: number[]) {
    this.fields.push({ from: this.data.length, to: this.data.length + bytes.length, name, value, color });
    this.data.push(...bytes);
    return this;
  }

  /** Ciphertext or compressed audio: no structure to point at */
  opaque(size: number) {
    this.data.push(...Array.from({ length: size }, () => this.random(256)));
    return this;
  }

  random(below: number): number {
    this.seed = (this.seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((this.seed / 2147483648) * below);
  }

  bytes(size: number) {
    return Array.from({ length: size }, () => this.random(256));
  }
}

/** RFC 8446, section 4.6.1 */
function sessionTickets(w: Writer) {
  for (let n = 0; !w.full; n++) {
    const size = 160 + w.random(4) * 16;
    w.put('msg_type', 'new_session_ticket (4)', MAGIC, [4])
      .put('length', `${size + 29}`, LENGTH, be(size + 29, 3))
      .put('ticket_lifetime', '7200 s', TEXT, be(7200, 4))
      .put('ticket_age_add', 'random mask', KEY, w.bytes(4))
      .put('ticket_nonce', `#${n}`, ADDRESS, [8, ...be(n, 8)])
      .put('ticket length', `${size}`, LENGTH, be(size, 2))
      .opaque(size)
      .put('early_data', 'max 16384 bytes', TEXT, [0, 8, 0, 42, 0, 4, ...be(16384, 4)]);
  }
}

/** MIT credential cache, version 4 */
function credentialCache(w: Writer) {
  w.put('version', 'ccache 0x0504', MAGIC, [5, 4])
    .put('header', 'DeltaTime, 8 bytes', LENGTH, [0, 12, 0, 1, 0, 8])
    .put('KDC offset', 'not set', KEY, [255, 255, 255, 255, 0, 0, 0, 0])
    .put('realm', 'marubishi.local', TEXT, [...ascii('marubishi.local'), 0]);
  const principal = (name: string, parts: string[]) => {
    w.put(name, parts.join('/'), TEXT, [...be(1, 4), ...be(parts.length, 4), ...parts.flatMap((p) => [...be(p.length, 4), ...ascii(p)])]);
  };
  principal('client', ['svc_fin']);
  const services = [['krbtgt', 'MARUBISHI.LOCAL'], ['ldap', 'krb5-ad-dc01'], ['postgres', 'pgsql-vault'], ['HTTP', 'swift-gw'], ['cifs', 'krb5-ad-dc01']];
  for (let i = 0; !w.full; i++) {
    const issued = 1798099200 + i * 311;
    const size = 380 + w.random(5) * 24;
    principal('server', services[i % services.length]);
    w.put('enctype', 'aes256-cts-hmac-sha1-96 (18)', LENGTH, be(18, 2))
      .put('session key', '32 bytes', KEY, [...be(32, 4), ...w.bytes(32)])
      .put('auth / start time', '2026-12-24', ADDRESS, [...be(issued, 4), ...be(issued, 4)])
      .put('end / renew time', '+10 h / +7 d', ADDRESS, [...be(issued + 36000, 4), ...be(issued + 604800, 4)])
      .put('flags', 'forwardable, renewable, pre-authent', TEXT, [0x40, 0xe1, 0, 0])
      .put('ticket', `${size} bytes, ASN.1`, LENGTH, [...be(size + 8, 4), 0x61, 0x82, ...be(size + 4, 2), 0x30, 0x82, ...be(size, 2)])
      .opaque(size);
  }
}

/** libpcap file with 802.1Q frames that carry RTP */
function voiceCapture(w: Writer) {
  w.put('magic', 'pcap, little endian', MAGIC, le(0xa1b2c3d4, 4))
    .put('version', '2.4', LENGTH, [2, 0, 4, 0])
    .put('zone / sigfigs', '0', KEY, le(0, 8))
    .put('snaplen', '262144', LENGTH, le(262144, 4))
    .put('linktype', 'EN10MB (1)', TEXT, le(1, 4));
  for (let n = 0; !w.full; n++) {
    const voice = 48 + w.random(6) * 9;
    const wire = voice + 58;
    w.put('record time', `+${(n * 0.02).toFixed(2)} s`, ADDRESS, [...le(1798098960 + Math.floor(n / 50), 4), ...le((n % 50) * 20000, 4)])
      .put('record length', `${wire} bytes`, LENGTH, [...le(wire, 4), ...le(wire, 4)])
      .put('ethernet', '00:25:90:f1:82:10', TEXT, [0x00, 0x25, 0x90, 0xf1, 0x82, 0x10, 0x02, 0x9a, 0xc4, 0x11, 0x08, 0x7e])
      .put('802.1Q', 'VLAN 408, prio 5', LENGTH, [0x81, 0x00, 0xa1, 0x98, 0x08, 0x00])
      .put('ipv4', '185.19.82.4 > 172.28.40.4', ADDRESS, [0x45, 0xb8, ...be(wire - 18, 2), ...be(0x4a10 + n, 2), 0x40, 0, 0x3a, 17, ...w.bytes(2), 185, 19, 82, 4, 172, 28, 40, 4])
      .put('udp', '16402 > 24118', TEXT, [...be(16402, 2), ...be(24118, 2), ...be(voice + 20, 2), ...w.bytes(2)])
      .put('rtp', `PT=111 seq=${7120 + n}`, MAGIC, [0x80, 0x6f, ...be(7120 + n, 2), ...be(960 * n, 4), 0x5e, 0x3a, 0x11, 0xc7])
      .put('opus TOC', 'CELT fullband, 20 ms', KEY, [0xfc])
      .opaque(voice - 1);
  }
}

/** ELF image whose data section is the radar waveform: 16 bit I/Q samples of a chirp */
function waveformTable(w: Writer) {
  w.put('e_ident', 'ELF64, little endian', MAGIC, [0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    .put('type / machine', 'shared object, AArch64', TEXT, [3, 0, 0xb7, 0, 1, 0, 0, 0])
    .put('entry', '0x0000000000401180', ADDRESS, le(0x401180, 8))
    .put('phoff / shoff', '64 / 98304', LENGTH, [...le(64, 8), ...le(98304, 8)])
    .put('header sizes', '64 / 56 / 64', KEY, [...le(0, 4), 64, 0, 56, 0, 1, 0, 64, 0, 9, 0, 8, 0])
    .put('segment', 'LOAD r-- .rodata.lut', TEXT, [...le(1, 4), ...le(4, 4), ...le(0x1000, 8), ...le(0x401000, 8), ...le(0x401000, 8), ...le(3968, 8), ...le(3968, 8), ...le(0x1000, 8)])
    .put('symbol', 'lut_9450mhz_iq', MAGIC, [...ascii('lut_9450mhz_iq'), 0, 0]);
  for (let burst = 0; !w.full; burst++) {
    w.put('pulse', `#${burst} up-chirp`, LENGTH, le(0x50554c53, 4)).put('PRI', `${410 + burst * 7} us`, ADDRESS, le(410 + burst * 7, 4));
    for (let i = 0; i < 90 && !w.full; i++) {
      const phase = (i * i) / 620 + burst;
      const level = Math.sin((Math.PI * i) / 90) * 31000;
      w.data.push(...le(Math.round(Math.cos(phase) * level) & 0xffff, 2), ...le(Math.round(Math.sin(phase) * level) & 0xffff, 2));
    }
  }
}

/** MQTT 3.1.1, exactly-once delivery: publish, received, release, complete */
function greenWave(w: Writer) {
  const topic = 'utmc/e119/signal/override';
  for (let id = 1; !w.full; id++) {
    const first = id === 1;
    const body = first
      ? '{"jct":"1-14","nb":"GREEN","cross":"RED_HOLD"}'
      : `{"jct":"${((id - 2) % 14) + 1}","state":"GREEN","hold_s":${24 + ((id * 7) % 20)}}`;
    const rest = 2 + topic.length + 2 + body.length;
    w.put('PUBLISH', 'QoS 2', MAGIC, [0x34])
      .put('remaining length', `${rest}`, LENGTH, [rest])
      .put('topic', topic, ADDRESS, [...be(topic.length, 2), ...ascii(topic)])
      .put('packet id', `${id}`, KEY, be(id, 2))
      .put('payload', body, TEXT, ascii(body))
      .put('PUBREC', `mid ${id}`, MAGIC, [0x50, 2, ...be(id, 2)])
      .put('PUBREL', `mid ${id}`, MAGIC, [0x62, 2, ...be(id, 2)])
      .put('PUBCOMP', `mid ${id}`, MAGIC, [0x70, 2, ...be(id, 2)]);
  }
}

const FORMATS: Array<{ match: RegExp; format: string; seed: number; write: (w: Writer) => void }> = [
  { match: /KRB5/, format: 'KRB5 CCACHE', seed: 1187, write: credentialCache },
  { match: /PCAP/, format: 'PCAP / RTP', seed: 408, write: voiceCapture },
  { match: /DSP/, format: 'ELF64 / IQ LUT', seed: 9450, write: waveformTable },
  { match: /MQTT/, format: 'MQTT 3.1.1', seed: 8883, write: greenWave },
  { match: /./, format: 'TLS 1.3', seed: 8446, write: sessionTickets },
];

export function byteColor(byte: number): [number, number, number] {
  if (byte === 0) return [12, 24, 36];
  if (byte === 255) return [220, 244, 255];
  if (byte >= 32 && byte < 127) return [0, 176, 204];
  if (byte < 32) return [30, 96, 82];
  return [70, 74, 128];
}

function paintMap(bytes: Uint8Array): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = MAP_COLS;
  canvas.height = bytes.length / MAP_COLS;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(canvas.width, canvas.height);
  bytes.forEach((b, i) => image.data.set([...byteColor(b), 255], i * 4));
  ctx.putImageData(image, 0, 0);
  return canvas;
}

const cache = new Map<string, Payload>();

export function getPayload(name: string): Payload {
  const { format, seed, write } = FORMATS.find(({ match }) => match.test(name))!;
  let payload = cache.get(format);
  if (!payload) {
    const w = new Writer(seed);
    write(w);
    const bytes = Uint8Array.from(w.data.slice(0, PAYLOAD_SIZE));
    const fieldAt = new Int16Array(PAYLOAD_SIZE).fill(-1);
    w.fields.forEach((f, i) => fieldAt.fill(i, f.from, f.to));
    payload = { bytes, fieldAt, fields: w.fields, format, map: paintMap(bytes) };
    cache.set(format, payload);
  }
  return payload;
}

export interface Gadget {
  /** The eight bytes on the stack, little endian */
  bytes: number[];
  note: string;
}

/** What gets written over the stream while the chain runs: return addresses, one per eight bytes */
export function chainFor(entry: string): Gadget[] {
  const base = parseInt(entry, 16);
  const at = (offset: number, note: string): Gadget => ({ bytes: le(base + offset, 8), note });
  const value = (v: number, note: string): Gadget => ({ bytes: le(v, 8), note });
  const sled: Gadget = { bytes: Array(8).fill(0x90), note: 'nop sled' };
  return [
    sled, sled, sled, sled,
    at(0, `pop rdi ; ret  @${hex(base, 12)}`), value(0, 'arg0 = NULL'),
    at(0x3f40, 'prepare_kernel_cred'), at(0x1c, 'mov rdi, rax ; ret'),
    at(0x4a80, 'commit_creds'), at(0x9d2, 'swapgs ; iretq'),
    value(0x401180, 'user rip'), value(0x33, 'user cs'),
    value(0x246, 'rflags'), value(0x7ffd8c1fe0a0, 'user rsp'),
  ];
}
