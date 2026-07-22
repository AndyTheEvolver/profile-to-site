import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { explainEmptyCollections } from './build.mjs';
import { contentArgument } from './validate-final-state.mjs';

const projectRoot = process.cwd();
const require = createRequire(import.meta.url);
const astroPackage = require.resolve('astro/package.json');
const astroCli = path.join(path.dirname(astroPackage), 'bin', 'astro.mjs');
const contentDirectory = contentArgument();

// Keep `astro check` independent from whichever fixture was built last.
await rm(path.join(projectRoot, 'node_modules', '.astro', 'data-store.json'), { force: true });
await explainEmptyCollections(path.resolve(projectRoot, contentDirectory));

const child = spawn(process.execPath, [astroCli, 'check'], {
  cwd: projectRoot,
  env: {
    ...process.env,
    PROFILE_TO_SITE_CONTENT_DIR: contentDirectory,
  },
  stdio: 'inherit',
});

child.on('error', (error) => {
  console.error(`无法启动 Astro 检查：${error.message}`);
  process.exitCode = 1;
});

child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
