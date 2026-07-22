#!/usr/bin/env node

import http from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HOST = '127.0.0.1';
const DEFAULT_PORT = 4325;
const MAX_PORT_ATTEMPTS = 40;
const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const defaultDistRoot = path.join(projectRoot, 'dist');
const qaToolPath = path.join(projectRoot, 'tools', 'viewport-check.html');

const contentTypes = new Map([
  ['.avif', 'image/avif'],
  ['.css', 'text/css; charset=utf-8'],
  ['.gif', 'image/gif'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.jpeg', 'image/jpeg'],
  ['.jpg', 'image/jpeg'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.pdf', 'application/pdf'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml; charset=utf-8'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
  ['.webp', 'image/webp'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.xml', 'application/xml; charset=utf-8'],
]);

export function isPathInside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === '' || (
    relative !== '..'
    && !relative.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relative)
  );
}

export function resolveStaticPath(root, rawPathname) {
  if (typeof rawPathname !== 'string' || !rawPathname.startsWith('/')) return null;

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawPathname);
  } catch {
    return null;
  }

  if (decodedPath.includes('\0') || decodedPath.includes('\\')) return null;

  const segments = decodedPath.split('/');
  if (segments.some((segment) => segment === '..')) return null;

  const relativePath = decodedPath.replace(/^\/+/, '');
  const candidate = path.resolve(root, relativePath || '.');
  return isPathInside(root, candidate) ? candidate : null;
}

export function getContentType(filePath) {
  return contentTypes.get(path.extname(filePath).toLowerCase()) ?? 'application/octet-stream';
}

export function parsePort(args = process.argv.slice(2)) {
  let value = process.env.PROFILE_TO_SITE_QA_PORT ?? String(DEFAULT_PORT);

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === '--port') {
      value = args[index + 1];
      index += 1;
    } else if (argument.startsWith('--port=')) {
      value = argument.slice('--port='.length);
    } else {
      throw new Error(`无法识别参数：${argument}。可用参数只有 --port。`);
    }
  }

  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`端口必须是 1 到 65535 之间的整数，当前值是：${value ?? '空'}`);
  }

  return port;
}

function setCommonHeaders(response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
}

function sendBuffer(response, statusCode, body, contentType, method = 'GET') {
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
  setCommonHeaders(response);
  response.statusCode = statusCode;
  response.setHeader('Content-Type', contentType);
  response.setHeader('Content-Length', String(buffer.byteLength));
  if (method === 'HEAD') response.end();
  else response.end(buffer);
}

function sendText(response, statusCode, body, method = 'GET') {
  sendBuffer(response, statusCode, body, 'text/plain; charset=utf-8', method);
}

async function locateStaticFile(realDistRoot, candidate) {
  let candidateStat;
  try {
    candidateStat = await stat(candidate);
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return { kind: 'missing' };
    throw error;
  }

  if (candidateStat.isDirectory()) {
    return { kind: 'directory', path: candidate };
  }

  if (!candidateStat.isFile()) return { kind: 'missing' };

  const realCandidate = await realpath(candidate);
  if (!isPathInside(realDistRoot, realCandidate)) return { kind: 'forbidden' };
  return { kind: 'file', path: realCandidate, size: candidateStat.size };
}

async function locateIndexFile(realDistRoot, directory) {
  const indexPath = path.join(directory, 'index.html');
  let indexStat;
  try {
    indexStat = await stat(indexPath);
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return { kind: 'missing' };
    throw error;
  }

  if (!indexStat.isFile()) return { kind: 'missing' };
  const realIndexPath = await realpath(indexPath);
  if (!isPathInside(realDistRoot, realIndexPath)) return { kind: 'forbidden' };
  return { kind: 'file', path: realIndexPath, size: indexStat.size };
}

function sendFile(request, response, file) {
  setCommonHeaders(response);
  response.statusCode = file.statusCode ?? 200;
  response.setHeader('Content-Type', getContentType(file.path));
  response.setHeader('Content-Length', String(file.size));

  if (request.method === 'HEAD') {
    response.end();
    return;
  }

  const stream = createReadStream(file.path);
  stream.once('error', (error) => {
    if (!response.headersSent) sendText(response, 500, `读取文件失败：${error.message}`);
    else response.destroy(error);
  });
  stream.pipe(response);
}

