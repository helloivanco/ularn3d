import * as THREE from "three";

/*
 * Pooled impact particles: weapon sparks, death puffs and spell bursts.
 * One additive point cloud with a fixed buffer, so a flurry of hits never
 * allocates or adds draw calls. Purely visual.
 */
const LIMIT = 320;

function softDot() {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2);
      const a = d >= 1 ? 0 : Math.pow(1 - d, 2);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export class Impacts {
  constructor(scene) {
    this.position = new Float32Array(LIMIT * 3);
    this.color = new Float32Array(LIMIT * 3);
    this.size = new Float32Array(LIMIT);
    this.velocity = new Float32Array(LIMIT * 3);
    this.life = new Float32Array(LIMIT);
    this.age = new Float32Array(LIMIT).fill(1);
    this.gravity = new Float32Array(LIMIT);
    this.grow = new Float32Array(LIMIT);
    this.next = 0;
    this.active = 0;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("color", new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("size", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setDrawRange(0, LIMIT);
    this.material = new THREE.PointsMaterial({
      size: 1, map: softDot(), vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false,
    });
    // Per-particle size: scale the built-in point size by an attribute.
    this.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("uniform float size;", "uniform float size;\nattribute float particleSize;")
        .replace("gl_PointSize = size;", "gl_PointSize = size * particleSize;");
    };
    this.material.customProgramCacheKey = () => "impacts-v1";
    geometry.setAttribute("particleSize", geometry.getAttribute("size"));
    geometry.deleteAttribute("size");
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.visible = false;
    scene.add(this.points);
  }
  emit(at, { count = 12, color = 0xffd08a, speed = 2.2, up = 1.6, life = 0.45, size = 0.09, gravity = 6, grow = 0, spread = 1, y = 0.45 } = {}) {
    const c = new THREE.Color(color);
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % LIMIT;
      const a = Math.random() * Math.PI * 2;
      const r = (0.35 + Math.random() * 0.65) * speed * spread;
      this.position[i * 3] = at.x + (Math.random() - 0.5) * 0.12;
      this.position[i * 3 + 1] = y + (Math.random() - 0.5) * 0.15;
      this.position[i * 3 + 2] = at.y + (Math.random() - 0.5) * 0.12;
      this.velocity[i * 3] = Math.cos(a) * r;
      this.velocity[i * 3 + 1] = up * (0.4 + Math.random() * 0.8);
      this.velocity[i * 3 + 2] = Math.sin(a) * r;
      const v = 0.75 + Math.random() * 0.5;
      this.color[i * 3] = c.r * v;
      this.color[i * 3 + 1] = c.g * v;
      this.color[i * 3 + 2] = c.b * v;
      this.size[i] = size * (0.6 + Math.random() * 0.8);
      this.life[i] = life * (0.7 + Math.random() * 0.6);
      this.age[i] = 0;
      this.gravity[i] = gravity;
      this.grow[i] = grow;
    }
    this.points.visible = true;
    this.active = LIMIT;
  }
  /* Steel-on-flesh sparks where a blow lands. */
  hit(at) {
    this.emit(at, { count: 14, color: 0xffd7a0, speed: 2.6, up: 1.8, life: 0.32, size: 0.07, gravity: 9 });
    this.emit(at, { count: 4, color: 0xff7a4a, speed: 1.2, up: 1.0, life: 0.25, size: 0.13, gravity: 4 });
  }
  /* A creature falls: bright spirit motes rise from a ring of kicked-up dust. */
  death(at) {
    this.emit(at, { count: 26, color: 0xd8f0ff, speed: 0.55, up: 2.0, life: 0.95, size: 0.15, gravity: -0.8, y: 0.35 });
    this.emit(at, { count: 14, color: 0xc8b48a, speed: 1.6, up: 0.25, life: 0.55, size: 0.22, gravity: 1.5, grow: 0.9, y: 0.08 });
  }
  /* A burst in the spell's own color where it lands. */
  spell(at, color) {
    this.emit(at, { count: 22, color, speed: 2.0, up: 1.2, life: 0.5, size: 0.11, gravity: 2.5 });
  }
  update(dt) {
    if (!this.points.visible) return false;
    let alive = 0;
    for (let i = 0; i < LIMIT; i++) {
      if (this.age[i] >= 1) {
        if (this.size[i]) this.size[i] = 0;
        continue;
      }
      alive++;
      this.age[i] += dt / this.life[i];
      const fade = Math.max(0, 1 - this.age[i]);
      this.velocity[i * 3 + 1] -= this.gravity[i] * dt;
      this.velocity[i * 3] *= 1 - dt * 2.2;
      this.velocity[i * 3 + 2] *= 1 - dt * 2.2;
      this.position[i * 3] += this.velocity[i * 3] * dt;
      this.position[i * 3 + 1] = Math.max(0.02, this.position[i * 3 + 1] + this.velocity[i * 3 + 1] * dt);
      this.position[i * 3 + 2] += this.velocity[i * 3 + 2] * dt;
      this.size[i] = Math.max(0, this.size[i] * (1 + this.grow[i] * dt) * (fade > 0.02 ? 1 : 0));
      this.color[i * 3] *= 1 - dt * 1.6;
      this.color[i * 3 + 1] *= 1 - dt * 1.6;
      this.color[i * 3 + 2] *= 1 - dt * 1.6;
    }
    const geometry = this.points.geometry;
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;
    geometry.attributes.particleSize.needsUpdate = true;
    if (!alive) this.points.visible = false;
    return alive > 0;
  }
  clear() {
    this.age.fill(1);
    this.size.fill(0);
    this.points.visible = false;
  }
  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.material.map?.dispose();
    this.material.dispose();
  }
}
