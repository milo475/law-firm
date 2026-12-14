/*
 * Scroll progress → camera and scene state for the globe band.
 *
 * `p` runs 0..1 over the band: 0 is the opening screen, the Earth seen from space (slowly spinning, the Sun, the Moon
 * and the planets behind it), 1 is Mongolia filling the frame with its border lit and a pin on
 * Ulaanbaatar. The curves are the first part of a longer story that went on to dive through the
 * clouds; `P_END` is where this band stops on that original scale, just before the dive.
 *
 * Pure functions: no React, no three.js. `world-scroll.tsx` calls `spaceState` once per frame and
 * hands the result to `space/index.js`.
 */
import { clamp, ease, smooth } from './lib/math.js';
import { altForRf, heroRf, pchip } from './lib/orbit.js';

/** Ulaanbaatar [lon, lat]. Kept in step with `UB` in space/index.js, which cannot be imported here
 *  without pulling three.js into the page bundle. */
const UB = [106.92, 47.92] as const;

/** Where the band ends on the original 0..1 scale: Mongolia framed, the cloud dive not yet begun. */
const P_END = 0.46;

/** Degrees per second the Earth turns on its own while idle. Negative = west to east, like the real one. */
export const SPIN_DEG_PER_S = -3.2;

/** How much of the idle spin is left at band progress `p`: it winds down as the zoom starts. */
export const spinK = (p: number) => 1 - smooth(0, 0.12, p * P_END);

/* Camera key points on the original scale. */
const KP = [0, 0.11, 0.34, 0.5, 0.74];
const lonCurve = pchip(KP, [24, 66, 104.5, UB[0], UB[0]]);
const latCurve = pchip(KP, [22, 30, 46.6, UB[1], UB[1]]);
const rollCurve = pchip(KP, [-17, -9, 0, 0, 0]);
/* Sun direction: degrees right of, and above, the camera axis. */
const sunAz = pchip(KP, [164, 122, 76, 72, 70]);
// Starts below the horizon line of the frame: on the opening screen the Sun sits low on the right,
// clear of the seal in the top right corner.
const sunEl = pchip(KP, [-18, 22, 14, 12, 11]);

/** The altitude curve depends on the aspect ratio, so it is built once per size. */
let altCache: { key: string; fn: ((x: number) => number) | null } = { key: '', fn: null };
function altCurve(w: number, h: number): (x: number) => number {
  const key = `${w}x${h}`;
  if (altCache.key === key && altCache.fn) return altCache.fn;
  const aspect = w / h;
  const rfHero = heroRf(aspect); // idle: Earth's radius as a share of the frame height
  const rfWorld = Math.min(0.9, 0.95 * aspect);
  const fit = Math.max(1, (1.6 / aspect) * 0.82); // pull back on a narrow screen so Mongolia still fits
  const ln = Math.log;
  const fn = pchip(
    [0, 0.11, 0.34, 0.46, 0.58, 0.66, 0.74],
    [ln(altForRf(rfHero)), ln(altForRf(rfWorld)), ln(0.62 * fit), ln(0.55 * fit), ln(0.27 * fit), ln(0.17 * fit), ln(0.13 * fit)],
  );
  altCache = { key, fn };
  return fn;
}

/** Sun direction in world space: +Z towards the camera, +X right, +Y up. */
function sunVec(azDeg: number, elDeg: number): [number, number, number] {
  const az = (azDeg * Math.PI) / 180;
  const el = (elDeg * Math.PI) / 180;
  return [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
}

/**
 * @param progress band progress 0..1
 * @param t        seconds, for everything that moves on its own
 * @param w,h      size of the canvas in CSS pixels
 * @param reduce   prefers-reduced-motion
 * @param spin     degrees the Earth has turned on its own so far
 */
export function spaceState(progress: number, t: number, w: number, h: number, reduce: boolean, spin: number) {
  const p = clamp(progress) * P_END;
  const a = ease(clamp((p - 0.16) / 0.18)); // opening screen → centred
  const b = ease(clamp((p - 0.46) / 0.16));
  const k = 1 - smooth(0, 0.12, p);
  return {
    render: true,
    // camera — on the opening screen the globe stands aside for the hero copy (right of it on a wide
    // screen, above it on a phone) and drifts to the centre as the zoom starts
    lon: lonCurve(p) + spin * k,
    lat: latCurve(p),
    roll: rollCurve(p),
    alt: Math.exp(altCurve(w, h)(p)),
    ox: (w >= 1024 ? w * 0.17 : 0) * (1 - a),
    oy: (w >= 1024 ? h * 0.05 : -h * 0.15) * (1 - a),
    sun: sunVec(sunAz(p), sunEl(p)),
    // surface and air
    mn: 0.45 * smooth(0.04, 0.12, p) + 0.45 * smooth(0.2, 0.34, p),
    detail: smooth(0.3, 0.52, p),
    haze: 0,
    lights: 1 - 0.3 * smooth(0.1, 0.4, p),
    cloud: 1 - 0.32 * smooth(0.28, 0.5, p),
    exposure: 1.3 + 0.2 * smooth(0.2, 0.5, p),
    atmo: 1 - smooth(0.3, 0.42, p),
    pin: smooth(0.2, 0.3, p),
    pinGrow: b,
    // sky
    starsOpacity: 1 - smooth(0.3, 0.45, p),
    skyTurn: (reduce ? 0 : t * 0.004) + p * 0.7,
    bodies: 1 - smooth(0.14, 0.3, p),
    sunVis: 1 - smooth(0.1, 0.3, p),
    sats: smooth(0, 0.04, p) * (1 - smooth(0.2, 0.3, p)),
    motion: reduce ? 0 : 1,
    dive: 0,
  };
}

/** How visible the hero copy over the opening screen is at band progress `p`: gone before the zoom. */
export const heroVisibility = (p: number) => 1 - smooth(0.03, 0.2, p);
