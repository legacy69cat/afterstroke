const { spawnSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const python = process.env.REHAB_PYTHON || path.join(root, 'backend/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const result = spawnSync(python, ['-m', 'PyInstaller', '--noconfirm', '--clean', '--onedir',
  '--name', 'rehabbridge-api', '--distpath', path.join(root, 'desktop/backend-dist'),
  '--workpath', path.join(root, 'desktop/build/python'), '--specpath', path.join(root, 'desktop/build'),
  '--paths', path.join(root, 'backend'), path.join(root, 'backend/desktop_runner.py')], { stdio: 'inherit' });
process.exit(result.status ?? 1);
