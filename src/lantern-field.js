import * as THREE from "three";
import { caveUniforms } from "./cave-shade.js";
import { noise } from "./materials.js";
import { WALL_CUT } from "./wall-cut.js";

/*
 * Real shadows for the cave light, drawn into two small top-down maps instead
 * of shadow-mapped lights:
 *
 *  - the lamp map follows the hero (26 x 26 tiles, 8 texels a tile) and holds
 *    what the lantern can see past walls (R) and past figures (G). It is
 *    redrawn only when the hero, a creature or an object moves;
 *  - the glow map covers the whole floor and holds the wall torches' light,
 *    shadowed the same way, plus soft corner shade. It is redrawn only when
 *    newly explored walls change it.
 *
 * Their cost doesn't depend on the screen's resolution, and every surface just
 * reads two texels.
 */
const TEXELS = 8;
const LAMP_TILES = 26;
const FIGURES = 28;
const TORCH_REACH = 4.6;

const GRID = `
uniform sampler2D uWalls;
uniform vec2 uGrid;
float wallAt(vec2 cell) {
  if (cell.x < 0.0 || cell.y < 0.0 || cell.x >= uGrid.x || cell.y >= uGrid.y) return 0.0;
  return texture2D(uWalls, (cell + 0.5) / uGrid).r;
}
/* Walk the tile grid from a to b: 1 when no wall stands between them. */
float clearPath(vec2 a, vec2 b) {
  vec2 d = b - a;
  vec2 cell = floor(a + 0.5), last = floor(b + 0.5);
  vec2 way = sign(d);
  vec2 gap = abs(1.0 / max(abs(d), vec2(1e-5)));
  vec2 next = (0.5 + way * (cell - a)) * gap;
  bool inside = wallAt(cell) > 0.5; // a texel under a wall looks out of it
  for (int i = 0; i < 34; i++) {
    if (cell == last) break;
    if (next.x < next.y) { next.x += gap.x; cell.x += way.x; } else { next.y += gap.y; cell.y += way.y; }
    if (cell == last) break;
    float wall = wallAt(cell);
    if (wall > 0.5) { if (!inside) return 0.0; } else inside = false;
  }
  return 1.0;
}`;
const quadVertex = `
varying vec2 vAt;
uniform vec4 uArea;
void main() {
  vAt = uArea.xy + uv * uArea.zw;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export class LanternField {
  constructor(scene) {
    this.scene = scene;
    this.camera = new THREE.Camera();
    this.walls = { uWalls: { value: null }, uGrid: { value: new THREE.Vector2(1, 1) } };
    const plane = new THREE.PlaneGeometry(2, 2);
    this.lampMaterial = new THREE.ShaderMaterial({
      uniforms: {
        ...this.walls,
        uArea: { value: new THREE.Vector4() },
        uCenter: { value: new THREE.Vector2() },
        uFigures: { value: Array.from({ length: FIGURES }, () => new THREE.Vector3()) },
        uCount: { value: 0 },
      },
      vertexShader: quadVertex,
      fragmentShader: `
        varying vec2 vAt;
        uniform vec2 uCenter;
        uniform vec3 uFigures[${FIGURES}];
        uniform int uCount;
        ${GRID}
        void main() {
          vec2 d = uCenter - vAt;
          if (dot(d, d) > 110.0) { gl_FragColor = vec4(0.0, 1.0, 0.0, 1.0); return; }
          // Four points on the flame give the shadows a soft edge.
          vec2 side = normalize(vec2(-d.y, d.x) + 1e-5) * 0.13;
          float seen = (clearPath(vAt, uCenter + side) + clearPath(vAt, uCenter - side)
            + clearPath(vAt, uCenter + side * 0.35) + clearPath(vAt, uCenter - side * 0.35)) * 0.25;
          float open = 1.0;
          float squared = max(dot(d, d), 1e-4);
          for (int i = 0; i < ${FIGURES}; i++) {
            if (i >= uCount) break;
            vec2 to = uFigures[i].xy - vAt;
            float r = uFigures[i].z;
            float t = clamp(dot(to, d) / squared, 0.0, 1.0);
            float off = length(to - d * t);
            float back = length(to);
            float reach = length(uFigures[i].xy - uCenter) * 1.5 + 0.5; // the lantern hangs above them
            float soft = 0.06 + back * 0.1;
            float shadow = (1.0 - smoothstep(r - soft, r + soft, off)) * (1.0 - smoothstep(reach * 0.35, reach, back));
            open *= 1.0 - shadow * 0.9;
          }
          gl_FragColor = vec4(seen, open, 0.0, 1.0);
        }`,
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.cornerMaterial = new THREE.ShaderMaterial({
      uniforms: { ...this.walls, uArea: { value: new THREE.Vector4() } },
      vertexShader: quadVertex,
      fragmentShader: `
        varying vec2 vAt;
        ${GRID}
        void main() {
          vec2 cell = floor(vAt + 0.5);
          float nearest = 1.0, crowd = 0.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 other = cell + vec2(float(x), float(y));
            if (wallAt(other) < 0.5) continue;
            vec2 edge = max(abs(vAt - other) - 0.5, 0.0);
            float d = length(edge);
            nearest = min(nearest, d);
            crowd += max(0.0, 1.0 - d);
          }
          float shade = wallAt(cell) > 0.5 ? 0.8 : 1.0 - 0.5 * exp(-nearest * 5.0) - 0.03 * crowd;
          gl_FragColor = vec4(0.0, 0.0, 0.0, shade);
        }`,
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.torchMaterial = new THREE.ShaderMaterial({
      uniforms: { ...this.walls, uArea: { value: new THREE.Vector4() } },
      vertexShader: `
        attribute vec2 torch;
        varying vec2 vAt;
        varying vec2 vTorch;
        uniform vec4 uArea;
        void main() {
          vTorch = torch;
          vAt = torch + position.xy * ${TORCH_REACH.toFixed(1)};
          gl_Position = vec4((vAt - uArea.xy) / uArea.zw * 2.0 - 1.0, 0.0, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vAt;
        varying vec2 vTorch;
        ${GRID}
        void main() {
          vec2 d = vTorch - vAt;
          float far = length(d) / ${TORCH_REACH.toFixed(1)};
          if (far >= 1.0) discard;
          vec2 side = normalize(vec2(-d.y, d.x) + 1e-5) * 0.12;
          float seen = (clearPath(vAt, vTorch + side) + clearPath(vAt, vTorch - side) + clearPath(vAt, vTorch)) / 3.0;
          float fade = 1.0 - far * far;
          float power = fade * fade / (1.0 + far * far * 9.0) * seen;
          gl_FragColor = vec4(vec3(0.42, 0.19, 0.062) * power, 0.0);
        }`,
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.lampQuad = new THREE.Mesh(plane, this.lampMaterial);
    this.cornerQuad = new THREE.Mesh(plane, this.cornerMaterial);
    this.torchQuads = new THREE.Mesh(new THREE.BufferGeometry(), this.torchMaterial);
    for (const mesh of [this.lampQuad, this.cornerQuad, this.torchQuads]) mesh.frustumCulled = false;
    this.torchQuads.renderOrder = 1;
    this.lampScene = new THREE.Scene().add(this.lampQuad);
    this.glowScene = new THREE.Scene().add(this.cornerQuad, this.torchQuads);
    const target = (w, h) => new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: false });
    this.target = target;
    this.lamp = target(LAMP_TILES * TEXELS, LAMP_TILES * TEXELS);
    this.glow = null;
    this.torches = [];
    this.occluders = [];
    this.lampKey = "";
    this.lampDraws = 0;
    this.buildFlames();
  }
  /* Iron brackets with a burning head: two instanced draws for every torch. */
  buildFlames() {
    const bracket = new THREE.CylinderGeometry(0.035, 0.02, 0.34, 7);
    bracket.translate(0, -0.12, 0);
    this.brackets = new THREE.InstancedMesh(bracket, new THREE.MeshBasicMaterial({ color: 0x2a1c12 }), 96);
    this.flameTime = { value: 0 };
    const flame = new THREE.PlaneGeometry(1, 1);
    this.flameMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: this.flameTime },
      vertexShader: `
        varying vec2 vUv;
        varying float vSeed;
        void main() {
          vUv = uv * 2.0 - 1.0;
          vec4 middle = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vSeed = fract(sin(dot(middle.xz, vec2(12.9, 78.2))) * 437.5) * 6.28;
          float size = length(instanceMatrix[0].xyz);
          vec4 view = viewMatrix * middle;
          view.xy += position.xy * size;
          view.z += 0.12; // clear of the wall it hangs on
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        varying vec2 vUv;
        varying float vSeed;
        uniform float uTime;
        void main() {
          vec2 p = vUv * vec2(1.0, 1.0);
          float t = uTime * 5.0 + vSeed;
          float up = clamp((p.y + 0.28) / 0.75, 0.0, 1.0);
          p.x += (sin(t + p.y * 7.0) * 0.05 + sin(t * 1.7 + p.y * 13.0) * 0.025) * up;
          float width = 0.17 * sqrt(max(0.0, 1.0 - up)) * smoothstep(-0.3, -0.12, p.y);
          float body = (1.0 - smoothstep(width * 0.35, width + 0.001, abs(p.x))) * step(-0.29, p.y);
          float halo = pow(max(0.0, 1.0 - length(vUv - vec2(0.0, -0.05))), 2.6);
          vec3 fire = mix(vec3(1.0, 0.82, 0.42), vec3(1.0, 0.34, 0.06), up) * body * 1.2;
          gl_FragColor = vec4(fire + vec3(1.0, 0.42, 0.12) * halo * (0.36 + 0.03 * sin(t * 2.3)), 1.0);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.flames = new THREE.InstancedMesh(flame, this.flameMaterial, 96);
    this.flames.renderOrder = 4;
    for (const mesh of [this.brackets, this.flames]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.raycast = () => {}; // clicks pass through to the wall
      this.scene.add(mesh);
    }
  }
  /*
   * Explored walls changed: rebuild the grid, choose torch spots and redraw
   * the glow map. Torches hang only on known walls beside known floor, so they
   * never hint at anything unexplored.
   */
  setLevel(state, active) {
    this.active = active;
    this.torches = [];
    if (!active) {
      this.placeTorches(null);
      return;
    }
    const w = state.width, h = state.height;
    if (!this.cells || this.cells.length !== w * h) {
      this.cells = new Uint8Array(w * h);
      this.walls.uWalls.value?.dispose();
      const map = new THREE.DataTexture(this.cells, w, h, THREE.RedFormat);
      map.unpackAlignment = 1;
      this.walls.uWalls.value = map;
      this.walls.uGrid.value.set(w, h);
      this.glow?.dispose();
      this.glow = this.target(w * TEXELS, h * TEXELS);
    }
    this.cells.fill(0);
    const open = new Set();
    for (const t of state.tiles) {
      if (t.wall) this.cells[t.y * w + t.x] = 255;
      else if (!t.id) open.add(t.y * w + t.x);
    }
    this.walls.uWalls.value.needsUpdate = true;
    // One candidate wall in every 4 x 3 patch, so torches keep their distance.
    for (let py = 0; py < h; py += 3)
      for (let px = 0; px < w; px += 4) {
        const seed = px * 3.7 + state.level * 17.3;
        const x = px + Math.floor(noise(seed, py) * 4), y = py + Math.floor(noise(py + 0.5, seed) * 3);
        if (x >= w || y >= h || !this.cells[y * w + x]) continue;
        // South faces first: the camera starts looking north.
        for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0]]) {
          const fx = x + dx, fy = y + dy;
          if (fx < 0 || fx >= w || fy >= h || !open.has(fy * w + fx)) continue;
          this.torches.push({ x: x + dx * 0.56, z: y + dy * 0.56, dx, dz: dy, wall: y * 128 + x });
          break;
        }
      }
    this.torches.length = Math.min(this.torches.length, 96);
    const position = [], torch = [], index = [];
    this.torches.forEach((t, i) => {
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        position.push(a, b, 0);
        torch.push(t.x + t.dx * 0.08, t.z + t.dz * 0.08);
      }
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("torch", new THREE.Float32BufferAttribute(torch, 2));
    geometry.setIndex(index);
    this.torchQuads.geometry.dispose();
    this.torchQuads.geometry = geometry;
    this.torchQuads.visible = index.length > 0;
    this.glowDirty = true;
    this.lampKey = "";
  }
  /* Hang the torches; one on a wall lowered for the camera is taken down. */
  placeTorches(heightOf) {
    const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const at = new THREE.Vector3(), size = new THREE.Vector3();
    let n = 0;
    for (const t of heightOf ? this.torches : []) {
      if (heightOf(t.wall) <= WALL_CUT) continue;
      q.setFromEuler(e.set(t.dz * 0.4, 0, -t.dx * 0.4));
      this.brackets.setMatrixAt(n, matrix.compose(at.set(t.x, 0.72, t.z), q, size.setScalar(1)));
      this.flames.setMatrixAt(n, matrix.compose(at.set(t.x + t.dx * 0.07, 0.9, t.z + t.dz * 0.07), q.identity(), size.setScalar(0.85)));
      n++;
    }
    this.brackets.count = this.flames.count = n;
    this.brackets.visible = this.flames.visible = n > 0;
    this.brackets.instanceMatrix.needsUpdate = this.flames.instanceMatrix.needsUpdate = true;
  }
  /* Redraw whichever map is out of date. `figures` are {x, z, r}. */
  update(renderer, center, figures, time) {
    this.flameTime.value = time;
    if (!this.active) return;
    const cx = center.x, cz = center.z;
    let key = `${cx.toFixed(2)},${cz.toFixed(2)}`;
    const near = this.lampMaterial.uniforms.uFigures.value;
    let count = 0;
    for (const f of figures) {
      if (count === FIGURES) break;
      const d = Math.hypot(f.x - cx, f.z - cz);
      if (d > 10 || d < 0.3) continue;
      near[count++].set(f.x, f.z, f.r);
      key += `|${f.x.toFixed(2)},${f.z.toFixed(2)}`;
    }
    if (!this.glowDirty && key === this.lampKey) return;
    this.lampKey = key;
    this.lampDraws++;
    const previous = renderer.getRenderTarget();
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    if (this.glowDirty) {
      this.glowDirty = false;
      const { x: w, y: h } = this.walls.uGrid.value;
      for (const m of [this.cornerMaterial, this.torchMaterial]) m.uniforms.uArea.value.set(-0.5, -0.5, w, h);
      renderer.setRenderTarget(this.glow);
      renderer.render(this.glowScene, this.camera);
      caveUniforms.uGlowMap.value = this.glow.texture;
      caveUniforms.uGlowRect.value.set(-0.5, -0.5, 1 / w, 1 / h);
    }
    const x0 = cx - LAMP_TILES / 2, z0 = cz - LAMP_TILES / 2;
    const u = this.lampMaterial.uniforms;
    u.uArea.value.set(x0, z0, LAMP_TILES, LAMP_TILES);
    u.uCenter.value.set(cx, cz);
    u.uCount.value = count;
    renderer.setRenderTarget(this.lamp);
    renderer.render(this.lampScene, this.camera);
    renderer.setRenderTarget(previous);
    renderer.autoClear = clear;
    caveUniforms.uLampMap.value = this.lamp.texture;
    caveUniforms.uLampRect.value.set(x0, z0, 1 / LAMP_TILES, 1 / LAMP_TILES);
  }
  /* The GL context went away: drop its handles and redraw everything later. */
  release() {
    this.lamp.dispose();
    this.glow?.dispose();
    this.walls.uWalls.value?.dispose();
    for (const m of [this.lampMaterial, this.cornerMaterial, this.torchMaterial]) m.dispose();
    for (const q of [this.lampQuad, this.cornerQuad, this.torchQuads]) q.geometry.dispose();
    if (this.walls.uWalls.value) this.walls.uWalls.value.needsUpdate = true;
    this.glowDirty = true;
    this.lampKey = "";
  }
}
