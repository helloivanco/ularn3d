/*
 * What made the 1.3.19 board easy to read, kept through the sculpted models:
 * a gold ring at the hero's feet, a ground arrow under every creature showing
 * where it stands and which way it faces, and creatures sized to be seen.
 */
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { hero } from "../src/models.js";
import { creatureModel, creatureSpecies, readableScale } from "../src/creatures.js";

const extent = (root) => {
  const box = new THREE.Box3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o.isMesh && o.name !== "contact-shadow" && o.name !== "creature-heading") box.expandByObject(o);
  });
  return box.getSize(new THREE.Vector3());
};

test("the hero stands in a gold ring, for every calling", () => {
  for (const calling of ["Adventurer", "Wizard", "Rogue", "Elf", "Dwarf", "Ogre", "Klingon", "Rambo"]) {
    const ring = hero(calling).getObjectByName("hero-ring");
    assert.ok(ring, `${calling} has no ring`);
    assert.equal(ring.material.color.getHex(), 0xe6d091);
    assert.ok(Math.abs(ring.scale.x - 0.38) < 1e-9);
  }
});

test("every creature has a ground arrow pointing the way it faces", () => {
  for (const id of creatureSpecies()) {
    const arrow = creatureModel(id).getObjectByName("creature-heading");
    assert.ok(arrow, `species ${id} has no heading arrow`);
    // Flat on the floor at the front of the tile; models face +Z.
    assert.ok(arrow.position.z > 0.3 && arrow.position.y < 0.05, `species ${id} arrow misplaced`);
  }
});

test("creatures stand larger than life but stay on their tile", () => {
  assert.equal(readableScale(0.3), 1.4);
  assert.equal(readableScale(1.2), 1.15);
  assert.ok(readableScale(0.4, 1) <= 1.05);
  assert.equal(readableScale(0.4, 1.3), 1);
  for (const id of creatureSpecies()) {
    const model = creatureModel(id);
    const size = extent(model);
    const k = model.children[0].userData.baseScale;
    assert.ok(k >= 1, `species ${id} shrank`);
    // Growing never pushes a creature past its tile; the big dragons were
    // already longer than one tile and stay as sculpted.
    const footprint = Math.max(size.x, size.z);
    assert.ok(k === 1 || footprint <= 1.06, `species ${id} grew past its tile: ${size.x.toFixed(2)} x ${size.z.toFixed(2)}`);
  }
  // The common early creatures stand about as tall as the hero (0.8).
  for (const [id, name] of [[2, "gnome"], [3, "hobgoblin"], [5, "kobold"]])
    assert.ok(extent(creatureModel(id)).y >= 0.75, `${name} too small to read`);
  assert.ok(extent(creatureModel(1)).z >= 0.7, "lemming too small to read");
});
