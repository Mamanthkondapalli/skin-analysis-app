import * as jpeg from 'jpeg-js';
import { RawImage } from '@skin/vision';

/** Decode native raw base64 or an Expo web JPEG data URL into bounded RGBA. */
export function decodeJpegBase64(base64: string, maxSide = 512): RawImage {
  const bytes = base64ToBytes(base64);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('Expected JPEG data');
  const decoded = jpeg.decode(bytes, { useTArray: true, maxMemoryUsageInMB: 256 });
  const img: RawImage = {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8ClampedArray(decoded.data.buffer, decoded.data.byteOffset, decoded.data.length),
  };
  const scale = maxSide / Math.max(img.width, img.height);
  return scale >= 1 ? img : downscale(img, scale);
}

/** Box-filter downscale — cheap and good enough ahead of measurement. */
export function downscale(img: RawImage, scale: number): RawImage {
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const out = new Uint8ClampedArray(w * h * 4);
  const inv = 1 / scale;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * inv);
      const y0 = Math.floor(y * inv);
      const x1 = Math.min(img.width, Math.ceil((x + 1) * inv));
      const y1 = Math.min(img.height, Math.ceil((y + 1) * inv));
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * img.width + sx) * 4;
          r += img.data[i];
          g += img.data[i + 1];
          b += img.data[i + 2];
          n++;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

function base64ToBytes(b64: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  // Expo web returns the full data URL, unlike the raw native payload.
  // Remove only the known JPEG header and base64 whitespace; never strip
  // arbitrary punctuation or silently decode a different media type.
  const payload = b64.trim().replace(/^data:image\/jpeg;base64,/i, '');
  const encoded = payload.replace(/[ \t\r\n]/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) ||
      encoded.includes('=') && encoded.length % 4 !== 0) {
    throw new Error('Invalid JPEG base64');
  }
  const clean = encoded.replace(/=+$/, '');
  if (clean.length % 4 === 1) throw new Error('Invalid JPEG base64 length');
  const len = Math.floor((clean.length * 3) / 4);
  const out = new Uint8Array(len);
  let o = 0;
  for (let i = 0; i + 3 < clean.length || (i < clean.length && o < len); i += 4) {
    const a = alphabet.indexOf(clean[i]);
    const b = alphabet.indexOf(clean[i + 1] ?? 'A');
    const c = alphabet.indexOf(clean[i + 2] ?? 'A');
    const d = alphabet.indexOf(clean[i + 3] ?? 'A');
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (o < len) out[o++] = (triple >> 16) & 0xff;
    if (o < len) out[o++] = (triple >> 8) & 0xff;
    if (o < len) out[o++] = triple & 0xff;
  }
  return out;
}
