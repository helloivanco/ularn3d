import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mat, surface, surfaceLambert, surfaceBasic, noise, setTextureAnisotropy, onSurfaceLoaded, surfaceTextures } from "./materials.js";
import { monsterSprite, faceMonster, monsterArtMetrics, releaseMonsterArtResources } from "./monster-art.js";
import { itemSprite, faceItem, itemArtMetrics, releaseItemArtResources } from "./item-art.js";
import { CombatEffects } from "./combat-effects.js";
import { creatureModel, animateCreature } from "./creatures.js";
import { lootModel, animateLoot } from "./loot.js";
import { Impacts } from "./impacts.js";
import { caveUniforms, CAVE_SHADE } from "./cave-shade.js";
import { WarmUp } from "./warm-up.js";
import { releaseGrain } from "./kit.js";
import { LanternField } from "./lantern-field.js";
import { skyDome, reflectionScene, HAZE, SUN } from "./sky.js";
import { Outskirts, lawnDetails, townWallworks } from "./outskirts.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { VignetteShader } from "three/addons/shaders/VignetteShader.js";
import { wallHeight, hidesFocus, FOCUS_REACH, WALL_CUT, WALL_FULL } from "./wall-cut.js";
import {
  box,
  block,
  orb,
  hero,
  building,
  itemModel,
  monsterModel,
  ring,
  fillWieldedWeapon,
  LANDMARK_NAMES,
} from "./models.js";

const UP = new THREE.Vector3(0, 1, 0);
const FLOOR_LIMIT = 40 * 32;
/* Radius of the shadow a solid object throws in the lantern light, by engine id. */
const SHADE = { 1: 0.32, 2: 0.26, 7: 0.36, 8: 0.24, 11: 0.24, 17: 0.36, 44: 0.27, 79: 0.26 };
/* North-aligned default: pure +Z offset looks toward game north (−Z / −map Y). */
const GAME_CAMERA_Y = 15.5;
const GAME_CAMERA_DIST = Math.hypot(2.8, 8.5);
const GAME_CAMERA = new THREE.Vector3(0, GAME_CAMERA_Y, GAME_CAMERA_DIST);
const CAMERA_PREF_KEY = "ularn3d.camera";
const northCameraOffset = (radius = GAME_CAMERA_DIST, elevationY = GAME_CAMERA_Y) => {
  const horiz = Math.max(5, Math.min(46, radius));
  const y = Math.max(4, Math.min(40, elevationY));
  return new THREE.Vector3(0, y, horiz);
};
const readCameraPrefs = () => {
  try {
    const raw = localStorage.getItem(CAMERA_PREF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const radius = Number(parsed.radius);
    const elevation = Number(parsed.elevation);
    if (!Number.isFinite(radius) || !Number.isFinite(elevation)) return null;
    return { radius, elevation };
  } catch {
    return null;
  }
};
const writeCameraPrefs = (offset) => {
  try {
    const radius = Math.hypot(offset.x, offset.z);
    localStorage.setItem(
      CAMERA_PREF_KEY,
      JSON.stringify({ radius, elevation: offset.y }),
    );
  } catch {}
};
function destroy(group) {
  group.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    if (o.isInstancedMesh) o.dispose();
    if (o.isSprite) {
      o.material.map?.dispose();
      o.material.dispose();
    }
  });
  group.clear();
}
function batch(group, { castShadow = true } = {}) {
  group.updateMatrixWorld(true);
  const sets = new Map(),
    sprites = [];
  group.traverse((o) => {
    if (o.isSprite) {
      sprites.push(o);
      return;
    }
    if (!o.isMesh) return;
    const key = o.material.uuid;
    if (!sets.has(key)) sets.set(key, { material: o.material, geometries: [] });
    sets
      .get(key)
      .geometries.push(
        (o.geometry.index
          ? o.geometry.toNonIndexed()
          : o.geometry.clone()
        ).applyMatrix4(o.matrixWorld),
      );
  });
  group.clear();
  for (const { material, geometries } of sets.values()) {
    const merged = mergeGeometries(geometries);
    geometries.forEach((g) => g.dispose());
    const m = new THREE.Mesh(merged, material);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    group.add(m);
  }
  sprites.forEach((s) => group.add(s));
}
function label(text) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 100;
  const c = canvas.getContext("2d");
  c.fillStyle = "#102226dc";
  c.beginPath();
  c.roundRect(4, 16, 504, 64, 10);
  c.fill();
  c.strokeStyle = "#cfb78270";
  c.lineWidth = 2;
  c.stroke();
  c.font = "26px Georgia";
  c.textAlign = "center";
  c.fillStyle = "#ebd7a8";
  c.fillText(text, 256, 58);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  s.scale.set(2.35, 0.46, 1);
  s.position.y = 3.7;
  s.renderOrder = 10;
  return s;
}

