#!/usr/bin/env node

import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

async function filesUnder(root, relativeDirectory) {
  const absoluteDirectory = path.join(root, relativeDirectory);
  let entries;
  try {
    entries = await readdir(absoluteDirectory, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return [];
    throw error;
  }

  const nested = await Promise.all(entries.map(async (entry) => {
    const relativePath = path.join(relativeDirectory, entry.name);
    if (entry.isDirectory()) return filesUnder(root, relativePath);
    return [relativePath.replaceAll(path.sep, '/')];
  }));
  return nested.flat().sort();
}

export async function validateTemplateState(projectRootInput = process.cwd()) {
  const projectRoot = path.resolve(projectRootInput);
  const contentFiles = (await filesUnder(projectRoot, 'content'))
    .filter((file) => path.basename(file) !== '.gitkeep');
  const publicImageFiles = await filesUnder(projectRoot, 'public/images');
  const personalImageFiles = publicImageFiles.filter(
    (file) => file !== 'public/images/og-default.svg'
      && !file.startsWith('public/images/fixtures/'),
  );
  const temporaryDesignFiles = await filesUnder(projectRoot, 'public/design-options');

  const forbidden = [...contentFiles, ...personalImageFiles, ...temporaryDesignFiles];
  if (forbidden.length > 0) {
    throw new Error([
      '空白模板校验失败：仓库包含会被用户误认成默认 Demo 的内容。',
      ...forbidden.map((file) => `- ${file}`),
      '请删除人物资料、项目、文章、个人素材与临时设计候选，再重试。',
    ].join('\n'));
  }

  return {
    contentFiles: 0,
    personalImageFiles: 0,
    temporaryDesignFiles: 0,
  };
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : undefined;
if (invokedPath === import.meta.url) {
  try {
    await validateTemplateState();
    console.log('✓ 仓库是未初始化的空白模板，不含人物、项目、文章或个人素材 Demo');
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
