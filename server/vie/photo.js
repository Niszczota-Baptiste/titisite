import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { UPLOADS_DIR } from '../uploads.js';
import { VieError, uuid } from './util.js';

// Photo du CV : stockage privé, servie au seul propriétaire, jamais envoyée à
// la veille. Recadrée une fois pour toutes en portrait 3:4 (600 × 800, JPEG,
// métadonnées retirées) : les deux gabarits la posent telle quelle, sans
// recalcul, et le PDF reste léger.

export const PHOTO_DIR = path.join(UPLOADS_DIR, 'vie', 'photos');
fs.mkdirSync(PHOTO_DIR, { recursive: true }); // eslint-disable-line security/detect-non-literal-fs-filename -- chemin fixe sous UPLOADS_DIR

export const PHOTO_MAX = 8 * 1024 * 1024;
export const PHOTO_W = 600;
export const PHOTO_H = 800;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isPhotoId = (id) => typeof id === 'string' && ID.test(id);

// Reconnaît l'image à ses OCTETS (JPEG, PNG, WebP), jamais au nom ni au type
// annoncé par le navigateur.
function sniffImage(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

export async function storePhoto(buffer) {
  if (!buffer?.length) throw new VieError('file_required');
  if (buffer.length > PHOTO_MAX) throw new VieError('file_too_large', 413);
  if (!sniffImage(buffer)) throw new VieError('unsupported_file', 415);
  let out;
  try {
    out = await sharp(buffer, { limitInputPixels: 50_000_000 })
      .rotate()
      .resize(PHOTO_W, PHOTO_H, { fit: 'cover', position: sharp.strategy.attention })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new VieError('unsupported_file', 415);
  }
  const id = uuid();
  fs.writeFileSync(path.join(PHOTO_DIR, `${id}.jpg`), out, { flag: 'wx', mode: 0o600 }); // eslint-disable-line security/detect-non-literal-fs-filename -- nom généré
  return { photo_id: id, width: PHOTO_W, height: PHOTO_H, size: out.length };
}

export function readPhoto(id) {
  if (!isPhotoId(id)) return null;
  try { return fs.readFileSync(path.join(PHOTO_DIR, `${id}.jpg`)); } catch { return null; } // eslint-disable-line security/detect-non-literal-fs-filename -- id validé (UUID)
}

export function photoExists(id) {
  return isPhotoId(id) && fs.existsSync(path.join(PHOTO_DIR, `${id}.jpg`)); // eslint-disable-line security/detect-non-literal-fs-filename -- id validé (UUID)
}
