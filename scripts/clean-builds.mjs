import { rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const standardBuildDirectories = [
  'dist',
  'dist-fixture-project',
  'dist-fixture-article',
  'dist-fixture-profile',
];

export const acceptanceBuildDirectories = standardBuildDirectories.filter(
  (directory) => directory !== 'dist',
);

async function cleanBuildDirectories(root, directories) {
  const resolvedRoot = path.resolve(root);

  for (const directory of directories) {
    const target = path.resolve(resolvedRoot, directory);
    if (path.dirname(target) !== resolvedRoot || !/^dist(?:$|-)/.test(path.basename(target))) {
      throw new Error(`拒绝清理不安全的验收目录：${target}`);
    }
    await rm(target, { recursive: true, force: true });
  }
}

export async function cleanStandardBuilds(root = process.cwd()) {
  await cleanBuildDirectories(root, standardBuildDirectories);
}

export async function cleanAcceptanceBuilds(root = process.cwd()) {
  await cleanBuildDirectories(root, acceptanceBuildDirectories);
}

async function main() {
  try {
    const acceptanceOnly = process.argv.slice(2).includes('--acceptance-only');
    if (acceptanceOnly) {
      await cleanAcceptanceBuilds();
      console.log('✓ 已清理三套内部夹具构建产物，只保留当前网站的 dist/');
    } else {
      await cleanStandardBuilds();
      console.log('✓ 已清理当前网站与三套内部夹具的旧构建产物');
    }
  } catch (error) {
    console.error(`清理构建产物失败：${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : undefined;
if (invokedPath === import.meta.url) {
  await main();
}
