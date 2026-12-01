/**
 * The soundtrack's score: notes, chords, tunes and area mapping.
 * Run via: node --test tests/music.unit.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { SCORE, areaFor, arpeggio, chord, midi, seeded, voicing } from "../src/music.js";

test("note names and chord symbols parse to the right pitches", () => {
  assert.equal(midi("A4"), 69);
  assert.equal(midi("F#5"), 78);
  assert.equal(midi("Bb3"), 58);
  assert.deepEqual(chord("D/F#").pcs, [2, 6, 9]);
  assert.equal(chord("D/F#").bass, 6);
  assert.deepEqual(chord("Ebmaj7#11").pcs, [3, 7, 10, 2, 9]);
  assert.deepEqual(voicing(chord("Bm7"), 57, 70), [57, 59, 62, 66]);
  assert.deepEqual(arpeggio(chord("G"), 43, 4), [43, 47, 50, 55]);
  assert.throws(() => chord("Hm"));
});

test("every section's chords parse and every composed bar fills its meter", () => {
  for (const [area, piece] of Object.entries(SCORE)) {
    for (const name of piece.plan) assert.ok(piece.sections[name], `${area} plans unknown section ${name}`);
    for (const [name, chords] of Object.entries(piece.sections)) {
      for (const symbol of chords) chord(symbol);
      const tune = piece.tunes[name];
      if (!tune) continue;
      assert.ok(tune.length <= chords.length, `${area}/${name} tune is longer than its section`);
      tune.forEach((bar, i) => {
        const beats = bar.reduce((sum, [, b]) => sum + b, 0);
        assert.equal(beats, piece.meter, `${area}/${name} bar ${i + 1} has ${beats} beats`);
        for (const [note] of bar) if (note !== "r") assert.ok(midi(note) >= 48 && midi(note) <= 84, `${note} out of range`);
      });
    }
  }
  assert.equal(SCORE.town.meter, 3, "town is a 3/4 pastoral");
});

test("each part of the expedition has its own music", () => {
  assert.equal(areaFor(0, false), "town");
  assert.equal(areaFor(1, false), "cave");
  assert.equal(areaFor(15, false), "cave");
  assert.equal(areaFor(16, false), "volcano");
  assert.equal(areaFor(20, false), "volcano");
  assert.equal(areaFor(7, true), "lament");
  const a = seeded(5), b = seeded(5);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()], "seeded variation is repeatable");
});
