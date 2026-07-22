import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MINIMUM_NODE_VERSION = [22, 12, 0];

export function parseNodeVersion(version) {
  const match = /^(?:v)?(\d+)\.(\d+)\.(\d+)/.exec(version);
  return match ? match.slice(1).map(Number) : null;
}

export function isSupportedNode(version = process.versions.node) {
  const parsed = parseNodeVersion(version);
  if (!parsed) return false;

  for (let index = 0; index < MINIMUM_NODE_VERSION.length; index += 1) {
    if (parsed[index] !== MINIMUM_NODE_VERSION[index]) {
      return parsed[index] > MINIMUM_NODE_VERSION[index];
    }
  }

  return true;
}

export function assertRuntime(version = process.versions.node) {
  if (!isSupportedNode(version)) {
    throw new Error([
      `当前 Node.js 版本是 v${version}，本项目需要 Node.js 22.12.0 或更高版本。`,
      '请先升级 Node.js；如果使用 nvm，可在项目目录运行：nvm install && nvm use',
    ].join('\n'));
  }
}

export function checkRuntime(version = process.versions.node) {
  try {
    assertRuntime(version);
  } catch (error) {
    console.error(`环境检查失败：${error instanceof Error ? error.message : String(error)}`);
    return false;
  }

  console.log(`环境检查通过：Node.js v${version}`);
  return true;
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : undefined;
if (invokedPath === import.meta.url && !checkRuntime()) {
  process.exitCode = 1;
}
