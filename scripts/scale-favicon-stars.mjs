import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const usage =
  "用法：npm run favicon:scale -- <倍率>\n同时缩放星点和罗盘。例如：2 放大两倍，0.5 缩小一半，1 恢复原始大小。";

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && ["--help", "-h"].includes(args[0])) {
    console.log(usage);
    return;
  }
  const scale = Number(args[0]);
  if (args.length !== 1 || !Number.isFinite(scale) || scale <= 0)
    throw new Error(`倍率必须是大于 0 的有限数字。\n${usage}`);

  // Resolve from this script, so invoking it from another directory is safe.
  const target = new URL("../public/favicon.svg", import.meta.url);
  const svg = await readFile(target, "utf8");
  let count = 0;
  let updated = svg.replace(
    /<g\b[^>]*\bfilter="url\(#starGlow\)"[^>]*>[\s\S]*?<\/g>/,
    (group) =>
      group.replace(/<circle\b[^>]*\/>/g, (circle) => {
        const radius = circle.match(/\sr="([^"]+)"/);
        const baseline = circle.match(/\sdata-base-r="([^"]+)"/);
        const base = Number(baseline?.[1] ?? radius?.[1]);
        const next = base * scale;
        if (
          !radius ||
          !Number.isFinite(base) ||
          base <= 0 ||
          !Number.isFinite(next) ||
          next <= 0
        )
          throw new Error("星点半径无效或缩放结果超出范围，文件未修改。");
        count++;
        // Save the baseline once; subsequent runs use an absolute multiplier.
        const value = Number(next.toPrecision(12));
        const changed = circle.replace(/\sr="[^"]+"/, ` r="${value}"`);
        return baseline
          ? changed
          : changed.replace(/\/>$/, ` data-base-r="${base}"/>`);
      }),
  );
  if (!count) throw new Error("未找到 starGlow 组中的星点，文件未修改。");
  let compassFound = false;
  updated = updated.replace(/<g\b(?=[^>]*\sid="compass")[^>]*>/, (group) => {
    const transform = group.match(/\stransform="([^"]+)"/);
    const current = transform?.[1].match(/\bscale\(\s*([^\s,)]+)\s*\)/);
    const baseline = group.match(/\sdata-base-scale="([^"]+)"/);
    const base = Number(baseline?.[1] ?? current?.[1]);
    const next = base * scale;
    if (
      !current ||
      !Number.isFinite(base) ||
      base <= 0 ||
      !Number.isFinite(next) ||
      next <= 0
    )
      throw new Error("罗盘缩放无效或结果超出范围，文件未修改。");
    compassFound = true;
    const value = Number(next.toPrecision(12));
    const scaled = transform[1].replace(current[0], `scale(${value})`);
    const changed = group.replace(
      /\stransform="[^"]+"/,
      ` transform="${scaled}"`,
    );
    return baseline
      ? changed
      : changed.replace(/>$/, ` data-base-scale="${base}">`);
  });
  if (!compassFound) throw new Error("未找到 compass 罗盘，文件未修改。");
  if (updated !== svg) await writeFile(target, updated, "utf8");
  console.log(
    `已将 ${count} 个星点和罗盘缩放至原始大小的 ${scale} 倍：${fileURLToPath(target)}`,
  );
  console.log(
    "本地服务无需重启。刷新网页查看；若图标仍被浏览器缓存，请强制刷新或重新打开标签页。",
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
