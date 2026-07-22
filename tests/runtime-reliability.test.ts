import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  getEmptyCollectionLabels,
  removeUnreferencedPublicAssets,
  resolveSafeOutputDirectory,
} from '../scripts/build.mjs';
import {
  acceptanceBuildDirectories,
  cleanAcceptanceBuilds,
  cleanStandardBuilds,
  standardBuildDirectories,
} from '../scripts/clean-builds.mjs';
import { isSupportedNode } from '../scripts/preflight.mjs';
import { getDevLogHint, readDevLog } from '../scripts/dev-logs.mjs';
import { formatDate } from '../src/core/content';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

function run(executable: string, args: string[]) {
  return new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd: projectRoot,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('exit', (code) => resolve({ code, stderr }));
  });
}

test('运行时预检与 Astro 的最低 Node 版本一致', () => {
  assert.equal(isSupportedNode('20.19.0'), false);
  assert.equal(isSupportedNode('22.11.9'), false);
  assert.equal(isSupportedNode('22.12.0'), true);
  assert.equal(isSupportedNode('23.0.0'), true);
});

test('纯日期在负时区仍显示原本的日历日期', () => {
  const previousTimezone = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';

  try {
    assert.equal(formatDate(new Date('2026-04-12'), 'zh-CN'), '2026年4月12日');
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimezone;
  }
});

test('类型检查前能识别合法的空内容集合并给出中文说明', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'profile-to-site-empty-collections-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  assert.deepEqual(await getEmptyCollectionLabels(root), ['项目', '文章']);
  await mkdir(path.join(root, 'projects'), { recursive: true });
  await writeFile(path.join(root, 'projects', 'one.md'), '# project', 'utf8');
  assert.deepEqual(await getEmptyCollectionLabels(root), ['文章']);
});

test('构建脚本只允许清理项目内的 dist 输出目录', () => {
  assert.equal(
    resolveSafeOutputDirectory('dist-test-safe', projectRoot),
    path.join(projectRoot, 'dist-test-safe'),
  );
  assert.throws(() => resolveSafeOutputDirectory('.', projectRoot), /不安全的输出目录/);
  assert.throws(() => resolveSafeOutputDirectory('../dist', projectRoot), /不安全的输出目录/);
  assert.throws(() => resolveSafeOutputDirectory('content', projectRoot), /不安全的输出目录/);
  assert.throws(
    () => resolveSafeOutputDirectory('dist-test-safe/nested', projectRoot),
    /不安全的输出目录/,
  );
});

test('总验收开始前清理全部标准旧产物', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'profile-to-site-clean-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  for (const directory of standardBuildDirectories) {
    const output = path.join(root, directory);
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, 'index.html'), '旧网站', 'utf8');
  }

  await cleanStandardBuilds(root);

  for (const directory of standardBuildDirectories) {
    await assert.rejects(
      access(path.join(root, directory)),
      (error: NodeJS.ErrnoException) => error.code === 'ENOENT',
    );
  }
});

test('当前网站与三套夹具断言成功后只清理夹具产物', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'profile-to-site-finalize-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  for (const directory of standardBuildDirectories) {
    const output = path.join(root, directory);
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, 'index.html'), directory, 'utf8');
  }

  await cleanAcceptanceBuilds(root);

  await access(path.join(root, 'dist', 'index.html'));
  for (const directory of acceptanceBuildDirectories) {
    await assert.rejects(
      access(path.join(root, directory)),
      (error: NodeJS.ErrnoException) => error.code === 'ENOENT',
    );
  }

  const packageJson = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'));
  assert.match(
    packageJson.scripts.check,
    /node scripts\/assert-builds\.mjs && node scripts\/clean-builds\.mjs --acceptance-only$/,
    '清理必须位于构建断言之后，并由 && 保证断言失败时不执行',
  );
});

test('开发预览提供可复核的状态、日志与停止命令', async () => {
  const packageJson = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'));
  assert.equal(packageJson.scripts['dev:status'], 'astro dev status');
  assert.equal(packageJson.scripts['dev:logs'], 'node scripts/dev-logs.mjs');
  assert.equal(packageJson.scripts['dev:stop'], 'astro dev stop');
});

