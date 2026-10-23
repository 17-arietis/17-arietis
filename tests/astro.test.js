import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEG,
  J2000_OBLIQUITY,
  direction,
  eclipticDirection,
  solveKepler,
  solarSystem,
  siderealDegrees,
  wrap,
} from "../src/astro/ephemeris.js";
import {
  buildConstellations,
  constellationNames,
} from "../src/astro/constellations.js";

test("Kepler equation residual remains small including eccentric orbits and negative anomaly", () => {
  for (const eccentricity of [0, 0.0167, 0.2056, 0.9])
    for (const mean of [-3135.9347, 0, 15, 180, 359.99, 1080]) {
      const e = solveKepler(mean, eccentricity);
      assert.ok(
        Math.abs(e - eccentricity * Math.sin(e) - wrap(mean) * DEG) < 1e-10,
      );
    }
});
test("Sun agrees with the published 1990-04-19 example after J2000 precession", () => {
  const sun = solarSystem("1990-04-19T00:00:00Z")[0];
  const [x, z, negativeY] = direction(sun.ra, sun.dec),
    y = -negativeY;
  const eclipticY = y * Math.cos(23.4393 * DEG) + z * Math.sin(23.4393 * DEG);
  const longitude = wrap(Math.atan2(eclipticY, x) / DEG);
  // Schlyter tutorial gives epoch-of-date longitude 28.6869°, d=-3543.
  assert.ok(Math.abs(longitude - (28.6869 + 3.82394e-5 * 3543)) < 0.0003);
});
test("All nine visible solar-system bodies have finite normalized directions throughout supported dates", () => {
  for (const date of ["1900-01-01", "2000-01-01", "2026-10-13", "2100-12-31"]) {
    const bodies = solarSystem(date);
    assert.equal(bodies.length, 9);
    assert.equal(new Set(bodies.map((b) => b.id)).size, 9);
    for (const b of bodies) {
      assert.ok(b.ra >= 0 && b.ra < 24);
      assert.ok(b.dec >= -90 && b.dec <= 90);
      assert.ok(Math.abs(Math.hypot(...direction(b.ra, b.dec)) - 1) < 1e-12);
    }
  }
  assert.equal(siderealDegrees("2000-01-01T12:00:00Z"), 280.46061837);
});

test("Ecliptic crosses the equinoxes and reaches the correct solstice declinations", () => {
  assert.deepEqual(eclipticDirection(0), direction(0, 0));
  for (const [longitude, ra, dec] of [
    [90, 6, J2000_OBLIQUITY],
    [180, 12, 0],
    [270, 18, -J2000_OBLIQUITY],
    [360, 0, 0],
  ]) {
    const actual = eclipticDirection(longitude),
      expected = direction(ra, dec);
    assert.ok(Math.hypot(...actual.map((v, i) => v - expected[i])) < 1e-12);
  }
});

test("Sun stays on the drawn ecliptic while the Moon follows its inclined orbit and moves with time", () => {
  const normal = [
    0,
    Math.cos(J2000_OBLIQUITY * DEG),
    Math.sin(J2000_OBLIQUITY * DEG),
  ];
  for (const date of ["1900-01-01", "2000-03-20", "2026-10-13", "2100-12-31"]) {
    const [sun, moon] = solarSystem(date);
    const latitude = (body) =>
      Math.asin(
        direction(body.ra, body.dec).reduce(
          (sum, v, i) => sum + v * normal[i],
          0,
        ),
      ) / DEG;
    assert.ok(Math.abs(latitude(sun)) < 1e-10);
    assert.ok(Math.abs(latitude(moon)) <= 5.1454 + 1e-10);
    const nextMoon = solarSystem(
      new Date(new Date(date).getTime() + 86400000),
    )[1];
    const a = direction(moon.ra, moon.dec),
      b = direction(nextMoon.ra, nextMoon.dec);
    const motion =
      Math.acos(
        Math.max(
          -1,
          Math.min(
            1,
            a.reduce((sum, v, i) => sum + v * b[i], 0),
          ),
        ),
      ) / DEG;
    assert.ok(motion > 10 && motion < 16);
  }
});
test("Published HYG gate coordinates are preserved and uniquely reachable", () => {
  const stars = JSON.parse(
    readFileSync(new URL("../public/data/stars.json", import.meta.url)),
  );
  const gate = stars.filter(
    (s) => s.con === "Ari" && (String(s.flam) === "17" || s.bayer === "Eta"),
  );
  assert.equal(gate.length, 1);
  assert.equal(gate[0].hip, 10306);
  assert.equal(gate[0].ra, 2.213355);
  assert.equal(gate[0].dec, 21.210993);
  assert.ok(stars.length > 8000);
  assert.ok(
    stars.every(
      (s) =>
        Number.isFinite(s.ra) &&
        s.ra >= 0 &&
        s.ra < 24 &&
        Math.abs(s.dec) <= 90 &&
        s.mag <= 6.5,
    ),
  );
});

test("All 88 constellation figures resolve to real catalogue stars without missing edges", () => {
  const stars = JSON.parse(
    readFileSync(new URL("../public/data/stars.json", import.meta.url)),
  );
  const { constellations, supplementalStars } = JSON.parse(
    readFileSync(
      new URL("../public/data/constellations.json", import.meta.url),
    ),
  );
  const figures = buildConstellations(
    [...stars, ...supplementalStars],
    constellations,
  );
  assert.equal(figures.length, 88);
  assert.equal(new Set(figures.map((f) => f.id)).size, 88);
  assert.equal(
    new Set([...stars, ...supplementalStars].map((s) => s.hip)).size,
    stars.length + supplementalStars.length,
  );
  figures.forEach((f, i) => {
    assert.ok(constellationNames[f.id]);
    assert.equal(
      f.vertices.length,
      constellations[i].lines.reduce((sum, line) => sum + line.length - 1, 0) *
        6,
    );
    assert.ok(f.vertices.length > 0 && f.vertices.every(Number.isFinite));
    assert.ok(f.ra >= 0 && f.ra < 24 && Math.abs(f.dec) <= 90);
  });
  assert.deepEqual(constellations.find((c) => c.id === "Ari").lines, [
    [13209, 9884, 8903, 8832],
  ]);
});

test("Constellation labels stay near RA zero for figures crossing the 24h seam", () => {
  const [figure] = buildConstellations(
    [
      { hip: 1, ra: 23.9, dec: 5 },
      { hip: 2, ra: 0.1, dec: 5 },
    ],
    [{ id: "test", name: "Wrap", lines: [[1, 2]] }],
  );
  assert.ok(figure.ra < 0.01 || figure.ra > 23.99);
  assert.throws(
    () => buildConstellations([], [{ id: "test", lines: [[1, 2]] }]),
    /HIP 1/,
  );
});
