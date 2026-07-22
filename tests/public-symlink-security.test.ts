import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assertNoSymbolicLinks } from '../scripts/build.mjs';

const unsupportedSymlinkCodes = new Set(['EACCES', 'EPERM', 'UNKNOWN']);

async function createLinkOrSkip(
  t: test.TestContext,
  target: string,
  linkPath: string,
  type?: 'dir' | 'file' | 'junction',
) {
  try {
    await symlink(target, linkPath, type);
    return true;
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error
      ? String(error.code)
      : undefined;
    if (code && unsupportedSymlinkCodes.has(code)) {
      t.skip(`当前平台不允许创建测试符号链接（${code}）`);
      return false;
    }
    throw error;
  }
}

test('普通 public 文件树可以通过链接安全检查', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'profile-to-site-public-tree-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  await mkdir(path.join(root, 'images', 'nested'), { recursive: true });
  await writeFile(path.join(root, 'favicon.svg'), '<svg/>', 'utf8');
  await writeFile(path.join(root, 'images', 'nested', 'avatar.svg'), '<svg/>', 'utf8');

  await assert.doesNotReject(assertNoSymbolicLinks(root));
});

test('public 中的文件符号链接会在构建前被拒绝', async (t) => {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'profile-to-site-public-file-link-'));
  t.after(() => rm(sandbox, { recursive: true, force: true }));

  const publicRoot = path.join(sandbox, 'public');
  const privateFile = path.join(sandbox, 'private-avatar.svg');
  await mkdir(path.join(publicRoot, 'images'), { recursive: true });
  await writeFile(privateFile, '<svg><text>private</text></svg>', 'utf8');
  if (!await createLinkOrSkip(t, privateFile, path.join(publicRoot, 'images', 'avatar.svg'), 'file')) return;

  await assert.rejects(assertNoSymbolicLinks(publicRoot), /public\/images\/avatar\.svg/);
});

test('public 中的目录链接或 junction 会在构建前被拒绝', async (t) => {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'profile-to-site-public-dir-link-'));
  t.after(() => rm(sandbox, { recursive: true, force: true }));

  const publicRoot = path.join(sandbox, 'public');
  const privateDirectory = path.join(sandbox, 'private-files');
  await mkdir(publicRoot, { recursive: true });
  await mkdir(privateDirectory, { recursive: true });
  await writeFile(path.join(privateDirectory, 'private.txt'), 'private', 'utf8');
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  if (!await createLinkOrSkip(t, privateDirectory, path.join(publicRoot, 'leaked-dir'), linkType)) return;

  await assert.rejects(assertNoSymbolicLinks(publicRoot), /public\/leaked-dir/);
});

test('public 根目录本身不能是符号链接或 junction', async (t) => {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'profile-to-site-public-root-link-'));
  t.after(() => rm(sandbox, { recursive: true, force: true }));

  const realPublic = path.join(sandbox, 'real-public');
  const linkedPublic = path.join(sandbox, 'public');
  await mkdir(realPublic, { recursive: true });
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  if (!await createLinkOrSkip(t, realPublic, linkedPublic, linkType)) return;

  await assert.rejects(assertNoSymbolicLinks(linkedPublic), /检测到不安全的符号链接：public/);
});
