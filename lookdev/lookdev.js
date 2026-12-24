// Dev-only look development: every creature (and later items and heroes) under
// the game's cave or town lighting. Not part of the production build.
// URL params: ?set=creatures|items|heroes&scene=cave|town&cols=10&zoom=1&only=1,2,3
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { reflectionScene } from "../src/sky.js";
import { creatureModel, creatureSpecies, animateCreature } from "../src/creatures.js";
import { surfaceBasic, surface } from "../src/materials.js";
import { lootModel, animateLoot } from "../src/loot.js";
import { heroModel } from "../src/hero.js";

const params = new URLSearchParams(location.search);
const set = params.get("set") || "creatures";
const sceneKind = params.get("scene") || "cave";
const cols = Number(params.get("cols") || 10);
const zoom = Number(params.get("zoom") || 1);
const only = params.get("only")?.split(",").map(Number);
const spacing = Number(params.get("spacing") || 1.25);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(sceneKind === "town" ? 0x112c32 : 0x0b1821);
const camera = new THREE.PerspectiveCamera(37, innerWidth / innerHeight, 0.1, 400);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(reflectionScene(sceneKind === "town" ? "town" : "cave"), 0.04).texture;
scene.environmentIntensity = Number(params.get("env") || 0.55);
scene.add(new THREE.HemisphereLight(0xc4e4eb, 0x32422c, Number(params.get("hemi") || 1.7)));
if (sceneKind === "town") {
  const sun = new THREE.DirectionalLight(0xffd499, 3.9);
  sun.position.set(-12, 24, 8);
  scene.add(sun);
}

let items = [];
if (set === "creatures") items = (only || creatureSpecies()).map((id) => ({ id, make: () => creatureModel(id), label: String(id) }));
if (set === "items") {
  const ids = only || [18, 50, 51, 52, 53, 3, 45, 46, 47, 48, 49, 85, 86, 87, 88, 89, 26, 27, 28, 29, 30, 31, 57, 58, 59, 65, 90, 91,
    23, 24, 25, 60, 61, 62, 63, 64, 68, 92, 32, 33, 34, 35, 36, 37, 38, 39, 40, 43, 83];
  items = ids.map((id) => ({ id, make: () => lootModel({ id, arg: 0, known: true, x: id, y: 0 }) }));
  if (!only) {
    for (let arg = 0; arg < 24; arg++) items.push({ make: () => lootModel({ id: 42, arg, known: arg !== 23, x: arg, y: 1 }) });
    for (let arg = 0; arg < 25; arg++) items.push({ make: () => lootModel({ id: 41, arg, known: arg !== 24, x: arg, y: 2 }) });
  }
}
if (set === "heroes") items = ["Adventurer", "Wizard", "Rogue", "Elf", "Dwarf", "Ogre", "Klingon", "Rambo"].map((c) => ({ make: () => heroModel(c) }));

const rows = Math.ceil(items.length / cols);
const width = cols * spacing, depth = rows * spacing;
const floorMat = sceneKind === "town" ? surface("grass", 0xffffff) : surfaceBasic("floor", 0xffffff);
const floor = new THREE.Mesh(new THREE.BoxGeometry(width + 1, 0.18, depth + 1), floorMat);
floor.position.set(0, -0.09, 0);
scene.add(floor);
const actors = [];
items.forEach((item, i) => {
  const model = item.make();
  if (!model) return;
  const c = i % cols, r = Math.floor(i / cols);
  model.position.set((c - (cols - 1) / 2) * spacing, 0, (r - (rows - 1) / 2) * spacing);
  scene.add(model);
  actors.push(model);
});
const target = new THREE.Vector3(0, 0.3, 0);
// Frame the grid from the game's own camera angle (about 60 degrees down).
const elevation = Number(params.get("elev") || 60) * Math.PI / 180;
const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
const fitW = (width / 2) / Math.tan(hfov / 2);
const fitD = (depth * 0.75) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
const dist = Math.max(fitW, fitD) * 1.02 / zoom;
camera.position.set(0, target.y + Math.sin(elevation) * dist, Math.cos(elevation) * dist);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(target);
controls.update();
document.getElementById("hud").textContent = `${set} · ${sceneKind} · ${actors.length} models`;
window.lookdev = { renderer, scene, camera, controls, actors };
const clock = new THREE.Timer();
const moving = params.get("moving") === "1";
renderer.setAnimationLoop(() => {
  clock.update(); const t = clock.getElapsed();
  for (const a of actors) { animateCreature(a, t, moving, false); animateLoot(a, t, false); }
  renderer.render(scene, camera);
  window.lookdevInfo = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
});
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
