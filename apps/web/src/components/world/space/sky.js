/*
 * Сансрын арын дэвсгэр:
 *   makeNebula  - сүүн зам + мананцар (нэг удаа өндөр нягтралтай зураг болгон зурж, бөмбөрцөгт өнхрүүлнэ)
 *   makeStars   - олон арван мянган нарийн, хурц од (өөрийн PSF-тэй, анивчина)
 *   makeMeteors - дэлгэцийг хөндлөн гатлах одон харвалт
 *
 * Дэвсгэр, од хоёр хоёулаа ижил "галактикийн хавтгай"-ийн чиглэлийг (shaders.js -> NG) ашигладаг тул
 * одод сүүн замын эргэн тойронд яг зөв нягтардаг.
 * Камер зөвхөн тэгш өдрийн (экваторын) туузыг (|өргөрөг| < ~24°) хардаг тул дэвсгэр, одыг
 * зөвхөн ±34°-ийн туузаар хийж, нягтрал, санах ойг хэмнэнэ.
 */

import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  ClampToEdgeWrapping,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Points,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  WebGLRenderTarget,
} from 'three';
import {
  DOME_FRAG,
  DOME_VERT,
  FIELD_FRAG,
  FIELD_VERT,
  METEOR_FRAG,
  METEOR_VERT,
  SKYGEN_FRAG,
  SKYGEN_VERT,
} from './shaders.js';

/** Дэвсгэр, одыг хийх өргөрөгийн хязгаар (радиан). */
const SKY_LAT = (34 * Math.PI) / 180;

/** Сүүн зам, мананцарыг GPU дээр нэг удаа зурж, дэвсгэр бөмбөрцгийн зураг болгоно. */
export function makeNebula(renderer, { lite = false } = {}) {
  const w = lite ? 2048 : 4096;
  const h = Math.round((w * (2 * SKY_LAT)) / (2 * Math.PI));
  const rt = new WebGLRenderTarget(w, h, {
    depthBuffer: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: false,
  });
  rt.texture.wrapS = RepeatWrapping; // зөрлөгийн шугам (seam) харагдахгүй
  rt.texture.wrapT = ClampToEdgeWrapping;

  const scene = new Scene();
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new ShaderMaterial({
    vertexShader: SKYGEN_VERT,
    fragmentShader: SKYGEN_FRAG,
    uniforms: { uLatMax: { value: SKY_LAT } },
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), mat);
  scene.add(quad);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(scene, cam);
  renderer.setRenderTarget(prev);
  quad.geometry.dispose();
  mat.dispose();

  const dmat = new ShaderMaterial({
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    uniforms: { tMap: { value: rt.texture }, uOpacity: { value: 1 }, uTime: { value: 0 } },
    side: BackSide,
    depthWrite: false,
  });
  const dome = new Mesh(new SphereGeometry(150, 128, 40, 0, Math.PI * 2, Math.PI / 2 - SKY_LAT, 2 * SKY_LAT), dmat);
  dome.renderOrder = -20;
  dome.frustumCulled = false;
  dome.userData.rt = rt;
  return dome;
}

/** Нэг тогтмол "random" (давтахад ижил од гарна). */
function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));

/** Одны гадаргуугийн температураас (К) өнгө. Хэт өнгөтэй болохгүй байхаар цагаан руу хагас нь холино. */
function starColor(T, white = 0.5) {
  const t = T / 100;
  let r;
  let g;
  let b;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  }
  if (t >= 66) b = 255;
  else if (t <= 19) b = 0;
  else b = 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const c = [clamp01(r / 255), clamp01(g / 255), clamp01(b / 255)].map((v) => white + (1 - white) * v);
  const m = Math.max(...c);
  return c.map((v) => v / m);
}

// [температур (К), магадлал]: улаан одой, шар, шаргал, цагаан, цайвар хөх, хөх
const TEMPS = [
  [3300, 0.13],
  [4300, 0.18],
  [5700, 0.21],
  [6900, 0.2],
  [9500, 0.17],
  [15000, 0.11],
];

function pickTemp(r) {
  let u = r() * TEMPS.reduce((a, t) => a + t[1], 0);
  for (const [T, w] of TEMPS) {
    if ((u -= w) <= 0) return T * (0.9 + 0.2 * r());
  }
  return 6000;
}

