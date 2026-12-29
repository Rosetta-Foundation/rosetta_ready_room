import { build } from "esbuild";
import { mkdir, rm, copyFile, writeFile } from "node:fs/promises";
for (const dir of ["dist/site", "dist/api"]) {
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
}
await build({
  entryPoints: ["dist/lambda.js"],
  platform: "node",
  target: "node22",
  bundle: true,
  outfile: "dist/api/index.js",
});
await build({
  entryPoints: ["dist/typed/browser/index.js"],
  platform: "browser",
  minify: true,
  bundle: true,
  outfile: "dist/site/client.js",
});
await build({
  entryPoints: ["public/room.css"],
  bundle: true,
  outfile: "dist/site/room.css",
});
for (const file of ["index.html", "addi.png", "robots.txt"])
  await copyFile("public/" + file, "dist/site/" + file);
await writeFile("dist/api/package.json", JSON.stringify({ type: "commonjs" }));
