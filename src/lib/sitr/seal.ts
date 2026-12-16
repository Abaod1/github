const encoder = new TextEncoder();
const decoder = new TextDecoder();

function concat(parts: Uint8Array[]): Uint8Array {
  const len = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(len);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function xor(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i += 1) out[i] = a[i]! ^ b[i]!;
  return out;
}

function u32be(n: number): Uint8Array {
  return new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
}

async function sha256(data: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return new Uint8Array(digest);
}

async function keystream(key: string, nonce: Uint8Array, length: number): Promise<Uint8Array> {
  const keyBytes = encoder.encode(key);
  const out = new Uint8Array(length);
  let offset = 0;
  let counter = 0;
  while (offset < length) {
    const block = await sha256(concat([keyBytes, nonce, u32be(counter)]));
    const take = Math.min(32, length - offset);
    out.set(block.subarray(0, take), offset);
    offset += take;
    counter += 1;
  }
  return out;
}

export function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  const size = 0x8000;
  for (let i = 0; i < bytes.length; i += size) {
    bin += String.fromCharCode(...bytes.subarray(i, i + size));
  }
  return btoa(bin);
}

export function b64ToBytes(value: string): Uint8Array {
  const bin = atob(value.replace(/\s/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/** Ciphertext is base64(nonce || xor(mac8 || utf8)). The raw script is never the HTTP body. */
export async function seal(plain: string, key: string): Promise<string> {
  const body = encoder.encode(plain);
  const mac = (await sha256(body)).subarray(0, 8);
  const packed = concat([mac, body]);
  const nonce = crypto.getRandomValues(new Uint8Array(16));
  const stream = await keystream(key, nonce, packed.length);
  return bytesToB64(concat([nonce, xor(packed, stream)]));
}

export async function openSeal(payload: string, key: string): Promise<string> {
  const raw = b64ToBytes(payload);
  if (raw.length < 17) throw new Error("رد ناقص");
  const nonce = raw.subarray(0, 16);
  const enc = raw.subarray(16);
  const plain = xor(enc, await keystream(key, nonce, enc.length));
  if (plain.length < 9) throw new Error("رد ناقص");
  const mac = plain.subarray(0, 8);
  const body = plain.subarray(8);
  const expect = (await sha256(body)).subarray(0, 8);
  for (let i = 0; i < 8; i += 1) {
    if (mac[i] !== expect[i]) throw new Error("الختم ما طابق");
  }
  return decoder.decode(body);
}

export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  let bin = "";
  for (const byte of bytes) bin += String.fromCharCode(byte);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function newId(): string {
  return crypto.randomUUID();
}