test('后台开发服务未写锁时仍能读取失败日志并解释端口权限', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'profile-to-site-dev-log-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  assert.equal(await readDevLog(root), null);
  await mkdir(path.join(root, '.astro'), { recursive: true });
  const log = 'listen EPERM: operation not permitted 127.0.0.1:4321\n';
  await writeFile(path.join(root, '.astro', 'dev.log'), log, 'utf8');
  assert.equal(await readDevLog(root), log);
  assert.match(getDevLogHint(log) ?? '', /普通本地终端/);
  assert.equal(getDevLogHint('server started'), null);
});

test('构建失败会删除旧产物，不留下可被误认的新网站', async (t) => {
  const relativeOutput = `dist-test-stale-${process.pid}`;
  const output = path.join(projectRoot, relativeOutput);
  const stagingOutput = `${output}.tmp`;
  await mkdir(output, { recursive: true });
  await writeFile(path.join(output, 'index.html'), '旧网站', 'utf8');
  t.after(() => rm(output, { recursive: true, force: true }));
  t.after(() => rm(stagingOutput, { recursive: true, force: true }));

  const result = await run(process.execPath, [
    'scripts/build.mjs',
    '--content',
    'tests/fixtures/invalid-site',
    '--out',
    relativeOutput,
  ]);

  assert.notEqual(result.code, 0, result.stderr);
  await assert.rejects(access(output), (error: NodeJS.ErrnoException) => error.code === 'ENOENT');
  await assert.rejects(
    access(stagingOutput),
    (error: NodeJS.ErrnoException) => error.code === 'ENOENT',
  );
});

test('临时三方案预览存在时拒绝生成正式产物', async (t) => {
  const previewDirectory = path.join(projectRoot, 'public', 'design-options');
  const previewFile = path.join(previewDirectory, `test-${process.pid}.html`);
  const relativeOutput = `dist-test-design-options-${process.pid}`;
  const output = path.join(projectRoot, relativeOutput);
  await mkdir(previewDirectory, { recursive: true });
  await writeFile(previewFile, '<!doctype html><title>temporary preview</title>', 'utf8');
  t.after(async () => {
    await rm(previewFile, { force: true });
    try {
      await rmdir(previewDirectory);
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && ['ENOENT', 'ENOTEMPTY'].includes(String(error.code)))) {
        throw error;
      }
    }
  });
  t.after(() => rm(output, { recursive: true, force: true }));

  const result = await run(process.execPath, [
    'scripts/build.mjs',
    '--content',
    'tests/fixtures/project-site',
    '--out',
    relativeOutput,
  ]);

  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /仍有临时设计预览/);
  await assert.rejects(access(output), (error: NodeJS.ErrnoException) => error.code === 'ENOENT');
});

test('设计预览服务器必须以强化后的 HTML 校验作为启动门禁', async () => {
  const packageJson = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'));
  assert.equal(
    packageJson.scripts['dev:design'],
    'npm run validate:design-options && astro dev',
    '设计预览服务器必须以 HTML 校验作为启动门禁',
  );
});

