/*
 * Бөмбөрцөг дээрх геометрийн туслахууд: уртраг/өргөргийг 3D цэг болгох,
 * шугамыг "туузан" (хавтгай) эсвэл "хоолой" (нум) болгох.
 * Туузан, хоолойн зузааныг шейдер (uWidth) кадр бүр тохируулдаг тул
 * ямар ч ойртолтод дэлгэц дээр ижил зузаантай харагдана.
 */

import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

export const D2R = Math.PI / 180;

/** Уртраг, өргөргийг нэгж бөмбөрцөг дээрх цэг болгоно (three.js-ийн SphereGeometry-ийн зургийн байрлалтай таарна). */
export function lonLatToVec3(lon, lat, r = 1, out = new Vector3()) {
  const l = lon * D2R;
  const f = lat * D2R;
  return out.set(Math.cos(f) * Math.cos(l) * r, Math.sin(f) * r, -Math.cos(f) * Math.sin(l) * r);
}

function lengths(pts) {
  const out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + pts[i].distanceTo(pts[i - 1]));
  return out;
}

/** Бөмбөрцөг дээр хэвтэх хавтгай туузан. pts: бөмбөрцөг дээрх Vector3 жагсаалт. */
export function ribbonGeometry(pts) {
  const n = pts.length;
  const pos = new Float32Array(n * 2 * 3);
  const off = new Float32Array(n * 2 * 3);
  const side = new Float32Array(n * 2);
  const s = new Float32Array(n * 2);
  const lens = lengths(pts);
  const total = lens[n - 1] || 1;
  const t = new Vector3();
  const r = new Vector3();
  const sd = new Vector3();
  for (let i = 0; i < n; i++) {
    t.subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]).normalize();
    r.copy(pts[i]).normalize();
    sd.crossVectors(r, t).normalize();
    for (let k = 0; k < 2; k++) {
      const v = i * 2 + k;
      pos.set([pts[i].x, pts[i].y, pts[i].z], v * 3);
      off.set([sd.x, sd.y, sd.z], v * 3);
      side[v] = k ? 1 : -1;
      s[v] = lens[i] / total;
    }
  }
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    idx.push(a, b, c, b, d, c);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aOff', new Float32BufferAttribute(off, 3));
  g.setAttribute('aSide', new Float32BufferAttribute(side, 1));
  g.setAttribute('aS', new Float32BufferAttribute(s, 1));
  g.setIndex(idx);
  g.userData.length = total;
  return g;
}
