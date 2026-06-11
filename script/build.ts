import { build as esbuild } from "esbuild";
import { build as viteBuild } from "vite";
import { rm, readFile, writeFile } from "fs/promises";
import { existsSync } from "fs";
import { join } from "path";

// node-llama-cpp transitively imports the ESM-only package `stdout-update`,
// which exposes its entry ONLY through its package.json "exports" map
// (./lib/index.js) with no root index.js and no "main". In the production
// deploy image (`node dist/index.cjs`) the resolver falls back to the legacy
// root index.js for that package instead of honoring exports, so the import
// fails with "Cannot find package '.../stdout-update/index.js'" and the local
// model load aborts. We bake a tiny root index.js shim into the deploy image
// that re-exports ./lib/index.js via a *relative* path (which bypasses the
// exports map). server/local-brain.ts also writes this shim at runtime as a
// fallback; doing it here means the image ships correct without depending on a
// writable filesystem at runtime. Harmless in dev (exports already wins).
async function ensureStdoutUpdateShim() {
  const pkgDir = "node_modules/stdout-update";
  if (!existsSync(pkgDir)) return;
  if (!existsSync(join(pkgDir, "lib", "index.js"))) return;
  const shimPath = join(pkgDir, "index.js");
  if (existsSync(shimPath)) return;
  console.log("  writing stdout-update root index.js shim");
  await writeFile(shimPath, 'export { default } from "./lib/index.js";\n', "utf-8");
}

// node-llama-cpp ships prebuilt binaries for every linux-x64 variant
// (cpu, cuda, cuda-ext, vulkan). The cuda/vulkan variants alone are
// ~673 MB combined and Replit's deploy host installs all of them because
// they share identical os/cpu/libc constraints. We only need the CPU
// build at runtime, so strip the rest before the deploy snapshot.
async function stripUnusedLlamaBinaries() {
  const keep = new Set(["linux-x64"]);
  const base = "node_modules/@node-llama-cpp";
  if (!existsSync(base)) return;
  const all = [
    "linux-x64-cuda",
    "linux-x64-cuda-ext",
    "linux-x64-vulkan",
    "linux-arm64",
    "linux-armv7l",
    "mac-arm64-metal",
    "mac-x64",
    "win-arm64",
    "win-x64",
    "win-x64-cuda",
    "win-x64-cuda-ext",
    "win-x64-vulkan",
  ];
  for (const pkg of all) {
    if (keep.has(pkg)) continue;
    const p = `${base}/${pkg}`;
    if (existsSync(p)) {
      console.log(`  stripping ${p}`);
      await rm(p, { recursive: true, force: true });
    }
  }
}

// server deps to bundle to reduce openat(2) syscalls
// which helps cold start times
const allowlist = [
  "@google/generative-ai",
  "axios",
  "complex.js",
  "connect-pg-simple",
  "cookie-parser",
  "cors",
  "date-fns",
  "drizzle-orm",
  "drizzle-zod",
  "express",
  "express-rate-limit",
  "express-session",
  "jsonwebtoken",
  "mathjs",
  "memorystore",
  "multer",
  "nanoid",
  "nodemailer",
  "openai",
  "p-limit",
  "p-retry",
  "passport",
  "passport-local",
  "pg",
  "stripe",
  "twitter-api-v2",
  "uuid",
  "ws",
  "xlsx",
  "zod",
  "zod-validation-error",
];

async function buildAll() {
  await rm("dist", { recursive: true, force: true });

  console.log("building client...");
  await viteBuild();

  console.log("building server...");
  const pkg = JSON.parse(await readFile("package.json", "utf-8"));
  const allDeps = [
    ...Object.keys(pkg.dependencies || {}),
    ...Object.keys(pkg.devDependencies || {}),
  ];
  const externals = allDeps.filter((dep) => !allowlist.includes(dep));

  await esbuild({
    entryPoints: ["server/index.ts"],
    platform: "node",
    bundle: true,
    format: "cjs",
    outfile: "dist/index.cjs",
    define: {
      "process.env.NODE_ENV": '"production"',
    },
    minify: true,
    external: externals,
    logLevel: "info",
  });

  console.log("ensuring stdout-update root index.js shim for deploy image...");
  await ensureStdoutUpdateShim();

  console.log("stripping unused @node-llama-cpp platform binaries...");
  await stripUnusedLlamaBinaries();

  // Always strip dev-only artifacts during `npm run build`. Local
  // development uses `npm run dev` (tsx) and never triggers this. The
  // only time `npm run build` runs is the Replit deploy pipeline, where
  // we MUST keep the image under 8 GiB. REPLIT_DEPLOYMENT is a runtime
  // env var (not set during the build phase) so we can't gate on it.
  console.log("stripping dev-only workspace artifacts for deploy image...");
  await stripDeployOnlyArtifacts();
}

// Things present in the dev workspace that should NOT ship in the deploy
// image. The Phi-3 GGUF model alone is 2.3 GB and auto-downloads on first
// off-grid use via ensureLocalModel(), so we don't need to ship it.
// Backups, escapes, caches, and editor-only assets are dev-time only.
async function stripDeployOnlyArtifacts() {
  // DO NOT strip all of .cache/. It contains .cache/replit/modules/*.res
  // which tells the deploy runtime which Nix modules (incl. nodejs-20) to
  // load. Removing it makes `node` disappear from PATH in the deployed
  // container. We strip only the .cache/uv subdir (Python cache) below.
  const paths = [
    "models",
    ".eva-backups",
    ".eva-escapes",
    "attached_assets",
    "batch_data",
    "screenshots",
    "__pycache__",
    // Large dev-only dirs that pushed the image past the 8 GiB limit. None
    // are read by the running server (verified: no server/shared refs).
    // export/ = backup tarballs, .local/ = agent state, .cache/uv = Python
    // package cache. Reserved VM deploy builds run on an ephemeral copy, so
    // these deletions never touch the dev workspace (proof: models/ survives
    // in dev). NOTE: do not add .git here, since a stray local `npm run
    // build` would then wipe history, and it is not needed for the size fix.
    "export",
    ".local",
    ".cache/uv",
  ];
  for (const p of paths) {
    if (existsSync(p)) {
      console.log(`  removing ${p}/`);
      await rm(p, { recursive: true, force: true });
    }
  }

  // .git history ships in the deploy image by default and can contain old
  // credential files (e.g. a previously committed, since-deleted Instagram
  // session) plus the full source. Strip it from the production image, but
  // ONLY when DEPLOY_BUILD=1, which the .replit deploy build command sets.
  // This guard guarantees a stray local `npm run build` can never wipe git
  // history (DEPLOY_BUILD is unset in dev), while the real deploy excludes it.
  if (process.env.DEPLOY_BUILD === "1" && existsSync(".git")) {
    console.log("  removing .git/ (deploy build only)");
    await rm(".git", { recursive: true, force: true });
  }
}

buildAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
