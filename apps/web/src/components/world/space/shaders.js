/*
 * Бүх GLSL (шейдер) код энд. Дэлхий, үүл, агаар мандал, гариг, од, нар гэх мэт
 * тус бүрийн vertex + fragment хос. Энэ хэсгийг зөвхөн дүрслэлийг нарийн засах үед л хөндөнө.
 *
 * Гэрэл бүгд "uSun" (нарны чиглэл, world орон зайд) гэсэн нэг хувьсагчаар зохицно.
 * Өнгийг шугаман (linear) орчинд бодож, хамгийн сүүлд тон-мап + гамма хийж гаргана.
 */

/* ---- нийтлэг шуугиан (noise) функцүүд ---- */
const NOISE = /* glsl */ `
float hash13(vec3 p){
  p = fract(p * .1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 x){
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x),
        mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
        mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){
  float a = .5, s = 0.;
  for (int i = 0; i < 5; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec3(7.1, 3.7, 1.3);
    a *= .5;
  }
  return s;
}
float fbm3(vec3 p){
  float a = .5, s = 0.;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = p * 2.07 + vec3(2.3, 9.1, 4.7);
    a *= .5;
  }
  return s;
}
// Ойроос харахад зургийн нягтрал хүрэхгүй тул нарийн шуугианыг нэмнэ. Гэхдээ зөвхөн:
//   - зургийн нэг texel-ээс жижиг (зураг өөрөө мэдээлэлгүй),
//   - дэлгэц дээр ~3 пикселээс том (жижиг нь толбо, "давсан" шуугиан болно)
// давтамжийг л тодорхой жингээр оруулна. px = 1 пиксел хэдэн радиус, texPx = 1 texel хэдэн пиксел.
vec3 hash33(vec3 p3){
  p3 = fract(p3 * vec3(.1031, .1030, .0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx) * 2.0 - 1.0;
}
// Градиент (Perlin төрлийн) шуугиан: утга-шуугианаас ялгаатай нь "тор"-ын хэлбэр ажиглагдахгүй
float gnoise(vec3 x){
  vec3 i = floor(x);
  vec3 f = fract(x);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(mix(dot(hash33(i), f),
            dot(hash33(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
        mix(dot(hash33(i + vec3(0,1,0)), f - vec3(0,1,0)),
            dot(hash33(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
    mix(mix(dot(hash33(i + vec3(0,0,1)), f - vec3(0,0,1)),
            dot(hash33(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
        mix(dot(hash33(i + vec3(0,1,1)), f - vec3(0,1,1)),
            dot(hash33(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z);
}
const mat3 ROT3 = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
float detailLod(vec3 p, float px, float texPx){
  float s = 0.0;
  float f = 8.0;
  vec3 q = p * f;
  for (int i = 0; i < 9; i++) {
    float size = 1.0 / (f * px);
    float wgt = smoothstep(3.0, 10.0, size) * (1.0 - smoothstep(1.2 * texPx, 3.2 * texPx, size));
    if (wgt > 0.002) {
      float amp = 0.55 * pow(size / texPx, 0.7);
      s += amp * wgt * gnoise(q);
    }
    f *= 2.0;
    q = ROT3 * q * 2.0 + vec3(5.31, 1.77, 3.13);
  }
  return s * 0.7;
}
// Бикубик (B-spline) томруулалт: 4 bilinear уншилтаар. Том харагдах үед "ромбо" хэлбэрийн тор үүсгэхгүй.
vec4 bsplineW(float v){
  vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v;
  vec4 s = n * n * n;
  float x = s.x;
  float y = s.y - 4.0 * s.x;
  float z = s.z - 4.0 * s.y + 6.0 * s.x;
  float w = 6.0 - x - y - z;
  return vec4(x, y, z, w) * (1.0 / 6.0);
}
vec4 texBicubic(sampler2D tex, vec2 uv, vec2 size){
  vec2 inv = 1.0 / size;
  vec2 tc = uv * size - 0.5;
  vec2 fxy = fract(tc);
  tc -= fxy;
  vec4 xc = bsplineW(fxy.x);
  vec4 yc = bsplineW(fxy.y);
  vec4 c = tc.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 sw = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 off = (c + vec4(xc.yw, yc.yw) / sw) * inv.xxyy;
  vec4 s0 = textureLod(tex, vec2(off.x, off.z), 0.0);
  vec4 s1 = textureLod(tex, vec2(off.y, off.z), 0.0);
  vec4 s2 = textureLod(tex, vec2(off.x, off.w), 0.0);
  vec4 s3 = textureLod(tex, vec2(off.y, off.w), 0.0);
  float sx = sw.x / (sw.x + sw.y);
  float sy = sw.z / (sw.z + sw.w);
  return mix(mix(s3, s2, sx), mix(s1, s0, sx), sy);
}
`;