export class World {
  constructor(container, onTile, onHover) {
    this.container = container;
    this.onTile = onTile;
    this.onHover = onHover;
    this.state = null;
    this.level = null;
    this.objects = new Map();
    this.monsters = new Map();
    this.tick = 0;
    this.lastPlayer = null;
    this.pointers = new Map();
    this.gesture = false;
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.lost = false;
    this.wallCells = [];
    this.lamps = [];
    this.lastTime = performance.now();
    this.activeUntil = this.lastTime + 1000;
    this.renderedFrames = 0;
    this.paused = false;
    this.disposed = false;
    this.events = new AbortController();
    this.quality = "balanced";
    try {
      this.quality = localStorage.getItem("ularn3d.quality") || this.quality;
    } catch {}
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(HAZE);
    this.scene.fog = new THREE.FogExp2(HAZE, 0.0085);
    this.sky = skyDome();
    this.scene.add(this.sky);
    this.camera = new THREE.PerspectiveCamera(
      37,
      innerWidth / innerHeight,
      0.1,
      240,
    );
    this.camera.position.set(13, 17, 19);
    this.renderer = new THREE.WebGLRenderer({
      // MSAA on every tier: crisp model edges are part of the look. The
      // resolution governor below protects frame time on weaker GPUs instead.
      antialias: true,
      powerPreference: "high-performance",
      stencil: false,
      failIfMajorPerformanceCaveat: false,
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.info.autoReset = false;
    // Asking after each shader's errors makes the browser wait for it to build.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);
    this.environments = null;
    this.resolutionScale = 1;
    this.governor = { window: [], live: false, calm: 0 };
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    setTextureAnisotropy(Math.min(8, maxAniso));
    onSurfaceLoaded(() => this.invalidate());
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, {
      enableDamping: !this.reduced,
      dampingFactor: 0.075,
      maxPolarAngle: Math.PI * 0.43,
      minPolarAngle: 0.3,
      minDistance: 5,
      maxDistance: 46,
      enablePan: false,
    });
    this.ambient = new THREE.HemisphereLight(0xc4e4eb, 0x32422c, 1.65);
    this.scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight(0xffd499, 3.9);
    this.sun.position.copy(SUN).multiplyScalar(34);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(this.quality === "cinematic" ? 2048 : 1024, this.quality === "cinematic" ? 2048 : 1024);
    Object.assign(this.sun.shadow.camera, {
      left: -20,
      right: 20,
      top: 20,
      bottom: -20,
      near: 1,
      far: 80,
    });
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun, this.sun.target);
    this.fill = new THREE.DirectionalLight(0x78b9cf, 1.1);
    this.fill.position.set(10, 10, -10);
    this.scene.add(this.fill);
    this.field = new LanternField(this.scene);
    this.terrain = new THREE.Group();
    this.props = new THREE.Group();
    this.actors = new THREE.Group();
    this.scene.add(this.terrain, this.props, this.actors);
    this.effects = new CombatEffects(this.scene);
    this.impacts = new Impacts(this.scene);
    // Thin aim-assist spokes shown while a spell waits for a direction.
    const aimPositions = new Float32Array(8 * 2 * 3);
    const dirs = [
      [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1],
    ];
    for (let i = 0; i < 8; i++) {
      const [dx, dy] = dirs[i];
      aimPositions.set([0, 0.04, 0, dx * 3.2, 0.04, dy * 3.2], i * 6);
    }
    const aimGeo = new THREE.BufferGeometry();
    aimGeo.setAttribute("position", new THREE.BufferAttribute(aimPositions, 3));
    this.aimGrid = new THREE.LineSegments(
      aimGeo,
      new THREE.LineBasicMaterial({
        color: 0xd8e6ef,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }),
    );
    this.aimGrid.visible = false;
    this.aimGrid.frustumCulled = false;
    this.scene.add(this.aimGrid);
    const floorGeo = new THREE.BoxGeometry(1, 0.18, 1);
    this.floor = new THREE.InstancedMesh(
      floorGeo,
      surface("path", 0xffffff),
      FLOOR_LIMIT,
    );
    this.floor.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.floor.count = 0;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
    // Grass tiles meet edge to edge so the lawn reads as one field.
    this.grassFloor = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.002, 0.18, 1.002),
      surface("grass", 0xffffff),
      FLOOR_LIMIT,
    );
    this.grassFloor.count = 0;
    this.grassFloor.receiveShadow = true;
    this.scene.add(this.grassFloor);
    const wallGeo = new THREE.BoxGeometry(1, 1, 1);
    this.walls = new THREE.InstancedMesh(
      wallGeo,
      surface("masonry", 0x99aba7),
      FLOOR_LIMIT,
    );
    this.caps = new THREE.InstancedMesh(
      wallGeo,
      surface("masonry", 0xb2bbad),
      FLOOR_LIMIT,
    );
    for (const mesh of [this.walls, this.caps]) {
      mesh.count = 0;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh);
    }
    this.player = hero();
    this.player.visible = false;
    this.bindHero();
    this.scene.add(this.player);
    this.playerLight = new THREE.PointLight(0xffc172, 6, 8, 2);
    this.playerLight.visible = false;
    this.playerLight.intensity = 0;
    this.scene.add(this.playerLight);
    this.wallHeightAt = [];
    this.wallLayout = 0;
    this.wallLayoutKey = null;
    this.structureKey = null;
    this.shadowUpdates = 0;
    this.torchLights = Array.from({ length: 6 }, () => {
      const l = new THREE.PointLight(0xffa64c, 0, 6, 2);
      this.scene.add(l);
      return l;
    });
    this.marker = new THREE.Group();
    ring(this.marker, 0xf0d491, 0.46, 0.018);
    this.marker.visible = false;
    this.scene.add(this.marker);
    // Clear, slightly green water: the lake bed's sand and depth show through,
    // so the shore reads as shallows rather than a hole cut in the meadow.
    this.waterMaterial = mat(0x1d4a50, { metalness: 0.15, roughness: 0.17, transparent: true, opacity: 0.8, envMapIntensity: 3 });
    this.waterTime = { value: 0 };
    this.waterMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.waterTime = this.waterTime;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vRipple;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvRipple = (modelMatrix * vec4(transformed, 1.0)).xz;");
      // Crossing ripples bend the sky's reflection.
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vRipple;\nuniform float waterTime;")
        .replace("#include <normal_fragment_maps>", `
          vec2 slope = vec2(0.0);
          for (int i = 0; i < 5; i++) {
            float k = 1.3 + float(i) * 1.45, a = float(i) * 2.4;
            vec2 way = vec2(cos(a), sin(a));
            slope += way * cos(dot(vRipple, way) * k + waterTime * (0.7 + float(i) * 0.23)) * 0.055;
          }
          normal = normalize((viewMatrix * vec4(slope.x, 1.0, slope.y, 0.0)).xyz);`)
        .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.rgb = min(gl_FragColor.rgb, vec3(12.0));");
      shader.vertexShader = "uniform float waterTime;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ntransformed.z += sin(position.x*.4 + waterTime*.4)*.045 + cos(position.y*.6 + waterTime*.3)*.035;",
      );
    };
    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(250, 250, 4, 4),
      this.waterMaterial,
    );
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = -0.9;
    this.scene.add(this.water);
    const particles = new Float32Array(160 * 3);
    for (let i = 0; i < 160; i++) {
      particles[i * 3] = (noise(i, 1) - 0.5) * 30;
      particles[i * 3 + 1] = noise(i, 2) * 7;
      particles[i * 3 + 2] = (noise(i, 3) - 0.5) * 24;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.BufferAttribute(particles, 3));
    this.dust = new THREE.Points(
      pg,
      new THREE.PointsMaterial({
        color: 0xf1d8a0,
        size: 0.027,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      }),
    );
    this.scene.add(this.dust);
    this.burst = new THREE.Group();
    for (let i = 0; i < 14; i++) {
      const p = orb(this.burst, 0xeacd8d, 0, 0, 0, 0.035, {
        emissive: 0xffb653,
        emissiveIntensity: 3,
      });
      p.userData.velocity = new THREE.Vector3(
        (noise(i, 12) - 0.5) * 2,
        1 + noise(i, 13),
        (noise(i, 14) - 0.5) * 2,
      );
    }
    this.burst.visible = false;
    this.scene.add(this.burst);
    this.burstAge = 1;
    // Balanced never allocates UnrealBloomPass. Typical machines hitch on the
    // extra fullscreen passes even when the pass is flagged disabled.
    this.composer = null;
    this.bloom = null;
    this.ray = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.ground = new THREE.Plane(UP, 0);
    this.scratchMatrix = new THREE.Matrix4();
    this.scratchScale = new THREE.Vector3();
    this.scratchPosition = new THREE.Vector3();
    this.scratchColor = new THREE.Color();
    this.scratchOffset = new THREE.Vector3();
    this.scratchCam = new THREE.Vector3();
    this.lastCamQuat = new THREE.Quaternion();
    this.lastCamQuatValid = false;
    this.identityQ = new THREE.Quaternion();
    this.heldCameraOffset = null;
    this.pickHits = [];
    this.cameraLive = false;
    this.lampPool = [];
    this.billboards = [];
    this.lootProps = [];
    this.draining = [];
    this.torchBudget = 0;
    const canvas = this.renderer.domElement;
    const listen = (target, name, handler) => target.addEventListener(name, handler, { signal: this.events.signal });
    listen(canvas, "pointerdown", (e) => {
      this.cameraLive = true;
      this.invalidate();
      this.pointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        time: performance.now(),
        moved: e.button !== 0,
      });
      if (this.pointers.size > 1) this.gesture = true;
    });
    listen(canvas, "pointermove", (e) => {
      this.invalidate();
      const p = this.pointers.get(e.pointerId);
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) p.moved = true;
      if (p?.moved || this.gesture || this.pointers.size > 1) return;
      const tile = this.pick(e);
      this.marker.visible = !!tile;
      if (tile) this.marker.position.set(tile.x, 0, tile.y);
      this.onHover?.(tile, e); // the home-page preview has no hover handler
    });
    listen(canvas, "pointerup", (e) => {
      const p = this.pointers.get(e.pointerId);
      if (p && !p.moved && !this.gesture && performance.now() - p.time < 700) {
        const t = this.pick(e);
        if (t) this.onTile?.(t);
      }
      this.pointers.delete(e.pointerId);
      if (!this.pointers.size) this.gesture = false;
    });
    listen(canvas, "pointercancel", (e) => {
      this.pointers.delete(e.pointerId);
      if (!this.pointers.size) this.gesture = false;
    });
    listen(canvas, "pointerleave", () => {
      this.marker.visible = false;
      this.onHover?.(null);
      this.invalidate();
    });
    listen(canvas, "webglcontextlost", (e) => {
      e.preventDefault();
      this.lost = true;
      this.stopFrames();
      this.releaseLostResources();
      window.dispatchEvent(new Event("ularn:graphics-lost"));
    });
    listen(canvas, "webglcontextrestored", () => {
      this.environments = null;
      this.applyGpuQuality();
      this.lost = false;
      this.warmUp?.start();
      this.resize();
      this.invalidate();
      window.dispatchEvent(new Event("ularn:graphics-restored"));
    });
    listen(window, "resize", () => this.resize());
    listen(document, "visibilitychange", () => {
      if (document.hidden) this.stopFrames();
      else { this.lastTime = performance.now(); this.effects.clear(); this.invalidate(); }
    });
    listen(window, "ularn:combat", (event) => {
      const detail = event.detail;
      if (!this.state || detail?.level !== this.level || document.hidden) return;
      if (detail.kind === "weapon") {
        this.attackAge = 0;
        this.attackStartedAt = performance.now();
        const victim = detail.hit ? this.actorAt(detail.to) : null;
        if (victim) victim.userData.hurtAt = performance.now();
        if (detail.hit && !this.reduced) this.impacts.hit(detail.to);
      }
      if (detail.kind === "monster") {
        const attacker = this.actorAt(detail.from);
        if (attacker) {
          attacker.userData.lungeAt = performance.now();
          attacker.userData.yawTarget = Math.atan2(detail.to.x - detail.from.x, detail.to.y - detail.from.y);
        }
      }
      if (this.effects.event(detail, this.reduced) && detail.phase === "cast") { this.castAge = 0; this.castStartedAt = performance.now(); }
      if (detail.kind === "spell" && detail.phase === "impact" && detail.to && !this.reduced)
        this.impacts.spell(detail.to, this.effects.slots.find((slot) => slot.active)?.material.color.getHex() ?? 0x9fd8ff);
      if ((detail.kind === "weapon" || detail.phase === "cast") && detail.to && detail.from &&
        (detail.to.x !== detail.from.x || detail.to.y !== detail.from.y))
        this.player.rotation.y = Math.atan2(detail.to.x - detail.from.x, detail.to.y - detail.from.y) + Math.PI;
      this.invalidate();
    });
    this.controls.addEventListener("change", () => {
      if (!this.animating) this.invalidate();
    });
    this.controls.addEventListener("start", () => {
      this.cameraLive = true;
      this.invalidate();
    });
    this.controls.addEventListener("end", () => {
      this.cameraLive = false;
      this.captureCamera();
    });
    this.setQuality(this.quality, false);
    this.preview();
    this.ready = this.buildShaders();
    // Read-only graphics metrics make regressions measurable without a gameplay backdoor.
    // Development builds expose the world for scene inspection tools.
    if (import.meta.env?.DEV) window.__ularnWorld = this;
    window.ularnGraphics = Object.freeze({
      metrics: () => ({
        quality: this.quality,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        lights: this.scene.children.filter((o) => o.isLight && o.visible && o.intensity > 0).length,
        environment: !!this.scene.environment,
        shadowMap: this.sun.shadow.mapSize.x,
        antialias: true,
        pixelRatio: this.renderer.getPixelRatio(),
        resolutionScale: this.resolutionScale,
        bloom: !!(this.bloom && this.bloom.enabled && this.composer),
        composer: !!this.composer,
        ambient: this.ambient.intensity,
        sun: this.sun.intensity,
        fill: this.fill.intensity,
        playerLight: !!(this.playerLight.visible && this.playerLight.intensity),
        contextLost: this.lost,
        frameMs: this.frameMs || 0,
        renderedFrames: this.renderedFrames,
        frameLimit: this.frameLimit(),
        idle: performance.now() > this.activeUntil,
        suspended: document.hidden || this.paused || this.lost,
        cameraElevation: Math.atan2(this.camera.position.y - this.controls.target.y,
          Math.hypot(this.camera.position.x - this.controls.target.x, this.camera.position.z - this.controls.target.z)) * 180 / Math.PI,
        cameraYaw: Math.atan2(
          this.camera.position.x - this.controls.target.x,
          this.camera.position.z - this.controls.target.z,
        ) * 180 / Math.PI,
        cameraOffset: [
          this.camera.position.x - this.controls.target.x,
          this.camera.position.y - this.controls.target.y,
          this.camera.position.z - this.controls.target.z,
        ],
        fogDensity: this.scene.fog?.density ?? 0,
        caveShade: caveUniforms.uCaveAmount.value,
        sunVisible: !!(this.sun.visible && this.sun.intensity > 0),
        fillVisible: !!(this.fill.visible && this.fill.intensity > 0),
        pointLights: this.torchLights.filter((l) => l.visible && l.intensity > 0).length +
          (this.playerLight.visible && this.playerLight.intensity > 0 ? 1 : 0),
        monsterActors: this.monsters.size,
        propGroups: this.objects.size,
        floorInstances: this.floor.count + this.grassFloor.count,
        wallInstances: this.walls.count,
        shadowUpdates: this.shadowUpdates,
        wallCastShadow: this.walls.castShadow,
        floorReceiveShadow: this.floor.receiveShadow,
        floorMaterial: this.floor.material?.type || null,
        pixelRatio: this.renderer.getPixelRatio(),
        ...monsterArtMetrics(),
        ...itemArtMetrics(),
        ...this.effects.metrics(),
      }),
      beginExpeditionCamera: () => this.beginExpeditionCamera(),
      creatures: () => [...this.monsters.values()].map(({ mesh, species }) => ({
        uid: mesh.userData.uid, species, tile: { ...mesh.userData.tile },
        facing: { ...mesh.userData.facing }, art: mesh.userData.artPath ?? null,
        mirrored: mesh.userData.artwork?.scale.x < 0,
        model: mesh.userData.creature ? "sculpted" : mesh.userData.artPath ? "sprite" : "model",
        yaw: mesh.userData.yawTarget ?? null,
      })),
      props: () => [...this.objects.values()].flatMap(({ mesh }) => {
        const loot = mesh.userData.loot;
        if (loot) {
          let triangles = 0;
          loot.traverse((o) => { if (o.isMesh && o.name !== "contact-shadow") triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
          return [{
            tile: { ...mesh.userData.tile }, id: mesh.userData.itemId ?? loot.userData.itemId,
            arg: mesh.userData.itemArg ?? 0, model: "loot", look: loot.userData.look,
            triangles, floats: !!(loot.userData.loot.hover || loot.userData.loot.spin), art: null,
          }];
        }
        const art = mesh.userData.itemArt;
        if (!art) return [];
        const map = art.userData.artwork?.material?.map;
        const image = map?.image;
        let cornerAlpha = null;
        if (image?.getContext) {
          const ctx = image.getContext("2d");
          const a = ctx.getImageData(0, 0, 1, 1).data[3];
          const b = ctx.getImageData(image.width - 1, 0, 1, 1).data[3];
          cornerAlpha = Math.max(a, b);
        }
        return [{
          tile: { ...mesh.userData.tile },
          id: mesh.userData.itemId,
          arg: mesh.userData.itemArg ?? 0,
          art: art.userData.artPath,
          mirrored: art.userData.artwork?.scale.x < 0,
          stripped: !!map?.userData.stripped,
          cornerAlpha,
        }];
      }),
      landmarks: () => [...this.objects.values()].flatMap(({ mesh }) => [mesh, ...mesh.children]
        .filter((child) => child.userData.fountain || child.userData.stairDirection || child.userData.trapKind)
        .map((child) => ({
          tile: { ...mesh.userData.tile },
          fountain: child.userData.fountain,
          waterVisible: !!child.getObjectByName("fountain-water")?.visible,
          stairDirection: child.userData.stairDirection,
          stairBlocked: child.userData.stairBlocked,
          trapKind: child.userData.trapKind,
          elevatorDirection: child.userData.elevatorDirection,
          label: mesh.userData.landmarkLabel,
        }))),
      walls: () => {
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        return this.wallCells.map((tile, i) => {
          this.walls.getMatrixAt(i, this.scratchMatrix);
          this.scratchMatrix.decompose(position, quaternion, scale);
          return { x: tile.x, y: tile.y, height: scale.y };
        });
      },
      heroWeapon: () => ({
        id: this.heroWeapon?.userData?.weaponId ?? null,
        type: this.heroWeapon?.userData?.weaponType ?? null,
        meshes: this.heroWeapon?.children?.length ?? 0,
        hasArt: !!this.heroWeapon?.getObjectByName("weapon-art"),
      }),
    });
  }
  invalidate() {
    if (this.disposed) return;
    this.activeUntil = performance.now() + 1100;
    this.scheduleFrame();
  }
  /*
   * Adaptive resolution, aiming at 60 fps on any display. It judges the median
   * of back-to-back live frames, so a one-off shader compile never counts.
   * Sustained missed frames trim the pixel ratio a step; a few calm windows
   * later it steps back up, but not past a level that just failed.
   */
  governResolution(ms) {
    const g = this.governor;
    const now = performance.now();
    const live = !this.paused && (this.cameraLive || this.hasMotion || now <= this.activeUntil);
    if (!live || !g.live) {
      g.live = live;
      g.window = [];
      return;
    }
    (g.window ||= []).push(ms);
    if (g.window.length < 45) return;
    const median = g.window.sort((a, b) => a - b)[22];
    g.window = [];
    let scale = this.resolutionScale;
    if (median > 21.5 && scale > 0.55) {
      g.ceiling = scale;
      g.ceilingUntil = now + 20000;
      g.calm = 0;
      scale = Math.max(0.55, scale * 0.85);
    } else if (median < 18.5 && scale < 1) {
      g.calm = (g.calm || 0) + 1;
      const ceiling = now < (g.ceilingUntil || 0) ? g.ceiling * 0.999 : 1;
      if (g.calm >= 3 && scale / 0.85 <= ceiling + 1e-6) {
        scale = Math.min(1, scale / 0.85);
        g.calm = 0;
      }
    }
    if (scale === this.resolutionScale) return;
    this.resolutionScale = scale;
    this.renderer.setPixelRatio(this.targetPixelRatio * scale);
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
  }
  /*
   * Creatures and loot breathe between turns on Cinematic. Balanced stands
   * still once nothing moves, drawing no frames at all, as 1.3.19 did, so it
   * stays light on laptops and batteries.
   */
  ambientLife() {
    return this.quality !== "balanced" && !this.reduced && !this.paused && !!this.state &&
      (this.monsters.size > 0 || this.lootProps.length > 0);
  }
  frameLimit() {
    if (this.paused) return 4;
    const idle = performance.now() > this.activeUntil;
    if (this.state && (this.cameraLive || this.hasMotion || !idle)) return 60;
    if (this.ambientLife()) return 30;
    if (idle && this.state && this.quality === "balanced") return 0;
    return 12;
  }
  stopFrames() {
    clearTimeout(this.frameTimer);
    cancelAnimationFrame(this.frameRequest);
    this.frameTimer = this.frameRequest = null;
  }
  /*
   * Let the driver build the first scene's shaders side by side, off the main
   * thread, and draw once they are done. Drawing at once would build them one
   * after another with the page frozen.
   */
  async buildShaders() {
    if (!this.renderer.extensions.has("KHR_parallel_shader_compile")) return this.invalidate();
    this.building = true;
    try {
      await Promise.race([
        this.renderer.compileAsync(this.scene, this.camera),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
    } catch {} // the first frame builds whatever is missing
    this.building = false;
    this.invalidate();
  }
  scheduleFrame() {
    if (this.building || this.disposed || document.hidden || this.lost || this.frameTimer != null || this.frameRequest != null) return;
    const idle = performance.now() > this.activeUntil;
    const effectsActive = this.effects.slots.some((slot) => slot.active);
    if (idle && !this.hasMotion && !this.cameraLive && !effectsActive && !this.ambientLife() &&
      (this.quality === "balanced" || this.reduced || this.paused) && this.state) return;
    const live = !this.paused && !!this.state && (this.cameraLive || this.hasMotion || effectsActive || !idle);
    const fps = this.frameLimit() || 12;
    const delay = live ? 0 : Math.max(0, 1000 / fps - (performance.now() - this.lastTime));
    const kick = () => {
      this.frameRequest = requestAnimationFrame(() => {
        this.frameRequest = null;
        this.animate();
      });
    };
    if (delay > 0) {
      this.frameTimer = setTimeout(() => {
        this.frameTimer = null;
        kick();
      }, delay);
    } else kick();
  }
  setPaused(paused) {
    this.paused = !!paused;
    this.invalidate();
  }
  releaseLostResources(clearArtCache = false) {
    // Remove disposal listeners tied to the lost GL context before restoration.
    // Keep the CPU-side artwork: Three.js uploads it again on the next render.
    // Otherwise later level/quality changes try to delete stale WebKit handles.
    const geometries = new Set(),
      materials = new Set(),
      textures = new Set();
    this.scene.traverse((object) => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) {
        for (const material of Array.isArray(object.material)
          ? object.material
          : [object.material])
          materials.add(material);
      }
      if (object.isInstancedMesh) object.dispose();
    });
    for (const material of materials) {
      for (const value of Object.values(material))
        if (value?.isTexture) textures.add(value);
      material.dispose();
    }
    geometries.forEach((geometry) => geometry.dispose());
    textures.forEach((texture) => texture.dispose());
    releaseMonsterArtResources(clearArtCache);
    releaseItemArtResources(clearArtCache);
    this.sun.shadow.dispose();
    this.disposeComposer();
    this.dropEnvironments();
    surfaceTextures().forEach((texture) => texture.dispose());
    releaseGrain();
    this.field.release();
    this.scene.environment = null;
  }
  /* Once the pictures are in: prepare the caves and creatures between frames. */
  prepare() {
    (this.warmUp ||= new WarmUp(this)).start();
  }
  bindHero() {
    this.heroBody = this.player.getObjectByName("body");
    this.heroLeftLeg = this.player.getObjectByName("left-leg");
    this.heroRightLeg = this.player.getObjectByName("right-leg");
    this.heroWeapon = this.player.getObjectByName("weapon");
    this.heroCape = this.player.getObjectByName("cape");
    this.heroLeftArm = this.player.getObjectByName("left-arm");
    this.heroRightArm = this.player.getObjectByName("right-arm");
    this.heroHead = this.player.getObjectByName("head");
    if (this.heroBody) this.heroBody.userData.restY ??= this.heroBody.position.y;
    this.heroWeaponKey = null;
    this.heroShadow();
  }
  /* Balanced draws the town's shadows once, so a walking hero's would be left
   * behind; there the soft blob underfoot is enough. */
  heroShadow() {
    const cast = this.quality === "cinematic";
    this.player.traverse((o) => { if (o.isMesh) o.castShadow = cast && o.name !== "contact-shadow" && o.name !== "hero-ring"; });
  }
  syncHeroWeapon(state) {
    const grip = this.heroWeapon;
    if (!grip) return;
    const weapon = state?.weapon || { id: null, type: "unarmed", name: "bare hands" };
    const key = `${weapon.id ?? "none"}:${weapon.type}`;
    if (key === this.heroWeaponKey) return;
    this.heroWeaponKey = key;
    fillWieldedWeapon(grip, weapon);
    // Unique 3D grip meshes only — no tiny floor-art plate stuck on the blade.
  }
  /* What shiny things reflect: open sky in town, a torchlit cave below. */
  buildEnvironments() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const bake = (kind) => {
      const scene = reflectionScene(kind);
      const baked = pmrem.fromScene(scene, 0.02);
      scene.children[0].geometry.dispose();
      scene.children[0].material.dispose();
      return baked;
    };
    this.environments = { town: bake("town"), cave: bake("cave") };
    pmrem.dispose();
  }
  dropEnvironments() {
    if (this.environments) for (const baked of Object.values(this.environments)) baked.dispose();
    this.environments = null;
  }
  disposeComposer() {
    if (!this.composer) {
      this.bloom = null;
      return;
    }
    this.composer.passes.forEach((pass) => pass.dispose());
    this.composer.dispose();
    this.composer = null;
    this.bloom = null;
  }
  ensureComposer() {
    if (this.composer) return;
    const width = this.container.clientWidth || innerWidth;
    const height = this.container.clientHeight || innerHeight;
    // At 1.75x pixels and above the extra resolution already smooths edges;
    // 4x MSAA on top cost the richer town its frame budget (2x is plenty).
    const dense = Math.min(devicePixelRatio || 1, 2) >= 1.75;
    const target = new THREE.WebGLRenderTarget(width, height, { samples: dense ? 2 : 4, type: THREE.HalfFloatType });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // Half-res + weaker bloom: full-size UnrealBloomPass lags typical GPUs.
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, width * 0.5), Math.max(1, height * 0.5)),
      0.1,
      0.4,
      1.45,
    );
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.vignette = new ShaderPass(VignetteShader);
    this.vignette.uniforms.offset.value = 1.15;
    this.vignette.uniforms.darkness.value = 0.55;
    this.composer.addPass(this.vignette);
  }
  applyLevelLighting() {
    const cinematic = this.quality === "cinematic";
    const town = !this.state || this.state.level === 0;
    const volcano = this.state?.level > 15;
    if (town) {
      // A low warm sun against cool open shade.
      this.ambient.color.set(0xa9c6e2);
      this.ambient.groundColor.set(0x59603c);
      this.ambient.intensity = 1.6;
      this.sun.intensity = 5.4;
      this.fill.intensity = 0.35;
      this.sun.visible = true;
      this.fill.visible = true;
      if (this.scene.fog) this.scene.fog.density = 0.0085;
    } else {
      /* Dungeon light: ambient only, no directional/point lights or fog. The
       * hero's lantern and the wall torches (cave-shade.js, lantern-field.js)
       * light the cave and cast its shadows. */
      this.ambient.color.set(0xd9dde2);
      this.ambient.groundColor.set(0x5a5148);
      this.ambient.intensity = cinematic ? 1.85 : 1.7;
      this.sun.intensity = 0;
      this.fill.intensity = 0;
      this.sun.visible = false;
      this.fill.visible = false;
      if (this.scene.fog) this.scene.fog.density = 0;
    }
    if (this.state)
      this.fill.color.set(volcano ? 0xb54c35 : town ? 0x78b9cf : 0x8eb8c9);
    this.disablePointLights();
    this.applyEnvironmentLevel();
  }
  applyEnvironmentLevel() {
    if (!this.environments) return;
    const town = !this.state || this.state.level === 0;
    this.scene.environment = this.environments[town ? "town" : "cave"].texture;
    this.scene.environmentIntensity = town ? 0.5 : 0.9;
  }
  disablePointLights() {
    this.playerLight.visible = false;
    this.playerLight.intensity = 0;
    this.torchLights.forEach((light) => {
      light.visible = false;
      light.intensity = 0;
    });
  }
  applyGpuQuality() {
    const cinematic = this.quality === "cinematic";
    // Full resolution up to the screen's density (Cinematic 2×, Balanced 1.5×);
    // the governor trims it only while frames run long.
    this.targetPixelRatio = Math.min(devicePixelRatio || 1, cinematic ? 2 : 1.5);
    this.renderer.setPixelRatio(this.targetPixelRatio * this.resolutionScale);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Balanced draws the town's shadows once per visit, so their size is free.
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    if (cinematic) {
      this.ensureComposer();
      this.bloom.enabled = true;
    } else this.disposeComposer();
    this.torchBudget = 0;
    this.disablePointLights();
    // Image-based light gives sculpted creatures, the hero and loot their form
    // and sheen. It is the same everywhere and at every zoom; cave floors and
    // walls are unlit and ignore it.
    if (!this.environments) this.buildEnvironments();
    this.applyEnvironmentLevel();
    this.heroShadow();
    this.applyFloorMaterials();
    this.applyLevelLighting();
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.markShadowUpdate();
  }
  floorSurface(kind, color) {
    if (this.state && this.state.level !== 0) return surfaceBasic(kind, color);
    return this.quality === "cinematic" ? surface(kind, color) : surfaceLambert(kind, color);
  }
  applyFloorMaterials() {
    const level = this.state?.level ?? 0;
    const volcano = level > 15;
    this.floor.material = this.floorSurface(level === 0 ? "path" : volcano ? "lava" : "floor", volcano ? 0xb08a78 : 0xffffff);
    this.grassFloor.material = this.floorSurface("grass", 0xffffff);
    const wall = level === 0 ? "masonry" : volcano ? "rock" : "wall";
    this.walls.material = this.floorSurface(wall, volcano ? 0xb0988c : level ? 0xe6e8e4 : 0xc9c9bd);
    this.caps.material = this.floorSurface(wall, volcano ? 0x8c7468 : level ? 0xa9aeab : 0xd6d5c6);
    // The town's stone and lawn catch shadows; caves have their own (lantern-field.js).
    for (const mesh of [this.floor, this.grassFloor, this.walls, this.caps]) mesh.receiveShadow = level === 0;
    this.walls.castShadow = this.caps.castShadow = level === 0;
  }
  markShadowUpdate() {
    this.renderer.shadowMap.needsUpdate = true;
    this.shadowUpdates++;
  }
  syncPlayerLight() {
    this.disablePointLights();
  }
  setQuality(value, persist = true) {
    this.quality = ["cinematic", "balanced"].includes(value)
      ? value
      : "balanced";
    this.applyGpuQuality();
    if (persist)
      try {
        localStorage.setItem("ularn3d.quality", this.quality);
      } catch {}
    this.warmUp?.start();
    this.resize();
  }
  resize() {
    const width = this.container.clientWidth || innerWidth;
    const height = this.container.clientHeight || innerHeight;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer?.setSize(width, height);
    this.invalidate();
  }
  preview() {
    // The lawn fills the outskirts' town rectangle exactly (x -8.5…12.5, z -7.5…7.5).
    // and matches the meadow around it.
    block(this.terrain, "grass", 0xffffff, 2, -0.07, 0, 21.04, 0.06, 15.04).material = surfaceLambert("grass", 0xd5debc);
    for (let x = -8; x < 13; x++)
      for (let y = -7; y < 8; y++)
        if (y === 1 || x === 4)
          block(
            this.terrain,
            "path",
            0xc9c2b2,
            x,
            0.003,
            y,
            0.99,
            0.025,
            0.99,
          );
    for (const [id, x, z, s] of [
      [69, -2, 4, 1.4],
      [12, 1, 0, 1.25],
      [10, 6, -3, 1.65],
      [16, 8, 3, 1.3],
      [77, 1, -4, 1.3],
      [54, 8, -6, 1.5],
    ]) {
      const b = building(id);
      batch(b);
      b.position.set(x, 0, z);
      b.scale.setScalar(s);
      this.props.add(b);
    }
    batch(this.terrain, { castShadow: false });
    // The same country as the game's town, lighter for the title and website.
    this.outskirts = new Outskirts({ x0: -8, y0: -7, x1: 12, y1: 7 }, { trees: 150, reach: 40, rocks: 30, reeds: 0, volcano: false, sectors: 2, clearing: 0.8 });
    this.terrain.add(this.outskirts.build());
    this.camera.position.set(21, 20, 26);
    this.controls.target.set(-3, 0, 0);
    this.controls.autoRotate = !this.reduced;
    this.controls.autoRotateSpeed = 0.12;
  }
  townPaths(tiles) {
    const points = tiles.filter((t) => t.store);
    const paths = new Set();
    if (!points.length) return paths;
    const center = {
      x: Math.round(points.reduce((a, p) => a + p.x, 0) / points.length),
      y: Math.round(points.reduce((a, p) => a + p.y, 0) / points.length),
    };
    for (const p of points) {
      let x = p.x,
        y = p.y;
      while (y !== center.y) {
        paths.add(`${x},${y}`);
        y += Math.sign(center.y - y);
      }
      while (x !== center.x) {
        paths.add(`${x},${y}`);
        x += Math.sign(center.x - x);
      }
      paths.add(`${x},${y}`);
    }
    return paths;
  }
  captureCamera() {
    this.heldCameraOffset = this.camera.position.clone().sub(this.controls.target);
    writeCameraPrefs(this.heldCameraOffset);
    return this.heldCameraOffset;
  }
  applyHeldCamera(target) {
    const offset =
      this.heldCameraOffset && this.heldCameraOffset.lengthSq() > 1
        ? this.heldCameraOffset.clone()
        : GAME_CAMERA.clone();
    const damping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.target.copy(target);
    this.camera.position.copy(target).add(offset);
    this.controls.update();
    this.controls.enableDamping = damping;
    this.heldCameraOffset = offset;
  }
  /* New game / load: north yaw, preferred zoom/elevation from prior sessions. */
  beginExpeditionCamera(target = null) {
    const prefs = readCameraPrefs();
    this.heldCameraOffset = northCameraOffset(
      prefs?.radius ?? GAME_CAMERA_DIST,
      prefs?.elevation ?? GAME_CAMERA_Y,
    );
    if (target || this.state) {
      const at = target || new THREE.Vector3(this.state.x, 0, this.state.y);
      this.applyHeldCamera(at);
      this.updateWalls();
      this.invalidate();
    }
    return this.heldCameraOffset.clone();
  }
  update(state) {
    const old = this.state;
    if (old && this.level != null) this.captureCamera();
    this.state = state;
    this.controls.autoRotate = false;
    const isNew = this.level !== state.level;
    if (isNew) {
      destroy(this.terrain);
      destroy(this.props);
      this.objects.clear();
      destroy(this.actors);
      this.monsters.clear();
      this.effects.clear();
      this.impacts.clear();
      this.lamps = [];
      this.wallHeightAt.length = 0;
      this.wallView = null;
      this.wallLayoutKey = null;
      this.structureKey = null;
      this.level = state.level;
      this.lastPlayer = null;
      const town = state.level === 0,
        volcano = state.level > 15;
      this.scene.background.set(town ? HAZE : volcano ? 0x120705 : 0x030507);
      this.sky.visible = town;
      caveUniforms.uCaveCold.value.set(...(volcano ? [1.0, 0.66, 0.54] : CAVE_SHADE.cold));
      this.scene.fog.color.copy(this.scene.background);
      caveUniforms.uCaveAmount.value = town ? 0 : 1;
      this.applyLevelLighting();
      this.applyFloorMaterials();
      this.water.visible = town;
      this.water.position.y = town ? -0.42 : -0.9;
      if (!town) this.outskirts = null;
      this.paths = this.townPaths(state.tiles);
      if (!town) {
        const slab = box(
          this.terrain,
          volcano ? 0x160e0d : 0x070d11,
          (state.width - 1) / 2,
          -0.4,
          (state.height - 1) / 2,
          state.width - 0.02,
          0.45,
          state.height - 0.02,
        );
        // Town terrain is merged with castShadow off. The dungeon slab used to
        // recast a 57×20 box into the shadow map on every cutaway step.
        slab.castShadow = false;
        slab.receiveShadow = false;
      } else {
        // The country around the walls: meadow, hills, lake, forest, a road
        // from the north gate and a volcano on the horizon (outskirts.js).
        // The wall ring is read from the wall tiles themselves (it stands one
        // tile outside the engine's town square).
        const walls = state.tiles.filter((t) => t.wall);
        const b = walls.length
          ? {
              x0: Math.min(...walls.map((t) => t.x)),
              y0: Math.min(...walls.map((t) => t.y)),
              x1: Math.max(...walls.map((t) => t.x)),
              y1: Math.max(...walls.map((t) => t.y)),
            }
          : { x0: 0, y0: 0, x1: state.width - 1, y1: state.height - 1 };
        this.outskirts = new Outskirts(b);
        this.terrain.add(this.outskirts.build());
        this.terrain.add(townWallworks(b, WALL_FULL + 0.065).group);
        // Tufts and wildflowers on open lawn, clear of paths and shop fronts.
        const stores = state.tiles.filter((t) => t.store);
        const lawn = state.tiles.filter(
          (t) =>
            t.id === 0 &&
            !t.wall &&
            t.x > b.x0 && t.x < b.x1 && t.y > b.y0 && t.y < b.y1 && // inside the walls
            !this.paths.has(`${t.x},${t.y}`) &&
            !stores.some((s) => Math.abs(s.x - t.x) <= 1 && Math.abs(s.y - t.y) <= 1),
        );
        this.terrain.add(lawnDetails(lawn, this.quality === "cinematic" ? { density: 1.5 } : { density: 0.6, blades: 4 }));
      }
    }
    if (this.character !== state.character) {
      this.scene.remove(this.player);
      destroy(this.player);
      this.player = hero(state.character);
      this.character = state.character;
      this.bindHero();
      this.scene.add(this.player);
    }
    const ids = new Set();
    let floorIndex = 0,
      grassIndex = 0;
    let wallLayout = 0;
    let wallCount = 0;
    let lampIndex = 0;
    let floorHash = state.tiles.length ^ (state.level * 9973);
    let propHash = 0;
    let monsterHash = 0;
    for (const t of state.tiles) {
      const grass =
        state.level === 0 && this.paths && !this.paths.has(`${t.x},${t.y}`);
      floorHash =
        (Math.imul(floorHash, 16777619) ^
          ((t.x + 1) * 73471 + (t.y + 1) * 19349663 + (grass ? 1 : 0))) |
        0;
      if (t.wall) {
        wallCount++;
        wallLayout =
          (Math.imul(wallLayout, 16777619) ^ ((t.x + 1) * 73471 + (t.y + 1))) |
          0;
      } else if (t.id !== 0) {
        propHash =
          (Math.imul(propHash, 16777619) ^
            ((t.x + 1) * 131 +
              (t.y + 1) * 17 +
              t.id * 997 +
              (t.arg ?? 0) * 13 +
              (t.known === false ? 2 : 0) +
              (t.stair?.blocked ? 1 : 0))) |
          0;
      }
      if (t.monster) {
        const uid = t.monster.uid ?? `${t.x},${t.y}`;
        monsterHash =
          (Math.imul(monsterHash, 16777619) ^
            ((t.x + 1) * 131 +
              (t.y + 1) * 17 +
              (t.monster.id ?? 0) * 997 +
              String(uid).length * 13)) |
          0;
      }
    }
    this.wallLayout = wallLayout ^ wallCount;
    const structureKey = `${floorHash}|${this.wallLayout}|${propHash}|${monsterHash}|${state.tiles.length}`;
    // Walking across an already-known floor only moves the hero. Skip rebuilding
    // every wall cell list, floor instance, and empty-tile skip path.
    if (
      !isNew &&
      this.structureKey === structureKey &&
      this.wallCells.length === wallCount
    ) {
      this.floorHash = floorHash;
      this.syncMovers(state, old);
      this.invalidate();
      return;
    }
    this.structureKey = structureKey;
    this.wallCells = [];
    this.lamps.length = 0;
    const rebuildFloors = isNew || this.floorHash !== floorHash;
    this.floorHash = floorHash;
    const matrix = this.scratchMatrix;
    const takeLamp = (x, y, z) => {
      const lamp =
        this.lampPool[lampIndex] ||
        (this.lampPool[lampIndex] = new THREE.Vector3());
      lampIndex++;
      lamp.set(x, y, z);
      this.lamps.push(lamp);
    };
    for (const t of state.tiles) {
      const key = `${t.x},${t.y}`;
      ids.add(key);
      const sig = `${t.id}:${t.arg ?? 0}:${t.known === false ? "u" : "k"}${t.stair?.blocked ? ":blocked" : ""}${t.doorFacing != null ? `:df${t.doorFacing}` : ""}`;
      const prev = this.objects.get(key);
      const grass = state.level === 0 && !this.paths.has(key);
      if (rebuildFloors) {
        const color = this.scratchColor
          .set(
            grass
              ? 0xaebb86
              : state.level === 0
                ? 0xc9c2b2
                : 0xc3c7c4,
          )
          // Broad, soft patches: the stone runs on from tile to tile, so a
          // brightness per tile would draw a chessboard over it.
          .multiplyScalar(0.94 + 0.1 * Math.sin(t.x * 0.7 + t.y * 0.23) * Math.sin(t.y * 0.61 - t.x * 0.17));
        // Grass sits a hair above the stone so its 1 mm overlap onto a path never
        // fights the path for the same depth; neighbouring grass tiles
        // alternate by a hair for the same reason.
        matrix.makeTranslation(t.x, grass ? ((t.x + t.y) % 2 ? -0.099 : -0.102) : -0.105, t.y);
        const floor = grass ? this.grassFloor : this.floor,
          index = grass ? grassIndex++ : floorIndex++;
        floor.setMatrixAt(index, matrix);
        floor.setColorAt(index, color);
      }
      if (t.wall) this.wallCells.push(t);
      if (t.store && t.id !== 55) takeLamp(t.x - 0.2, 1.25, t.y + 0.75);
      if (t.id === 55) takeLamp(t.x, 0.5, t.y);
      if (t.wall && noise(t.x, t.y) > 0.87) takeLamp(t.x, 1.45, t.y);
      // Empty floors and walls are already InstancedMeshes. A Group per
      // HAVESEEN tile made large dungeon rooms walk like molasses.
      if (t.wall || t.id === 0) {
        if (prev) {
          this.props.remove(prev.mesh);
          destroy(prev.mesh);
          this.objects.delete(key);
        }
        continue;
      }
      if (prev?.sig === sig) continue;
      if (prev) {
        this.props.remove(prev.mesh);
        destroy(prev.mesh);
      }
      const g = new THREE.Group();
      g.position.set(t.x, 0, t.y);
      g.userData.tile = { x: t.x, y: t.y };
      const loot = lootModel(t);
      const art = loot ? null : itemSprite(t, () => this.invalidate());
      const model =
        loot ||
        art ||
        itemModel({
          ...t,
          draining:
            t.id === 17 && prev?.sig?.startsWith("7:") && !this.reduced,
        });
      if ((t.id === 19 || t.id === 20) && t.doorFacing != null) {
        model.rotation.y = t.doorFacing;
      }
      g.add(model);
      if (loot) {
        g.userData.loot = loot;
        g.userData.itemId = t.id;
        g.userData.itemArg = t.arg ?? 0;
      }
      if (art) {
        g.userData.itemArt = art;
        g.userData.itemId = t.id;
        g.userData.itemArg = t.arg ?? 0;
        faceItem(art, this.camera);
      }
      if (t.store) {
        // Batching replaces the model group with merged meshes. Keep its
        // stair meaning on the tile group so the surface shaft stays legible.
        if (model.userData.stairDirection) {
          g.userData.stairDirection = model.userData.stairDirection;
          g.userData.stairBlocked = model.userData.stairBlocked;
        }
        g.position.set(0, 0, 0);
        batch(g);
        g.position.set(t.x, 0, t.y);
      }
      if (t.store || t.id === 93) {
        g.userData.landmarkLabel =
          t.id === 56 ? "SURFACE SHAFT" : LANDMARK_NAMES[t.id] || "LANDMARK";
        const text = label(g.userData.landmarkLabel);
        text.position.y =
          t.id === 56 || t.id === 93
            ? 1.2
            : [10, 16].includes(t.id)
              ? 3.5
              : 2.7;
        g.add(text);
      }
      // Solid furniture blocks the lantern: chests, fountains, altars, statues.
      g.userData.shade = SHADE[t.id];
      this.props.add(g);
      this.objects.set(key, { sig, mesh: g });
    }
    const creatures = new Set();
    for (const tile of state.tiles) {
      const monster = tile.monster;
      if (!monster) continue;
      const uid = monster.uid ?? `${tile.x},${tile.y}`;
      creatures.add(uid);
      let actor = this.monsters.get(uid);
      if (actor && actor.species !== monster.id) {
        actor.mesh.removeFromParent();
        destroy(actor.mesh);
        this.monsters.delete(uid);
        actor = null;
      }
      if (!actor) {
        const mesh =
          creatureModel(monster.id) ||
          monsterSprite(monster, () => this.invalidate()) ||
          monsterModel(monster);
        mesh.position.set(tile.x, 0, tile.y);
        if (mesh.userData.creature) {
          const f = monster.facing || { x: 0, y: 1 };
          mesh.userData.facing = { x: f.x || 0, y: f.y || 1 };
          mesh.rotation.y = mesh.userData.yawTarget = Math.atan2(f.x || 0, f.y || 1);
        }
        actor = {
          mesh,
          species: monster.id,
          target: new THREE.Vector3(tile.x, 0, tile.y),
        };
        this.monsters.set(uid, actor);
        this.actors.add(mesh);
      }
      actor.target.set(tile.x, 0, tile.y);
      actor.mesh.userData.uid = uid;
      actor.mesh.userData.tile = { x: tile.x, y: tile.y };
      if (actor.mesh.userData.creature) {
        const f = monster.facing;
        if (f && (f.x || f.y)) {
          actor.mesh.userData.facing = { x: f.x, y: f.y };
          actor.mesh.userData.yawTarget = Math.atan2(f.x, f.y);
        }
      } else faceMonster(actor.mesh, monster.facing, this.camera);
    }
    for (const [uid, actor] of this.monsters)
      if (!creatures.has(uid)) {
        const struck = actor.mesh.userData.hurtAt && performance.now() - actor.mesh.userData.hurtAt < 900;
        if (struck && !this.reduced && !isNew) this.impacts.death(actor.mesh.userData.tile || { x: actor.mesh.position.x, y: actor.mesh.position.z });
        actor.mesh.removeFromParent();
        destroy(actor.mesh);
        this.monsters.delete(uid);
      }
    if (rebuildFloors) {
      for (const [m, count] of [
        [this.floor, floorIndex],
        [this.grassFloor, grassIndex],
      ]) {
        m.count = count;
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.computeBoundingSphere();
      }
    }
    for (const [key, o] of this.objects)
      if (!ids.has(key)) {
        this.props.remove(o.mesh);
        destroy(o.mesh);
        this.objects.delete(key);
      }
    this.billboards.length = 0;
    this.draining.length = 0;
    this.lootProps.length = 0;
    for (const { mesh } of this.objects.values()) {
      if (mesh.userData.itemArt) this.billboards.push(mesh.userData.itemArt);
      const loot = mesh.userData.loot;
      if (loot && (loot.userData.loot.hover || loot.userData.loot.spin)) this.lootProps.push(loot);
      let fountain = mesh.userData.fountainMesh;
      if (!fountain) {
        fountain = mesh.children.find(
          (child) => child.userData.drainAge !== undefined,
        );
        if (fountain) mesh.userData.fountainMesh = fountain;
      }
      if (fountain?.userData.drainStartedAt) this.draining.push(fountain);
    }
    this.walls.count = this.caps.count = this.wallCells.length;
    if (isNew || this.fieldLayout !== `${this.wallLayout}:${floorHash}`) {
      this.fieldLayout = `${this.wallLayout}:${floorHash}`;
      this.field.setLevel(state, state.level !== 0);
      this.wallView = null;
      this.wallLayoutKey = null;
    }
    this.syncMovers(state, old);
    if (isNew) this.markShadowUpdate();
    this.invalidate();
  }
  syncMovers(state, old) {
    this.player.visible = true;
    if (!this.playerTarget) this.playerTarget = new THREE.Vector3();
    const target = this.playerTarget.set(state.x, 0, state.y);
    if (!this.lastPlayer) {
      this.player.position.copy(target);
      this.applyHeldCamera(target);
    } else if (this.lastPlayer.x !== state.x || this.lastPlayer.y !== state.y) {
      this.player.rotation.y =
        Math.atan2(state.x - this.lastPlayer.x, state.y - this.lastPlayer.y) +
        Math.PI;
      this.walkAge = 0;
      this.walkStartedAt = performance.now();
    }
    if (
      old &&
      old.moves !== state.moves &&
      state.x === old.x &&
      state.y === old.y &&
      state.maze
    ) {
      if (
        old.tiles.some(
          (t) =>
            t.monster &&
            Math.max(Math.abs(t.x - state.x), Math.abs(t.y - state.y)) <= 1,
        )
      ) {
        this.attackAge = 0;
        this.attackStartedAt = performance.now();
      }
    }
    if (
      old &&
      old.level === state.level &&
      (state.hp < old.hp || state.mana < old.mana)
    ) {
      this.burstAge = 0;
      this.burstStartedAt = performance.now();
      this.burst.visible = !this.reduced;
      this.burst.position.copy(target);
      this.burst.children.forEach((p) => p.position.set(0, 0.5, 0));
    }
    this.lastPlayer = { x: state.x, y: state.y };
    this.syncHeroWeapon(state);
    this.syncPlayerLight();
    if (this.aimGrid) {
      const show = !!state.aimAssist && state.maze && !state.over;
      this.aimGrid.visible = show;
      if (show) this.aimGrid.position.set(state.x, 0, state.y);
    }
    // Balanced keeps the sun over the map center so the shadow map does not
    // chase the hero every step. Cinematic still follows the player.
    if (this.quality === "cinematic") {
      this.sun.position.set(state.x, 0, state.y).addScaledVector(SUN, 34);
      this.sun.target.position.copy(target);
    } else {
      const cx = (state.width - 1) / 2;
      const cz = (state.height - 1) / 2;
      this.sun.position.set(cx, 0, cz).addScaledVector(SUN, 46);
      this.sun.target.position.set(cx, 0, cz);
      const extent = 17;
      Object.assign(this.sun.shadow.camera, {
        left: -extent,
        right: extent,
        top: extent,
        bottom: -extent,
      });
      this.sun.shadow.camera.updateProjectionMatrix();
    }
    this.dust.position.set(state.x, 0, state.y);
    this.lamps.sort(
      (a, b) => a.distanceToSquared(target) - b.distanceToSquared(target),
    );
    this.disablePointLights();
    this.updateWalls();
  }
  updateWalls() {
    if (!this.state) return;
    const toward = this.scratchOffset
      .copy(this.camera.position)
      .sub(this.controls.target)
      .setY(0);
    if (toward.lengthSq() < 1e-8) return;
    toward.normalize();
    const town = this.state.level === 0;
    // Walls also lower in front of anything the player knows is there, not only
    // the hero: creatures, loot, stairs, chests and fountains stand shorter than
    // a wall and were hidden behind it. Doors sit in the walls and need nothing.
    const focus = town
      ? []
      : this.state.tiles.filter(
          (t) =>
            (t.monster || (t.id && !t.wall && t.doorFacing == null)) &&
            (t.x !== this.state.x || t.y !== this.state.y) &&
            Math.max(Math.abs(t.x - this.state.x), Math.abs(t.y - this.state.y)) <= FOCUS_REACH,
        );
    // Town heights never change. Skip player/orbit from the cache key so a
    // plaza walk does not rebuild every wall matrix.
    const viewKey = town
      ? `t:${this.wallLayout}`
      : [
          this.state.x,
          this.state.y,
          Math.round(toward.x * 50),
          Math.round(toward.z * 50),
          this.wallLayout,
          focus.map((t) => t.y * 128 + t.x).join(","),
        ].join(":");
    if (this.wallView === viewKey) return;
    this.wallView = viewKey;
    const layoutChanged = this.wallLayoutKey !== this.wallLayout;
    this.wallLayoutKey = this.wallLayout;
    if (layoutChanged) this.wallHeightAt.length = 0;
    let changed = 0;
    for (let i = 0; i < this.wallCells.length; i++) {
      const t = this.wallCells[i],
        dx = t.x - this.state.x,
        dz = t.y - this.state.y;
      const h =
        !town && focus.some((f) => hidesFocus(t.x - f.x, t.y - f.y, toward.x, toward.z))
          ? WALL_CUT
          : wallHeight(dx, dz, toward.x, toward.z, town);
      if (!layoutChanged && this.wallHeightAt[i] === h) continue;
      this.wallHeightAt[i] = h;
      changed++;
      // Stand on the floor tile (its top is at -0.009) and end just under the cap.
      this.scratchPosition.set(t.x, (h - 0.029) / 2, t.y);
      this.scratchScale.set(1, h - 0.011, 1);
      this.scratchMatrix.compose(
        this.scratchPosition,
        this.identityQ,
        this.scratchScale,
      );
      this.walls.setMatrixAt(i, this.scratchMatrix);
      // Caps meet edge to edge: 1.015 wide on a 1.0 grid, neighbours overlapped
      // in the same plane with different texture offsets and shimmered.
      this.scratchPosition.y = h + 0.025;
      this.scratchScale.set(1, 0.08, 1);
      this.scratchMatrix.compose(
        this.scratchPosition,
        this.identityQ,
        this.scratchScale,
      );
      this.caps.setMatrixAt(i, this.scratchMatrix);
    }
    if (!changed) return;
    for (const mesh of [this.walls, this.caps]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (layoutChanged) mesh.computeBoundingSphere();
    }
    if (layoutChanged && town) this.markShadowUpdate();
    if (!town) this.hangTorches();
  }
  hangTorches() {
    const heights = new Map(this.wallCells.map((t, i) => [t.y * 128 + t.x, this.wallHeightAt[i]]));
    this.field.placeTorches((cell) => heights.get(cell) ?? 0);
  }
  /* Everything that stands in the lantern's way: creatures and solid objects. */
  shadowCasters() {
    const casters = this.casters ||= [];
    casters.length = 0;
    for (const { mesh } of this.monsters.values()) {
      const c = mesh.userData.creature;
      casters.push({ x: mesh.position.x, z: mesh.position.z, r: Math.min(0.34, Math.max(0.17, (c?.height ?? 0.8) * 0.26)) });
    }
    for (const { mesh } of this.objects.values())
      if (mesh.userData.shade) casters.push({ x: mesh.position.x, z: mesh.position.z, r: mesh.userData.shade });
    const { x, z } = this.player.position;
    return casters.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  pick(e) {
    if (!this.state || !this.state.maze || this.state.over || this.lost)
      return null;
    this.mouse.set(
      (e.clientX / innerWidth) * 2 - 1,
      (-e.clientY / innerHeight) * 2 + 1,
    );
    // Pick against the current transforms, not the last rendered frame: a
    // click right after a camera reset or a step must hit what is now there.
    this.camera.updateMatrixWorld();
    this.props.updateMatrixWorld();
    this.actors.updateMatrixWorld();
    this.ray.setFromCamera(this.mouse, this.camera);
    this.pickHits.length = 0;
    this.ray.intersectObjects(this.actors.children, true, this.pickHits);
    this.ray.intersectObjects(this.props.children, true, this.pickHits);
    this.ray.intersectObject(this.walls, false, this.pickHits);
    this.ray.intersectObject(this.caps, false, this.pickHits);
    for (const hit of this.pickHits) {
      if (hit.object.isSprite) continue;
      if (hit.object === this.walls || hit.object === this.caps)
        return this.wallCells[hit.instanceId] || null;
      let o = hit.object;
      while (o && !o.userData.tile) o = o.parent;
      if (o?.userData.tile) {
        const { x, y } = o.userData.tile;
        return this.state.tiles.find((t) => t.x === x && t.y === y) || null;
      }
    }
    if (!this.ray.ray.intersectPlane(this.ground, this.scratchPosition)) return null;
    const x = Math.round(this.scratchPosition.x),
      y = Math.round(this.scratchPosition.z);
    return this.state.tiles.find((t) => t.x === x && t.y === y) || null;
  }
  rotate(direction) {
    const offset = this.scratchOffset.copy(this.camera.position).sub(this.controls.target);
    offset.applyAxisAngle(UP, (direction * Math.PI) / 4);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
    this.captureCamera();
    this.updateWalls();
    this.invalidate();
  }
  zoom(factor) {
    const offset = this.scratchOffset.copy(this.camera.position).sub(this.controls.target);
    offset.multiplyScalar(factor).clampLength(5, 46);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
    this.captureCamera();
    this.invalidate();
  }
  reset() {
    if (this.state) {
      const prefs = readCameraPrefs();
      this.heldCameraOffset = northCameraOffset(
        prefs?.radius ?? GAME_CAMERA_DIST,
        prefs?.elevation ?? GAME_CAMERA_Y,
      );
      this.controls.target.set(this.state.x, 0, this.state.y);
      this.camera.position
        .copy(this.controls.target)
        .add(this.heldCameraOffset);
      this.controls.update();
      writeCameraPrefs(this.heldCameraOffset);
      this.updateWalls();
      this.invalidate();
    }
  }
  animate() {
    const now = performance.now(),
      elapsed = (now - this.lastTime) / 1000,
      dt = Math.min(0.1, elapsed);
    this.lastTime = now;
    if (document.hidden || this.lost) {
      this.animating = false;
      return;
    }
    this.frameMs =
      (this.frameMs || elapsed * 1000) * 0.94 + elapsed * 1000 * 0.06;
    this.governResolution(elapsed * 1000);
    this.tick += dt;
    this.effects.update(dt);
    if (this.impacts.update(dt)) this.hasMotion = true;
    if (!this.reduced && this.water.visible) this.waterTime.value = this.tick;
    this.animating = true;
    if (this.playerTarget) {
      const remain = this.playerTarget.distanceToSquared(this.controls.target);
      if (remain < 0.0004) {
        this.scratchOffset.copy(this.camera.position).sub(this.controls.target);
        this.controls.target.copy(this.playerTarget);
        this.camera.position.copy(this.playerTarget).add(this.scratchOffset);
        this.player.position.copy(this.playerTarget);
      } else {
        // Snappy follow: a step lands in ~150 ms instead of ~270 ms, which
        // players read as input lag when holding a direction.
        const alpha = this.reduced ? 1 : 1 - Math.exp(-dt * 18);
        this.scratchOffset
          .copy(this.playerTarget)
          .sub(this.controls.target)
          .multiplyScalar(alpha);
        this.controls.target.add(this.scratchOffset);
        this.camera.position.add(this.scratchOffset);
        this.player.position.lerp(this.playerTarget, alpha);
      }
      this.playerLight.position
        .copy(this.player.position)
        .add(this.scratchOffset.set(0, 1.4, 0.2));
      const body = this.heroBody;
      if (body && !this.reduced) {
        this.walkAge = this.walkStartedAt === undefined ? 1 : (now - this.walkStartedAt) / 1000;
        this.attackAge = this.attackStartedAt === undefined ? 1 : (now - this.attackStartedAt) / 1000;
        this.castAge = this.castStartedAt === undefined ? 1 : (now - this.castStartedAt) / 1000;
        const walk = Math.max(0, 1 - this.walkAge / 0.3);
        const stride = Math.sin(this.walkAge * 24) * walk;
        const breathe = Math.sin(this.tick * 2.1);
        body.position.y = body.userData.restY + Math.abs(stride) * 0.04 + breathe * 0.004;
        if (this.heroLeftLeg) this.heroLeftLeg.rotation.x = stride * 0.55;
        if (this.heroRightLeg) this.heroRightLeg.rotation.x = -stride * 0.55;
        const cast = this.castAge < 0.65 ? Math.sin((this.castAge / 0.65) * Math.PI) : 0;
        const strike = this.attackAge < 0.32 ? this.attackAge / 0.32 : 1;
        // Overhead strike: wind up, then chop through.
        const swing = strike < 1 ? Math.sin(strike * Math.PI) : 0;
        const chop = strike < 1 ? Math.sin(strike * Math.PI * 0.5 + 0.3) : 0;
        if (this.heroLeftArm)
          this.heroLeftArm.rotation.x = -stride * 0.5 + Math.sin(this.tick * 1.7) * 0.03 - cast * 2.0;
        if (this.heroRightArm)
          this.heroRightArm.rotation.x = stride * 0.5 - Math.sin(this.tick * 1.7 + 1) * 0.03 - cast * 1.6 - swing * 1.9;
        const weapon = this.heroWeapon;
        if (weapon) weapon.rotation.x = 0.35 + chop * 0.9 * swing;
        if (this.heroHead) this.heroHead.rotation.y = Math.sin(this.tick * 0.5) * 0.12;
        if (this.heroCape) this.heroCape.rotation.x = 0.1 + Math.sin(this.tick * 2) * 0.04 + walk * 0.35;
      }
    }
    if (!this.reduced) {
      this.dust.rotation.y = Math.sin(this.tick * 0.055) * 0.08;
      this.torchLights.forEach((l, i) => {
        if (l.intensity)
          l.intensity =
            4.5 +
            Math.sin(this.tick * 5 + i) * 0.4 +
            Math.sin(this.tick * 11 + i) * 0.15;
      });
    }
    if (this.burst.visible) {
      this.burstAge = (now - this.burstStartedAt) / 1000;
      for (const p of this.burst.children) {
        p.position.addScaledVector(p.userData.velocity, dt);
        p.position.y -= this.burstAge * dt * 2;
        p.scale.setScalar(Math.max(0, 1 - this.burstAge / 0.55) * 0.035);
      }
      if (this.burstAge > 0.55) this.burst.visible = false;
    }
    if (
      this.quality === "cinematic" &&
      this.playerTarget &&
      this.player.position.distanceToSquared(this.playerTarget) > 0.0001 &&
      this.tick - (this.shadowTime || 0) > 0.08
    ) {
      this.markShadowUpdate();
      this.shadowTime = this.tick;
    }
    this.renderer.info.reset();
    this.scratchCam.copy(this.camera.position);
    this.controls.update();
    this.camera.updateMatrixWorld();
    this.hasMotion =
      !!this.playerTarget &&
      this.player.position.distanceToSquared(this.playerTarget) > 0.0001;
    if (this.camera.position.distanceToSquared(this.scratchCam) > 1e-8) this.hasMotion = true;
    const camTurned = !this.lastCamQuatValid || !this.lastCamQuat.equals(this.camera.quaternion);
    if (camTurned) {
      this.lastCamQuat.copy(this.camera.quaternion);
      this.lastCamQuatValid = true;
    }
    for (const { mesh, target } of this.monsters.values()) {
      const walking = mesh.position.distanceToSquared(target) > 0.0004;
      if (!walking) mesh.position.copy(target);
      else mesh.position.lerp(target, this.reduced ? 1 : 1 - Math.exp(-dt * 17));
      if (mesh.position.distanceToSquared(target) > 0.0001) this.hasMotion = true;
      if (mesh.userData.creature) this.animateActor(mesh, walking, dt, now);
      else if (camTurned) faceMonster(mesh, null, this.camera);
    }
    if (camTurned) {
      for (const art of this.billboards) faceItem(art, this.camera);
    }
    for (const fountain of this.draining) {
      fountain.userData.drainAge = (now - fountain.userData.drainStartedAt) / 1000;
      const water = fountain.getObjectByName("fountain-water");
      if (water) {
        water.scale.y = Math.max(0, 1 - fountain.userData.drainAge / 0.7);
        water.visible = fountain.userData.drainAge < 0.7;
        if (water.visible) this.hasMotion = true;
      }
    }
    for (const loot of this.lootProps) animateLoot(loot, this.tick, this.reduced);
    if (this.outskirts && !this.reduced) this.outskirts.animate(this.tick);
    if (this.wallCells.length) this.updateWalls();
    // The lantern pool follows the hero; town is never darkened.
    caveUniforms.uCaveCenter.value.set(this.player.position.x, this.player.position.z);
    caveUniforms.uCaveAmount.value = this.state && this.state.level !== 0 ? 1 : 0;
    caveUniforms.uCaveTime.value = this.reduced ? 0 : this.tick;
    if (this.field.active) this.field.update(this.renderer, this.player.position, this.shadowCasters(), this.reduced ? 0 : this.tick);
    this.draw(dt);
    this.renderedFrames++;
    this.animating = false;
    this.scheduleFrame();
  }
  draw(dt = 0) {
    if (this.quality === "cinematic" && this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }
  /* Turn toward the creature's heading, then breathe, walk, lunge or flinch. */
  animateActor(mesh, walking, dt, now) {
    const yaw = mesh.userData.yawTarget;
    if (yaw !== undefined) {
      let d = yaw - mesh.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      mesh.rotation.y += this.reduced ? d : d * (1 - Math.exp(-dt * 12));
      if (Math.abs(d) > 0.01) this.hasMotion = true;
    }
    animateCreature(mesh, this.tick, walking, this.reduced);
    const body = mesh.children[0];
    if (!body) return;
    const lunge = mesh.userData.lungeAt ? (now - mesh.userData.lungeAt) / 320 : 1;
    const hurt = mesh.userData.hurtAt ? (now - mesh.userData.hurtAt) / 260 : 1;
    let z = 0, squash = 0;
    if (!this.reduced && lunge < 1) { z += Math.sin(lunge * Math.PI) * 0.24; this.hasMotion = true; }
    if (!this.reduced && hurt < 1) {
      z -= Math.sin(hurt * Math.PI) * 0.09;
      squash = Math.sin(hurt * Math.PI) * 0.12;
      this.hasMotion = true;
    }
    body.position.z = z;
    const s = body.userData.baseScale ?? 1; // creatures stand larger than life (creatures.js)
    body.scale.set(s * (1 + squash * 0.5), s * (1 - squash), s * (1 + squash * 0.5));
  }
  actorAt(tile) {
    if (!tile) return null;
    for (const { mesh } of this.monsters.values()) {
      const at = mesh.userData.tile;
      if (at && at.x === tile.x && at.y === tile.y) return mesh;
    }
    return null;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stopFrames();
    this.events.abort();
    this.controls.dispose();
    this.effects.dispose();
    this.impacts.dispose();
    if (this.aimGrid) {
      this.aimGrid.geometry.dispose();
      this.aimGrid.material.dispose();
      this.aimGrid.removeFromParent();
      this.aimGrid = null;
    }
    this.warmUp?.stop();
    this.releaseLostResources(true);
    destroy(this.scene);
    this.monsters.clear();
    this.objects.clear();
    this.lootProps.length = 0;
    this.billboards.length = 0;
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
