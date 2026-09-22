# Desktop / Mobile / ML contract v1

Продукт — RehabBridge; репозиторий — afterstroke. Android/iOS не зависят от Electron,
его файлов, loopback-порта или access token. Это описание текущего локального протокола,
не готового облачного API.

## Данные

- `exercise.type`: `movement | speech`; другие типы — отдельное расширение контракта.
- `Session.id`: UUID; даты ISO 8601 UTC, отображение в локальном часовом поясе.
- `status`: `draft | completed`.
- `elapsed_seconds`: активное время, пауза исключена (0…7200).
- `manual_reps`: самоотчёт (0…1000), не результат модели.
- `measurement_source`: `self_report`.
- `baseline`: первая запись этого упражнения, не медицинская норма.
- `pain`: `null | none | mild | strong`.
- `fatigue`: `null | none | medium | strong`.
- `difficulty`: `null | easy | normal | hard`.
- `safety_event`: `null | pain | difficulty`; не стирается последующим autosave.
- `has_audio`, `audio_consent`: наличие/согласие на локальное хранение.
- `analysis`: `{status: "not_available", model_version: null, metrics: null}`.
  `null` означает «не измерено», не ноль. Нет расчётной амплитуды, темпа речи или диагнозов.

## Локальный API (`/api/desktop`)

Требует `Authorization: Bearer <random-per-launch-token>`. Токен хранится только в
Electron main и добавляется к запросам его изолированной сессии.

| Method | Path | Назначение |
| --- | --- | --- |
| GET | /health | Сервис, schema_version, unavailable analysis |
| GET/PUT | /profile | Локальный профиль / onboarding / настройки |
| GET | /exercises | Идентификаторы и инструкции |
| GET/POST | /sessions | История / начать черновик |
| PUT | /sessions/{id} | Автосохранение |
| POST | /sessions/{id}/complete | Обязательная обратная связь и ненулевое время |
| PUT/GET | /sessions/{id}/audio | Сохранить/прослушать аудио |
| DELETE | /sessions/{id} | Удалить запись и аудио после UI-подтверждения |
| GET | /export | Профиль + журнал JSON, без аудио |

Начало:
```json
{"exercise_id":"arm-forward","baseline":true}
```
Обновление/завершение:
```json
{"elapsed_seconds":120,"manual_reps":4,"step":2,"pain":"none","fatigue":"medium","difficulty":"normal","safety_event":null,"notes":"Понадобилась пауза"}
```

Аудио: raw body, `Content-Type: audio/webm` (также WAV/OGG),
`X-Audio-Consent: local-recording`; максимум 20 MiB, проверка сигнатуры контейнера.
Это не проверка качества/декодерная валидация. Одна текущая запись на речевое занятие;
новая запись заменяет предыдущую. Видео не принимается. Аудио нельзя прикрепить
к завершённой или двигательной сессии.

Ошибки: 401 access; 404 отсутствует; 409 состояние; 413 размер; 415 тип; 422 поля/контейнер.
Пользовательский UI не показывает технические detail.

## Mobile: следующий этап

Не подключать телефоны к локальному порту desktop и не раскрывать токен в LAN.
Согласовать HTTPS API, auth, user_id/ownership, offline sync, конфликты и отдельное
согласие на передачу аудио. Старый `/api/v1` сохранён, но адаптация к этой модели
пользователя — отдельная задача. Можно переиспользовать ID упражнений и перечисления выше.

## ML: следующий этап

`AnalysisProvider` — точка подключения, сейчас `UnavailableAnalysis`.
Нужны версионируемые входы keypoints/audio, provenance, качество сигнала, uncertainty,
разметка, независимая тестовая выборка и отдельный inference worker.
Сейчас в обычных занятиях keypoints НЕ вычисляются/сохраняются. Отдельный opt-in
desktop technical mode локально сохраняет MediaPipe Pose keypoints одной выбранной
попытки; он не входит в sync contract, не содержит видео/аудио и не даёт feedback.
Подробности: `docs/POSE_DATA_COLLECTION.md`.
Согласие на локальную запись НЕ разрешает выгрузку или обучение. Для датасета нужны
отдельное согласие, отбор, обезличивание и политика хранения.
