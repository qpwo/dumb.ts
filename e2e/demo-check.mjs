/**
 * Playwright E2E check for the static jQuery inventory demo.
 * It serves the repo root, runs desktop and mobile Chromium, records videos,
 * saves screenshots, and verifies loading, filtering, buy success, buy failure,
 * row rollback, and global error dismissal.
 */

import assert from 'node:assert/strict';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';

var root = resolve(fileURLToPath(new URL('..', import.meta.url)));
var artifacts = join(root, 'e2e-artifacts');
var screenshots = join(artifacts, 'screenshots');
var videos = join(artifacts, 'videos');

await main();

async function main() {
  mkdirSync(screenshots, {
    recursive: true
  });
  mkdirSync(videos, {
    recursive: true
  });

  var server = createServer(handleRequest);
  await listen(server);
  var browser = await chromium.launch({
    headless: true
  });

  try {
    const serveIdx = process.argv.indexOf('--serve');
    if (serveIdx !== -1) {
      const target = process.argv[serveIdx + 1];
      if (target && target.startsWith('/')) {
        console.log('serving demo at ' + url(target));
      } else {
        console.log('serving jquery demo at ' + url('/demo/jquery-inventory/'));
        console.log('serving preact demo at ' + url('/demo/preact-primereact/'));
      }
      await new Promise(() => {}); // hang forever
    }
    await checkScenario(browser, 'desktop-jquery', desktopOptions(), '/demo/jquery-inventory/', 'jquery');
    await checkScenario(browser, 'mobile-jquery', mobileOptions(), '/demo/jquery-inventory/', 'jquery');
    await checkScenario(browser, 'desktop-preact', desktopOptions(), '/demo/preact-primereact/', 'preact');
  } finally {
    await browser.close();
    await close(server);
  }

  console.log('e2e ok');
  console.log('screenshots: ' + screenshots);
  console.log('videos: ' + videos);
}

async function checkScenario(browser, name, options, path, type) {
  var badResponses = [];
  var context = await browser.newContext({
    ...options,
    recordVideo: {
      dir: join(videos, name),
      size: videoSize(name)
    }
  });
  var page = await context.newPage();
  watchPage(page, name, badResponses);

  await page.addInitScript(function makeBuysSucceed() {
    Math.random = function random() {
      return 0.5;
    };
  });

  await page.goto(url(path), {
    waitUntil: 'domcontentloaded'
  });
  await checkLoaded(page, type);
  await checkNoFakeLoading(page, type);
  await checkFilter(page, type);
  await checkBuySuccess(page, type);
  await checkBuyFailure(page, type);
  await page.screenshot({
    path: join(screenshots, name + '.png'),
    fullPage: true
  });

  var video = page.video();
  await context.close();

  assert.deepEqual(badResponses, []);
  if (video) console.log(name + ' video: ' + await video.path());
  console.log(name + ' ok');
}

function rowSelector(type) {
  return type === 'jquery' ? '#rows tr' : '.p-datatable-tbody > tr';
}

async function checkNoFakeLoading(page, type) {
  if (type !== 'preact') return;
  await page.waitForFunction(function ready() {
    return document.querySelector('.p-datatable-tbody > tr') !== null;
  });
  assert.equal(await page.locator('#status').textContent(), '200 products');
  assert.equal(await page.locator('text=booting...').count(), 0);
}

async function checkLoaded(page, type) {
  const rowSel = rowSelector(type);
  await page.waitForFunction((sel) => document.querySelectorAll(sel).length === 200, rowSel);
  assert.equal(await page.locator(rowSel).count(), 200);
  assert.match(await text(page, '#status'), /200 products/);

  const stockSel = type === 'jquery' ? '[data-id="product:0"] .stock' : '.stock-count[data-id="product:0"]';
  assert.match(await text(page, stockSel), /3 left/);
}

async function checkFilter(page, type) {
  await page.fill('#filter', 'server v19');

  if (type === 'jquery') {
    await page.waitForFunction(() => document.querySelectorAll('#rows tr:not([style*="display: none"])').length === 11);
    assert.equal(await page.locator('#rows tr:visible').count(), 11);
  } else {
    await page.waitForFunction(() => document.querySelectorAll('.p-datatable-tbody > tr').length === 11);
    assert.equal(await page.locator('.p-datatable-tbody > tr').count(), 11);
  }

  await page.fill('#filter', '');

  if (type === 'jquery') {
    await page.waitForFunction(() => document.querySelectorAll('#rows tr:not([style*="display: none"])').length === 200);
    assert.equal(await page.locator('#rows tr:visible').count(), 200);
  } else {
    await page.waitForFunction(() => document.querySelectorAll('.p-datatable-tbody > tr').length === 200);
    assert.equal(await page.locator('.p-datatable-tbody > tr').count(), 200);
  }
}

