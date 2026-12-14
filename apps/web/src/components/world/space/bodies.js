/*
 * Дэлхийн ард харагдах бусад гариг, одон: Нар, Сар (NASA-гийн бодит зураг), Ангараг, Бархасбадь,
 * Санчир (цагирагтай), сүүлт од, одон харвалт, дэлхийг тойрох хиймэл дагуулууд.
 * Гаригийн гадаргууг кодоор (шейдер) зурсан тул нэмэлт зураг татахгүй.
 *
 * Гэрэл: Сар Нарны чиглэлээр, камер талаас бага зэрэг нэмж гэрэлтэнэ (хавирган эсвэл хагас).
 * Алс холын гаригууд Дэлхийгээс үргэлж бараг бүтэн гэрэлтэй харагддаг тул
 * тэдгээрийг камер талаас, Нарны чиглэлд бага зэрэг хазайлгаж гэрэлтүүлнэ.
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  PlaneGeometry,
  Points,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { FOV } from '../lib/orbit.js';
import {
  MOON_FRAG,
  MOON_VERT,
  PLANET_FRAG,
  PLANET_VERT,
  RING_FRAG,
  RING_VERT,
  STAR_FRAG,
  STAR_VERT,
  STREAK_FRAG,
  STREAK_VERT,
  SUN_FRAG,
  SUN_VERT,
} from './shaders.js';

/**
 * Гаригийн байрлал нь дэлгэц дээрх байрлалаар өгөгдөнө (Дэлхийн төвөөс, дэлгэцийн өндрийн хагасын нэгжээр):
 *   u: баруун (+) / зүүн (-),  v: дээш (+) / доош (-),  D: камераас зай,  rho: дэлгэц дээрх радиус.
 * `land` нь өргөн, `port` нь нарийн босоо (утас) дэлгэц дээр. Эхний кадр (p = 0) дээрх байрлал бөгөөд
 * u > 3 гэвэл тухайн дэлгэц дээр гарахгүй. Камер ойртох тусам гаригууд аажмаар хөдөлж, бүдгэрнэ.
 */
const PLANETS = [
  {
    id: 'moon',
    kind: 0,
    spin: 0.01,
    land: { u: -1.28, v: 0.61, D: 12, rho: 0.077 },
    port: { u: -0.38, v: 0.41, D: 12, rho: 0.075 },
  },
  {
    id: 'mars',
    kind: 1,
    spin: 0.035,
    land: { u: 1.01, v: 0.1, D: 75, rho: 0.039 },
    port: { u: 9, v: 0, D: 75, rho: 0.039 },
  },
  {
    id: 'jupiter',
    kind: 2,
    spin: 0.06,
    land: { u: 0.88, v: -0.84, D: 120, rho: 0.087 },
    port: { u: 9, v: 0, D: 120, rho: 0.087 },
  },
  {
    id: 'saturn',
    kind: 3,
    spin: 0.04,
    ring: true,
    land: { u: -0.52, v: 0.77, D: 130, rho: 0.062 },
    port: { u: 0.25, v: 0.51, D: 130, rho: 0.05 },
  },
];

const TAN = Math.tan((FOV * Math.PI) / 360);

function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

