import * as THREE from "three";

/*
 * Late-afternoon sky over the town, and the two reflection scenes. `HAZE` is
 * the colour distant land fades into; the sky meets it at the horizon.
 */
export const HAZE = 0x8ba3ad;
export const SUN = new THREE.Vector3(-12, 17, 9).normalize();

const vertexShader = `
varying vec3 vWay;
void main() {
  vWay = position;
  vec4 at = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
  gl_Position = at.xyww;
}`;
const skyColour = `
uniform vec3 uSun;
uniform vec3 uHaze;
float cell(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float drift(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cell(i), cell(i + vec2(1, 0)), f.x), mix(cell(i + vec2(0, 1)), cell(i + vec2(1, 1)), f.x), f.y);
}
vec3 skyAt(vec3 way) {
  float up = max(way.y, 0.0);
  vec3 sky = mix(uHaze, vec3(0.13, 0.27, 0.5), smoothstep(0.0, 0.55, up));
  vec2 p = way.xz / (up + 0.18) * 1.6;
  float cloud = drift(p) * 0.5 + drift(p * 2.1 + 7.0) * 0.28 + drift(p * 4.3 - 3.0) * 0.14 + drift(p * 8.7) * 0.08;
  cloud = smoothstep(0.5, 0.78, cloud) * smoothstep(0.02, 0.25, up);
  float sun = max(dot(way, uSun), 0.0);
  sky = mix(sky, vec3(0.92, 0.84, 0.74), cloud * 0.8);
  return sky + vec3(1.0, 0.7, 0.4) * (pow(sun, 8.0) * 0.25 + pow(sun, 400.0) * 6.0);
}`;
const uniforms = () => ({ uSun: { value: SUN }, uHaze: { value: new THREE.Color(HAZE) } });

export function skyDome() {
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 16),
    new THREE.ShaderMaterial({
      uniforms: uniforms(),
      vertexShader,
      fragmentShader: `
        varying vec3 vWay;
        ${skyColour}
        void main() {
          gl_FragColor = vec4(skyAt(normalize(vWay)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  dome.name = "sky";
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  dome.raycast = () => {};
  return dome;
}

/* What metal, glass and wet skin reflect: the open sky, or a torchlit cave. */
export function reflectionScene(kind) {
  const scene = new THREE.Scene();
  const town = kind === "town";
  scene.add(new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 24),
    new THREE.ShaderMaterial({
      uniforms: uniforms(),
      vertexShader: "varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `
        varying vec3 vWay;
        ${skyColour}
        void main() {
          vec3 way = normalize(vWay);
          ${town
            ? "vec3 light = way.y > 0.0 ? skyAt(way) : mix(uHaze * 0.5, vec3(0.1, 0.13, 0.06), 1.0 - smoothstep(-0.3, 0.0, way.y));"
            : `vec3 light = mix(vec3(0.2, 0.17, 0.14), vec3(0.42, 0.46, 0.54), smoothstep(-0.6, 0.9, way.y));
          light += vec3(5.0, 3.1, 1.5) * pow(max(dot(way, normalize(vec3(0.5, 0.75, 0.6))), 0.0), 26.0);
          light += vec3(2.2, 1.1, 0.4) * pow(max(dot(way, normalize(vec3(-0.9, 0.25, 0.3))), 0.0), 18.0);
          light += vec3(0.5, 0.7, 1.0) * pow(max(dot(way, normalize(vec3(-0.2, 0.5, -0.9))), 0.0), 12.0);`}
          gl_FragColor = vec4(light, 1.0);
        }`,
      side: THREE.BackSide,
    }),
  ));
  return scene;
}
