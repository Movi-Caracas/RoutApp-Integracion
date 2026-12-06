import { spawnSync } from 'node:child_process';
import { rmSync, mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const isWin = process.platform === 'win32';
const tmpDirName = '.tmp-esbuild';
const repoRoot = process.cwd();
const isolatedTemp = resolve(repoRoot, tmpDirName);

const env = { ...process.env };

if (isWin) {
  try {
    rmSync(isolatedTemp, { recursive: true, force: true });
  } catch {}
  mkdirSync(isolatedTemp, { recursive: true });
  env.TEMP = isolatedTemp;
  env.TMP = isolatedTemp;
}

const appDir = resolve(repoRoot, 'apps/routapp');

const rootTsc = resolve(repoRoot, 'node_modules/typescript/bin/tsc');
const appTsc = resolve(appDir, 'node_modules/typescript/bin/tsc');
const tscBin = existsSync(rootTsc) ? rootTsc : appTsc;

const rootVite = resolve(repoRoot, 'node_modules/vite/bin/vite.js');
const appVite = resolve(appDir, 'node_modules/vite/bin/vite.js');
const viteBin = existsSync(rootVite) ? rootVite : appVite;

try {
  const tscResult = spawnSync(process.execPath, [tscBin, '-p', resolve(appDir, 'tsconfig.json'), '--noEmit'], {
    cwd: appDir,
    env,
    stdio: 'inherit',
  });
  const tscExit = tscResult.status ?? 1;
  if (tscExit !== 0) {
    process.exit(tscExit);
  }

  const viteResult = spawnSync(process.execPath, [viteBin, 'build'], {
    cwd: appDir,
    env,
    stdio: 'inherit',
  });
  const viteExit = viteResult.status ?? 1;
  if (viteExit !== 0) {
    process.exit(viteExit);
  }
} finally {
  if (isWin) {
    try {
      rmSync(isolatedTemp, { recursive: true, force: true });
    } catch {}
  }
}