export function makeBodies({ sun, exposure, pixelRatio, moonTex }) {
  const group = new Group();
  const mats = []; // opacity-г нэг дор тааруулахад

  /* ---- Нар ---- */
  const sunMat = new ShaderMaterial({
    vertexShader: SUN_VERT,
    fragmentShader: SUN_FRAG,
    uniforms: { uOpacity: { value: 1 }, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const sunMesh = new Mesh(new PlaneGeometry(1, 1), sunMat);
  sunMesh.scale.setScalar(96);
  sunMesh.renderOrder = 6;
  sunMesh.frustumCulled = false;
  group.add(sunMesh);

  /* ---- Гаригууд ---- */
  const planets = [];
  for (const d of PLANETS) {
    // Сар Нарны жинхэнэ чиглэлийг, бусад нь өөрийн гэрлийн чиглэлийг (update-д тооцно) ашиглана
    const light = { value: new Vector3(0, 0, 1) };
    const mat =
      d.kind === 0
        ? new ShaderMaterial({
            vertexShader: MOON_VERT,
            fragmentShader: MOON_FRAG,
            uniforms: {
              tMoon: { value: moonTex },
              uSun: light,
              uOpacity: { value: 1 },
              uExposure: { value: exposure },
            },
            transparent: true,
          })
        : new ShaderMaterial({
            vertexShader: PLANET_VERT,
            fragmentShader: PLANET_FRAG,
            uniforms: {
              uSun: light,
              uKind: { value: d.kind },
              uOpacity: { value: 1 },
              uExposure: { value: exposure },
            },
            transparent: true,
          });
    mats.push(mat);
    const holder = new Group();
    const mesh = new Mesh(new SphereGeometry(1, 56, 36), mat);
    holder.add(mesh);
    let ring = null;
    let rmat = null;
    if (d.ring) {
      rmat = new ShaderMaterial({
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        uniforms: {
          uSun: light,
          uCenter: { value: new Vector3() },
          uPlanetR: { value: 1 },
          uIn: { value: 1.28 },
          uOut: { value: 2.35 },
          uOpacity: { value: 1 },
          uExposure: { value: exposure },
        },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      });
      mats.push(rmat);
      ring = new Mesh(new RingGeometry(1.28, 2.35, 128, 1), rmat);
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 3;
      holder.add(ring);
      holder.rotation.set(0.42, 0, 0.2);
    }
    group.add(holder);
    planets.push({ d, holder, mesh, ring, rmat, light, base: new Vector3() });
  }

  /* ---- Сүүлт од (одон харвалт нь sky.js-д) ---- */
  const streakMat = (color) =>
    new ShaderMaterial({
      vertexShader: STREAK_VERT,
      fragmentShader: STREAK_FRAG,
      uniforms: { uOpacity: { value: 0 }, uColor: { value: new Vector3(...color) } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
  const comet = new Mesh(new PlaneGeometry(1, 1), streakMat([0.65, 0.85, 1.0]));
  comet.scale.set(26, 1.6, 1);
  comet.renderOrder = 5;
  comet.frustumCulled = false;
  group.add(comet);


  /* ---- Хиймэл дагуулууд ---- */
  const SAT = 30;
  const r = rng(77);
  const sat = Array.from({ length: SAT }, () => ({
    rad: 1.07 + r() * 0.09,
    inc: (r() - 0.5) * 2.2,
    node: r() * Math.PI * 2,
    a0: r() * Math.PI * 2,
    w: (0.045 + r() * 0.05) * (r() < 0.5 ? 1 : -1),
  }));
  const satPos = new Float32Array(SAT * 3);
  const satGeo = new BufferGeometry();
  satGeo.setAttribute('position', new BufferAttribute(satPos, 3));
  satGeo.setAttribute('aSize', new Float32BufferAttribute(new Float32Array(SAT).fill(2.1), 1));
  satGeo.setAttribute('aColor', new Float32BufferAttribute(new Float32Array(SAT * 3).fill(0.9), 3));
  satGeo.setAttribute('aPhase', new Float32BufferAttribute(Float32Array.from({ length: SAT }, () => r()), 1));
  const satMat = new ShaderMaterial({
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    uniforms: {
      uPx: { value: pixelRatio },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uTwinkle: { value: 2.2 },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const satPts = new Points(satGeo, satMat);
  satPts.frustumCulled = false;
  satPts.renderOrder = 4;
  group.add(satPts);

  const tmp = new Vector3();

  /** Дэлгэцийн харьцаа, камерын эхний z-д тааруулан гаригуудыг байрлуулна (setSize дээр дуудна). */
  function layout(aspect, camZ) {
    const key = aspect < 1 ? 'port' : 'land';
    for (const p of planets) {
      const L = p.d[key];
      const r = L.rho * L.D * TAN;
      p.base.set(L.u * L.D * TAN, L.v * L.D * TAN, camZ - L.D);
      p.holder.position.copy(p.base);
      p.mesh.scale.setScalar(r);
      if (p.ring) {
        p.ring.scale.setScalar(r);
        p.rmat.uniforms.uPlanetR.value = r;
        p.rmat.uniforms.uCenter.value.copy(p.base);
      }
    }
  }

  /**
   * t: секунд; s: frameState().space (opacity-г бодит `bodies`, хөдөлгөөн `motion`).
   */
  function update(t, camera, s, pixelRatio2) {
    const op = s.bodies;
    group.visible = op > 0.003;
    if (!group.visible) return;
    const m = s.motion;

    // Нар: нүдний өмнө үргэлж дэлгэц рүү харсан
    sunMesh.position.copy(sun.value).multiplyScalar(110);
    sunMesh.quaternion.copy(camera.quaternion);
    sunMat.uniforms.uOpacity.value = s.sunVis;
    sunMat.uniforms.uTime.value = t;
    sunMesh.visible = s.sunVis > 0.003;

    for (const m2 of mats) m2.uniforms.uOpacity.value = op;
    for (const p of planets) {
      p.mesh.rotation.y = t * p.d.spin * m;
      if (p.d.id === 'moon') {
        // Сар бараг Нарны чиглэлд тул нимгэн хавирган болохоос сэргийлж камер талаас бага зэрэг гэрэлтүүлнэ
        tmp.copy(camera.position).sub(p.holder.position).normalize();
        p.light.value.copy(sun.value).addScaledVector(tmp, 0.5).normalize();
        p.holder.position.set(
          p.base.x + Math.sin(t * 0.045) * 0.7 * m,
          p.base.y + Math.cos(t * 0.037) * 0.18 * m,
          p.base.z + Math.cos(t * 0.045) * 0.5 * m,
        );
      } else {
        // камер талаас, Нарны чиглэлд бага зэрэг хазайсан гэрэл -> бараг бүтэн, нарийн терминатортой
        tmp.copy(camera.position).sub(p.holder.position).normalize();
        p.light.value.copy(tmp).addScaledVector(sun.value, 0.35).normalize();
      }
    }

    // Сүүлт од: ~80 секунд тутамд дэлгэцээр нэг давна
    if (m > 0) {
      const cyc = (t % 80) / 80;
      const on = cyc < 0.45;
      const k = cyc / 0.45;
      comet.visible = on;
      if (on) {
        const x = 70 - 140 * k;
        const y = 36 + 6 * k;
        comet.position.set(x, y, -105);
        comet.quaternion.copy(camera.quaternion);
        comet.rotateZ(Math.atan2(6, -140) + Math.PI);
        comet.material.uniforms.uOpacity.value = op * 0.55 * Math.sin(Math.PI * k) ** 0.6;
      }
    } else {
      comet.visible = false;
    }

    // Хиймэл дагуулууд
    for (let i = 0; i < SAT; i++) {
      const o = sat[i];
      const th = o.a0 + t * o.w * m;
      tmp.set(Math.cos(th) * o.rad, 0, Math.sin(th) * o.rad);
      // налуу, огтлолцлын өнцөг
      const ci = Math.cos(o.inc);
      const si = Math.sin(o.inc);
      const y = tmp.y * ci - tmp.z * si;
      const z = tmp.y * si + tmp.z * ci;
      const cn = Math.cos(o.node);
      const sn = Math.sin(o.node);
      satPos[i * 3] = tmp.x * cn + z * sn;
      satPos[i * 3 + 1] = y;
      satPos[i * 3 + 2] = -tmp.x * sn + z * cn;
    }
    satGeo.attributes.position.needsUpdate = true;
    satMat.uniforms.uTime.value = t;
    satMat.uniforms.uOpacity.value = op * s.sats;
    satMat.uniforms.uPx.value = pixelRatio2;
  }

  return { group, update, layout, sunMesh };
}