/* ---- Дэлхий ---- */
export const EARTH_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNW;
varying vec3 vPW;
varying vec3 vNO;
varying vec3 vE;
varying vec3 vNn;
void main(){
  vUv = uv;
  vNO = normalize(position);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPW = wp.xyz;
  mat3 R = mat3(modelMatrix);
  vNW = R * vNO;
  vec3 E = normalize(vec3(vNO.z + 1e-5, 0.0, -vNO.x));   // зүүн зүг (объектын орон зайд)
  vE = R * E;
  vNn = R * cross(vNO, E);                                // умард зүг
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const EARTH_FRAG = /* glsl */ `
uniform sampler2D tDay;
uniform sampler2D tLights;
uniform sampler2D tGlow;
uniform sampler2D tClouds;
uniform sampler2D tWater;
uniform sampler2D tHeight;
uniform sampler2D tMask;
uniform vec3 uSun;
uniform vec3 uHazeCol;
uniform vec2 uHeightTexel;
uniform vec2 uDayTexSize;
uniform float uMn;
uniform float uDetail;
uniform float uHaze;
uniform float uLights;
uniform float uLive;
uniform float uExposure;
uniform float uBump;
uniform float uCloudShadow;
uniform float uCloudShift;
uniform float uTime;
varying vec2 vUv;
varying vec3 vNW;
varying vec3 vPW;
varying vec3 vNO;
varying vec3 vE;
varying vec3 vNn;

${NOISE}

const vec3 SKY = vec3(0.26, 0.52, 1.0);
const vec3 SUNSET = vec3(1.0, 0.46, 0.16);

void main(){
  vec3 N = normalize(vNW);
  vec3 V = normalize(cameraPosition - vPW);
  float ndl = dot(N, uSun);

  // ---- уулын гадаргуугийн хазайлт (өндрийн зургаас; бүдгэрүүлсэн, туйл дээр сулруулсан) ----
  vec2 tx = uHeightTexel * 2.0;
  float hE = texture2D(tHeight, vUv + vec2(tx.x, 0.), 2.0).r - texture2D(tHeight, vUv - vec2(tx.x, 0.), 2.0).r;
  float hN = texture2D(tHeight, vUv + vec2(0., tx.y), 2.0).r - texture2D(tHeight, vUv - vec2(0., tx.y), 2.0).r;
  float cl = max(sqrt(max(1.0 - vNO.y * vNO.y, 0.0)), 0.35);
  float sE = hE / (2.0 * 6.2832 * cl * tx.x);
  float sN = hN / (2.0 * 3.1416 * tx.y);
  float bump = uBump * (1.0 - smoothstep(0.78, 0.96, abs(vNO.y)));
  vec3 Nb = normalize(N - bump * (sE * normalize(vE) + sN * normalize(vNn)));
  float ndlb = dot(Nb, uSun);

  // ---- өнгө (албедо) ----
  float w = texture2D(tWater, vUv).r;
  float px = max(max(length(dFdx(vNO)), length(dFdy(vNO))), 1e-6);   // 1 пиксел = хэдэн радиус
  vec3 alb;

  // ойроос харахад зургийн нягтрал хүрэхгүй: зөөлөн томруулаад (бикубик), ирмэгийг бага зэрэг хурцлаад,
  // зургийн нарийвчлалаас доорх нарийн шуугианаар баяжуулна
  if (uDetail > 0.01) {
    alb = pow(texBicubic(tDay, vUv, uDayTexSize).rgb, vec3(2.2));
    vec3 soft = pow(texture2D(tDay, vUv, 2.2).rgb, vec3(2.2));
    alb = max(alb + (alb - soft) * 0.8 * uDetail, 0.0);
    float texPx = (6.2832 / uDayTexSize.x) * 0.8 / px;
    float n = detailLod(vNO, px, texPx);
    alb *= max(1.0 + 1.2 * n * uDetail * (1.0 - w), 0.0);
  } else {
    alb = pow(texture2D(tDay, vUv).rgb, vec3(2.2));
  }

  // үүлний сүүдэр
  float cs = texture2D(tClouds, vUv + vec2(uCloudShift - 0.0016, 0.0011)).r;
  float dayAmt = smoothstep(-0.10, 0.16, ndl);
  alb *= 1.0 - uCloudShadow * cs * dayAmt;

  // ---- нарны гэрэл ----
  float elev = clamp(ndl, 0.0, 1.0);
  vec3 sunCol = mix(vec3(1.0, 0.62, 0.34), vec3(1.0, 0.96, 0.9), smoothstep(0.0, 0.5, elev)) * 1.35;
  float diff = clamp(ndlb * 1.04 + 0.02, 0.0, 1.0) * smoothstep(-0.06, 0.09, ndl);
  vec3 col = alb * (sunCol * diff + vec3(0.010, 0.017, 0.036));

  // далайн гялбаа
  vec3 Hh = normalize(uSun + V);
  float sp = pow(max(dot(N, Hh), 0.0), 150.0) * 1.5 + pow(max(dot(N, Hh), 0.0), 20.0) * 0.10;
  col += w * sp * sunCol * smoothstep(0.0, 0.08, ndl);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 5.0);
  col += w * fres * SKY * 0.16 * dayAmt;

  // нар жаргах/мандах зурвас: газар улбар шар болно
  float tw = exp(-pow((ndl - 0.03) * 7.0, 2.0));
  col += alb * SUNSET * tw * 0.40;

  // ---- шөнө: хотын гэрэл ----
  float night = 1.0 - smoothstep(-0.14, 0.10, ndl);
  float L = texture2D(tLights, vUv).r;
  float G = texture2D(tGlow, vUv).r;
  // амьд хотууд: гэрэл бүр бага зэрэг анивчина (цаг хугацаагаар, нүүрс болон хот бүрт өөр фаз)
  float cph = hash13(vec3(floor(vUv * vec2(1024.0, 512.0)), 3.0));
  L *= 1.0 + uLive * 0.17 * sin(uTime * (0.9 + 2.4 * cph) + cph * 40.0) * smoothstep(0.1, 0.7, L);
  float li = L * 1.3 + G * 0.9;
  vec3 lc = mix(vec3(1.0, 0.50, 0.15), vec3(1.0, 0.88, 0.66), smoothstep(0.3, 1.0, li));
  col += lc * li * night * uLights;
  col += alb * vec3(0.04, 0.065, 0.12) * night * 0.55;

  // ---- ирмэг дээрх агаарын гэрэлт цагираг ----
  float nv = max(dot(N, V), 0.0);
  float rim = pow(1.0 - nv, 3.0);
  float twi = exp(-pow(ndl * 4.0, 2.0));
  vec3 rimCol = mix(SKY, SUNSET, twi);
  col += rimCol * rim * (0.95 * smoothstep(-0.2, 0.5, ndl) + 0.22) * 0.85;

  // ---- Монгол Улс: тодруулна, бусдыг бүдгэрүүлнэ ----
  float m = texture2D(tMask, vUv).r;
  col *= mix(1.0, 1.0 - 0.52 * uMn, 1.0 - m);
  col = mix(col, col * vec3(1.12, 1.03, 0.84) + vec3(0.02, 0.014, 0.0), m * uMn * 0.55);

  // ---- ойртоход бүрхэг (haze) ----
  float lightness = 0.45 + 0.55 * clamp(ndl * 1.4, 0.0, 1.0);
  col = mix(col, uHazeCol * lightness, uHaze);

  col = 1.0 - exp(-col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, 1.0);
}
`;

/* ---- Үүл ---- */
export const CLOUD_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNW;
varying vec3 vNO;
void main(){
  vUv = uv;
  vNO = normalize(position);
  vNW = mat3(modelMatrix) * vNO;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const CLOUD_FRAG = /* glsl */ `
uniform sampler2D tClouds;
uniform vec3 uSun;
uniform float uShift;
uniform float uCloud;
uniform float uDetail;
uniform float uOpacity;
uniform float uTime;
uniform float uExposure;
uniform vec2 uCloudTexSize;
varying vec2 vUv;
varying vec3 vNW;
varying vec3 vNO;

${NOISE}

void main(){
  vec3 N = normalize(vNW);
  float ndl = dot(N, uSun);
  float px = max(max(length(dFdx(vNO)), length(dFdy(vNO))), 1e-6);
  vec2 cuv = vUv + vec2(uShift, 0.0);
  float c;
  if (uDetail > 0.01) {
    c = texBicubic(tClouds, cuv, uCloudTexSize).r;
    c = pow(max(c, 0.0), 0.85) * uCloud;
    float texPx = (6.2832 / uCloudTexSize.x) * 0.8 / px;
    float n = detailLod(vNO + vec3(uTime * 0.0004, 0.0, 0.0), px, texPx);
    // шуугианыг голдуу үүлний ирмэг дээр (0<c<1) ажиллуулна: дотор нь бүтэн цагаан хэвээр
    c = clamp(c + 1.6 * n * uDetail * sqrt(max(c * (1.0 - c), 0.0)) * 2.0, 0.0, 1.0);
  } else {
    c = texture2D(tClouds, cuv).r;
    c = pow(c, 0.85) * uCloud;
  }
  float lit = smoothstep(-0.10, 0.34, ndl);
  float twi = exp(-pow(ndl * 6.0 - 0.15, 2.0));
  vec3 col = vec3(0.92, 0.95, 1.0) * (0.012 + 1.25 * lit);
  col += vec3(1.0, 0.45, 0.18) * twi * 0.55;
  col = 1.0 - exp(-col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, c * uOpacity);
}
`;

/* ---- Агаар мандал (бөмбөрцгийг тойрсон гэрэлт бүрхүүл) ---- */
export const ATMO_VERT = /* glsl */ `
varying vec3 vPW;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const ATMO_FRAG = /* glsl */ `
uniform vec3 uSun;
uniform float uRA;        // бүрхүүлийн радиус
uniform float uOpacity;
uniform float uStrength;
varying vec3 vPW;

void main(){
  vec3 C = cameraPosition;
  vec3 D = normalize(vPW - C);
  float tc = max(-dot(C, D), 0.0);
  vec3 P = C + D * tc;                 // цацрагийн Дэлхийн төвд хамгийн ойр цэг
  float b = length(P);
  float h = clamp((b - 1.0) / (uRA - 1.0), 0.0, 1.0);
  vec3 n = P / max(b, 1e-4);
  float chord = sqrt(max(uRA * uRA - b * b, 0.0)) / sqrt(uRA * uRA - 1.0);

  float sd = dot(n, uSun);
  float day = smoothstep(-0.25, 0.55, sd);
  float twi = exp(-pow((sd + 0.02) * 3.6, 2.0));

  vec3 dayCol = vec3(0.30, 0.58, 1.0);
  vec3 nightCol = vec3(0.10, 0.20, 0.55);
  vec3 twiCol = vec3(1.0, 0.50, 0.20);
  vec3 col = mix(nightCol, dayCol, day) + twiCol * twi * 0.9;

  float I = exp(-h * 5.2) * chord;
  I *= (0.055 + 1.2 * day + 0.6 * twi);
  I *= uStrength * uOpacity;

  col = 1.0 - exp(-col * I * 2.2);
  col = pow(col, vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, 1.0);
}
`;

/* ---- Од ---- */
export const STAR_VERT = /* glsl */ `
attribute float aSize;
attribute vec3 aColor;
attribute float aPhase;
uniform float uPx;
uniform float uTime;
uniform float uOpacity;
uniform float uTwinkle;
varying vec3 vColor;
varying float vA;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 1.0 + uTwinkle * 0.35 * sin(uTime * (1.4 + aPhase * 2.2) + aPhase * 40.0);
  gl_PointSize = max(1.0, aSize * uPx * tw);
  vColor = aColor;
  vA = uOpacity * tw;
}
`;

export const STAR_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vA;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = 1.0 - smoothstep(0.0, 1.0, d);
  a *= a;
  gl_FragColor = vec4(vColor * a * vA, 1.0);
}
`;

/* ---- Сүүн зам ба үүлэн мананцар: нэг удаа render хийж зураг болгоно (equirect) ---- */
export const SKYGEN_VERT = /* glsl */ `
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const SKYGEN_FRAG = /* glsl */ `
varying vec2 vUv;
uniform float uLatMax;
${NOISE}
// Галактикийн хавтгайн хэвийн вектор (одод мөн яг үүнийг ашиглана: sky.js)
const vec3 NG = vec3(0.26, 0.93, 0.26);
void main(){
  // Дэвсгэр бөмбөрцөг (SphereGeometry-ийн uv)-тэй яг тохирсон чиглэл
  float phi = vUv.x * 6.2831853;
  float lat = (vUv.y - 0.5) * 2.0 * uLatMax;
  vec3 d = vec3(-cos(phi) * cos(lat), sin(lat), sin(phi) * cos(lat));

  vec3 ng = normalize(NG);
  float g = dot(d, ng);
  vec3 e1 = normalize(cross(ng, vec3(0.0, 0.0, 1.0)));
  vec3 e2 = cross(ng, e1);
  float l = atan(dot(d, e2), dot(d, e1)); // хавтгай дагуух "уртраг"
  float bulge = exp(-pow(l / 1.05, 2.0));  // төвийн (илүү тод, шаргал) хэсэг

  float band = exp(-pow(g / 0.19, 2.0));
  float core = exp(-pow(g / 0.07, 2.0));
  float dustA = fbm(d * 6.0 + 3.0);
  float dustB = fbm(d * 14.0 + 11.0);
  float dustC = fbm(d * 33.0 + 5.0);
  float cloud = smoothstep(0.40, 0.78, fbm(d * 4.6 + 13.0));

  // тоосон судал (харанхуй зурвас): нимгэн, салаалсан
  float rid = 1.0 - abs(2.0 * fbm(d * 8.5 + 21.0) - 1.0);
  float rid2 = 1.0 - abs(2.0 * fbm(d * 19.0 + 4.0) - 1.0);
  float lane = (pow(rid, 7.0) * 0.9 + pow(rid2, 9.0) * 0.55) * smoothstep(0.0, 0.5, band + core * 0.7);

  vec3 col = vec3(0.0);
  col += vec3(0.58, 0.68, 1.0) * band * (0.20 + 0.90 * dustA) * (0.55 + 0.75 * cloud) * (0.45 + 0.75 * bulge) * 0.50;
  col += vec3(1.0, 0.80, 0.58) * core * (0.30 + 0.95 * dustB) * (0.35 + 0.95 * bulge) * 0.62;
  col *= 0.62 + 0.75 * dustC;
  col *= 1.0 - 0.88 * clamp(lane, 0.0, 1.0);

  // тархсан мананцар
  float nb = smoothstep(0.58, 0.9, fbm(d * 2.4 + 17.0));
  float nb2 = smoothstep(0.60, 0.92, fbm(d * 3.1 + 41.0));
  float nb3 = smoothstep(0.62, 0.92, fbm(d * 5.2 + 71.0));
  col += vec3(0.52, 0.20, 0.60) * nb * 0.22 * (0.5 + 0.5 * dustB);
  col += vec3(0.10, 0.34, 0.58) * nb2 * 0.20 * (0.5 + 0.5 * dustA);
  col += vec3(0.62, 0.22, 0.26) * nb3 * 0.12 * band;

  // маш сул ерөнхий гэрэлтэлт (тэнгэрийн дэвсгэр хар биш, бага зэрэг хөх)
  col += vec3(0.006, 0.012, 0.028);

  col = pow(col, vec3(1.0 / 1.12));
  col *= smoothstep(uLatMax, uLatMax * 0.82, abs(lat)); // туузны ирмэг дээр харанхуй болгоно
  // 8 битийн зураг дээр тууз (banding) үүсэхээс сэргийлж бага зэргийн шуугиан нэмнэ
  col += (hash13(vec3(gl_FragCoord.xy, 3.0)) - 0.5) / 255.0;
  gl_FragColor = vec4(col * 0.95, 1.0);
}
`;

/* ---- Дэвсгэр бөмбөрцөг: зурсан сүүн зам дээр нарийн толбо, шуугиан нэмнэ ---- */
export const DOME_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vDir;
void main(){
  vUv = uv;
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const DOME_FRAG = /* glsl */ `
uniform sampler2D tMap;
uniform float uOpacity;
uniform float uTime;
varying vec2 vUv;
varying vec3 vDir;
${NOISE}
void main(){
  vec3 base = texture2D(tMap, vUv).rgb;
  // Нарийн толбо: зургийн нягтралаас жижиг (дэлгэц дээр ~2-8 пиксел) бүтэц. Тор мэт харагдахгүйн тулд октав бүрийг эргүүлнэ.
  vec3 q1 = ROT3 * vDir * 190.0;
  vec3 q2 = ROT3 * ROT3 * vDir * 410.0 + 7.0;
  vec3 q3 = ROT3 * ROT3 * ROT3 * vDir * 780.0 + 19.0;
  float n = 0.5 * vnoise(q1) + 0.32 * vnoise(q2) + 0.18 * vnoise(q3);
  float mott = 0.62 + 0.95 * n;
  vec3 col = base * mott;
  col += (hash13(vec3(gl_FragCoord.xy, 5.0)) - 0.5) / 255.0;
  gl_FragColor = vec4(col * uOpacity, 1.0);
}
`;

/* ---- Одны талбар: олон мянган нарийн, тод (PSF) од ---- */
export const FIELD_VERT = /* glsl */ `
attribute float aMag;   // 0..1: 1 = хамгийн тод
attribute vec3 aColor;  // өнгө (0..1)
attribute vec4 aVar;    // x: фаз, y: анивчилтын далайц, z: анивчилтын хурд, w: цацрагийн (spike) байгаа эсэх
uniform float uPx;      // төхөөрөмжийн пикселийн харьцаа
uniform float uTime;
uniform float uOpacity;
uniform float uTwinkle;
uniform float uGain;
varying vec3 vColor;
varying float vI;
varying float vSize;
varying float vInv2S2;
varying float vHalo;
varying float vHaloK;
varying float vSpk;
varying float vSpkT;
varying float vSpkL;
void main(){
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  float s = aMag;
  float tw = 1.0 + uTwinkle * aVar.y * (0.65 * sin(uTime * aVar.z + aVar.x * 6.2831853) + 0.35 * sin(uTime * aVar.z * 2.31 + aVar.x * 23.0));
  float I = (0.14 + 0.90 * s * s) * uGain;
  float top = smoothstep(0.78, 1.0, s);
  float sig = (0.58 + 0.16 * s + 0.50 * top * top) * uPx;
  float haloR = (3.5 + 15.0 * top) * uPx;
  float spkL = (7.0 + 30.0 * top) * uPx;
  vHalo = 0.34 * smoothstep(0.78, 1.0, s);
  vHaloK = 1.0 / (haloR * 0.30);
  vSpk = 0.60 * smoothstep(0.93, 1.0, s) * aVar.w;
  vSpkL = 1.0 / (spkL * 0.45);
  vSpkT = 1.7 / uPx;
  vInv2S2 = 1.0 / (2.0 * sig * sig);
  float ext = 3.6 * sig;
  if (vHalo > 0.001) ext = max(ext, haloR * 1.7);
  if (vSpk > 0.001) ext = max(ext, spkL * 1.1);
  vSize = min(2.0 * ext + 2.0, 72.0);
  gl_PointSize = vSize;
  vColor = aColor;
  vI = I * tw * uOpacity;
}
`;

export const FIELD_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vI;
varying float vSize;
varying float vInv2S2;
varying float vHalo;
varying float vHaloK;
varying float vSpk;
varying float vSpkT;
varying float vSpkL;
void main(){
  vec2 p = (gl_PointCoord - 0.5) * vSize;
  float r2 = dot(p, p);
  float v = exp(-r2 * vInv2S2);
  if (vHalo > 0.001) v += vHalo * exp(-sqrt(r2) * vHaloK);
  if (vSpk > 0.001) {
    vec2 q = abs(p);
    v += vSpk * (exp(-q.y * vSpkT) * exp(-q.x * vSpkL) + exp(-q.x * vSpkT) * exp(-q.y * vSpkL));
  }
  gl_FragColor = vec4(vColor * (vI * v), 1.0);
}
`;

/* ---- Одон харвалт: дэлгэцийн хавтгайд зурагдах гэрэлтсэн зурвас ---- */
export const METEOR_VERT = /* glsl */ `
uniform vec2 uA;       // сүүлний үзүүр (aspect-ээр засагдсан орон зай: x * aspect)
uniform vec2 uB;       // толгой
uniform float uW;      // хагас өргөн
uniform float uAspect;
varying vec2 vUv;
void main(){
  vUv = uv;
  vec2 dir = normalize(uB - uA);
  vec2 perp = vec2(-dir.y, dir.x);
  float along = mix(-0.06, 1.0, uv.x); // толгойноос бага зэрэг өмнө гэрэлтэх зай
  vec2 P = mix(uA, uB, along) + perp * (uv.y - 0.5) * 2.0 * uW;
  gl_Position = vec4(P.x / uAspect, P.y, 0.9995, 1.0);
}
`;

export const METEOR_FRAG = /* glsl */ `
uniform float uAlpha;
uniform vec3 uColor;
varying vec2 vUv;
void main(){
  float x = mix(-0.06, 1.0, vUv.x);      // 0 = сүүлний үзүүр, 1 = толгой
  float y = (vUv.y - 0.5) * 2.0;
  float xx = clamp(x, 0.0, 1.0);
  float tail = pow(xx, 2.4);
  float w = mix(0.06, 0.55, pow(xx, 0.8));
  float across = exp(-pow(y / w, 2.0));
  float hd = (1.0 - x) / 0.035;
  float head = exp(-hd * hd) * exp(-pow(y / 0.55, 2.0)) * 2.2;
  vec3 col = uColor * (tail * across * 0.95) + vec3(1.0, 0.97, 0.92) * head;
  gl_FragColor = vec4(col * uAlpha, 1.0);
}
`;

/* ---- Нар (гэрлийн толбо) ---- */
export const SUN_VERT = /* glsl */ `
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const SUN_FRAG = /* glsl */ `
uniform float uOpacity;
uniform float uTime;
varying vec2 vUv;
void main(){
  vec2 q = (vUv - 0.5) * 2.0;
  float r = length(q);
  float core = exp(-pow(r / 0.020, 2.0)) * 5.0;
  float glow = exp(-r * 10.0) * 0.95 + exp(-r * 3.4) * 0.34 + exp(-r * 1.5) * 0.11;
  float streak = exp(-abs(q.y) * 75.0) * exp(-abs(q.x) * 2.1) * 0.34;
  float ang = atan(q.y, q.x);
  float rays = pow(abs(sin(ang * 6.0 + uTime * 0.03)), 28.0) * exp(-r * 5.0) * 0.16;
  vec3 col = vec3(1.0, 0.90, 0.74) * glow
           + vec3(1.0) * core
           + vec3(1.0, 0.78, 0.50) * (streak + rays);
  col *= 1.0 - smoothstep(0.7, 1.0, r);
  gl_FragColor = vec4(col * uOpacity, 1.0);
}
`;

/* ---- Гариг (Сар, Ангараг, Бархасбадь, Санчир): кодоор зурсан гадаргуу ---- */
export const PLANET_VERT = /* glsl */ `
varying vec3 vNO;
varying vec3 vNW;
varying vec3 vPW;
void main(){
  vNO = normalize(position);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPW = wp.xyz;
  vNW = normalize(mat3(modelMatrix) * vNO);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const PLANET_FRAG = /* glsl */ `
uniform vec3 uSun;
uniform float uKind;       // 1 Ангараг, 2 Бархасбадь, 3 Санчир
uniform float uOpacity;
uniform float uExposure;
varying vec3 vNO;
varying vec3 vNW;
varying vec3 vPW;

${NOISE}

void main(){
  vec3 p = vNO;
  vec3 N = normalize(vNW);
  vec3 alb;
  vec3 atm = vec3(0.0);

  if (uKind < 1.5) {                       // Ангараг
    float n = fbm(p * 3.0);
    float n2 = fbm(p * 9.0 + 5.0);
    vec3 rust = vec3(0.62, 0.28, 0.13);
    vec3 dark = vec3(0.30, 0.15, 0.09);
    alb = mix(rust, dark, smoothstep(0.45, 0.70, n)) * (0.80 + 0.35 * n2);
    alb = mix(alb, vec3(0.92, 0.90, 0.88), smoothstep(0.90, 0.96, abs(p.y)));   // туйлын мөс
    atm = vec3(0.9, 0.55, 0.35);
  } else if (uKind < 2.5) {                // Бархасбадь
    float lat = p.y;
    float turb = fbm(vec3(p.x * 3.0, lat * 9.0, p.z * 3.0)) - 0.5;
    float b = sin(lat * 22.0 + turb * 4.5) * 0.5 + 0.5;
    float b2 = sin(lat * 53.0 + turb * 7.0 + 1.3) * 0.5 + 0.5;
    vec3 cream = vec3(0.90, 0.80, 0.66);
    vec3 tn = vec3(0.74, 0.53, 0.34);
    vec3 brown = vec3(0.50, 0.30, 0.20);
    alb = mix(cream, tn, smoothstep(0.25, 0.75, b));
    alb = mix(alb, brown, smoothstep(0.55, 0.95, b2) * 0.42);
    // Их улаан толбо
    vec2 sp = vec2(atan(p.z, p.x) - 0.9, (lat + 0.28) * 3.2);
    sp.x = mod(sp.x + 3.1416, 6.2832) - 3.1416;
    float spot = exp(-dot(sp * vec2(1.7, 1.0), sp * vec2(1.7, 1.0)) * 7.0);
    alb = mix(alb, vec3(0.70, 0.30, 0.20), spot * 0.8);
    atm = vec3(0.9, 0.75, 0.55);
  } else {                                 // Санчир
    float lat = p.y;
    float turb = fbm(vec3(p.x * 2.0, lat * 6.0, p.z * 2.0)) - 0.5;
    float b = sin(lat * 26.0 + turb * 3.0) * 0.5 + 0.5;
    vec3 a1 = vec3(0.90, 0.80, 0.60);
    vec3 a2 = vec3(0.78, 0.66, 0.46);
    alb = mix(a1, a2, smoothstep(0.2, 0.8, b));
    alb *= 0.92 + 0.14 * fbm(vec3(p.x * 4.0, lat * 14.0, p.z * 4.0));
    atm = vec3(0.95, 0.85, 0.6);
  }

  vec3 V = normalize(cameraPosition - vPW);
  float ndl = dot(N, uSun);
  float diff = clamp(ndl * 1.05 + 0.02, 0.0, 1.0);
  float nv = max(dot(N, V), 0.0);
  vec3 col = pow(alb, vec3(2.2)) * (vec3(1.0, 0.96, 0.90) * 1.45 * diff + 0.012);
  col *= 0.55 + 0.45 * pow(nv, 0.5);                                            // ирмэг рүү бүдэгрэнэ
  col += atm * pow(1.0 - nv, 3.0) * 0.5 * smoothstep(-0.2, 0.5, ndl);

  col = 1.0 - exp(-col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, uOpacity);
}
`;

/* ---- Сар: NASA-гийн бодит зургаар ---- */
export const MOON_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNW;
varying vec3 vPW;
void main(){
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPW = wp.xyz;
  vNW = normalize(mat3(modelMatrix) * position);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const MOON_FRAG = /* glsl */ `
uniform sampler2D tMoon;
uniform vec3 uSun;
uniform float uOpacity;
uniform float uExposure;
varying vec2 vUv;
varying vec3 vNW;
varying vec3 vPW;
void main(){
  vec3 N = normalize(vNW);
  vec3 alb = pow(texture2D(tMoon, vUv).rgb, vec3(2.2)) * 1.25;
  float ndl = dot(N, uSun);
  float diff = clamp(ndl * 1.04 + 0.01, 0.0, 1.0);
  vec3 col = alb * (vec3(1.0, 0.97, 0.92) * 1.55 * diff + 0.008);
  col = 1.0 - exp(-col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, uOpacity);
}
`;

/* ---- Санчирын цагираг ---- */
export const RING_VERT = /* glsl */ `
uniform float uIn;
uniform float uOut;
varying float vR;
varying vec3 vPW;
varying vec3 vLocal;
void main(){
  vR = (length(position.xy) - uIn) / (uOut - uIn);
  vLocal = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const RING_FRAG = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uCenter;     // гарагийн төв (world)
uniform float uPlanetR;
uniform float uOpacity;
uniform float uExposure;
varying float vR;
varying vec3 vPW;
varying vec3 vLocal;
${NOISE}
void main(){
  float r = vR;
  float bands = 0.62 + 0.18 * sin(r * 26.0) + 0.12 * sin(r * 11.0 + 1.7) + 0.08 * (vnoise(vec3(r * 34.0, 1.0, 2.0)) - 0.5) * 2.0;
  float gap = smoothstep(0.585, 0.60, r) * (1.0 - smoothstep(0.64, 0.655, r));   // Кассини завсар
  float a = clamp(bands, 0.0, 1.0) * (1.0 - gap * 0.92);
  a *= smoothstep(0.0, 0.05, r) * (1.0 - smoothstep(0.94, 1.0, r));
  a *= mix(0.45, 1.0, smoothstep(0.06, 0.4, r));

  // гараг цагирагт өгөх сүүдэр
  vec3 rel = vPW - uCenter;
  float along = dot(rel, uSun);
  float dist = length(rel - uSun * along);
  float shadow = (along < 0.0) ? smoothstep(uPlanetR * 0.97, uPlanetR * 1.03, dist) : 1.0;

  vec3 col = vec3(0.86, 0.76, 0.58) * (0.4 + 0.75 * a) * (0.06 + 1.25 * shadow);
  col = 1.0 - exp(-col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, a * 0.92 * uOpacity);
}
`;

/* ---- Тархаж буй зурвас: сүүлт од, одон харвах ---- */
export const STREAK_VERT = /* glsl */ `
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const STREAK_FRAG = /* glsl */ `
uniform float uOpacity;
uniform vec3 uColor;
varying vec2 vUv;
void main(){
  // x: 0 = сүүлний үзүүр, 1 = толгой; y: 0..1 өргөн
  float x = vUv.x;
  float y = (vUv.y - 0.5) * 2.0;
  float tail = pow(x, 2.6);
  float width = mix(0.04, 0.5, x);
  float across = exp(-pow(y / width, 2.0));
  float head = exp(-pow((1.0 - x) / 0.05, 2.0)) * exp(-pow(y / 0.5, 2.0)) * 1.6;
  vec3 col = uColor * (tail * across * 0.9 + head);
  gl_FragColor = vec4(col * uOpacity, 1.0);
}
`;

/* ---- Шугам / туузан: Монголын хил, замууд, барааны нумууд ---- */
export const RIBBON_VERT = /* glsl */ `
attribute vec3 aOff;
attribute float aSide;
attribute float aS;
uniform float uWidth;
uniform float uLift;
varying float vSide;
varying float vS;
void main(){
  vec3 p = position * (1.0 + uLift) + aOff * aSide * uWidth;
  vSide = aSide;
  vS = aS;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}
`;

/* Монголын хил: гэрэлтэй гүн шугам */
export const BORDER_FRAG = /* glsl */ `
uniform float uOpacity;
uniform vec3 uColor;
varying float vSide;
varying float vS;
void main(){
  float s = abs(vSide);
  float core = 1.0 - smoothstep(0.0, 0.24, s);
  float glow = (1.0 - s) * (1.0 - s);
  float a = core * 0.95 + glow * 0.20;
  gl_FragColor = vec4(uColor * a * uOpacity, 1.0);
}
`;

/* ---- Цэнхэр шүргэлт: урагш мөргөлдөх үед бүрхэх үүлэн хөшиг ---- */
export const DIVE_VERT = /* glsl */ `
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const DIVE_FRAG = /* glsl */ `
uniform float uDive;
uniform float uTime;
uniform float uAspect;
uniform vec3 uHazeCol;
varying vec2 vUv;
${NOISE}
void main(){
  vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
  float r = length(q);
  float cov = 0.0;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float sc = 2.2 + fi * 1.7;
    float rush = 1.0 / (0.30 + uDive * (0.9 + fi * 0.6));
    vec3 p = vec3(q * sc * rush * 0.9, uTime * 0.045 + fi * 7.0);
    float n = fbm3(p + vec3(fi * 3.1, fi * 1.7, 0.0));
    float thr = 0.70 - uDive * (0.34 + fi * 0.10);
    float c = smoothstep(thr, thr + 0.22, n);
    cov = max(cov, c * (0.65 + 0.12 * fi));
    acc += mix(vec3(1.0, 0.74, 0.58), vec3(1.0, 0.92, 0.86), n) * c;
  }
  float full = smoothstep(0.78, 1.0, uDive);
  cov = mix(cov, 1.0, full);
  vec3 col = mix(acc / 3.0 + uHazeCol * 0.35, uHazeCol, full);
  col += vec3(1.0, 0.5, 0.30) * (1.0 - smoothstep(0.0, 0.7, vUv.y)) * 0.18 * uDive;
  gl_FragColor = vec4(col, cov * smoothstep(0.0, 0.12, uDive));
}
`;
