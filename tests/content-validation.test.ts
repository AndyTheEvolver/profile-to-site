import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  ContentValidationError,
  type ContentIssue,
  validateAsset,
  validateContent,
} from '../scripts/validate-content';

test('未初始化的内容目录可以保持空白', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'profile-to-site-blank-content-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await Promise.all([
    mkdir(path.join(root, 'projects'), { recursive: true }),
    mkdir(path.join(root, 'articles'), { recursive: true }),
  ]);

  await assert.rejects(access(path.join(root, 'profile.yaml')));
  await assert.rejects(access(path.join(root, 'design.yaml')));
});

test('内部项目型夹具在没有文章时仍然通过', async () => {
  const result = await validateContent('tests/fixtures/project-site');
  assert.ok(result.projects > 0);
  assert.equal(result.articles, 0);
});

test('只有文章、没有项目目录的资料仍然通过', async () => {
  const result = await validateContent('tests/fixtures/article-site');
  assert.equal(result.projects, 0);
  assert.ok(result.articles > 0);
});

test('没有项目、文章、头像或邮箱的最小资料仍然通过', async () => {
  const result = await validateContent('tests/fixtures/profile-site');
  assert.equal(result.projects, 0);
  assert.equal(result.articles, 0);
});

test('无效人物给出具体字段和素材错误', async () => {
  await assert.rejects(
    () => validateContent('tests/fixtures/invalid-site'),
    (error: unknown) => {
      assert.ok(error instanceof ContentValidationError);
      const locations = error.issues.map((issue) => `${issue.file}.${issue.field ?? ''}`);
      assert.ok(locations.includes('profile.yaml.displayName'));
      assert.ok(locations.includes('profile.yaml.email'));
      assert.ok(locations.includes('profile.yaml.avatar'));
      assert.ok(locations.includes('profile.yaml.language'));
      assert.ok(locations.includes('profile.yaml.socials.0.url'));
      assert.ok(locations.includes('projects/broken.md.date'));
      assert.ok(locations.includes('articles/broken-date.md.date'));
      assert.ok(error.issues.some((issue) => issue.message.includes('emial')));
      assert.ok(error.issues.some((issue) => issue.message.includes('日期不存在：2026-02-30')));
      assert.ok(error.issues.some((issue) => issue.message.includes('YYYY-MM-DD')));
      assert.ok(error.issues.every((issue) => issue.file && issue.message));
      return true;
    },
  );
});

test('头像和封面拒绝目录与非图片文件', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'profile-to-site-assets-'));
  const images = path.join(root, 'public', 'images');
  await mkdir(images, { recursive: true });
  await mkdir(path.join(images, 'folder.png'));
  await writeFile(path.join(images, 'notes.txt'), 'not an image', 'utf8');
  t.after(() => rm(root, { recursive: true, force: true }));

  const issues: ContentIssue[] = [];
  await validateAsset('/images/folder.png', 'profile.yaml', 'avatar', root, issues);
  await validateAsset('/images/notes.txt', 'profile.yaml', 'avatar', root, issues);

  assert.ok(issues.some((issue) => issue.message.includes('普通文件')));
  assert.ok(issues.some((issue) => issue.message.includes('图片素材')));
});

test('头像和封面拒绝指向 public 外部的符号链接', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'profile-to-site-symlink-'));
  const images = path.join(root, 'public', 'images');
  const privateFile = path.join(root, 'private.svg');
  const linkedFile = path.join(images, 'linked.svg');
  await mkdir(images, { recursive: true });
  await writeFile(privateFile, '<svg xmlns="http://www.w3.org/2000/svg"/>', 'utf8');
  t.after(() => rm(root, { recursive: true, force: true }));

  try {
    await symlink(privateFile, linkedFile, 'file');
  } catch (error) {
    if (error instanceof Error && 'code' in error && ['EPERM', 'EACCES'].includes(String(error.code))) {
      t.skip('当前系统不允许普通进程创建符号链接；其余素材校验仍已执行');
      return;
    }
    throw error;
  }

  const issues: ContentIssue[] = [];
  await validateAsset('/images/linked.svg', 'profile.yaml', 'avatar', root, issues);
  assert.ok(issues.some((issue) => issue.message.includes('符号链接')));
});
