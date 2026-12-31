// The glass of a storey, and the rooms behind it. Each pane looks into a room
// with depth (worked out per pixel, no furniture to load); a room is lit when
// someone is in it, and each figure in it is a person who is there. An empty
// room is dark, and its glass shows the sky.

import * as THREE from "three";
import { HAZE_GLSL, NOISE_GLSL, OUT_GLSL, type Air } from "./kit";

export const PANES = 8;

const VERT = /* glsl */ `
varying vec3 vAt, vCam, vWorld;
void main(){
  vAt = position;
  vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;
  vec4 w = modelMatrix * vec4(position, 1.);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
uniform float uTime, uLight, uWarm, uHover, uPanes, uSeed;
uniform vec3 uTop, uLow, uSun, uAccent;
uniform vec2 uSize;
uniform float uLit[${PANES}];
uniform float uPeople[${PANES}];
varying vec3 vAt, vCam, vWorld;
${HAZE_GLSL}
${NOISE_GLSL}
const float DEEP = 4.6;
float figure(vec2 p, float foot, float tall){
  float head = length((p - vec2(0., foot + tall - .19)) * vec2(1., .9)) - .17;
  vec2 b = p - vec2(0., foot + tall * .43);
  vec2 q = abs(b) - vec2(.2 - .05 * b.y, tall * .36);
  float body = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .07;
  return min(head, body);
}
void main(){
  vec3 dir = normalize(vAt - vCam);
  float cw = uSize.x / uPanes;
  float px = vAt.x + uSize.x * .5;
  float cell = clamp(floor(px / cw), 0., uPanes - 1.);
  vec2 q = vec2(px - (cell + .5) * cw, vAt.y);
  float lit = uLit[int(cell)];
  float n = uPeople[int(cell)];
  float key = h21(vec2(cell + 1.7, uSeed));

  vec3 inv = 1. / vec3(abs(dir.x) < 1e-4 ? 1e-4 : dir.x, abs(dir.y) < 1e-4 ? 1e-4 : dir.y, min(dir.z, -1e-4));
  float tx = (sign(dir.x) * cw * .5 - q.x) * inv.x;
  float ty = (sign(dir.y) * uSize.y * .5 - q.y) * inv.y;
  float tz = -DEEP * inv.z;
  float t = min(tx, min(ty, tz));
  vec3 hit = vec3(q, 0.) + dir * t;
  vec3 room;
  if (t == tz) {
    float art = step(abs(hit.x), cw * .24) * step(abs(hit.y - .12), uSize.y * .2);
    room = mix(vec3(.62, .46, .3), mix(uAccent, vec3(.9, .8, .62), .25), art);
  } else if (t == ty) {
    float lamp = step(abs(hit.x), cw * .28) * step(abs(hit.z + DEEP * .5), DEEP * .3);
    room = dir.y > 0. ? mix(vec3(.6, .5, .4), vec3(3.4, 2.6, 1.6), lamp) : vec3(.3, .19, .11) * (.8 + .2 * step(.5, fract(hit.x * 1.6)));
  } else room = vec3(.52, .38, .26);
  room *= .55 + .45 * smoothstep(-DEEP, 0., hit.z);

  // They stand near the glass: further in, the walls would hide most of them.
  float tp = -DEEP * .2 * inv.z;
  if (n > .5 && tp < t) {
    vec2 pp = q + dir.xy * tp;
    for (int i = 0; i < 5; i++) {
      if (float(i) >= n) break;
      float fi = float(i);
      float k = h21(vec2(fi + 2.3, cell + uSeed));
      float x = ((fi + .5) / n - .5) * cw * .78 + sin(uTime * (.22 + k * .3) + k * 40.) * cw * .13;
      float tall = min(1.62 + k * .2, uSize.y * .82);
      float s = figure(pp - vec2(x, 0.), -uSize.y * .5 + .02 + .02 * sin(uTime * 2.2 + k * 20.), tall);
      vec3 cloth = mix(vec3(.05, .045, .06), uAccent * .22, k);
      room = mix(room, cloth, smoothstep(.03, -.02, s));
    }
  }
  room *= vec3(1., .74, .44) * 1.25;

  vec3 wdir = normalize(vWorld - cameraPosition);
  vec3 nrm = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(nrm, wdir) > 0.) nrm = -nrm;
  vec3 r = reflect(wdir, nrm);
  float up = clamp(r.y * 1.4 + .12, 0., 1.);
  vec3 sky = mix(uLow, uTop, pow(up, .6)) * (.85 + .3 * noise(r.xy * 7. + cell * .6));
  sky += vec3(1., .5, .22) * uWarm * pow(max(dot(r, uSun), 0.), 5.) * 1.4;
  sky += vec3(1., .94, .82) * uLight * pow(max(dot(r, uSun), 0.), 160.) * 5.;
  float f = .16 + .84 * pow(clamp(1. - abs(dot(wdir, nrm)), 0., 1.), 4.);

  vec3 empty = room * (.012 + .05 * uLight) + uLow * .05 + uAccent * .012 * (.5 + key);
  vec3 c = mix(empty, room, lit) + sky * f * mix(1., .35, lit);
  c += uAccent * uHover * .16 * (1. - lit * .6);

  float bar = min(cw * .5 - abs(q.x), uSize.y * .5 - abs(q.y));
  float frame = 1. - smoothstep(.045, .085, bar);
  vec3 metal = mix(vec3(.018, .026, .045), vec3(.2, .24, .3), uLight) + uAccent * uHover * .5;
  c = mix(c, metal, frame);
  gl_FragColor = vec4(hazed(c, vWorld), 1.);
  ${OUT_GLSL}
}`;

export type Glass = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

export function makeGlass(
  air: Air,
  w: number,
  h: number,
  panes: number,
  accent: THREE.Color,
  seed: number,
): Glass {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.ShaderMaterial({
      uniforms: {
        ...air,
        uSize: { value: new THREE.Vector2(w, h) },
        uPanes: { value: panes },
        uAccent: { value: accent },
        uSeed: { value: seed },
        uHover: { value: 0 },
        uLit: { value: new Array(PANES).fill(0) },
        uPeople: { value: new Array(PANES).fill(0) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    }),
  );
}

const STRIP_FRAG = /* glsl */ `
uniform float uTime, uLight, uHover, uWave, uSeed;
uniform vec3 uAccent;
varying vec3 vAt, vCam, vWorld;
${HAZE_GLSL}
void main(){
  float off = (vWorld.y - uWave) / 1.7;
  float wave = exp(-off * off);
  float run = smoothstep(.93, 1., fract(vWorld.x * .035 - vWorld.z * .035 - uTime * .11 + uSeed));
  float on = (.5 + 1.9 * wave + 1.6 * run + 2.4 * uHover) * mix(1., .55, uLight);
  gl_FragColor = vec4(hazed(uAccent * on + vec3(wave * .3 + run * .2), vWorld), 1.);
  ${OUT_GLSL}
}`;

/** The line of light along a storey's edge: a pulse runs round it, and a wave
 *  climbs the tower through all of them. */
export function makeStrip(
  air: Air,
  accent: THREE.Color,
  wave: { value: number },
  seed: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...air,
      uAccent: { value: accent },
      uHover: { value: 0 },
      uWave: wave,
      uSeed: { value: seed },
    },
    vertexShader: VERT,
    fragmentShader: STRIP_FRAG,
  });
}
