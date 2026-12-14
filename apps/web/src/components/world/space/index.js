/*
 * Бодит гурвалсан хэмжээст (3D) Дэлхий: NASA-гийн зургаар хийсэн эргэлддэг бөмбөрцөг,
 * үүл, агаар мандал, хотын гэрэл, Монголын хил, барааны нумууд, ард нь гариг, одон.
 *
 * Энэ файл дүр зургийг угсарч, кадр бүрт update() хийнэ. three.js-ийг сайтын үндсэн
 * багцад оруулахгүйн тулд hooks/useStoryEngine.js үүнийг ҮРГЭЛЖ динамикаар (import()) дууддаг.
 *
 * Камерыг lib/timeline.js-ийн frameState().space удирдана: уртраг, өргөрөг, өндөр (alt),
 * нарны чиглэл, юуг хэр тод харуулах гэх мэт.
 */

import {
  AdditiveBlending,
  BackSide,
  Color,
  DoubleSide,
  Group,
  LinearSRGBColorSpace,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { mongolia } from '../geo/mongolia.js';
import { FOV, TAN_HALF, altForRf, heroRf } from '../lib/orbit.js';
import { makeBodies } from './bodies.js';
import { D2R, lonLatToVec3, ribbonGeometry } from './geo.js';
import {
  ATMO_FRAG,
  ATMO_VERT,
  BORDER_FRAG,
  CLOUD_FRAG,
  CLOUD_VERT,
  DIVE_FRAG,
  DIVE_VERT,
  EARTH_FRAG,
  EARTH_VERT,
  RIBBON_VERT,
} from './shaders.js';
import { makeMeteors, makeNebula, makeStars } from './sky.js';
import { loadTextures, pickTier } from './textures.js';

/** Ulaanbaatar [lon, lat] — where the camera ends up and where the pin sits. */
export const UB = [106.92, 47.92];

const TAN = TAN_HALF;
const RA = 1.075; // агаар мандлын бүрхүүлийн радиус
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * @param {object} o
 * @param {HTMLElement} o.host    canvas-ыг дотор нь үүсгэх хайрцаг
 * @param {HTMLElement} o.labels  Улаанбаатар зэрэг нэрийг байрлуулах хайрцаг
 * @param {boolean} o.reduce      хөдөлгөөнийг багасгах тохиргоо
 * @param {(p:number)=>void} [o.onProgress]
 */
export async function createSpace({ host, labels, reduce, onProgress }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'space';
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);

  let renderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: (window.devicePixelRatio || 1) < 2,
      alpha: false,
      powerPreference: 'high-performance',
    });
  } catch (e) {
    canvas.remove();
    throw e;
  }
  if (!renderer.capabilities.isWebGL2) {
    renderer.dispose();
    canvas.remove();
    throw new Error('WebGL2 дэмжигдэхгүй байна');
  }
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.setClearColor(0x02040a, 1);

  const tier = pickTier(renderer.capabilities.maxTextureSize);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = await loadTextures({ tier, anisotropy: aniso, onProgress });
  Object.values(tex).forEach((t) => renderer.initTexture(t));

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.01, 400);
  camera.position.set(0, 0, 4);

  /* ---- нийтлэг хувьсагчууд ---- */
  const sun = { value: new Vector3(0.8, 0.1, -0.6).normalize() };
  const exposure = { value: 1.25 };
  const time = { value: 0 };
  let W = 1;
  let H = 1;
  let dpr = 1;

  /* ---- арын дэвсгэр ---- */
  const lite = tier !== '4k'; // утас, сул төхөөрөмж: цөөн од, жижиг дэвсгэр зураг
  const dome = makeNebula(renderer, { lite });
  scene.add(dome);
  const stars = makeStars({ count: lite ? 30000 : 64000, pixelRatio: 1 });
  scene.add(stars);
  const meteors = makeMeteors();
  scene.add(meteors.group);

  /* ---- Дэлхий ---- */
  const tilt = new Group(); // Дэлхийн тэнхлэгийг дэлгэц дээр бага зэрэг хазайлгана (roll)
  scene.add(tilt);
  const earth = new Group();
  tilt.add(earth);

  const earthMat = new ShaderMaterial({
    vertexShader: EARTH_VERT,
    fragmentShader: EARTH_FRAG,
    uniforms: {
      tDay: { value: tex.day },
      tLights: { value: tex.lights },
      tGlow: { value: tex.glow },
      tClouds: { value: tex.clouds },
      tWater: { value: tex.water },
      tHeight: { value: tex.height },
      tMask: { value: tex.mask },
      uSun: sun,
      uHazeCol: { value: new Color(1.0, 0.64, 0.5) },
      uHeightTexel: { value: new Vector2(1 / 2048, 1 / 1024) },
      uDayTexSize: { value: new Vector2(tex.day.image.width, tex.day.image.height) },
      uMn: { value: 0 },
      uDetail: { value: 0 },
      uHaze: { value: 0 },
      uLights: { value: 1 },
      uLive: { value: reduce ? 0 : 1 },
      uExposure: exposure,
      uBump: { value: 0.024 },
      uCloudShadow: { value: 0.3 },
      uCloudShift: { value: 0 },
      uTime: time,
    },
  });
  const seg = tier === '4k' ? [192, 96] : [128, 64];
  const earthMesh = new Mesh(new SphereGeometry(1, seg[0], seg[1]), earthMat);
  earth.add(earthMesh);

  const cloudMat = new ShaderMaterial({
    vertexShader: CLOUD_VERT,
    fragmentShader: CLOUD_FRAG,
    uniforms: {
      tClouds: { value: tex.clouds },
      uSun: sun,
      uShift: { value: 0 },
      uCloud: { value: 1 },
      uDetail: { value: 0 },
      uCloudTexSize: { value: new Vector2(tex.clouds.image.width, tex.clouds.image.height) },
      uOpacity: { value: 0.95 },
      uTime: time,
      uExposure: exposure,
    },
    transparent: true,
    depthWrite: false,
  });
  const cloudMesh = new Mesh(new SphereGeometry(1.004, seg[0], seg[1]), cloudMat);
  cloudMesh.renderOrder = 2;
  earth.add(cloudMesh);

  /* ---- агаар мандал ---- */
  const atmoMat = new ShaderMaterial({
    vertexShader: ATMO_VERT,
    fragmentShader: ATMO_FRAG,
    uniforms: { uSun: sun, uRA: { value: RA }, uOpacity: { value: 1 }, uStrength: { value: 1 } },
    side: BackSide,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const atmo = new Mesh(new SphereGeometry(RA, 96, 64), atmoMat);
  atmo.renderOrder = 1;
  scene.add(atmo);

  /* ---- бусад гариг, одон ---- */
  const bodies = makeBodies({ sun, exposure: exposure.value, pixelRatio: 1, moonTex: tex.moon });
  scene.add(bodies.group);

  /* ---- Монголын хил ---- */
  const borderMat = new ShaderMaterial({
    vertexShader: RIBBON_VERT,
    fragmentShader: BORDER_FRAG,
    uniforms: {
      uWidth: { value: 0.004 },
      uLift: { value: 0.0016 },
      uOpacity: { value: 0 },
      uColor: { value: new Color(0.95, 0.8, 0.5) },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
  const borderGroup = new Group();
  for (const ring of mongolia) {
    const pts = [];
    for (let i = 0; i < ring.length; i += 2) pts.push(lonLatToVec3(ring[i], ring[i + 1]));
    const m = new Mesh(ribbonGeometry(pts), borderMat);
    m.renderOrder = 3;
    m.frustumCulled = false;
    borderGroup.add(m);
  }
  earth.add(borderGroup);

  /* ---- ойртоход бүрхэх үүлэн хөшиг ---- */
  const diveMat = new ShaderMaterial({
    vertexShader: DIVE_VERT,
    fragmentShader: DIVE_FRAG,
    uniforms: {
      uDive: { value: 0 },
      uTime: time,
      uAspect: { value: 1 },
      uHazeCol: { value: new Color(1.0, 0.64, 0.5) },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const dive = new Mesh(new PlaneGeometry(2, 2), diveMat);
  dive.frustumCulled = false;
  dive.renderOrder = 100;
  scene.add(dive);

  /* ---- нэрс (HTML): Улаанбаатар, хилийн боомтууд ---- */
  const tags = [];
  function addTag(cls, html, lon, lat) {
    const el = document.createElement('div');
    el.className = cls;
    el.innerHTML = html;
    labels.appendChild(el);
    tags.push({ el, p: lonLatToVec3(lon, lat), kind: cls });
  }
  // Pin only, no caption: the band carries no text of its own.
  addTag('geo-pin', '<i class="ring"></i><i class="dot"></i>', UB[0], UB[1]);

  /* ---- хэмжээ ---- */
  function setSize(w, h, ratio) {
    W = Math.max(1, w);
    H = Math.max(1, h);
    dpr = ratio;
    renderer.setPixelRatio(ratio);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    diveMat.uniforms.uAspect.value = W / H;
    stars.material.uniforms.uPx.value = ratio;
    bodies.layout(W / H, 1 + altForRf(heroRf(W / H)));
  }

  const v = new Vector3();
  const n = new Vector3();
  const reduceK = reduce ? 0 : 1;

  /** Кадр бүрт дуудна. s = frameState().space, t = секундээр хугацаа. */
  function update(s, t) {
    if (!s.render) {
      canvas.style.visibility = 'hidden';
      return false;
    }
    canvas.style.visibility = 'visible';
    time.value = t;

    // нарны чиглэл
    sun.value.set(s.sun[0], s.sun[1], s.sun[2]).normalize();

    // камер: Дэлхий дээр харах цэгийг (уртраг/өргөрөг) +Z тал руу эргүүлнэ
    const dist = 1 + s.alt;
    camera.position.set(0, 0, dist);
    camera.lookAt(0, 0, 0);
    camera.setViewOffset(W, H, -s.ox, -s.oy, W, H);
    tilt.rotation.z = s.roll * D2R;
    earth.rotation.set(s.lat * D2R, -Math.PI / 2 - s.lon * D2R, 0);
    camera.updateMatrixWorld(true);
    tilt.updateMatrixWorld(true);

    // Дэлхийн гадаргуу
    const u = earthMat.uniforms;
    u.uMn.value = s.mn;
    u.uDetail.value = s.detail;
    u.uHaze.value = s.haze;
    u.uLights.value = s.lights;
    u.uCloudShift.value = t * 0.0006 * reduceK;
    cloudMat.uniforms.uShift.value = t * 0.0009 * reduceK;
    cloudMat.uniforms.uDetail.value = s.detail;
    cloudMat.uniforms.uOpacity.value = 0.95 * s.cloud;
    cloudMesh.visible = s.cloud > 0.01;
    exposure.value = s.exposure;
    atmoMat.uniforms.uOpacity.value = s.atmo;
    atmo.visible = s.atmo > 0.01;

    // шугамуудын зузаан: дэлгэц дээр ижил байхын тулд камерын зайгаас хамаарна
    const wpp = (s.alt * 2 * TAN) / H;
    borderMat.uniforms.uWidth.value = wpp * 5.5;
    borderMat.uniforms.uOpacity.value = s.mn;
    borderGroup.visible = s.mn > 0.01;

    // од, нар, гариг
    stars.material.uniforms.uTime.value = t;
    stars.material.uniforms.uTwinkle.value = reduceK;
    stars.material.uniforms.uOpacity.value = s.starsOpacity;
    stars.visible = s.starsOpacity > 0.01;
    stars.rotation.y = s.skyTurn;
    dome.rotation.y = s.skyTurn;
    dome.material.uniforms.uOpacity.value = s.starsOpacity;
    dome.visible = s.starsOpacity > 0.01;
    meteors.update(t, s.starsOpacity, W / H, s.motion);
    bodies.update(t, camera, s, dpr);

    // ойртоход үүлэн хөшиг
    diveMat.uniforms.uDive.value = s.dive;
    dive.visible = s.dive > 0.005;

    // нэрсийн байрлал
    for (const tg of tags) {
      const op = s.pin;
      v.copy(tg.p).applyMatrix4(earth.matrixWorld);
      n.copy(v).normalize();
      const face = n.dot(v.clone().sub(camera.position).normalize().negate());
      v.project(camera);
      const vis = op * smoothstep(0.1, 0.35, face);
      if (vis < 0.01 || v.z > 1) {
        tg.el.style.opacity = '0';
        continue;
      }
      tg.el.style.opacity = vis.toFixed(3);
      tg.el.style.transform = `translate3d(${((v.x * 0.5 + 0.5) * W).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * H).toFixed(1)}px, 0)`;
      tg.el.style.setProperty('--k', (1 + s.pinGrow * 2).toFixed(2));
    }

    renderer.render(scene, camera);
    return true;
  }

  function dispose() {
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose?.();
    });
    Object.values(tex).forEach((t) => t.dispose());
    if (dome.userData.rt) dome.userData.rt.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    tags.forEach((t) => t.el.remove());
    canvas.remove();
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    canvas.dispatchEvent(new CustomEvent('space-lost'));
  });

  return { canvas, setSize, update, dispose, tier, renderer, scene, camera };
}
