/*
 * Камерын хөдөлгөөний туслахууд (three.js-ээс хамаарахгүй, тиймээс үндсэн багцад орно).
 *
 *   FOV        - камерын босоо өнцөг. space/index.js мөн үүнийг ашиглана.
 *   altForRf   - Дэлхий дэлгэц дээр хэр том харагдахыг (радиус / дэлгэцийн өндрийн хагас)
 *                камерын өндөр болгож хөрвүүлнэ.
 *   pchip      - цэгүүдээр дамжих "зөөлөн, хэтрэхгүй" муруй. Камерын хөдөлгөөн
 *                түлхүүр цэг бүр дээр зогсохгүй, жигд үргэлжилнэ.
 */

export const FOV = 36;
export const TAN_HALF = Math.tan((FOV * Math.PI) / 360);

/** How large the Earth is on the opening screen (rf): 64% of the height on a wide screen, so the hero
 *  copy and the seal have room beside it, ~86% of the width on a narrow one. */
export const heroRf = (aspect) => Math.min(0.64, 0.86 * aspect);

/** rf = бөмбөрцгийн радиус (px) / (дэлгэцийн өндөр / 2). Буцаах нь Дэлхийн гадаргуугаас камер хүртэлх зай (радиусаар). */
export function altForRf(rf) {
  const a = Math.atan(rf * TAN_HALF);
  return 1 / Math.sin(a) - 1;
}

function endSlope(h0, h1, d0, d1) {
  let m = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
  if (Math.sign(m) !== Math.sign(d0)) m = 0;
  else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(m) > 3 * Math.abs(d0)) m = 3 * d0;
  return m;
}

/** Монотон шоо (Fritsch-Carlson) интерполяци. xs өсөх дарааллаар, хамгийн цөөндөө 3 цэг. */
export function pchip(xs, ys) {
  const n = xs.length;
  const h = [];
  const d = [];
  for (let i = 0; i < n - 1; i++) {
    h[i] = xs[i + 1] - xs[i];
    d[i] = (ys[i + 1] - ys[i]) / h[i];
  }
  const m = new Array(n);
  m[0] = endSlope(h[0], h[1], d[0], d[1]);
  m[n - 1] = endSlope(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const t = (x - xs[i]) / h[i];
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] +
      (t3 - 2 * t2 + t) * h[i] * m[i] +
      (-2 * t3 + 3 * t2) * ys[i + 1] +
      (t3 - t2) * h[i] * m[i + 1]
    );
  };
}
