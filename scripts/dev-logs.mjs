#!/usr/bin/env node

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function readDevLog(root = process.cwd()) {
  try {
    return await readFile(path.join(root, '.astro', 'dev.log'), 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

export function getDevLogHint(log) {
  if (/listen (?:EPERM|EACCES)/i.test(log)) {
    return '当前 Agent 环境不允许监听本地端口。请在项目目录的普通本地终端重新运行本阶段原命令：阶段 3 三套设计使用 npm run dev:design，阶段 4 正式站点定制使用 npm run dev；不要用 npm run dev 绕过设计 HTML 门禁。';
  }
  return null;
}

export async function main() {
  const log = await readDevLog();
  if (log === null) {
    console.error('没有找到 .astro/dev.log。若开发服务以前台方式运行，请查看启动它的终端；否则重新运行本阶段原命令：阶段 3 使用 npm run dev:design，阶段 4 使用 npm run dev。');
    process.exitCode = 1;
    return;
  }

  process.stdout.write(log.endsWith('\n') ? log : `${log}\n`);
  const hint = getDevLogHint(log);
  if (hint) console.error(`\n提示：${hint}`);
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : undefined;
if (invokedPath === import.meta.url) {
  main().catch((error) => {
    console.error(`无法读取开发服务日志：${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