async function checkBuySuccess(page, type) {
  const btnSel = type === 'jquery' ? '[data-id="product:0"] [data-action="buy"]' : '.buy-button[data-id="product:0"]';
  const stockSel = type === 'jquery' ? '[data-id="product:0"] .stock' : '.stock-count[data-id="product:0"]';
  const errSel = type === 'jquery' ? '[data-id="product:0"] .error' : '.error-msg[data-id="product:0"]';

  await page.click(btnSel);
  await page.waitForFunction((sel) => document.querySelector(sel)?.textContent?.includes('2 left'), stockSel);
  await page.waitForTimeout(260);
  assert.match(await text(page, stockSel), /2 left/);

  if (type === 'jquery') {
    assert.equal(await text(page, errSel), '');
  } else {
    assert.equal(await page.locator(errSel).count(), 0);
  }
}

async function checkBuyFailure(page, type) {
  await page.evaluate(function makeBuysFail() {
    Math.random = function random() { return 0.1; };
  });

  const btnSel = type === 'jquery' ? '[data-id="product:1"] [data-action="buy"]' : '.buy-button[data-id="product:1"]';
  const stockSel = type === 'jquery' ? '[data-id="product:1"] .stock' : '.stock-count[data-id="product:1"]';
  const errSel = type === 'jquery' ? '[data-id="product:1"] .error' : '.error-msg[data-id="product:1"]';

  await page.click(btnSel);
  await page.waitForFunction((sel) => document.querySelector(sel)?.textContent?.includes('failed'), errSel);
  await page.waitForFunction(() => document.querySelector('#errors')?.textContent?.includes('fake db timeout for product:1'));

  assert.match(await text(page, stockSel), /4 left/);

  const dismissSel = type === 'jquery' ? '[data-error="0"]' : '.dismiss-error';
  await page.click(dismissSel);
  await page.waitForFunction(() => document.querySelector('#errors')?.textContent?.trim() === '' || !document.querySelector('#errors'));
}

function desktopOptions() {
  return {
    viewport: {
      width: 1280,
      height: 900
    },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false
  };
}

function mobileOptions() {
  return {
    ...devices['iPhone 13']
  };
}

function videoSize(name) {
  if (name === 'mobile') {
    return {
      width: 390,
      height: 844
    };
  }
  return {
    width: 1280,
    height: 900
  };
}

function watchPage(page, name, badResponses) {
  page.on('console', function onConsole(message) {
    console.log(name + ' console ' + message.type() + ': ' + message.text());
  });
  page.on('pageerror', function onPageError(error) {
    console.error(error);
  });
  page.on('requestfailed', function onRequestFailed(request) {
    console.error(name + ' request failed: ' + request.url() + ' ' + JSON.stringify(request.failure()));
  });
  page.on('response', function onResponse(response) {
    if (response.status() < 400) return;
    if (response.url().endsWith('/favicon.ico')) return;
    badResponses.push(response.status() + ' ' + response.url());
  });
}

async function text(page, selector) {
  return (await page.locator(selector).textContent()) ?? '';
}

function url(path) {
  return 'http://127.0.0.1:' + port() + path;
}

function port() {
  var address = activeServerAddress;
  if (!address || typeof address === 'string') throw new Error('server address missing');
  return address.port;
}

var activeServerAddress = null;

function listen(server) {
  return new Promise(function wait(resolve) {
    server.listen(0, '127.0.0.1', function listening() {
      activeServerAddress = server.address();
      resolve();
    });
  });
}

function close(server) {
  return new Promise(function wait(resolve, reject) {
    server.close(function closed(error) {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function handleRequest(request, response) {
  var path = requestPath(request.url ?? '/');
  if (!path || !existsSync(path) || !statSync(path).isFile()) {
    response.writeHead(404);
    response.end('not found');
    return;
  }
  response.writeHead(200, {
    'content-type': contentType(path)
  });
  createReadStream(path).pipe(response);
}

function requestPath(rawUrl) {
  var parsed = new URL(rawUrl, 'http://127.0.0.1');
  var pathname = decodeURIComponent(parsed.pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';
  var path = normalize(join(root, pathname));
  if (path === root) return path;
  if (path.startsWith(root + sep)) return path;
  return null;
}

function contentType(path) {
  switch (extname(path)) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.js':
      return 'text/javascript; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.json':
      return 'application/json; charset=utf-8';
    case '.png':
      return 'image/png';
    case '.webm': return 'video/webm';
    case '.svg': return 'image/svg+xml';
    case '.woff': return 'font/woff';
    case '.woff2': return 'font/woff2';
    case '.ttf': return 'font/ttf';
    default: return 'application/octet-stream';
  }
}
