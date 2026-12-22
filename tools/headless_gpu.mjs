// Launch flags that put a headless Chromium / Edge on the real GPU.
// Without them headless WebGL draws in software (SwiftShader) on every core.
//
//   import { gpuArgs } from './tools/headless_gpu.mjs'
//   chromium.launch({ args: [...gpuArgs(), ...] })
//
//   node tools/headless_gpu.mjs                       print the flags for this OS
//   node tools/headless_gpu.mjs --check <dir>         launch once and print the WebGL renderer;
//                                                     exit 1 when it is a software one.
//     <dir> = a node_modules holding playwright-core or
//     puppeteer-core; the browser is $BROWSER_PATH,
//     else the library's own.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const BACKEND = {
  linux: ['--use-gl=angle', '--use-angle=gl-egl'],
  win32: ['--use-angle=d3d11'],
  darwin: ['--use-angle=metal'],
};

// --mute-audio: a test page with music otherwise plays aloud from no visible tab.
export function gpuArgs(platform = process.platform) {
  return [...(BACKEND[platform] ?? []), '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'];
}

export function isSoftwareRenderer(renderer) {
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
}

// Runs in the page.
function readRenderer() {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'no webgl2';
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
}

/** Newest Chromium a playwright install left in the user's cache (Linux), for a puppeteer-core that ships none. */
function playwrightChromium() {
  const root = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (!fs.existsSync(root)) return undefined;
  const found = fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort()
    .map((d) => path.join(root, d, 'chrome-linux64', 'chrome')).filter((p) => fs.existsSync(p));
  return found.pop();
}

async function check(dir) {
  const require = createRequire(path.resolve(dir, 'x.js'));
  const executablePath = process.env.BROWSER_PATH || playwrightChromium();
  // Ubuntu blocks the browser's user-namespace sandbox; without this the check dies before it prints anything.
  const args = [...gpuArgs(), ...(process.platform === 'linux' ? ['--no-sandbox'] : [])];
  let browser;
  if (fs.existsSync(path.join(dir, 'playwright-core'))) {
    browser = await require('playwright-core').chromium.launch({ executablePath, args });
  } else {
    browser = await require('puppeteer-core').launch({ executablePath, headless: 'new', args });
  }
  try {
    const page = await browser.newPage();
    return await page.evaluate(readRenderer);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf('--check');
  if (at < 0) {
    console.log(gpuArgs().join(' '));
  } else {
    const renderer = await check(process.argv[at + 1] ?? 'node_modules');
    const software = isSoftwareRenderer(renderer) || renderer === 'no webgl2';
    console.log(`${software ? 'SOFTWARE' : 'GPU'}  ${renderer}`);
    process.exit(software ? 1 : 0);
  }
}