function rawPathname(requestUrl = '/') {
  const end = requestUrl.search(/[?#]/);
  return end === -1 ? requestUrl : requestUrl.slice(0, end);
}

function shouldUseHtml404(pathname) {
  return path.extname(pathname) === '' || path.extname(pathname).toLowerCase() === '.html';
}

export function createQaRequestHandler({ realDistRoot, qaHtml }) {
  return async function handleQaRequest(request, response) {
    const method = request.method ?? 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD');
      sendText(response, 405, '这个本地服务是只读的，只接受 GET 和 HEAD 请求。', method);
      return;
    }

    const requestPath = rawPathname(request.url ?? '/');
    const candidate = resolveStaticPath(realDistRoot, requestPath);
    if (!candidate) {
      sendText(response, 403, '已拒绝不安全的文件路径。', method);
      return;
    }

    let decodedPath;
    try {
      decodedPath = decodeURIComponent(requestPath);
    } catch {
      sendText(response, 400, '网址包含无法解析的字符。', method);
      return;
    }

    if (decodedPath === '/__qa__') {
      response.statusCode = 308;
      response.setHeader('Location', '/__qa__/');
      response.end();
      return;
    }

    if (decodedPath === '/__qa__/' || decodedPath === '/__qa__/index.html') {
      sendBuffer(response, 200, qaHtml, 'text/html; charset=utf-8', method);
      return;
    }

    if (decodedPath.startsWith('/__qa__/')) {
      sendText(response, 404, 'QA 工具中没有这个页面。', method);
      return;
    }

    let located = await locateStaticFile(realDistRoot, candidate);
    if (located.kind === 'directory') {
      if (!decodedPath.endsWith('/')) {
        const queryIndex = (request.url ?? '').indexOf('?');
        const query = queryIndex === -1 ? '' : (request.url ?? '').slice(queryIndex);
        response.statusCode = 308;
        response.setHeader('Location', `${decodedPath}/${query}`);
        response.end();
        return;
      }
      located = await locateIndexFile(realDistRoot, located.path);
    }

    if (located.kind === 'forbidden') {
      sendText(response, 403, '已拒绝 dist 目录之外的文件。', method);
      return;
    }

    if (located.kind === 'file') {
      sendFile(request, response, located);
      return;
    }

    if (shouldUseHtml404(decodedPath)) {
      const notFound = await locateStaticFile(realDistRoot, path.join(realDistRoot, '404.html'));
      if (notFound.kind === 'file') {
        sendFile(request, response, { ...notFound, statusCode: 404 });
        return;
      }
    }

    sendText(response, 404, `dist 中没有这个文件：${decodedPath}`, method);
  };
}

function createServer(handler) {
  return http.createServer((request, response) => {
    Promise.resolve(handler(request, response)).catch((error) => {
      if (!response.headersSent) {
        sendText(response, 500, `本地预览服务出错：${error instanceof Error ? error.message : String(error)}`);
      } else {
        response.destroy(error instanceof Error ? error : undefined);
      }
    });
  });
}

function listenOnce(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };

    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, HOST);
  });
}

export async function listenOnAvailablePort(handler, preferredPort, attempts = MAX_PORT_ATTEMPTS) {
  for (let offset = 0; offset < attempts; offset += 1) {
    const port = preferredPort + offset;
    if (port > 65535) break;

    const server = createServer(handler);
    try {
      await listenOnce(server, port);
      return { server, port };
    } catch (error) {
      server.close();
      if (error?.code === 'EADDRINUSE') continue;
      throw error;
    }
  }

  throw new Error(`从 ${preferredPort} 开始连续 ${attempts} 个端口都不可用。`);
}

async function assertFile(filePath, description) {
  let fileStat;
  try {
    fileStat = await stat(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(`${description}不存在：${filePath}`);
    }
    throw error;
  }
  if (!fileStat.isFile()) throw new Error(`${description}不是文件：${filePath}`);
}

export async function main(args = process.argv.slice(2)) {
  const preferredPort = parsePort(args);
  await assertFile(path.join(defaultDistRoot, 'index.html'), '静态网站首页');
  await assertFile(qaToolPath, '视口检查工具');

  const [realDistRoot, qaHtml] = await Promise.all([
    realpath(defaultDistRoot),
    readFile(qaToolPath),
  ]);
  const handler = createQaRequestHandler({ realDistRoot, qaHtml });
  const { server, port } = await listenOnAvailablePort(handler, preferredPort);
  const origin = `http://${HOST}:${port}`;

  console.log([
    '',
    '本地视口 QA 已启动（只读，不会修改 dist）：',
    `  检查工具：${origin}/__qa__/`,
    `  静态网站：${origin}/`,
    `  文件目录：${realDistRoot}`,
    '',
    '如果默认端口被占用，服务已经自动改用了上面显示的端口。',
    '按 Ctrl+C 停止。',
    '',
  ].join('\n'));

  let closing = false;
  const close = (signal) => {
    if (closing) return;
    closing = true;
    console.log(`\n收到 ${signal}，正在停止本地视口 QA…`);
    server.close(() => {
      console.log('本地视口 QA 已停止。');
      process.exit(0);
    });
  };

  process.once('SIGINT', () => close('Ctrl+C'));
  process.once('SIGTERM', () => close('SIGTERM'));

  return { server, port, origin };
}

export function getQaFailureHint(error) {
  const message = error instanceof Error ? error.message : String(error);
  const code = error && typeof error === 'object' && 'code' in error
    ? String(error.code)
    : '';

  if (message.includes('静态网站首页不存在')) {
    return '请先在项目目录运行 npm run build，确认 dist/ 已生成后再试。';
  }
  if (code === 'EPERM' || code === 'EACCES' || /listen (?:EPERM|EACCES)/.test(message)) {
    return '当前 Agent 环境不允许监听本地端口。请在项目目录的普通本地终端运行 npm run qa:viewport，并保持该窗口打开。';
  }
  return '请根据上面的原始错误处理；不要在 dist/ 已存在时盲目重复构建。';
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : undefined;
if (invokedPath === import.meta.url) {
  main().catch((error) => {
    console.error([
      '',
      `无法启动本地视口 QA：${error instanceof Error ? error.message : String(error)}`,
      getQaFailureHint(error),
      '',
    ].join('\n'));
    process.exitCode = 1;
  });
}
