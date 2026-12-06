import { spawnSync } from 'node:child_process';
import { rmSync, mkdirSync } from 'node:fs';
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

try {
  const result = spawnSync('npm --prefix apps/routapp run build', {
    env,
    stdio: 'inherit',
    shell: true,
  });

  const exitCode = result.status ?? 1;
  if (exitCode !== 0) {
    process.exit(exitCode);
  }
} finally {
  if (isWin) {
    try {
      rmSync(isolatedTemp, { recursive: true, force: true });
    } catch {}
  }
}
