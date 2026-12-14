/* Жижиг тооцооллын туслахууд: хязгаарлах, холих, зөөлөн шилжилт. */

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/** 0 -> 1 хооронд зөөлөн шилжих (a-аас b хүртэл). */
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Эхлэл, төгсгөлдөө удаашрах хөдөлгөөний муруй. */
export const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