test('只沿真实 URL 上下文递归保留 public 素材，不因代码或普通字符串泄漏', async (t) => {
  const fixtureName = `asset-prune-${process.pid}`;
  const publicFixture = path.join(projectRoot, 'public', fixtureName);
  const output = path.join(projectRoot, `dist-test-assets-${process.pid}`);
  const directImageRelative = path.join(fixtureName, 'nested', 'avatar.svg');
  const duplicateRelative = path.join(fixtureName, 'avatar.svg');
  const secretRelative = path.join(fixtureName, 'secret.pdf');
  const srcsetImageRelative = path.join(fixtureName, 'responsive-image.png');
  const srcsetDataSecretRelative = path.join(fixtureName, 'srcset-data-secret.png');
  const stylesheetRelative = path.join(fixtureName, 'theme.css');
  const cssImageRelative = path.join(fixtureName, 'css-background.png');
  const cssStringSecretRelative = path.join(fixtureName, 'css-string-secret.png');
  const svgRelative = path.join(fixtureName, 'diagram.svg');
  const svgImageRelative = path.join(fixtureName, 'svg-texture.png');
  const manifestRelative = path.join(fixtureName, 'site.webmanifest');
  const manifestIconRelative = path.join(fixtureName, 'manifest-icon.png');
  const manifestDescriptionSecretRelative = path.join(fixtureName, 'manifest-description-secret.png');
  const scriptRelative = path.join(fixtureName, 'presentation.js');
  const scriptImageRelative = path.join(fixtureName, 'script-image.png');
  const scriptStringSecretRelative = path.join(fixtureName, 'script-string-secret.png');
  const contents = new Map<string, string>([
    [stylesheetRelative, [
      `body { background-image: url('/${cssImageRelative.split(path.sep).join('/')}'); }`,
      `.example::before { content: "url(/${cssStringSecretRelative.split(path.sep).join('/')})"; }`,
    ].join('\n')],
    [svgRelative, `<svg xmlns="http://www.w3.org/2000/svg"><image href="/${svgImageRelative.split(path.sep).join('/')}" /></svg>`],
    [manifestRelative, JSON.stringify({
      name: 'Fixture',
      description: `Code sample: /${manifestDescriptionSecretRelative.split(path.sep).join('/')}`,
      icons: [{ src: `/${manifestIconRelative.split(path.sep).join('/')}`, sizes: '192x192' }],
    })],
    [scriptRelative, [
      `const card = { src: '/${scriptImageRelative.split(path.sep).join('/')}' };`,
      `const example = '/${scriptStringSecretRelative.split(path.sep).join('/')}';`,
    ].join('\n')],
  ]);
  const relativeFiles = [
    directImageRelative,
    duplicateRelative,
    secretRelative,
    srcsetImageRelative,
    srcsetDataSecretRelative,
    stylesheetRelative,
    cssImageRelative,
    cssStringSecretRelative,
    svgRelative,
    svgImageRelative,
    manifestRelative,
    manifestIconRelative,
    manifestDescriptionSecretRelative,
    scriptRelative,
    scriptImageRelative,
    scriptStringSecretRelative,
  ];

  for (const relativeFile of relativeFiles) {
    await mkdir(path.dirname(path.join(projectRoot, 'public', relativeFile)), { recursive: true });
    await mkdir(path.dirname(path.join(output, relativeFile)), { recursive: true });
    const content = contents.get(relativeFile) ?? `fixture: ${relativeFile}`;
    await writeFile(path.join(projectRoot, 'public', relativeFile), content, 'utf8');
    await writeFile(path.join(output, relativeFile), content, 'utf8');
  }
  await writeFile(
    path.join(output, 'index.html'),
    [
      `<img src="/${directImageRelative.split(path.sep).join('/')}">`,
      `<source srcset="data:text/plain,/${srcsetDataSecretRelative.split(path.sep).join('/')} 1x, /${srcsetImageRelative.split(path.sep).join('/')} 2x">`,
      `<link rel="stylesheet" href="/${stylesheetRelative.split(path.sep).join('/')}">`,
      `<img src="/${svgRelative.split(path.sep).join('/')}">`,
      `<link rel="manifest" href="/${manifestRelative.split(path.sep).join('/')}">`,
      `<script src="/${scriptRelative.split(path.sep).join('/')}"></script>`,
      `<p>同名文件 avatar.svg；完整路径也只是正文 /${secretRelative.split(path.sep).join('/')}</p>`,
      `<code>/${secretRelative.split(path.sep).join('/')}</code>`,
    ].join('\n'),
    'utf8',
  );
  t.after(() => rm(publicFixture, { recursive: true, force: true }));
  t.after(() => rm(output, { recursive: true, force: true }));

  await removeUnreferencedPublicAssets(output);

  for (const relativeFile of [
    directImageRelative,
    srcsetImageRelative,
    stylesheetRelative,
    cssImageRelative,
    svgRelative,
    svgImageRelative,
    manifestRelative,
    manifestIconRelative,
    scriptRelative,
    scriptImageRelative,
  ]) {
    await access(path.join(output, relativeFile));
  }

  for (const relativeFile of [
    duplicateRelative,
    secretRelative,
    srcsetDataSecretRelative,
    cssStringSecretRelative,
    manifestDescriptionSecretRelative,
    scriptStringSecretRelative,
  ]) {
    await assert.rejects(
      access(path.join(output, relativeFile)),
      (error: NodeJS.ErrnoException) => error.code === 'ENOENT',
    );
  }
});
