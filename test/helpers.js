import { deflateRawSync } from 'node:zlib';

/** Builds a ZIP in memory. CRCs are left at zero, which the reader does not check. */
export function makeZip(files, { store = false, zip64 = false } = {}) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), body = store ? raw : deflateRawSync(raw), n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(store ? 0 : 8, 8);
    local.writeUInt16LE(n.length, 26);
    const extra = zip64 ? Buffer.alloc(28) : Buffer.alloc(0);
    if (zip64) {
      extra.writeUInt16LE(1, 0); extra.writeUInt16LE(24, 2);
      extra.writeBigUInt64LE(BigInt(raw.length), 4);
      extra.writeBigUInt64LE(BigInt(body.length), 12);
      extra.writeBigUInt64LE(BigInt(offset), 20);
    }
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(store ? 0 : 8, 10);
    dir.writeUInt32LE(zip64 ? 0xffffffff : body.length, 20);
    dir.writeUInt32LE(zip64 ? 0xffffffff : raw.length, 24);
    dir.writeUInt16LE(n.length, 28);
    dir.writeUInt16LE(extra.length, 30);
    dir.writeUInt32LE(zip64 ? 0xffffffff : offset, 42);
    parts.push(local, n, body);
    central.push(dir, n, extra);
    offset += local.length + n.length + body.length;
  }
  const directory = Buffer.concat(central), tail = [];
  if (zip64) {
    const e = Buffer.alloc(56);
    e.writeUInt32LE(0x06064b50, 0);
    e.writeBigUInt64LE(BigInt(directory.length), 40);
    e.writeBigUInt64LE(BigInt(offset), 48);
    const l = Buffer.alloc(20);
    l.writeUInt32LE(0x07064b50, 0);
    l.writeBigUInt64LE(BigInt(offset + directory.length), 8);
    tail.push(e, l);
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt32LE(zip64 ? 0xffffffff : directory.length, 12);
  end.writeUInt32LE(zip64 ? 0xffffffff : offset, 16);
  return new Blob([...parts, directory, ...tail, end]);
}

export const blob = (text) => new Blob([text]);
