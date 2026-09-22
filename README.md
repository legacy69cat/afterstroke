# AfterStroke / RehabBridge Desktop

Настольное приложение для самостоятельной домашней практики движения и речи.
**Electron + React/TypeScript + локальный Python FastAPI + SQLite.**
Desktop пока не подключает ИИ: камера работает как зеркало, микрофон записывает
речевые упражнения, повторы отмечает пользователь. В профиле есть отдельный добровольный
режим локального сбора pose keypoints для будущей webcam-валидации: он не сохраняет видео
и не делает оценок. Оценки правильности и медицинские выводы не генерируются. В `ml/` есть отдельная исследовательская модель распознавания Kinect-повтора;
она намеренно не используется приложением до webcam-валидации. Интернет, MongoDB,
регистрация и облачные ключи для desktop не нужны.

## Запуск из исходников

Требуются Node.js 22.12+ и Python 3.11–3.12. Установка зависимостей требует интернета:

```bash
git clone https://github.com/legacy69cat/afterstroke.git
cd afterstroke
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements-desktop.txt
npm run setup:js
npm start
```

Windows: вместо `backend/.venv/bin/python` используйте `backend\.venv\Scripts\python.exe`.
Для нестандартного расположения Python задайте `REHAB_PYTHON` (абсолютный путь).
`npm start` открывает Electron, поднимает FastAPI на свободном loopback-порту и выключает
его при выходе. Не нужно открывать localhost или отдельно запускать Next.js.

## Сборка со встроенным Python

```bash
npm run pack
# macOS: desktop/release/mac-arm64/RehabBridge.app
# Установщик для текущей ОС:
npm --prefix desktop run dist
```

Сборка выполняется на целевой ОС/архитектуре. macOS ARM64 проверен; Windows/Linux
конфигурации добавлены, но не проверены на соответствующем оборудовании.
Локальная macOS-сборка подписана ad-hoc, без нотарификации. Публичный выпуск требует
собственного сертификата и нотарификации. Не отключайте защиту ОС.

## Возможности

- Локальный профиль: цели, длительность, крупный текст, озвучивание инструкций.
- Три упражнения для руки и три речевых упражнения с пошаговыми инструкциями.
- Реальный preview камеры; видео не записывается и никуда не передаётся.
- Добровольный технический сбор локальных keypoints позы с явным согласием; экспорт и
  удаление доступны пользователю, raw видео/аудио не сохраняются.
- Проверка микрофона с реальным уровнем входящего сигнала.
- Запись речи по явному согласию, воспроизведение, локальное сохранение WebM/Opus.
- Таймер, пауза, ручной счёт, остановка при боли/сложности, обратная связь.
- Черновик каждые 5 секунд; восстановление на паузе после перезапуска.
- История, сравнение одинаковых упражнений, экспорт журнала/аудио, удаление.
- Перезапуск не стирает данные; примерные результаты не добавляются.

Незавершённое аудио находится в памяти до явного сохранения; при аварийном закрытии
оно может быть потеряно. Сохранённые записи находятся в SQLite.

## Разделение работы

| Каталог | Ответственность |
| --- | --- |
| `desktop/` | Electron, безопасность, packaging и desktop E2E |
| `frontend/desktop/` | Активный интерфейс desktop, камера/микрофон |
| `backend/app/desktop_api.py` | Локальный API и SQLite |
| `backend/desktop_runner.py` | Дочерний Python-процесс |
| `ml/` | Research movement recognizer, model card и архив InSoz без данных/секретов |
| `mobile/` | Место для Android/iOS; ответственность мобильного разработчика |
| `shared/` | Форматы и границы API для mobile/desktop/ML |
| `frontend/src/`, `backend/app/main.py` | Сохранённая web/cloud-версия, не запускается desktop |

Старая web-версия содержит демонстрационные сценарии и не является готовым режимом этого
релиза. Её JWT/RBAC/Mongo API сохранён. Архивные speech-архитектуры не загружаются desktop.

## Проверки

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
# Для backend-тестов дополнительно:
backend/.venv/bin/python -m pip install -r backend/requirements.txt
cd backend && .venv/bin/python -m pytest -q
```

E2E использует временный профиль и синтетические устройства Chromium, не реальные камеру
и микрофон. Для теста пакета задайте `REHAB_PACKAGED_APP` — путь к executable внутри `.app`/exe.

Данные: Electron userData, `data/rehabbridge.sqlite3` (macOS обычно
`~/Library/Application Support/RehabBridge/data/`). База не зашифрована приложением:
используйте отдельную учётную запись и шифрование диска. Не коммитьте записи, веса, датасеты.

Подробнее: [архитектура](docs/DESKTOP_ARCHITECTURE.md),
[контракт](shared/CONTRACT.md), [проверки и ограничения](docs/DESKTOP_STATUS.md).
Протокол pose capture: [локальный сбор keypoints](docs/POSE_DATA_COLLECTION.md).
ML: [инструкции](ml/README.md), [model card](ml/MODEL_CARD_MOVEMENT.md).
