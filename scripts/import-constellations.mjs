// Usage: node scripts/import-constellations.mjs path/to/stellarium-modern.json
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const raw = await readFile(process.argv[2], "utf8");
const source = JSON.parse(raw);
// HYG v4.1 stars used by these figures but just below our magnitude 6.5 cutoff.
const supplementalStars = [
  {
    hip: 30665,
    proper: "",
    ra: 6.444224,
    dec: 13.101172,
    mag: 6.6,
    con: "Gem",
    bayer: "",
    flam: "",
    ci: 0.6,
  },
  {
    hip: 33165,
    proper: "",
    ra: 6.903623,
    dec: -23.928336,
    mag: 6.65,
    con: "CMa",
    bayer: "",
    flam: "",
    ci: 0.6,
  },
];
const constellations = source.constellations.map((c) => ({
  id: c.id.split(" ").at(-1),
  name: c.common_name.native || c.common_name.english,
  lines: c.lines,
}));
const stars = JSON.parse(await readFile("public/data/stars.json", "utf8"));
const hips = new Set([...stars, ...supplementalStars].map((s) => s.hip));
if (constellations.length !== 88)
  throw new Error("Expected all 88 constellations.");
for (const c of constellations)
  for (const hip of c.lines.flat())
    if (!hips.has(hip))
      throw new Error(`Missing catalogue coordinate: HIP ${hip}`);
await writeFile(
  "public/data/constellations.json",
  JSON.stringify({ constellations, supplementalStars }) + "\n",
);
console.log(
  `Exported 88 constellations; source SHA256: ${createHash("sha256").update(raw).digest("hex")}`,
);
