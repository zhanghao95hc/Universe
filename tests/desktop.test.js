import { test } from 'node:test';
import assert from 'node:assert/strict';
import policy from '../desktop/policy.cjs';
import { loadExoplanets } from '../src/exo-data.js';

const { home, allowedPermission, assetName, sourceLink } = policy;

test('desktop returns decodable MIME types for model covers and textures', () => {
  for (const [extension, mime] of Object.entries({
    svg: 'image/svg+xml',
    webp: 'image/webp',
    jpg: 'image/jpeg',
    png: 'image/png',
  })) assert.equal(policy.types[extension], mime);
});

test('desktop protocol serves the entry point and bundled assets only', () => {
  const files = new Set(['index.html', 'vision/hand_landmarker.task', 'catalog/hyg-v41.bin']);
  assert.equal(assetName(home, files), 'index.html');
  for (const file of files) assert.equal(assetName(home + file, files), file);
  for (const url of [
    'file:///index.html',
    'universe://another/index.html',
    'universe://app.evil/index.html',
    home + '../main.cjs',
    home + '%2e%2e%2fmain.cjs',
    home + 'package.json',
  ]) {
    assert.equal(assetName(url, files), null);
  }
});

test('camera and fullscreen stay confined to the main page, audio and display capture are denied', () => {
  const request = { isMainFrame: true, requestingUrl: home, mediaTypes: ['video'] };
  assert(allowedPermission(home, 'media', request));
  assert(allowedPermission(home, 'media', { isMainFrame: true, mediaType: 'video' }));
  assert(allowedPermission(home, 'fullscreen', { isMainFrame: true }));
  assert(!allowedPermission(home, 'display-capture', request));
  assert(!allowedPermission(home + 'vision/NOTICE.txt', 'media', request));
  for (const override of [
    { isMainFrame: false },
    { mediaTypes: [] },
    { mediaTypes: ['audio'] },
    { mediaTypes: ['audio', 'video'] },
    { requestingUrl: 'https://foreign.example/' },
  ]) {
    assert(!allowedPermission(home, 'media', { ...request, ...override }));
  }
});

test('desktop opens only the approved citation sites in the browser', async () => {
  assert.equal(sourceLink('http://doi.org/10.26133/NEA13'), 'https://doi.org/10.26133/NEA13');
  for (const url of ['https://doi.org.evil/', 'file:///app', 'https://user@doi.org/', 'javascript:void(0)']) {
    assert.equal(sourceLink(url), null);
  }
  const { systems } = await loadExoplanets();
  for (const host of systems) {
    for (const item of [host, ...host.planets]) {
      for (const { url } of Object.values(item.refs)) assert(sourceLink(url)?.startsWith('https://'), url);
    }
  }
});
