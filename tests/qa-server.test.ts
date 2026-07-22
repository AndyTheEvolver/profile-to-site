import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  getContentType,
  getQaFailureHint,
  isPathInside,
  parsePort,
  resolveStaticPath,
} from '../scripts/qa-server.mjs';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const fixtureRoot = path.join(projectRoot, 'dist-fixture');

test('静态文件路径只能留在 dist 根目录内', () => {
  assert.equal(resolveStaticPath(fixtureRoot, '/'), fixtureRoot);
  assert.equal(
    resolveStaticPath(fixtureRoot, '/about/index.html'),
    path.join(fixtureRoot, 'about', 'index.html'),
  );
  assert.equal(resolveStaticPath(fixtureRoot, '/../package.json'), null);
  assert.equal(resolveStaticPath(fixtureRoot, '/%2e%2e/package.json'), null);
  assert.equal(resolveStaticPath(fixtureRoot, '/safe/%2E%2E/%2E%2E/package.json'), null);
  assert.equal(resolveStaticPath(fixtureRoot, '/safe%5C..%5Cpackage.json'), null);
  assert.equal(resolveStaticPath(fixtureRoot, '/bad%ZZpath'), null);
});

test('真实路径检查拒绝目录外与相邻前缀路径', () => {
  assert.equal(isPathInside(fixtureRoot, path.join(fixtureRoot, 'index.html')), true);
  assert.equal(isPathInside(fixtureRoot, fixtureRoot), true);
  assert.equal(isPathInside(fixtureRoot, `${fixtureRoot}-other/index.html`), false);
  assert.equal(isPathInside(fixtureRoot, path.join(fixtureRoot, '..', 'package.json')), false);
});

test('QA 服务端口参数严格校验', () => {
  assert.equal(parsePort(['--port', '4567']), 4567);
  assert.equal(parsePort(['--port=4568']), 4568);
  assert.throws(() => parsePort(['--unknown']), /无法识别参数/);
  assert.throws(() => parsePort(['--port', '0']), /端口必须/);
  assert.throws(() => parsePort(['--port', 'not-a-number']), /端口必须/);
});

test('QA 启动失败会根据真实原因给出下一步', () => {
  assert.match(
    getQaFailureHint(new Error('静态网站首页不存在：/tmp/site/dist/index.html')),
    /npm run build/,
  );

  const permissionError = Object.assign(new Error('listen EPERM: operation not permitted 127.0.0.1:4325'), {
    code: 'EPERM',
  });
  assert.match(getQaFailureHint(permissionError), /普通本地终端/);
  assert.doesNotMatch(getQaFailureHint(permissionError), /npm run build/);

  assert.match(getQaFailureHint(new Error('unexpected failure')), /原始错误/);
});

test('常见静态产物使用正确的内容类型', () => {
  assert.equal(getContentType('index.html'), 'text/html; charset=utf-8');
  assert.equal(getContentType('rss.xml'), 'application/xml; charset=utf-8');
  assert.equal(getContentType('avatar.svg'), 'image/svg+xml; charset=utf-8');
  assert.equal(getContentType('unknown.bin'), 'application/octet-stream');
});

test('视口检查页包含完整尺寸矩阵和必要操作', async () => {
  const html = await readFile(path.join(projectRoot, 'tools', 'viewport-check.html'), 'utf8');

  for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024], [390, 844]]) {
    assert.match(html, new RegExp(`data-width="${width}" data-height="${height}"`));
  }

  assert.match(html, /id="pathInput"/);
  assert.match(html, /id="siteFrame"/);
  assert.match(html, /真实视口/);
  assert.match(html, /当前显示比例/);
  assert.match(html, /刷新页面/);
  assert.match(html, /在新窗口打开/);
  assert.match(html, /siteFrame\.contentWindow\.location/);
  assert.doesNotMatch(html, /https?:\/\//);
});
