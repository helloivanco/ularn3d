/**
 * Cave gloom: a lantern pool around the hero, dark but never black beyond it.
 * Run via: node --test tests/cave-shade.unit.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { CAVE_SHADE, caveLight, shadeInCaves } from "../src/cave-shade.js";

const perceived = (linear) => Math.pow(linear, 1 / 2.2);

test("full lantern light at the hero, dim but readable beyond the pool", () => {
  assert.equal(caveLight(0), 1);
  assert.equal(caveLight(CAVE_SHADE.inner), 1);
  assert.ok(Math.abs(caveLight(CAVE_SHADE.outer) - CAVE_SHADE.stone) < 1e-9);
  let previous = 1;
  for (let d = 0; d <= 12; d += 0.25) {
    const light = caveLight(d);
    assert.ok(light <= previous + 1e-12, `light rises again at ${d}`);
    previous = light;
  }
  // Explored stone never goes black: more than half its colour survives.
  assert.ok(perceived(caveLight(20)) > 0.5);
  assert.ok(perceived(caveLight(20)) < 0.7);
  // The lantern lights the hero's surroundings fully, out past three tiles,
  // and only the far edges of the default view (about eight tiles) dim.
  assert.equal(caveLight(3), 1);
  assert.ok(perceived(caveLight(8)) < 0.85);
  // A creature at the edge of the light keeps more than the stone does.
  assert.ok(perceived(caveLight(12, CAVE_SHADE.figure)) > 0.7);
  assert.ok(CAVE_SHADE.figure > CAVE_SHADE.stone);
});

test("the gloom chains other shader patches and keeps program keys apart", () => {
  const plain = shadeInCaves(new THREE.MeshBasicMaterial());
  const scan = { map: new THREE.Texture(), reliefMap: new THREE.Texture(), scale: 0.42, relief: 1, flat: true };
  const lawn = shadeInCaves(new THREE.MeshLambertMaterial(), undefined, scan);
  const rim = new THREE.MeshStandardMaterial();
  rim.onBeforeCompile = (shader) => {
    shader.fragmentShader += "\n// rim";
  };
  rim.customProgramCacheKey = () => "rim";
  shadeInCaves(rim, CAVE_SHADE.figure);
  assert.equal(shadeInCaves(plain), plain, "patching twice is a no-op");
  const keys = [plain, lawn, rim].map((m) => m.customProgramCacheKey());
  assert.equal(new Set(keys).size, 3, keys.join(" / "));
  assert.match(lawn.customProgramCacheKey(), /cave-.*scan-0\.42/);

  const compile = (material, lib) => {
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib[lib].vertexShader,
      fragmentShader: THREE.ShaderLib[lib].fragmentShader,
    };
    material.onBeforeCompile(shader);
    return shader;
  };
  const lawnShader = compile(lawn, "lambert");
  assert.match(lawnShader.vertexShader, /vCavePos = /);
  assert.match(lawnShader.fragmentShader, /texture2D\(uScanMap/);
  assert.match(lawnShader.fragmentShader, /caveIlluminate\(vCavePos/);
  // A lawn maps from above. Its tiles' east and west sides must not divide by
  // zero there: that drew bright seams across the whole town.
  assert.match(lawnShader.fragmentShader, /vec3 face = vec3\(0\.0, 1\.0, 0\.0\)/);
  assert.equal(lawnShader.uniforms.uScanMap.value, scan.map);
  assert.ok(lawnShader.uniforms.uCaveAmount && lawnShader.uniforms.uCaveCenter);
  const rimShader = compile(rim, "standard");
  assert.match(rimShader.fragmentShader, /\/\/ rim/);
  assert.match(rimShader.fragmentShader, /caveIlluminate\(vCavePos/);
  assert.doesNotMatch(rimShader.fragmentShader, /uScanMap/);
  assert.match(rimShader.fragmentShader, new RegExp(CAVE_SHADE.figure.toFixed(3)));
});
