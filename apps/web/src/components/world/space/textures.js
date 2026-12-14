/*
 * Дэлхийн зургуудыг ачаална. Бүх зураг NASA-гийн нийтийн (public domain) мэдээлэлд суурилсан:
 *   day     - Blue Marble (өдрийн дэлхий)
 *   lights  - Black Marble (шөнийн хотын гэрэл), glow нь түүний бүдэг хувилбар
 *   clouds  - үүлний давхарга
 *   water   - далай/газрын маск, height - өндөр (уулын сүүдэрт)
 *   moon    - Сарын гадаргуу
 * Утас, сул төхөөрөмж дээр 2K, бусад дээр 4K зураг ачаална.
 */

import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, TextureLoader } from 'three';
import { mongolia } from '../geo/mongolia.js';

// Served from apps/web/public/world/tex: webpack cannot resolve a templated `new URL(..., import.meta.url)`.
const U = (name) => `/world/tex/${name}`;

const FILES = {
  '4k': {
    day: U('day-4k.webp'),
    lights: U('lights-4k.webp'),
    clouds: U('clouds-4k.webp'),
  },
  '2k': {
    day: U('day-2k.webp'),
    lights: U('lights-2k.webp'),
    clouds: U('clouds-2k.webp'),
  },
  common: {
    glow: U('glow.webp'),
    water: U('water.webp'),
    height: U('height.webp'),
    moon: U('moon.webp'),
  },
};

/** Төхөөрөмжид тохирох нягтралыг сонгоно. */
export function pickTier(maxTextureSize) {
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const saver = navigator.connection && navigator.connection.saveData;
  return maxTextureSize >= 4096 && !small && !coarse && !saver ? '4k' : '2k';
}

function setup(tex, { repeatX = false, anisotropy = 4 } = {}) {
  tex.wrapS = repeatX ? RepeatWrapping : ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  return tex;
}

/** Монгол Улсын хил дотор цагаан, гадна хар зураг (equirect). Хилийн ирмэгийг зөөлөн болгоно. */
function buildMask() {
  const W = 2048;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, W, H);

  const path = new Path2D();
  for (const ring of mongolia) {
    for (let i = 0; i < ring.length; i += 2) {
      const px = ((ring[i] + 180) / 360) * W;
      const py = ((90 - ring[i + 1]) / 180) * H;
      if (i === 0) path.moveTo(px - 4000, py);
      else path.lineTo(px - 4000, py);
    }
    path.closePath();
  }
  // shadowBlur-ээр зөөлөн ирмэг гаргана (бүх хөтөч дээр ажиллана)
  x.shadowColor = '#fff';
  x.shadowBlur = 9;
  x.shadowOffsetX = 4000;
  x.fillStyle = '#fff';
  x.fill(path);
  x.shadowBlur = 0;
  x.shadowOffsetX = 0;
  return c;
}

/**
 * Бүх зургийг зэрэг ачаалж, { day, lights, glow, clouds, water, height, moon, mask } буцаана.
 * onProgress(0..1) нь ачааллын явц.
 */
export async function loadTextures({ tier, anisotropy, onProgress }) {
  const loader = new TextureLoader();
  const list = { ...FILES[tier], ...FILES.common };
  const names = Object.keys(list);
  let done = 0;
  const out = {};
  await Promise.all(
    names.map(
      (name) =>
        new Promise((resolve, reject) => {
          loader.load(
            list[name],
            (tex) => {
              out[name] = setup(tex, { repeatX: name === 'clouds', anisotropy });
              onProgress?.(++done / names.length);
              resolve();
            },
            undefined,
            () => reject(new Error('Зураг ачаалагдсангүй: ' + name)),
          );
        }),
    ),
  );
  const mask = new CanvasTexture(buildMask());
  setup(mask, { anisotropy: 2 });
  out.mask = mask;
  return out;
}
