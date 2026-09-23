# ML: движение и архив InSoz

Обучена первая реальная модель **распознавания упражнения**: Temporal CNN на
IntelliRehabDS, 7 классов, 112 231 параметр. Датасет скачан с Zenodo и проверен
по checksum. Код и отчёты находятся в этом репозитории; датасет и веса — локально,
в игнорируемых `data/` и `runs/`. [Полный model card](MODEL_CARD_MOVEMENT.md).

На отложенных 281 повторах 5 участников: accuracy 95.02%, macro-F1 0.9491.
Это **не точность веб-камеры и не оценка правильности упражнения**. На patient-подгруппе
accuracy 87.5%, у одного участника 62.5%. Ограничения важнее общей цифры.

Desktop пока не выполняет inference и не скачивает модели.
`backend/app/desktop_api.py:AnalysisProvider` возвращает `not_available`: новый
`movement/infer.py:MovementRecognizer` намеренно не подменяет анализ качества.

## Воспроизвести обучение

Из корня `afterstroke/` (Python 3.12, CPU; облачные сервисы не нужны):

```bash
python3 -m venv ml/.venv
ml/.venv/bin/python -m pip install -r ml/requirements-movement.lock
ml/.venv/bin/python -m ml.movement.download
ml/.venv/bin/python -m ml.movement.train
ml/.venv/bin/python -m ml.movement.verify_run
```

Windows: замените `ml/.venv/bin/python` на `ml\.venv\Scripts\python.exe`.
Скрипт скачивает только 199 MB skeleton ZIP и README, проверяет CC BY 4.0 и MD5,
читает Simplified напрямую из ZIP. RawData и depth-видео не распаковываются.
Нужен интернет только для зависимостей и публичного датасета.

Готовые веса: `ml/runs/movement-v1/temporal-cnn.pt` (~449 KiB), reference-модель:
`random-forest.npz`. `model.json` содержит выбор модели, входную схему, версию и SHA256.
Существующий эксперимент не перезаписывается: используйте `--output ml/runs/new-name`.
Параметры ограничены 80 эпохами по умолчанию и early stopping 15 эпох; на этой машине
обучение завершилось за ~32 секунды на CPU, выбрана эпоха 2 из 17 выполненных.

Повторное обучение и контроль идентичности:

```bash
ml/.venv/bin/python -m ml.movement.train --output ml/runs/movement-v1-repro
ml/.venv/bin/python -m ml.movement.verify_run --compare-run ml/runs/movement-v1-repro
ml/.venv/bin/python -m ml.movement.export_report
ml/.venv/bin/python -m pytest ml/tests -q
ml/.venv/bin/ruff check ml/movement ml/tests
ml/.venv/bin/ruff format --check ml/movement ml/tests
```

Отчёты без координат/записей экспортируются в `ml/reports/movement-v1/`.
`requirements-movement.txt` задаёт допустимые диапазоны; `.lock` фиксирует проверенное
окружение. Новая ОС/версии библиотек требуют повторной проверки, не обещаем идентичные биты.

## Пример настоящего inference

Интерактивная демонстрация с воспроизведением скелета и новым расчётом по кнопке:

```bash
npm run demo:ml
# Открыть http://127.0.0.1:8765
```

Сервер заново проверяет веса и все test-предсказания при запуске, предоставляет
все 281 примеров, фильтр ошибок и воздержаний. Истинная метка не входит во вход
нейросети. Камера и пользовательская база приложения не используются.
Материалы защиты: `docs/DEFENSE_TODAY.md`.

Один Kinect-повтор из тестового субъекта, а не поток с камеры:

```bash
ml/.venv/bin/python -m ml.movement.infer \
  --archive ml/data/intellirehabds/SkeletonData.zip \
  --member SkeletonData/Simplified/103_18_0_10_1_chair.txt \
  --schema kinect-v2-25x3-metres-v1 --segmented-repetition
```

Перед использованием примера проверьте имя файла в ZIP/`split-manifest.json`:
номер повтора в исходных данных может отличаться. Можно передать `--input file.txt`.
Вход: 13…3600 кадров × 25 Kinect-суставов × XYZ в метрах, порядок из официального README.
Результат: `research_prediction | inconclusive | unsupported_input | model_unavailable`.
Scores не калиброваны и не являются вероятностями заболеваний. Порог 0.7 — лишь
экспериментальное воздержание от ответа, не проверка безопасности/unknown movement.
Отсутствующие/повреждённые веса не заменяются mock-результатами.

Веб-камера/MediaPipe и непрерывный поток отклоняются. Следующий этап: совместимая
pose-схема, размеченные webcam-записи с отдельным согласием, сегментация повторов,
независимая проверка на новых людях и отдельная модель компенсаций/качества.

## RGB-вебкамера: отдельный исследовательский контур

Экспериментальный путь «камера → MediaPipe world → собственная CNN» теперь доступен:
`npm run demo:ml`, затем `http://127.0.0.1:8765/webcam`.
Новые веса `ml/runs/webcam-transfer-v1/common-joint.pt` обучены с нуля на восьми
общих суставах Kinect. Они принимают согласованный формат с веб-камеры, но точность
на этом источнике пока неизвестна. Подробности и команды обучения:
[MODEL_CARD_WEBCAM_TRANSFER.md](MODEL_CARD_WEBCAM_TRANSFER.md).
Это отдельный эксперимент, не webcam-валидация первоначальной Kinect-модели
и не включение ML-подсказок в packaged Electron.

Для следующего этапа добавлен изолированный `ml.webcam_quality`: он извлекает
MediaPipe landmarks из открытых RGB-видео и обучает бинарный Temporal CNN только
на исходных метках «полное / неполное выполнение». Это **не** продолжение Kinect
модели и не подключается к desktop. Полный протокол, ограничения и команды — в
[MODEL_CARD_WEBCAM_QUALITY.md](MODEL_CARD_WEBCAM_QUALITY.md).

Первый RGB smoke-run намеренно не интегрирован: на компактной subject-disjoint
проверке результаты нестабильны и тестовые группы слишком малы. Это полезная
граница для дальнейшей работы, а не основание включать «AI-проверку движения».

## Speech / InSoz

`legacy_insoz/` сохраняет исходные speech-архитектуры/сервисы для последующего переноса.
Из копии удалены встроенные credentials конфигурации; нужны environment variables.
Пароли/URI из исходного архива необходимо считать скомпрометированными и заменить
у провайдера. Desktop их не использует. Датасеты, записи, parquet, FAISS/pickle и веса
не добавлены в Git. Оригинал локально сохранён вне репозитория.
Архивные сервисы не проверены для production и не запускаются desktop.

Speech не переобучался в этом этапе. Нужны отдельные лицензированные речевые данные
и согласованный протокол оценки; двигательная модель не умеет анализировать речь.
