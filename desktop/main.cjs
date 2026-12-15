const {
  app,
  BrowserWindow,
  dialog,
  Menu,
  protocol,
  session,
  shell,
  systemPreferences,
} = require('electron');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { home, types, assetName, allowedPermission, sourceLink } = require('./policy.cjs');
const assets = new Set(require('./assets.json'));
const mac = process.platform === 'darwin';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'universe',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      codeCache: true,
    },
  },
]);

const security = {
  'Content-Security-Policy': [
    "default-src 'none'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "connect-src 'self' blob: data: https://raw.githubusercontent.com/zhanghao95hc/Universe/main/public/catalog/exoplanets.json.gz https://api.github.com/repos/zhanghao95hc/Universe/releases/latest",
    "font-src 'self'",
    "media-src 'self' blob:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Permissions-Policy': 'microphone=(), camera=(self), geolocation=()',
};
const webPreferences = {
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  webSecurity: true,
};
let mainWindow;

async function serve(request) {
  const name = assetName(request.url, assets);
  if (!name || request.method !== 'GET') return new Response(null, { status: 404 });
  try {
    const body = await readFile(path.join(__dirname, 'dist', name));
    const type = types[path.extname(name).slice(1)] || 'application/octet-stream';
    return new Response(body, { headers: { ...security, 'Content-Type': type } });
  } catch {
    return new Response(null, { status: 404 });
  }
}

function configureSession(ses) {
  const permits = (contents, name, details) =>
    !!mainWindow &&
    contents === mainWindow.webContents &&
    allowedPermission(contents.getURL(), name, details);
  ses.setPermissionCheckHandler(
    (contents, name, origin, details) =>
      (origin === home || origin === home.slice(0, -1)) && permits(contents, name, details),
  );
  ses.setPermissionRequestHandler((contents, name, reply, details) => {
    if (!permits(contents, name, details)) return reply(false);
    if (mac && name === 'media') {
      systemPreferences.askForMediaAccess('camera').then(reply, () => reply(false));
    } else reply(true);
  });
  ses.on('will-download', (event, item, contents) => {
    const extension={ 'image/png':'png','video/webm':'webm','application/json':'json' }[item.getMimeType()];
    if (
      contents !== mainWindow?.webContents ||
      !item.getURL().startsWith('blob:') ||
      !extension || !item.getFilename().toLowerCase().endsWith('.'+extension)
    ) {
      event.preventDefault();
      return;
    }
    item.setSaveDialogOptions({
      title: '保存 Universe 文件',
      filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
    });
  });
}

function openSource({ url }) {
  const name = assetName(url, assets);
  if (name?.endsWith('.txt')) {
    const info = new BrowserWindow({
      parent: mainWindow,
      width: 760,
      height: 600,
      title: 'Universe · 数据与署名',
      autoHideMenuBar: true,
      webPreferences,
    });
    info.webContents.on('will-navigate', (event) => event.preventDefault());
    info.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    info.loadURL(url);
  } else {
    const link = sourceLink(url);
    if (link)
      shell.openExternal(link).catch(() => dialog.showErrorBox('Universe', '无法打开默认浏览器。'));
  }
  return { action: 'deny' };
}

function createWindow() {
  const win = new BrowserWindow({
    title: 'Universe · 手势交互实验室',
    width: 1460,
    height: 960,
    minWidth: 820,
    minHeight: 620,
    backgroundColor: '#06111b',
    show: false,
    webPreferences:{...webPreferences,preload:path.join(__dirname,'platform.cjs')},
  });
  mainWindow = win;
  win.webContents.setWindowOpenHandler(openSource);
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.on('page-title-updated', (event) => event.preventDefault());
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    mainWindow = null;
  });
  win.loadURL(home).catch(() => {
    if (win.isDestroyed()) return;
    dialog.showErrorBox('Universe', '无法加载星图。请将程序完整解压后重试。');
    win.close();
  });
}

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('com.zhanghao95hc.universe');
  protocol.handle('universe', serve);
  configureSession(session.defaultSession);
  Menu.setApplicationMenu(
    mac
      ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
      : null,
  );
  createWindow();
  app.on('activate', () => {
    if (!mainWindow) createWindow();
  });
});
app.on('window-all-closed', () => {
  if (!mac) app.quit();
});
