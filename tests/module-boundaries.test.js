import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const sourceRoot = path.join(root, "src");
async function modules(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? modules(file) : /\.(js|jsx)$/.test(file) ? [file] : [];
  }));
  return nested.flat();
}
const files = await modules(sourceRoot);
const sources = new Map(await Promise.all(files.map(async (file) => [file, await readFile(file, "utf8")])));
const within = (file, directory) => file.startsWith(path.join(sourceRoot, directory) + path.sep);
function dependencies(file) {
  return [...sources.get(file).matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["']([^"']+)["']/g)]
    .map((match) => match[1]);
}
function localFile(file, specifier) {
  if (specifier.startsWith("@/")) return path.resolve(sourceRoot, specifier.slice(2));
  if (specifier.startsWith(".")) return path.resolve(path.dirname(file), specifier);
  return null;
}

test("lib remains environment-independent and source imports resolve after relocation", async () => {
  await assert.rejects(access(path.join(root, "server")), { code: "ENOENT" });
  for (const file of files) {
    for (const specifier of dependencies(file)) {
      const target = localFile(file, specifier);
      if (target) await access(target);
      if (within(file, "lib")) {
        assert.ok(target && within(target, "lib"), file + " imports " + specifier);
      }
      if (within(file, "app")) {
        assert.ok(!target || !within(target, "server/db"), "App entry imports the database: " + file);
      }
    }
    if (within(file, "lib")) assert.doesNotMatch(sources.get(file), /\bprocess\.env\b/);
  }
});

test("client module graphs cannot import server code except through Server Actions", () => {
  function visit(file, seen) {
    if (!sources.has(file) || seen.has(file)) return;
    seen.add(file);
    if (/^["']use server["'];/.test(sources.get(file))) return;
    assert.ok(!within(file, "server"), "Client graph reaches " + file);
    for (const specifier of dependencies(file)) {
      const target = localFile(file, specifier);
      if (target) visit(target, seen);
    }
  }
  for (const file of files) {
    if (/^["']use client["'];/.test(sources.get(file))) visit(file, new Set());
  }
});

test("DTOs depend only on pure DTO and shared modules; app entries call services", () => {
  for (const file of files) {
    for (const specifier of dependencies(file)) {
      const target = localFile(file, specifier);
      if (within(file, "server/dto")) {
        assert.ok(
          target && (within(target, "server/dto") || within(target, "lib")),
          "DTO imports a non-pure dependency: " + file + " -> " + specifier,
        );
      }
      if (within(file, "app")) {
        assert.ok(!target || !within(target, "server/dto"), "App entry imports a DTO directly: " + file);
      }
    }
    if (within(file, "server/dto")) assert.doesNotMatch(sources.get(file), /\bprocess\.env\b/);
  }
});

test("server and shared modules have no circular dependencies", () => {
  const visited = new Set();
  const active = new Set();
  function visit(file, chain = []) {
    if (!sources.has(file) || visited.has(file)) return;
    assert.ok(!active.has(file), "Circular dependency: " + [...chain, file].join(" -> "));
    active.add(file);
    for (const specifier of dependencies(file)) {
      const target = localFile(file, specifier);
      if (target) visit(target, [...chain, file]);
    }
    active.delete(file);
    visited.add(file);
  }
  for (const file of files) {
    if (within(file, "server") || within(file, "lib")) visit(file);
  }
});
