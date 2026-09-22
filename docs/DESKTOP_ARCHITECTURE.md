# Desktop v0.2

Electron main запускает дочерний Python. Python резервирует свободный `127.0.0.1:port`,
сообщает порт через stdout. Main ждёт authenticated healthcheck и открывает окно.
Статический renderer и FastAPI обслуживаются одним origin. При выходе child останавливается.

- nodeIntegration=false, contextIsolation=true, sandbox=true, webSecurity включён.
- Нет универсального IPC/доступа renderer к shell, filesystem или токену.
- Токен 256 бит на запуск, только env child process и Electron main.
- API/audio требуют токен; CORS для посторонних сайтов не включён.
- Внешняя навигация/новые окна запрещены. CSP не допускает внешние скрипты/сеть;
  `webRequest` Electron отменяет каждый renderer request, который не идёт на local origin.
- Только media permissions своего origin; устройства включаются по явной кнопке.
- Шрифты/скрипты локальные. Нет CDN или загрузок ML при запуске.
- SQLite v1, транзакции, WAL, ограниченные права директории/файла на POSIX.
- Один профиль ОС, не многопользовательский медицинский сервер.

Renderer: frontend/desktop (Vite+React), без Next.js runtime.
Desktop API: отдельный factory create_desktop_app. Cloud app и ML-архитектуры сохранены.
PyInstaller упаковывает Python, electron-builder — renderer, Electron и Python bundle.
Будущий inference — отдельный worker с валидацией входа и явным статусом недоступности.

Для будущей webcam-валидации встроен отдельный, добровольный Pose capture flow:
MediaPipe asset и WASM подготавливаются при setup/build, а в рантайме используются с
локального origin. Он хранит только 33 keypoints, метку упражнения и заметку в локальной
SQLite; raw видео, изображения и аудио не принимаются desktop API. Этот flow не связан
с AnalysisProvider и не меняет занятие. См. `POSE_DATA_COLLECTION.md`.

Рекомендации Electron: [Security](https://www.electronjs.org/docs/latest/tutorial/security),
[permissions](https://www.electronjs.org/docs/latest/api/session),
[macOS media access](https://www.electronjs.org/docs/latest/api/system-preferences).
