// A small ZIP reader. It reads the central directory first and then only the
// entries that are asked for, so a multi-gigabyte Garmin export never has to fit
// in memory. Supports ZIP64, stored and deflated entries.

const EOCD = 0x06054b50, EOCD64 = 0x06064b50, LOCATOR64 = 0x07064b50;
const CENTRAL = 0x02014b50, LOCAL = 0x04034b50;

const view = async (blob, start, end) => new DataView(await blob.slice(start, end).arrayBuffer());
const u64 = (v, at) => Number(v.getBigUint64(at, true));

/** Reads a stream as text, giving up past `limit` bytes. A tiny file can unpack to gigabytes. */
export async function textUpTo(stream, limit, name) {
  const reader = stream.getReader(), decoder = new TextDecoder();
  let bytes = 0, text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > limit) {
      await reader.cancel().catch(() => {});
      throw new Error(`${name} is too large to be a Garmin report.`);
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** @returns {Promise<{name: string, size: number, text: (limit?: number) => Promise<string>}[]>} */
export async function readZip(blob) {
  const tailStart = Math.max(0, blob.size - 65557);
  const tail = await view(blob, tailStart, blob.size);
  let at = tail.byteLength - 22;
  while (at >= 0 && tail.getUint32(at, true) !== EOCD) at--;
  if (at < 0) throw new Error('This ZIP is damaged or did not finish downloading.');

  let size = tail.getUint32(at + 12, true);
  let offset = tail.getUint32(at + 16, true);
  if (at >= 20 && tail.getUint32(at - 20, true) === LOCATOR64) {
    const start = u64(tail, at - 20 + 8);
    const v = await view(blob, start, start + 56);
    if (v.getUint32(0, true) !== EOCD64) throw new Error('This ZIP is damaged or did not finish downloading.');
    size = u64(v, 40);
    offset = u64(v, 48);
  }

  const dir = await view(blob, offset, offset + size);
  const utf8 = new TextDecoder();
  const entries = [];
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === CENTRAL;) {
    const method = dir.getUint16(p + 10, true);
    let packed = dir.getUint32(p + 20, true);
    let full = dir.getUint32(p + 24, true);
    const nameLen = dir.getUint16(p + 28, true);
    const extraLen = dir.getUint16(p + 30, true);
    const commentLen = dir.getUint16(p + 32, true);
    let local = dir.getUint32(p + 42, true);
    const name = utf8.decode(new Uint8Array(dir.buffer, p + 46, nameLen));

    // ZIP64 sizes live in extra field 1, and only for the values that overflowed.
    const extraEnd = p + 46 + nameLen + extraLen;
    for (let e = p + 46 + nameLen; e + 4 <= extraEnd;) {
      const id = dir.getUint16(e, true), len = dir.getUint16(e + 2, true);
      if (id === 1) {
        let q = e + 4;
        if (full === 0xffffffff) { full = u64(dir, q); q += 8; }
        if (packed === 0xffffffff) { packed = u64(dir, q); q += 8; }
        if (local === 0xffffffff) local = u64(dir, q);
      }
      e += 4 + len;
    }

    if (!name.endsWith('/')) {
      entries.push({ name, size: full, text: (limit = Infinity) => entryText(blob, { name, method, packed, local }, limit) });
    }
    p = extraEnd + commentLen;
  }
  return entries;
}

async function entryText(blob, { name, method, packed, local }, limit) {
  const head = await view(blob, local, local + 30);
  if (head.getUint32(0, true) !== LOCAL) throw new Error(`Could not read ${name} in the ZIP.`);
  const start = local + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const body = blob.slice(start, start + packed);
  if (method === 0) return textUpTo(body.stream(), limit, name);
  if (method !== 8) throw new Error(`Could not read ${name}: unsupported compression.`);
  return textUpTo(body.stream().pipeThrough(new DecompressionStream('deflate-raw')), limit, name);
}
