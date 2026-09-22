// Runs only against a disposable local profile with Chromium's synthetic devices.
const { _electron: electron, expect } = require('../../frontend/node_modules/@playwright/test');
const { mkdtempSync, mkdirSync, readFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');

(async () => {
  const data = mkdtempSync(path.join(os.tmpdir(), 'rehabbridge-e2e-'));
  const screenshots = path.resolve(__dirname, '../../docs/screenshots/desktop');
  mkdirSync(screenshots, { recursive: true });
  const options = {
    executablePath: process.env.REHAB_PACKAGED_APP || require('../node_modules/electron'),
    args: [...(process.env.REHAB_PACKAGED_APP ? [] : [path.resolve(__dirname, '..')]), '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    env: { ...process.env, REHAB_TEST_DATA_DIR: data, REHAB_APP_NAME: 'RehabBridge E2E' },
  };
  let app;
  const errors = [];
  const consoleErrors = [];
  try {
    app = await electron.launch(options);
    let page = await app.firstWindow();
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    await expect(page.getByRole('heading', { name: 'С чего начнём?' })).toBeVisible();
    await page.getByLabel('Как к вам обращаться?', { exact: false }).fill('Тест');
    await page.getByLabel('Рука и плечо', { exact: true }).check();
    await page.getByLabel('Речь и произношение', { exact: true }).check();
    await page.getByRole('button', { name: 'Перейти к занятиям' }).click();
    await expect(page.getByRole('heading', { name: 'Ваша практика' })).toBeVisible();
    await page.screenshot({ path: path.join(screenshots, 'today.png'), fullPage: true });
    await page.getByRole('button', { name: 'Начать занятие' }).first().click();
    await page.getByRole('button', { name: 'Включить камеру' }).click();
    await expect(page.getByRole('button', { name: 'Выключить камеру' })).toBeVisible();
    await expect.poll(() => page.locator('video').evaluate(video => video.videoWidth)).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Начать занятие', exact: true }).click();
    await expect(page.getByText('Счёт с камеры', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Повтор выполнен' }).click({ clickCount: 2 });
    await expect(page.getByRole('button', { name: 'Завершить', exact: true })).toBeEnabled();
    await page.screenshot({ path: path.join(screenshots, 'movement.png'), fullPage: true });
    await page.getByRole('button', { name: 'Завершить', exact: true }).click();
    await page.getByRole('group', { name: 'Была боль?' }).getByLabel('Нет', { exact: true }).check();
    await page.getByRole('group', { name: 'Усталость' }).getByLabel('Нет', { exact: true }).check();
    await page.getByLabel('Нормально', { exact: true }).check();
    await page.getByRole('button', { name: 'Сохранить занятие', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Ваша практика' })).toBeVisible();
    await page.getByRole('button', { name: 'Начать занятие' }).nth(1).click();
    await page.getByRole('button', { name: 'Проверить микрофон' }).click();
    await expect(page.getByRole('meter')).toBeVisible();
    await page.getByLabel('Разрешаю записать', { exact: false }).check();
    await page.getByRole('button', { name: 'Начать занятие', exact: true }).click();
    await page.getByRole('button', { name: 'Записать речь', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Остановить запись' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Завершить', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Остановить запись' }).click();
    await expect(page.locator('audio')).toHaveAttribute('src', /^blob:/);
    await page.getByRole('button', { name: 'Выключить микрофон', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Проверить микрофон', exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(screenshots, 'speech.png'), fullPage: true });
    await page.getByRole('button', { name: 'Завершить', exact: true }).click();
    await page.getByRole('group', { name: 'Была боль?' }).getByLabel('Нет', { exact: true }).check();
    await page.getByRole('group', { name: 'Усталость' }).getByLabel('Средняя', { exact: true }).check();
    await page.getByLabel('Легко', { exact: true }).check();
    await page.getByRole('button', { name: 'Сохранить занятие', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Ваша практика' })).toBeVisible();
    await app.close();
    app = await electron.launch(options);
    page = await app.firstWindow();
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    await page.getByRole('button', { name: 'История', exact: true }).click();
    await expect(page.locator('.history-entry')).toHaveCount(2);
    await expect(page.locator('audio')).toHaveAttribute('src', /\/api\/desktop\/sessions\/.*\/audio/);
    await page.locator('audio').evaluate(audio => audio.load());
    await expect.poll(() => page.locator('audio').evaluate(audio => audio.readyState)).toBeGreaterThan(0);
    await page.screenshot({ path: path.join(screenshots, 'history.png'), fullPage: true });
    await page.getByRole('button', { name: 'Прогресс', exact: true }).click();
    await expect(page.getByText('2 занятий за 7 дней', { exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(screenshots, 'progress.png'), fullPage: true });
    await page.getByRole('button', { name: 'Сегодня', exact: true }).click();
    await page.getByRole('button', { name: 'Начать занятие' }).first().click();
    await page.getByLabel('Заниматься без камеры', { exact: false }).check();
    await page.getByRole('button', { name: 'Начать занятие', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Завершить', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Больно', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Как прошло занятие?' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Была боль?' }).getByLabel('Сильная', { exact: true })).not.toBeChecked();
    await page.getByRole('button', { name: 'Сохранить и выйти', exact: true }).click();
    await page.getByRole('button', { name: 'Открыть черновик', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Как прошло занятие?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Начать занятие', exact: true })).toHaveCount(0);
    await page.getByRole('group', { name: 'Была боль?' }).getByLabel('Немного', { exact: true }).check();
    await page.getByRole('group', { name: 'Усталость' }).getByLabel('Средняя', { exact: true }).check();
    await page.getByLabel('Сложно', { exact: true }).check();
    await page.getByRole('button', { name: 'Сохранить занятие', exact: true }).click();
    await page.getByRole('button', { name: 'Профиль', exact: true }).click();
    const exportPath = path.join(data, 'journal-export.json');
    // Electron uses a native download dialog, not Playwright's browser download event.
    // Override only this disposable test's destination, leaving production dialogs intact.
    await app.evaluate(({ app, BrowserWindow }, destination) => {
      app.testDownloadState = 'pending';
      BrowserWindow.getAllWindows()[0].webContents.session.once('will-download', (_event, item) => {
        item.setSavePath(destination);
        item.once('done', (_doneEvent, state) => { app.testDownloadState = state; });
      });
    }, exportPath);
    await page.getByRole('button', { name: 'Выгрузить журнал JSON', exact: true }).click();
    await expect.poll(() => app.evaluate(({ app }) => app.testDownloadState)).toBe('completed');
    expect(JSON.parse(readFileSync(exportPath, 'utf8')).sessions).toHaveLength(3);
    await page.getByRole('button', { name: 'Открыть технический режим', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Сбор keypoints для улучшения движения' })).toBeVisible();
    await page.getByRole('button', { name: 'Включить камеру', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Выключить камеру', exact: true })).toBeVisible();
    await page.getByLabel(/Я понимаю, что будут сохранены только keypoints/).check();
    await page.getByRole('button', { name: 'Начать сбор', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Остановить сбор', exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(screenshots, 'pose-capture.png'), fullPage: true });
    await page.getByRole('button', { name: 'Остановить сбор', exact: true }).click();
    await page.getByRole('button', { name: 'Назад к профилю', exact: true }).click();
    await page.getByLabel('Крупный текст', { exact: true }).check();
    await page.getByRole('button', { name: 'Сохранить настройки', exact: true }).click();
    await expect(page.locator('html')).toHaveClass('large-text');
    await page.getByRole('button', { name: 'Сегодня', exact: true }).click();
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(780, 800); });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: path.join(screenshots, 'compact-large-text.png'), fullPage: true });
    // Backend is private even though it is bound to loopback.
    const url = new URL(page.url()).origin;
    const unauthorized = await fetch(url + '/api/desktop/profile');
    expect(unauthorized.status).toBe(401);
    expect(errors).toEqual([]);
    // MediaPipe's bundled runtime may attempt diagnostic telemetry. CSP has blocked it;
    // no network permission is granted and only these known local-runtime messages are allowed.
    const unexpectedConsoleErrors = consoleErrors.filter(message => !(
      message === 'INFO: Created TensorFlow Lite XNNPACK delegate for CPU.' ||
      (message.includes('odml.pa.googleapis.com') && message.includes("connect-src 'self'")) ||
      (message.includes('odml.pa.googleapis.com') && message.includes('Refused to connect'))
    ));
    expect(unexpectedConsoleErrors).toEqual([]);
    console.log('PASS: onboarding, camera preview, manual movement, microphone recording/off, feedback, restart persistence, audio playback, progress, safety draft resume, JSON export, large-text compact layout, API isolation; no renderer errors.');
  } finally { if (app) await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
