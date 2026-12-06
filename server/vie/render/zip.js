import zlib from 'node:zlib';

// ZIP minimal (écriture + lecture bornée) — pour les .docx produits, les
// archives de téléchargement et la vérification des .docx / .pages reçus.
// Aucune dépendance : node:zlib fournit deflate et CRC-32.

function dosTime(date) {
  const d = date instanceof Date ? date : new Date();
  const time = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2);
  const day = ((d.getUTCFullYear() - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate();
  return { time, day };
}

// entries : [{ name, data: Buffer|string, store?: boolean }]
export function zipBuffers(entries, { date = new Date() } = {}) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  const { time, day } = dosTime(date);
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const raw = Buffer.isBuffer(e.data) ? e.data : Buffer.from(String(e.data), 'utf8');
    const crc = zlib.crc32(raw);
    const deflated = e.store ? raw : zlib.deflateRawSync(raw, { level: 9 });
    const method = e.store ? 0 : 8;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // noms en UTF-8
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc >>> 0, 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, deflated);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc >>> 0, 16);
    central.writeUInt32LE(deflated.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + deflated.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

export class ZipError extends Error {}

// Lecture du répertoire central avec plafonds : nombre d'entrées, taille
// décompressée totale annoncée, taux de compression (bombe), noms suspects.
export function readZip(buf, { maxEntries = 3000, maxTotal = 300 * 1024 * 1024, maxRatio = 200 } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) throw new ZipError('not_zip');
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ZipError('zip_no_directory');
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (count > maxEntries) throw new ZipError('zip_too_many_entries');
  if (cdOffset + cdSize > buf.length) throw new ZipError('zip_corrupt');
  const entries = new Map();
  let p = cdOffset;
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new ZipError('zip_corrupt');
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28);
    const xlen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const lho = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8');
    if (name.includes('..') || name.startsWith('/') || name.includes('\\')) throw new ZipError('zip_bad_name');
    total += usize;
    if (total > maxTotal) throw new ZipError('zip_too_large');
    if (csize > 0 && usize / csize > maxRatio && usize > 1024 * 1024) throw new ZipError('zip_ratio');
    entries.set(name, { method, csize, usize, lho });
    p += 46 + nlen + xlen + clen;
  }
  return {
    names: [...entries.keys()],
    has: (n) => entries.has(n),
    read(n, maxBytes = 20 * 1024 * 1024) {
      const e = entries.get(n);
      if (!e) return null;
      if (e.usize > maxBytes) throw new ZipError('zip_entry_too_large');
      const nl = buf.readUInt16LE(e.lho + 26);
      const xl = buf.readUInt16LE(e.lho + 28);
      const start = e.lho + 30 + nl + xl;
      const data = buf.subarray(start, start + e.csize);
      if (e.method === 0) return Buffer.from(data);
      if (e.method === 8) return zlib.inflateRawSync(data, { maxOutputLength: maxBytes });
      throw new ZipError('zip_method');
    },
  };
}
