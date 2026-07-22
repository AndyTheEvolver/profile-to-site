#!/usr/bin/env node

import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';

export const pendingArtDirection = 'pending-art-direction';

export async function validateFinalState(
  contentDirectoryInput = 'content',
  projectRootInput = process.cwd(),
) {
  const projectRoot = path.resolve(projectRootInput);
  const contentDirectory = path.resolve(projectRoot, contentDirectoryInput);
  const designFile = path.join(contentDirectory, 'design.yaml');

  let source;
  try {
    source = await readFile(designFile, 'utf8');
  } catch (error) {
    const isMissing = error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT';
    if (isMissing) {
      try {
        await access(path.join(contentDirectory, 'profile.yaml'));
      } catch (profileError) {
        const profileIsMissing = profileError
          && typeof profileError === 'object'
          && 'code' in profileError
          && profileError.code === 'ENOENT';
        if (profileIsMissing) {
          throw new Error([
            '当前仓库还是未初始化的空白模板，没有个人资料或最终设计。',
            '请在编程 Agent 中打开 prompts/00-start.md，并让 Agent 严格按其中流程开始采访。',
            '如果你只是想确认刚克隆的模板本身完好，请运行 npm run check:template。',
          ].join('\n'));
        }
      }
    }
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`最终状态校验失败：无法读取 ${contentDirectoryInput}/design.yaml：${reason}`);
  }

  let design;
  try {
    design = parse(source);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`最终状态校验失败：${contentDirectoryInput}/design.yaml 不是有效 YAML：${reason}`);
  }

  const direction = design && typeof design === 'object' && !Array.isArray(design)
    ? design.direction
    : undefined;
  if (typeof direction !== 'string' || !direction.trim()) {
    throw new Error(`最终状态校验失败：${contentDirectoryInput}/design.yaml 缺少有效的 direction；请先运行 npm run validate:content。`);
  }
  if (direction.trim() === pendingArtDirection) {
    throw new Error([
      `最终状态校验失败：${contentDirectoryInput}/design.yaml 仍是阶段 2 的暂存设计方向 pending-art-direction。`,
      '请完成阶段 3 的 A/B/C 设计选择并覆盖 design.yaml 后，再运行正式站点预览、构建或总验收。',
      '三套设计预览本身请使用 npm run dev:design。',
    ].join('\n'));
  }

  return { direction: direction.trim() };
}

export function contentArgument(
  args = process.argv.slice(2),
  environment = process.env,
) {
  const inline = args.find((argument) => argument.startsWith('--content='));
  if (inline) {
    const value = inline.slice('--content='.length).trim();
    if (!value) throw new Error('--content 需要一个内容目录。');
    return value;
  }

  const index = args.indexOf('--content');
  if (index >= 0) {
    const value = args[index + 1];
    if (!value || value.startsWith('--')) throw new Error('--content 需要一个内容目录。');
    return value;
  }

  return environment.PROFILE_TO_SITE_CONTENT_DIR || 'content';
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : undefined;
if (invokedPath === import.meta.url) {
  try {
    const contentDirectory = contentArgument();
    const result = await validateFinalState(contentDirectory);
    console.log(`✓ 最终设计状态有效：${contentDirectory}（${result.direction}）`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
