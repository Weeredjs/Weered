// The sky over the building: its colours for the hour and the weather, the sun,
// the moon with the side that is lit tonight, stars, and clouds on the wind.

import * as THREE from "three";
import { NOISE_GLSL, OUT_GLSL, type Air } from "./kit";

const VERT = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  gl_Position = p.xyww;
}`;

const FRAG = /* glsl */ `
uniform float uTime, uLight, uWarm, uCloud, uHaze, uFlash;
uniform vec3 uTop, uLow, uHazeCol, uSun, uMoon;
uniform vec2 uWind;
varying vec3 vDir;
${NOISE_GLSL}
void main(){
  vec3 d = normalize(vDir);
  float y = d.y;
  float clear = 1. - uCloud * .75;
  float disc = clear * (1. - smoothstep(.55, .82, uCloud));
  float night = 1. - smoothstep(0., .4, uLight);
  vec3 c = mix(uLow, uTop, pow(clamp(y * 1.3, 0., 1.), .55));
  float sd = max(dot(d, uSun), 0.);
  vec3 ember = vec3(1., .36, .1);
  float low = 1. - smoothstep(0., .6, y);
  c += ember * uWarm * clear * (pow(sd, 3.) * .28 + pow(sd, 14.) * .5 + pow(sd, 90.) * .8) * low;
  c += vec3(1., .3, .42) * uWarm * clear * .16 * low * smoothstep(.05, .4, y);
  float up = smoothstep(-.03, .01, uSun.y);
  c += vec3(1., .93, .8) * uLight * up * (pow(sd, 220.) * .9 * disc + pow(sd, 24.) * .16 * clear);
  c += mix(vec3(1., .5, .2), vec3(1., .95, .85), uLight) * smoothstep(.99935, .9997, sd) * 9. * disc * up;

  if (night > .01 && y > .01) {
    vec2 sp = vec2(atan(d.z, d.x) * 95., asin(clamp(y, -1., 1.)) * 95.);
    vec2 id = floor(sp), f = fract(sp) - .5;
    float r = h21(id);
    if (r > .9) {
      vec2 off = (vec2(h21(id + 3.1), h21(id + 7.7)) - .5) * .6;
      float s = smoothstep(.1, 0., length(f - off));
      float tw = .55 + .45 * sin(uTime * (.8 + 3. * h21(id + 1.7)) + r * 900.);
      c += mix(vec3(.7, .82, 1.), vec3(1., .88, .7), h21(id + 5.)) * s * tw * night * (1. - uCloud) * pow((r - .9) * 10., 2.) * 1.7 * smoothstep(.01, .2, y);
    }
  }

  float md = dot(d, uMoon);
  if (uMoon.y > -.02) {
    vec3 e = (d - uMoon * md) / .03;
    float rr = length(e);
    if (md > 0. && rr < 1.) {
      vec3 n = normalize(e - uMoon * sqrt(1. - rr * rr));
      float lit = smoothstep(-.05, .3, dot(n, uSun));
      float seas = .72 + .28 * smoothstep(.35, .6, noise(e.xy * 2.6 + e.z * 2.));
      c = mix(c, vec3(1., .95, .84) * (lit * seas * (.5 + 1.1 * night) + .015), (1. - smoothstep(.93, 1., rr)) * disc);
    }
    c += vec3(.75, .82, 1.) * (pow(max(md, 0.), 500.) * .22 + pow(max(md, 0.), 40.) * .05) * night * clear;
  }

  if (y > 0.) {
    vec2 uv = d.xz / (y + .17) * 1.15 + uWind * uTime;
    float n = fbm(uv + fbm(uv * 1.7) * .35);
    float cov = mix(.66, .2, uCloud);
    float k = smoothstep(cov, cov + .32, n);
    float rim = clamp(n - fbm(uv + normalize(uSun.xz + 1e-4) * .16) + .5, 0., 1.);
    vec3 dark = mix(uLow * .75 + uTop * .35, vec3(.5, .55, .62), uLight * .8);
    vec3 lit = mix(uLow * 1.35 + .012, vec3(.95, .96, 1.), uLight);
    vec3 cl = mix(dark, lit, rim);
    cl += ember * uWarm * clear * (.22 + pow(sd, 3.)) * rim * 1.1;
    cl += vec3(.55, .62, .85) * uFlash * (.35 + rim);
    c = mix(c, cl, k * smoothstep(.015, .22, y) * mix(.7, .95, uCloud));
  }
  float mist = smoothstep(.0012, .012, uHaze);
  c = mix(c, uHazeCol, max(mist * exp(-max(y, 0.) * 3.2), exp(-max(y, 0.) * 26.) * .85));
  gl_FragColor = vec4(c, 1.);
  ${OUT_GLSL}
}`;

export function makeSky(air: Air): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(900, 48, 24),
    new THREE.ShaderMaterial({
      uniforms: { ...air },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}
