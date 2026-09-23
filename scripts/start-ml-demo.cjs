const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const python = path.join(root, 'ml', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const required = [
  python,
  path.join(root, 'ml/runs/movement-v1/temporal-cnn.pt'),
  path.join(root, 'ml/runs/movement-v1/model.json'),
  path.join(root, 'ml/runs/movement-v1/metrics.json'),
  path.join(root, 'ml/runs/movement-v1/split-manifest.json'),
  path.join(root, 'ml/data/intellirehabds/SkeletonData.zip'),
];
const missing = required.filter(file => !existsSync(file));
if (missing.length) {
  console.error('Для запуска ML-демо не хватает локальных файлов:');
  missing.forEach(file => console.error('  ' + path.relative(root, file)));
  console.error('Инструкция подготовки: ml/README.md. Веса и данные не загружаются автоматически.');
  process.exitCode = 1;
} else {
  console.log('Проверяем веса и тестовый набор. После проверки откройте http://127.0.0.1:8765');
  const child = spawn(python, ['-m', 'ml.movement.demo', ...process.argv.slice(2)], {
    cwd: root, stdio: 'inherit',
  });
  child.on('error', error => {
    console.error('Не удалось запустить Python: ' + error.message);
    process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
  child.on('exit', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
}
