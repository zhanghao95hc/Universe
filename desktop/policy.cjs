// This is the only origin which may display the app and use the camera.
const home = 'universe://app/';

const types = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  json: 'application/json; charset=utf-8',
  wasm: 'application/wasm',
  bin: 'application/octet-stream',
  task: 'application/octet-stream',
  gz: 'application/gzip',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  woff: 'font/woff',
  woff2: 'font/woff2',
};

const sourceSites = new Set([
  'creativecommons.org',
  'doi.org',
  'ui.adsabs.harvard.edu',
  'exoplanetarchive.ipac.caltech.edu',
  'exofop.ipac.caltech.edu',
  'vizier.u-strasbg.fr',
  'www.nature.com',
  'scixplorer.org',
]);

// Map requests to the fixed build manifest. Never treat a request as an OS path.
function assetName(url, manifest) {
  if (!url.startsWith(home)) return null;
  const key = url.slice(home.length) || 'index.html';
  return manifest.has(key) ? key : null;
}

function sourceLink(url) {
  try {
    const u = new URL(url);
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.port) return null;
    if(u.href==='https://github.com/zhanghao95hc/Universe/releases/latest')return u.href;
    // Only versioned builds of this project. Tag and filename must agree.
    if(/^https:\/\/github\.com\/zhanghao95hc\/Universe\/releases\/download\/v(\d{1,5}\.\d{1,5}\.\d{1,5})\/Universe-\1-(?:Windows-x64-Setup\.exe|Windows-x64\.zip|macOS-(?:arm64|x64)\.zip)$/.test(u.href))
      return u.href;
    if (!sourceSites.has(u.hostname)) return null;
    u.protocol = 'https:';
    return u.href;
  } catch {
    return null;
  }
}

function allowedPermission(page, permission, details) {
  if (page !== home || !details.isMainFrame) return false;
  if (details.requestingUrl && details.requestingUrl !== home) return false;
  if (permission === 'fullscreen') return true;
  if (permission !== 'media') return false;
  const list = details.mediaTypes ?? [details.mediaType];
  return list.length === 1 && list[0] === 'video';
}

module.exports = { home, types, assetName, allowedPermission, sourceLink };
