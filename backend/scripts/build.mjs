/**
 * Cross-platform build script using Bun compile.
 *
 * Produces self-contained target directories for:
 *   dist/darwin-arm64/   — macOS Apple Silicon (M-series MacBook)
 *   dist/linux-arm64/    — Linux ARM64 (Raspberry Pi)
 *
 * Each target directory contains:
 *   trans       — standalone Bun-compiled binary (includes bun:sqlite)
 *   public/     — frontend static assets
 *
 * Usage:
 *   bun scripts/build.mjs                # builds frontend first, then compiles both targets
 *   bun scripts/build.mjs --skip-frontend # assumes frontend/build/ already exists
 *
 * Requirements:
 *   - Bun >= 1.1.5 (cross-compilation target support)
 *   - Node.js + pnpm (frontend Vite build)
 *
 * Cross-compilation needs a runtime binary for the target platform. Bun normally
 * downloads it from the npm registry on first use; that download is flaky on some
 * networks (e.g. `Failed to download ...: ConnectionClosed`). This script prepares
 * the target runtime itself, caches it under the OS temp dir, and falls back to
 * npmmirror when registry.npmjs.org is unreachable. Override the source with
 * BUN_COMPILE_TARGET_TARBALL_URL=<tarball-url> if needed.
 */

import { execFileSync, execSync } from 'child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const frontendRoot = path.resolve(root, '..', 'frontend');
const dist = path.join(root, 'dist');
const frontendBuild = path.join(frontendRoot, 'build');

const TARGETS = [
  {
    id: 'darwin-arm64',
    bunTarget: 'bun-darwin-arm64',
    npmPackage: '@oven/bun-darwin-aarch64',
    cacheName: 'bun-darwin-aarch64',
  },
  {
    id: 'linux-arm64',
    bunTarget: 'bun-linux-arm64',
    npmPackage: '@oven/bun-linux-aarch64',
    cacheName: 'bun-linux-aarch64',
  },
];

const BUN_VERSION =
  process.versions.bun || execFileSync('bun', ['--version'], { encoding: 'utf8' }).trim();
const HOST_TARGET = `bun-${process.platform}-${process.arch}`;
const TARGET_CACHE_DIR = path.join(tmpdir(), 'transapp-bun-targets', BUN_VERSION);

const skipFrontend = process.argv.includes('--skip-frontend');

// ── Target runtime cache ───────────────────────────────────────────────────
// Bun 的下载器在部分网络下会报 ConnectionClosed；这里直接拉 npm tarball，
// 解出 package/bin/bun 后放进 BUN_INSTALL_CACHE_DIR，让 bun build 命中缓存。
async function downloadToFile(url, destination, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0) throw new Error('empty response');
    writeFileSync(destination, bytes);
  } finally {
    clearTimeout(timer);
  }
}

async function ensureTargetRuntime(target) {
  if (target.bunTarget === HOST_TARGET) return undefined;

  const cacheFile = path.join(TARGET_CACHE_DIR, `${target.cacheName}-v${BUN_VERSION}`);
  if (existsSync(cacheFile)) {
    console.log(`  ✓ Cached runtime: ${target.cacheName}-v${BUN_VERSION}`);
    return TARGET_CACHE_DIR;
  }

  mkdirSync(TARGET_CACHE_DIR, { recursive: true });
  const tarballName = `${target.cacheName}-${BUN_VERSION}.tgz`;
  const tarballPath = path.join(TARGET_CACHE_DIR, tarballName);
  const sources = [];

  if (process.env.BUN_COMPILE_TARGET_TARBALL_URL) {
    sources.push({
      label: 'BUN_COMPILE_TARGET_TARBALL_URL',
      url: process.env.BUN_COMPILE_TARGET_TARBALL_URL,
      timeoutMs: 120_000,
    });
  }
  sources.push({
    label: 'registry.npmjs.org',
    url: `https://registry.npmjs.org/${target.npmPackage}/-/${tarballName}`,
    timeoutMs: 15_000,
  });
  sources.push({
    label: 'registry.npmmirror.com',
    url: `https://registry.npmmirror.com/${target.npmPackage}/-/${tarballName}`,
    timeoutMs: 60_000,
  });

  for (const source of sources) {
    const extractDir = mkdtempSync(path.join(tmpdir(), 'transapp-bun-extract-'));
    try {
      console.log(`  ↓ Fetching ${target.cacheName} from ${source.label}…`);
      await downloadToFile(source.url, tarballPath, source.timeoutMs);
      execFileSync('tar', ['-xzf', tarballPath, '-C', extractDir, 'package/bin/bun'], {
        stdio: 'ignore',
      });
      cpSync(path.join(extractDir, 'package', 'bin', 'bun'), cacheFile);
      chmodSync(cacheFile, 0o755);
      console.log(`  ✓ Cached runtime: ${target.cacheName}-v${BUN_VERSION}`);
      return TARGET_CACHE_DIR;
    } catch (error) {
      console.warn(`  ! ${source.label} failed: ${error.message}`);
    } finally {
      rmSync(extractDir, { recursive: true, force: true });
      rmSync(tarballPath, { force: true });
    }
  }

  throw new Error(
    `Unable to prepare Bun runtime for ${target.id}. ` +
      `Check your network or set BUN_COMPILE_TARGET_TARBALL_URL to a mirror of ${tarballName}.`
  );
}

