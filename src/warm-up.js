import * as THREE from "three";
import { FINISH } from "./kit.js";
import { prepareCreature, creatureSpecies } from "./creatures.js";
import { mat, surface, surfaceBasic, surfaceTextures } from "./materials.js";

/*
 * Get the slow first-time work out of the way while nothing is happening: send
 * the pictures to the graphics card, build the cave shaders and sculpt the
 * creatures, one small job per idle moment. Without it the first step into
 * the caves, and the first sight of each creature, would drop frames.
 */
export class WarmUp {
  constructor(world) {
    this.world = world;
    this.jobs = [];
    this.sculpted = false;
  }
  /* Queue whatever this quality and graphics context still lack. */
  start() {
    const { renderer } = this.world;
    this.stop();
    this.jobs = surfaceTextures().map((texture) => () => renderer.initTexture(texture));
    this.jobs.push(() => this.caveShaders());
    if (!this.sculpted) {
      for (const id of creatureSpecies()) this.jobs.push(() => prepareCreature(id));
      this.jobs.push(() => (this.sculpted = true));
    }
    this.next();
  }
  next() {
    if (!this.jobs.length) return;
    const run = () => {
      this.handle = null;
      const world = this.world;
      if (world.disposed || world.lost) return;
      // Never while something moves in the game; the title only drifts.
      if (!world.state || (!world.hasMotion && !world.cameraLive)) this.jobs.shift()();
      this.next();
    };
    const idle = typeof requestIdleCallback === "function";
    this.handle = idle ? requestIdleCallback(run, this.world.state ? {} : { timeout: 400 }) : setTimeout(run, 50);
    this.cancel = (handle) => (idle ? cancelIdleCallback(handle) : clearTimeout(handle));
  }
  stop() {
    if (this.handle != null) this.cancel(this.handle);
    this.handle = null;
    this.jobs = [];
  }
  /*
   * Draw one of everything in a stand-in cave with the same lights, fog and
   * output as the real one. A driver finishes building a shader only when it is
   * first drawn with, so compiling alone is not enough. Two pixels are touched
   * and the real scene is drawn over them before the browser shows anything.
   */
  caveShaders() {
    const { renderer, composer, environments, quality } = this.world;
    const cave = new THREE.Scene();
    cave.fog = new THREE.FogExp2(0, 0);
    cave.environment = environments?.cave.texture ?? null;
    cave.add(new THREE.HemisphereLight());
    const shape = new THREE.BoxGeometry(1, 1, 1);
    const count = shape.attributes.position.count;
    shape.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(1), 3));
    const parts = [];
    for (const material of Object.values(FINISH)) parts.push(new THREE.Mesh(shape, material));
    for (const material of [mat(0xffffff), mat(0xffffff, { flatShading: true }), surface("block", 0xffffff), surface("wood", 0xffffff)])
      parts.push(new THREE.Mesh(shape, material));
    for (const kind of ["floor", "wall", "lava", "rock"]) parts.push(new THREE.InstancedMesh(shape, surfaceBasic(kind, 0xffffff), 1));
    cave.add(...parts);
    for (const part of parts) {
      part.frustumCulled = false;
      part.setMatrixAt?.(0, new THREE.Matrix4());
    }
    const eye = new THREE.PerspectiveCamera(40, 1, 0.1, 10);
    eye.position.set(0, 1, 3);
    eye.lookAt(0, 0, 0);
    const cinematic = quality === "cinematic" && composer;
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setRenderTarget(cinematic ? composer.renderTarget1 : null);
    if (!cinematic) {
      renderer.setScissor(0, 0, 2, 2);
      renderer.setScissorTest(true);
    }
    renderer.render(cave, eye);
    renderer.setScissorTest(false);
    renderer.setRenderTarget(null);
    renderer.autoClear = autoClear;
    if (!cinematic) this.world.draw();
    parts.forEach((part) => part.isInstancedMesh && part.dispose());
    shape.dispose();
  }
}
