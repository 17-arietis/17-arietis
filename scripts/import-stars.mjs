// Usage: node scripts/import-stars.mjs path/to/hygdata_v41.csv
// Download the original separately; this tool performs no network requests.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
const source = process.argv[2];
if (!source) throw new Error("Provide the local path to HYG v4.1 CSV.");
const csv = await readFile(source, "utf8");
const rows = [];
let row = [],
  cell = "",
  quoted = false;
for (let i = 0; i < csv.length; i++) {
  const ch = csv[i];
  if (ch === '"') {
    if (quoted && csv[i + 1] === '"') {
      cell += '"';
      i++;
    } else quoted = !quoted;
  } else if (ch === "," && !quoted) {
    row.push(cell);
    cell = "";
  } else if (ch === "\n" && !quoted) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
    row = [];
    cell = "";
  } else cell += ch;
}
if (cell || row.length) {
  row.push(cell.replace(/\r$/, ""));
  rows.push(row);
}
const columns = rows.shift();
const stars = rows
  .map((values) =>
    Object.fromEntries(columns.map((name, i) => [name, values[i]])),
  )
  .filter(
    (s) =>
      s.hip &&
      s.mag !== "" &&
      Number.isFinite(Number(s.mag)) &&
      Number(s.mag) <= 6.5,
  )
  .map((s) => ({
    hip: Number(s.hip),
    proper: s.proper || "",
    ra: Number(s.ra),
    dec: Number(s.dec),
    mag: Number(s.mag),
    con: s.con,
    bayer: s.bayer || "",
    flam: s.flam || "",
    ci: s.ci ? Number(s.ci) : 0.6,
  }));
if (!stars.some((s) => s.hip === 10306))
  throw new Error("Gate star missing; check catalogue version.");
await mkdir("public/data", { recursive: true });
await writeFile("public/data/stars.json", JSON.stringify(stars) + "\n");
console.log(
  `Exported ${stars.length} stars. Source SHA256: ${createHash("sha256").update(csv).digest("hex")}`,
);