// ── Build frontend (unless explicitly skipped) ────────────────────────────
if (skipFrontend) {
  console.log('→ Step 1: Skipping frontend build (--skip-frontend)');
} else {
  console.log('→ Step 1: Building frontend…');
  execSync('pnpm run build', { cwd: frontendRoot, stdio: 'inherit' });
  console.log('  ✓ frontend/build ready');
}

if (!existsSync(frontendBuild)) {
  console.error(
    '  ✗ frontend/build not found. Run: cd frontend && pnpm run build, or drop --skip-frontend.'
  );
  process.exit(1);
}

// ── Clean dist ────────────────────────────────────────────────────────────
if (existsSync(dist)) rmSync(dist, { recursive: true });

// Bun 编译后会残留 .<hash>-00000000.bun-build（约 68MB 的可执行文件副本），
// 每轮构建清理一次，避免仓库目录被临时文件占满。
function cleanupBunBuildTempFiles() {
  for (const name of readdirSync(root)) {
    if (name.startsWith('.') && name.endsWith('.bun-build')) {
      rmSync(path.join(root, name), { force: true });
    }
  }
}

// ── Build each target ─────────────────────────────────────────────────────
for (const target of TARGETS) {
  console.log(`\n→ Step 2 [${target.id}]: Compiling…`);
  const targetDir = path.join(dist, target.id);
  mkdirSync(targetDir, { recursive: true });

  const runtimeCache = await ensureTargetRuntime(target);
  const env = { ...process.env };
  // 已自行下载好的目标运行时，避免 Bun 再去 registry 拉取
  delete env.BUN_COMPILE_TARGET_TARBALL_URL;
  if (runtimeCache) env.BUN_INSTALL_CACHE_DIR = runtimeCache;

  const outfile = path.join(targetDir, 'trans');
  try {
    execSync(
      `bun build --compile --minify --target=${target.bunTarget} src/index.js --outfile "${outfile}"`,
      { cwd: root, stdio: 'inherit', env }
    );
  } finally {
    cleanupBunBuildTempFiles();
  }
  console.log(`  ✓ Binary: dist/${target.id}/trans`);

  // Copy frontend assets (SEA resolves public/ relative to dirname(execPath))
  cpSync(frontendBuild, path.join(targetDir, 'public'), { recursive: true });
  console.log('  ✓ Frontend: public/');
}

// ── Summary ────────────────────────────────────────────────────────────────
console.log('\n✅ Build complete!\n');
for (const target of TARGETS) {
  const binPath = path.join(dist, target.id, 'trans');
  const sizeMB = (statSync(binPath).size / 1024 / 1024).toFixed(1);
  console.log(`   dist/${target.id}/trans   ${sizeMB} MB`);
}
console.log('\nTo run on macOS:  cd dist/darwin-arm64 && ./trans');
console.log('To run on Linux:  copy dist/linux-arm64/ to the Pi, then cd linux-arm64 && ./trans');