/**
 * Одод. Тод одод цөөхөн, бүдэг одод маш олон (бодит тэнгэр шиг). Бүдэг одод сүүн замын орчимд
 * нягт байдаг. Өнгө нь гадаргуугийн температураас. Бүгд нь дэлгэцийн ~1-3 пикселийн хурц цэг
 * (sub-pixel PSF), хамгийн тод нь зөөлөн гэрлийн цөм ба цацрагтай. Цагийн явцад бага зэрэг анивчина.
 */
export function makeStars({ count, radius = 120, pixelRatio = 1 }) {
  const r = rng(20241);
  const pos = new Float32Array(count * 3);
  const mag = new Float32Array(count);
  const col = new Float32Array(count * 3);
  const vr = new Float32Array(count * 4);

  const ng = [0.26, 0.93, 0.26];
  const ngl = Math.hypot(...ng);
  const sinMax = Math.sin(SKY_LAT * 0.94);
  const K = 5.2; // том утга = бүдэг од илүү олон
  const norm = 1 - Math.exp(-K);

  for (let i = 0; i < count; i++) {
    const s = -Math.log(1 - r() * norm) / K; // 0..1, ихэнх нь бага
    // Бүдэг одод галактикийн хавтгай орчимд нягт, тод одод тэнгэрт жигд
    const conc = 2.4 * Math.pow(1 - s, 2.2);
    let x = 0;
    let y = 0;
    let z = 1;
    for (let tries = 0; tries < 24; tries++) {
      y = (r() * 2 - 1) * sinMax; // sin(өргөрөг) жигд => бөмбөрцөг дээр талбайгаар жигд
      const a = r() * Math.PI * 2;
      const q = Math.sqrt(1 - y * y);
      x = q * Math.cos(a);
      z = q * Math.sin(a);
      const g = (x * ng[0] + y * ng[1] + z * ng[2]) / ngl;
      const dens = (1 + conc * Math.exp(-((g / 0.2) ** 2)) + conc * 0.8 * Math.exp(-((g / 0.07) ** 2))) / (1 + conc * 1.8);
      if (r() < dens) break;
    }
    pos[i * 3] = x * radius;
    pos[i * 3 + 1] = y * radius;
    pos[i * 3 + 2] = z * radius;
    mag[i] = s;

    // Тод одод: улаан/шар аварга эсвэл цайвар хөх; бусад нь ердийн
    let T;
    if (s > 0.7) T = r() < 0.4 ? 3300 + r() * 1300 : 8000 + r() * 14000;
    else T = pickTemp(r);
    const c = starColor(T, s > 0.7 ? 0.42 : 0.52);
    col[i * 3] = c[0];
    col[i * 3 + 1] = c[1];
    col[i * 3 + 2] = c[2];

    vr[i * 4] = r(); // фаз
    vr[i * 4 + 1] = 0.05 + 0.5 * Math.pow(r(), 2.5); // анивчилтын далайц
    vr[i * 4 + 2] = 1.1 + 3.4 * r(); // анивчилтын хурд (рад/с)
    vr[i * 4 + 3] = s > 0.93 && r() < 0.6 ? 1 : 0; // цацраг (spike)
  }

  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aMag', new Float32BufferAttribute(mag, 1));
  g.setAttribute('aColor', new Float32BufferAttribute(col, 3));
  g.setAttribute('aVar', new Float32BufferAttribute(vr, 4));
  const mat = new ShaderMaterial({
    vertexShader: FIELD_VERT,
    fragmentShader: FIELD_FRAG,
    uniforms: {
      uPx: { value: pixelRatio },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uTwinkle: { value: 1 },
      uGain: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const pts = new Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = -10;
  return pts;
}

const hash = (x) => {
  const s = Math.sin(x * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * Одон харвалт. Хугацаанаас (t) цэвэр функцээр тодорхойлогддог тул төлөвгүй: хэзээ ч, хэдэн ч удаа
 * дуудаж болно. Өнцөг, байрлал, өнгө, хурд бүр өөр. Дэлгэцийн хавтгайд, Дэлхийн ард зурагдана.
 */
export function makeMeteors() {
  const group = new Group();
  const WIN = 6.2; // секунд: цонх бүрт ихэвчлэн нэг одон харвана, хааяа хоёр
  const geo = new PlaneGeometry(1, 1);
  const items = [0, 1].map(() => {
    const mat = new ShaderMaterial({
      vertexShader: METEOR_VERT,
      fragmentShader: METEOR_FRAG,
      uniforms: {
        uA: { value: [0, 0] },
        uB: { value: [0, 0] },
        uW: { value: 0.005 },
        uAspect: { value: 1 },
        uAlpha: { value: 0 },
        uColor: { value: [0.75, 0.85, 1.0] },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -8;
    mesh.visible = false;
    group.add(mesh);
    return { mesh, mat };
  });

  const TINTS = [
    [0.72, 0.86, 1.0],
    [0.95, 0.97, 1.0],
    [1.0, 0.86, 0.62],
    [0.7, 1.0, 0.86],
  ];

  /**
   * @param {number} t       секунд
   * @param {number} op      0..1 харагдах байдал (одны харагдах байдал)
   * @param {number} aspect  дэлгэцийн өргөн / өндөр
   * @param {number} motion  0 бол харуулахгүй (хөдөлгөөнийг багасгах тохиргоо)
   */
  function update(t, op, aspect, motion) {
    let any = false;
    const k = Math.floor(t / WIN);
    const local = t - k * WIN;
    items.forEach(({ mesh, mat }, j) => {
      mesh.visible = false;
      if (op < 0.02 || motion <= 0) return;
      const seed = k * 7.31 + j * 3.7;
      if (j === 0 ? hash(seed) > 0.88 : hash(seed + 0.5) > 0.2) return; // заримдаа алгасна / хааяа хоёрдахь нь нэмэгдэнэ
      const dur = 0.7 + hash(seed + 1.1) * 0.75;
      const start0 = k === 0 ? 3.0 : 0.4 + hash(seed - j * 3.7 + 1.3) * (WIN - dur - 0.9);
      const start = j === 0 ? start0 : Math.min(WIN - dur - 0.15, start0 + 0.3 + hash(seed + 2.0) * 0.5);
      const u = (local - start) / dur;
      if (u < 0 || u > 1) return;

      // Дэлхий голд (өргөн дэлгэц дээр баруун тийш) байдаг тул одон харвалт хажуугаас, ихэвчлэн
      // дээд хагаст, тод тэнгэр рүү гадагш чиглэнэ.
      let side = hash(seed + 2.1) < (aspect > 1.2 ? 0.78 : 0.5) ? -1 : 1;
      let x0 = side * (0.3 + 0.62 * hash(seed + 2.7)) * 0.95 * aspect;
      let y0 = 0.05 + hash(seed + 3.4) * 0.9;
      let dev = ((aspect < 1 ? 28 : 20) + hash(seed + 5.5) * 38) * (Math.PI / 180);
      if (k === 0 && j === 0) {
        // эхний одон харвалт: хуудас нээгдээд ~3 секундийн дараа зүүн дээд тэнгэрт гарна
        side = -1;
        x0 = (aspect < 1 ? 0.28 : -0.3) * aspect;
        y0 = aspect < 1 ? 0.9 : 0.62;
        dev = ((aspect < 1 ? 25 : 30) * Math.PI) / 180;
      }
      const dx = side * Math.cos(dev);
      const dy = -Math.sin(dev);
      const fit = 0.55 + 0.45 * Math.min(1, aspect); // нарийн дэлгэц дээр богино
      const trav = (0.55 + hash(seed + 6.6) * 0.75) * fit;
      const tail = (0.2 + hash(seed + 7.7) * 0.3) * fit * Math.min(1, u * 4) * (1 - (0.6 * Math.max(0, u - 0.7)) / 0.3);
      const e = 1 - (1 - u) * (1 - u) * 0.35; // эхэндээ арай хурдан
      const hx = x0 + dx * trav * e * u;
      const hy = y0 + dy * trav * e * u;
      const U = mat.uniforms;
      U.uA.value = [hx - dx * tail, hy - dy * tail];
      U.uB.value = [hx, hy];
      U.uW.value = 0.0055 + hash(seed + 8.8) * 0.003;
      U.uAspect.value = aspect;
      U.uAlpha.value = op * (0.72 + 0.28 * hash(seed + 9.9)) * Math.pow(Math.sin(Math.PI * u), 0.7);
      U.uColor.value = TINTS[Math.floor(hash(seed + 10.5) * TINTS.length) % TINTS.length];
      mesh.visible = true;
      any = true;
    });
    group.visible = any;
  }

  return { group, update };
}
