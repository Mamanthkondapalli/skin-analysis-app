import { RawImage } from './types';

/**
 * Synthetic face-image generator. Renders a flat skin-tone canvas and injects
 * controllable amounts of each measurable feature. Used by unit tests (does
 * more injected feature produce a higher score?) and by the calibration
 * harness to sanity-check σ math — no real face images anywhere in the repo.
 */

export interface SyntheticOptions {
  width?: number;
  height?: number;
  /** Base skin colour, sRGB. */
  skin?: [number, number, number];
  /** 0–1: fraction of T-zone pixels turned into specular shine spots. */
  shine?: number;
  /** 0–1: intensity of added cheek redness (a* push). */
  redness?: number;
  /** Number of dark patches (hyperpigmentation). */
  darkPatches?: number;
  /** 0–1: amplitude of high-frequency texture (pores). */
  texture?: number;
  /** Number of horizontal lines drawn in the forehead band. */
  lines?: number;
  /** Number of small round red lesions. */
  lesions?: number;
  /** 0–1: dry-flake speckle density on cheeks. */
  flakes?: number;
  /** Global brightness multiplier (lighting variation for calibration tests). */
  exposure?: number;
  /** Deterministic seed. */
  seed?: number;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function syntheticFace(opts: SyntheticOptions = {}): RawImage {
  const {
    width = 256,
    height = 320,
    skin = [204, 160, 132],
    shine = 0,
    redness = 0,
    darkPatches = 0,
    texture = 0,
    lines = 0,
    lesions = 0,
    flakes = 0,
    exposure = 1,
    seed = 42,
  } = opts;
  const rand = mulberry32(seed);
  const data = new Uint8ClampedArray(width * height * 4);
  const set = (x: number, y: number, r: number, g: number, b: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    data[i] = Math.min(255, Math.max(0, r));
    data[i + 1] = Math.min(255, Math.max(0, g));
    data[i + 2] = Math.min(255, Math.max(0, b));
    data[i + 3] = 255;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const n = texture > 0 ? (rand() - 0.5) * texture * 60 : 0;
      set(x, y, skin[0] + n, skin[1] + n, skin[2] + n);
    }
  }

  // Sclera patches at template inner-eye positions so white balance works.
  const cx = width / 2;
  const faceW = width * 0.62;
  const top = height * 0.12;
  const faceH = height * 0.76;
  const eyeY = Math.round(top + faceH * 0.38);
  for (const ex of [cx - faceW * 0.14, cx + faceW * 0.14]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        set(Math.round(ex + dx), eyeY + dy, 235, 235, 235);
      }
    }
  }

  // T-zone shine: desaturated bright specks in forehead + nose column.
  if (shine > 0) {
    const count = Math.floor(shine * 400);
    for (let k = 0; k < count; k++) {
      const x = Math.round(cx + (rand() - 0.5) * faceW * 0.5);
      const y = Math.round(top + faceH * (0.05 + rand() * 0.55));
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, 246, 246, 246);
      }
    }
  }

  // Cheek redness: shift red channel up, green/blue down (raises a*).
  if (redness > 0) {
    for (const side of [-0.32, 0.32]) {
      const ccx = Math.round(cx + faceW * side);
      const ccy = Math.round(top + faceH * 0.58);
      const rad = Math.round(faceW * 0.14);
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (dx * dx + dy * dy > rad * rad) continue;
          const x = ccx + dx;
          const y = ccy + dy;
          const i = (y * width + x) * 4;
          if (i < 0 || i >= data.length) continue;
          set(x, y, data[i] + redness * 40, data[i + 1] - redness * 12, data[i + 2] - redness * 8);
        }
      }
    }
  }

  if (darkPatches > 0) {
    for (let k = 0; k < darkPatches; k++) {
      const x0 = Math.round(cx + (rand() - 0.5) * faceW * 0.7);
      const y0 = Math.round(top + faceH * (0.3 + rand() * 0.5));
      const rad = 8 + Math.round(rand() * 8);
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (dx * dx + dy * dy > rad * rad) continue;
          const i = ((y0 + dy) * width + (x0 + dx)) * 4;
          if (i < 0 || i >= data.length) continue;
          set(x0 + dx, y0 + dy, data[i] - 45, data[i + 1] - 45, data[i + 2] - 45);
        }
      }
    }
  }

  if (lines > 0) {
    const bandTop = Math.round(top + faceH * 0.02);
    for (let k = 0; k < lines; k++) {
      const y = bandTop + Math.round((k + 1) * (faceH * 0.2)) / (lines + 1);
      for (let x = Math.round(cx - faceW * 0.3); x <= cx + faceW * 0.3; x++) {
        const i = (Math.round(y) * width + x) * 4;
        if (i < 0 || i >= data.length) continue;
        set(x, Math.round(y), data[i] - 70, data[i + 1] - 70, data[i + 2] - 70);
      }
    }
  }

  if (lesions > 0) {
    for (let k = 0; k < lesions; k++) {
      const x0 = Math.round(cx + (rand() - 0.5) * faceW * 0.7);
      const y0 = Math.round(top + faceH * (0.25 + rand() * 0.6));
      const rad = 3 + Math.round(rand() * 2);
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (dx * dx + dy * dy > rad * rad) continue;
          set(x0 + dx, y0 + dy, 214, 95, 92);
        }
      }
    }
  }

  if (flakes > 0) {
    const count = Math.floor(flakes * 600);
    for (let k = 0; k < count; k++) {
      const side = rand() < 0.5 ? -0.32 : 0.32;
      const x = Math.round(cx + faceW * side + (rand() - 0.5) * faceW * 0.2);
      const y = Math.round(top + faceH * (0.5 + rand() * 0.2));
      set(x, y, 245, 240, 235);
      set(x + 1, y, 245, 240, 235);
    }
  }

  if (exposure !== 1) {
    for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.min(255, data[i] * exposure);
      data[i + 1] = Math.min(255, data[i + 1] * exposure);
      data[i + 2] = Math.min(255, data[i + 2] * exposure);
    }
  }

  return { width, height, data };
}
