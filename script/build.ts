import { build as esbuild } from "esbuild";
import { build as viteBuild } from "vite";
import { rm, readFile } from "fs/promises";
import { existsSync } from "fs";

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
  // DO NOT strip .cache/ — it contains .cache/replit/modules/*.res which
  // tells the deploy runtime which Nix modules (incl. nodejs-20) to load.
  // Removing it makes `node` disappear from PATH in the deployed container.
  const paths = [
    "models",
    ".eva-backups",
    ".eva-escapes",
    "attached_assets",
    "batch_data",
    "screenshots",
    "__pycache__",
  ];
  for (const p of paths) {
    if (existsSync(p)) {
      console.log(`  removing ${p}/`);
      await rm(p, { recursive: true, force: true });
    }
  }
}

buildAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
