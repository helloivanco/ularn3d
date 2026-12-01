/**
 * The country around the town: the lake must read as a lake, not a crater.
 * Run via: node --test tests/outskirts.unit.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { Outskirts } from "../src/outskirts.js";

test("the lake has a wandering shore, not a circle or an oval", () => {
  const o = new Outskirts({ x0: 18, y0: 0, x1: 37, y1: 19 });
  const radii = [];
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    // Walk out from the middle until the ground rises past the shoreline.
    let r = 0;
    while (r < 30 && o.lakeDistance(o.lake.x + Math.cos(a) * r, o.lake.z + Math.sin(a) * r) < o.lake.r) r += 0.1;
    radii.push(r);
  }
  const mean = radii.reduce((s, r) => s + r, 0) / radii.length;
  const spread = Math.sqrt(radii.reduce((s, r) => s + (r - mean) ** 2, 0) / radii.length) / mean;
  // An oval stretched 1.25× varies ~0.08; a wandering shore with a cove, far more.
  assert.ok(spread > 0.15, `shore radius varies only ${spread.toFixed(3)}`);
  // Neighbouring angles change smoothly (a shore, not noise).
  for (let i = 0; i < radii.length; i++) assert.ok(Math.abs(radii[i] - radii[(i + 1) % radii.length]) < 4);
});

test("the lake is deep in the middle and shallow at the edge", () => {
  const o = new Outskirts({ x0: 18, y0: 0, x1: 37, y1: 19 });
  const middle = o.height(o.lake.x, o.lake.z);
  assert.ok(middle < -1.5, `middle depth ${middle}`);
  // Somewhere on the way out the bed passes through the shallows (-0.42…-1).
  let shallows = false;
  for (let r = 0; r < 20; r += 0.25) {
    const h = o.height(o.lake.x + r, o.lake.z);
    if (h > -1 && h < -0.42) shallows = true;
  }
  assert.ok(shallows);
});
