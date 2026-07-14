import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outfile: "dist/backend.bundle.js",
  external: ["better-sqlite3"],
  banner: {
    js: `import { createRequire } from "node:module"; globalThis.require = createRequire(import.meta.url);`,
  },
});

console.log("Backend bundled to dist/backend.bundle.js");
