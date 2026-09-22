const { app, BrowserWindow, dialog, session } = require('electron');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const { sameOrigin, allowLocalRequest, allowMedia } = require('./security.cjs');

let child, window, stopping = false;
app.setName(process.env.REHAB_APP_NAME || 'RehabBridge');
// E2E uses an isolated temporary profile and must not contend with a user's packaged app.
// Production keeps the single-instance guard.
if (!process.env.REHAB_TEST_DATA_DIR && !app.requestSingleInstanceLock()) { app.quit(); }
else {
  app.on('second-instance', () => { window?.show(); window?.focus(); });
  app.whenReady().then(launch).catch(error => {
    dialog.showErrorBox('Не удалось запустить RehabBridge',
      'Локальный сервис не запустился. Проверьте установку Python и зависимостей.\n' + error.message);
    app.quit();
  });
}

async function launch() {
  const token = randomBytes(32).toString('hex');
  const root = path.resolve(__dirname, '..');
  const dataDir = process.env.REHAB_TEST_DATA_DIR || path.join(app.getPath('userData'), 'data');
  const executable = app.isPackaged
    ? path.join(process.resourcesPath, 'backend', process.platform === 'win32' ? 'rehabbridge-api.exe' : 'rehabbridge-api')
    : process.env.REHAB_PYTHON || path.join(root, 'backend', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const args = app.isPackaged ? [] : [path.join(root, 'backend/desktop_runner.py')];
  child = spawn(executable, args, {
    cwd: app.isPackaged ? process.resourcesPath : path.join(root, 'backend'),
    env: { ...process.env, REHAB_DESKTOP_TOKEN: token, REHAB_DATA_DIR: dataDir,
      REHAB_RENDERER_DIR: app.isPackaged ? path.join(process.resourcesPath, 'renderer') : path.join(__dirname, 'renderer-dist') },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true
  });
  // Do not print access tokens, audio, profile information, or request bodies.
  child.stderr.on('data', chunk => { if (!app.isPackaged) process.stderr.write(chunk); });
  const port = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Превышено время запуска сервиса.')), 30000);
    child.once('error', error => { clearTimeout(timeout); reject(error); });
    child.once('exit', () => { clearTimeout(timeout); reject(new Error('Сервис завершился при запуске.')); });
    child.stdout.on('data', chunk => {
      output += chunk.toString();
      if (output.includes('\n')) {
        try { const value = JSON.parse(output.split('\n')[0]);
          if (Number.isInteger(value.port)) { clearTimeout(timeout); resolve(value.port); }
        } catch { clearTimeout(timeout); reject(new Error('Не удалось определить адрес сервиса.')); }
      }
    });
  });
  const origin = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const response = await fetch(`${origin}/api/desktop/health`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(500) });
      if (response.ok) { ready = true; break; }
    } catch { /* The child may still be starting. */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error('Локальное хранилище недоступно.');
  const localSession = session.fromPartition('rehabbridge-desktop');
  // The renderer only needs the bundled page and its loopback FastAPI service.
  // This also blocks third-party telemetry attempted by bundled ML libraries.
  localSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !allowLocalRequest(details.url, origin) });
  });
  localSession.webRequest.onBeforeSendHeaders((details, callback) => {
    if (sameOrigin(details.url, origin)) details.requestHeaders.Authorization = `Bearer ${token}`;
    callback({ requestHeaders: details.requestHeaders });
  });
  localSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    callback(Boolean(allowMedia(origin, contents, permission, details)));
  });
  localSession.setPermissionCheckHandler((contents, permission, requestingOrigin) =>
    permission === 'media' && contents === window?.webContents && sameOrigin(requestingOrigin, origin));
  window = new BrowserWindow({
    title: 'RehabBridge', width: 1280, height: 850, minWidth: 760, minHeight: 600,
    backgroundColor: '#f7f8f6', show: false,
    webPreferences: { session: localSession, nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true }
  });
  window.setMenuBarVisibility(false);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => { if (!sameOrigin(url, origin)) event.preventDefault(); });
  window.webContents.on('will-prevent-unload', async event => {
    const result = await dialog.showMessageBox(window, { type: 'question', buttons: ['Остаться', 'Закрыть'], defaultId: 0, cancelId: 0,
      message: 'Закрыть занятие?', detail: 'Последний сохранённый черновик останется. Несохранённая запись будет потеряна.' });
    if (result.response === 1) { event.preventDefault(); window.destroy(); app.quit(); }
  });
  child.on('exit', () => {
    if (!stopping) {
      dialog.showErrorBox('Локальный сервис остановился', 'Закройте и снова откройте RehabBridge. Сохранённые занятия останутся на компьютере.');
      app.quit();
    }
  });
  await window.loadURL(origin);
  window.show();
}

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { stopping = true; child?.kill(); });
process.on('exit', () => child?.kill());
