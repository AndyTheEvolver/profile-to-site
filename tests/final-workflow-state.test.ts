import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { validateContent } from '../scripts/validate-content';
import {
  contentArgument,
  pendingArtDirection,
  validateFinalState,
} from '../scripts/validate-final-state.mjs';
import { validateTemplateState } from '../scripts/validate-template-state.mjs';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

const profileYaml = [
  'name: Workflow Test',
  'displayName: Workflow Test',
  'role: 流程测试人物',
  'tagline: 验证分阶段门禁不会被跳过',
  'intro: 这是一份只用于自动测试的完整人物介绍。',
  'bio:',
  '  - 这段资料用于确认内容阶段与最终阶段拥有不同的校验职责。',
  'language: zh-CN',
  'skills: []',
  'socials: []',
  'highlights: []',
  'seo:',
  '  title: Workflow Test 的个人网站',
  '  description: 这是一段长度足够的自动测试 SEO 描述，用于验证个人网站工作流的最终状态门禁。',
].join('\n');

function designYaml(direction: string) {
  return [
    `direction: ${direction}`,
    'tone: neutral',
    'colorScheme: light',
    'density: comfortable',
    'motion: none',
    'heroLayout: stacked',
    'projectLayout: list',
    'palette:',
    '  background: "#f4f1ea"',
    '  surface: "#fffdf8"',
    '  text: "#22211e"',
    '  muted: "#726f68"',
    '  accent: "#d65a31"',
    '  line: "#d8d2c7"',
    'principles:',
    '  - 验证阶段状态',
  ].join('\n');
}

async function createContentFixture(root: string, direction: string) {
  await Promise.all([
    mkdir(path.join(root, 'projects'), { recursive: true }),
    mkdir(path.join(root, 'articles'), { recursive: true }),
  ]);
  await Promise.all([
    writeFile(path.join(root, 'profile.yaml'), profileYaml, 'utf8'),
    writeFile(path.join(root, 'design.yaml'), designYaml(direction), 'utf8'),
  ]);
}

function runNode(args: string[]) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: projectRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('exit', (code) => resolve({ code, stdout, stderr }));
  });
}

test('仓库默认是无 Demo 的空白模板，并有独立自检入口', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'profile-to-site-template-state-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await Promise.all([
    mkdir(path.join(root, 'content', 'projects'), { recursive: true }),
    mkdir(path.join(root, 'content', 'articles'), { recursive: true }),
  ]);
  await assert.doesNotReject(validateTemplateState(root));

  await writeFile(path.join(root, 'content', 'profile.yaml'), profileYaml, 'utf8');
  await assert.rejects(validateTemplateState(root), /默认 Demo[\s\S]*content\/profile\.yaml/);

  const packageJson = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'));
  assert.match(packageJson.scripts['check:template'], /validate:template/);
  assert.match(packageJson.scripts['check:template'], /assert-builds\.mjs --template/);
  assert.match(packageJson.scripts['check:template'], /clean-builds\.mjs$/);
});

test('空白模板运行正式命令时会引导用户从采访开始', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'profile-to-site-blank-final-state-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'content'), { recursive: true });

  await assert.rejects(
    validateFinalState('content', root),
    /未初始化的空白模板[\s\S]*prompts\/00-start\.md[\s\S]*npm run check:template/,
  );
});

test('阶段 2 内容校验允许暂存设计，但最终状态校验拒绝', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'profile-to-site-final-state-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await createContentFixture(root, pendingArtDirection);

  await assert.doesNotReject(validateContent(root, projectRoot));
  await assert.rejects(
    validateFinalState(root, projectRoot),
    /仍是阶段 2 的暂存设计方向 pending-art-direction/,
  );

  await writeFile(path.join(root, 'design.yaml'), designYaml('selected-editorial'), 'utf8');
  await assert.doesNotReject(validateFinalState(root, projectRoot));
});

test('最终状态脚本支持 --content 指定测试目录', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'profile-to-site-final-cli-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await createContentFixture(root, pendingArtDirection);

  assert.equal(contentArgument(['--content', root], {}), root);
  assert.equal(contentArgument([`--content=${root}`], {}), root);

  const rejected = await runNode(['scripts/validate-final-state.mjs', '--content', root]);
  assert.notEqual(rejected.code, 0);
  assert.match(rejected.stderr, /pending-art-direction/);

  await writeFile(path.join(root, 'design.yaml'), designYaml('selected-laboratory'), 'utf8');
  const accepted = await runNode(['scripts/validate-final-state.mjs', '--content', root]);
  assert.equal(accepted.code, 0, accepted.stderr);
  assert.match(accepted.stdout, /最终设计状态有效/);
});

test('正式预览、构建与总验收接入最终门禁，设计预览保持独立', async () => {
  const packageJson = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'));
  const scripts = packageJson.scripts as Record<string, string>;
  const buildScript = await readFile(path.join(projectRoot, 'scripts', 'build.mjs'), 'utf8');

  assert.equal(scripts['validate:final-state'], 'node scripts/validate-final-state.mjs');
  assert.equal(scripts['validate:template'], 'node scripts/validate-template-state.mjs');
  assert.match(scripts.predev, /validate:content.*validate:final-state/);
  assert.match(scripts.prestart, /validate:content.*validate:final-state/);
  assert.match(scripts.prepreview, /validate:final-state/);
  assert.match(scripts['qa:viewport'], /validate:final-state/);
  assert.match(scripts.precheck, /clean-builds\.mjs.*validate:final-state/);
  assert.match(buildScript, /await validateFinalState\(content, projectRoot\)/);
  assert.doesNotMatch(scripts['dev:design'], /validate:final-state/);
  assert.equal(scripts['dev:design'], 'npm run validate:design-options && astro dev');
});

test('直接调用构建脚本也会拒绝暂存设计，并清除旧输出', async (t) => {
  const contentRoot = await mkdtemp(path.join(tmpdir(), 'profile-to-site-pending-build-'));
  const outputName = `dist-test-pending-state-${process.pid}`;
  const outputRoot = path.join(projectRoot, outputName);
  t.after(() => rm(contentRoot, { recursive: true, force: true }));
  t.after(() => rm(outputRoot, { recursive: true, force: true }));
  await createContentFixture(contentRoot, pendingArtDirection);
  await mkdir(outputRoot, { recursive: true });
  await writeFile(path.join(outputRoot, 'index.html'), '旧网站', 'utf8');

  const result = await runNode([
    'scripts/build.mjs',
    '--content',
    contentRoot,
    '--out',
    outputName,
  ]);

  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /pending-art-direction/);
  await assert.rejects(readFile(path.join(outputRoot, 'index.html'), 'utf8'));
});
