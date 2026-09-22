# Model card: IRDS upper-limb exercise recognizer v1

## Назначение

`irds-upper-limb-research-v1` распознаёт один из семи **уже сегментированных**
повторов по 3D Kinect v2 skeleton coordinates:

1. сгибание левого/правого локтя;
2. подъём левой/правой руки перед собой;
3. отведение левой/правой руки;
4. подъём обеих рук.

Это исследовательская модель распознавания упражнения. Она не измеряет амплитуду,
не считает повторы в потоке, не определяет боль, безопасность, компенсации,
«правильность», диагноз или готовность увеличивать нагрузку.

## Данные и лицензия

- **Источник:** [IntelliRehabDS 2.0.1](https://zenodo.org/records/4610859), Miron et al., 2021.
- **Лицензия данных:** CC BY 4.0; attribution сохраняется в этом документе и manifest.
- **Файл:** `SkeletonData.zip`, 198,985,485 bytes, MD5
  `c243bcdbd1492e4928032e158accdd29`, SHA-256
  `a5fa88829f8538d415e0f0a24d5cdf473a006e23cba5d845ed0f0176cb6c8106`.
- **Источник измерений:** Microsoft Kinect One, 30 fps, 25 3D joints. Это не RGB
  веб-камера и не MediaPipe.
- **Использовано:** 1,970 валидных upper-limb повторов от 29 человек. В dataset есть
  15 пациентов и 14 healthy controls; это не означает репрезентативность для всех
  пользователей RehabBridge.
- **Исключено:** 545 не-upper-limb последовательностей, 12 с неразличимым типом
  движения, 61 частичная запись subject 217, одна геометрически невалидная запись и
  один точный дубликат. Полный audit — `ml/reports/movement-v1/data-audit.json`.

Исходная статья: Miron, A. et al. *IntelliRehabDS (IRDS)—A Dataset of Physical
Rehabilitation Movements*, Data 2021, 6(5), 46,
[doi:10.3390/data6050046](https://doi.org/10.3390/data6050046).

## Модель и подготовка

- Temporal CNN, 112,231 параметр; обучение с нуля, без pre-trained weights.
- На каждом повторе: origin = SpineShoulder, scale = median shoulder width;
  10 upper-body joints × XYZ, 64 интерполированных временных шага и их разности.
- Ресемплинг меняет временную длину для классификации; он **не** является оценкой
  скорости или амплитуды.
- Baseline RandomForest на статистиках тех же входов сохранён для сравнения.
- Лучшая архитектура выбрана по validation macro-F1 до единственного обращения к test.

## Оценка

Люди разведены между split: train 19 people / 1,449 samples, validation 5 / 240,
test 5 / 281. Деление фиксировано seed 42 и стратифицировано по исходным cohorts;
одинаковые raw sequences также не пересекают split.

| Данные | Accuracy | Macro-F1 |
| --- | ---: | ---: |
| Validation, выбранная CNN | 91.25% | 0.9294 |
| Test, все 5 людей | 95.02% | 0.9491 |
| Test, 112 последовательностей из patient cohort | 87.50% | 0.8670 |
| Test, среднее по людям | 91.55% | — |

Разброс критичен: у одного test participant accuracy 62.5%, у трёх — 100%.
Cluster bootstrap 95% interval для all-sample test accuracy — 82.9%…100%; при пяти
людях это описательная, а не клиническая статистика. Подробные confusion matrix,
per-class и per-subject показатели: `ml/reports/movement-v1/metrics.json`.

Порог softmax 0.7 воздерживается от ответа в 25 из 281 test samples. Это не
калибровка вероятности, не оценка uncertainty и не проверка out-of-distribution.
Показатель 100% среди принятых при столь малом одном наборе нельзя использовать как
гарантию.

## Явно запрещённые применения

- webcam/RGB/video inference, пока не построен и не validated adapter;
- непрерывный видеопоток, segmentation и rep counting;
- оценка correctness, качества, компенсации, боли либо безопасности;
- решение продолжать/останавливать упражнение;
- медицинские claims, диагнозы и сравнение пользователя с clinical norm;
- использование как единственного источника feedback.

`MovementRecognizer` отказывается от `mediapipe-*`, непрерывного потока, плохой
геометрии, неизвестной схемы и отсутствующих/изменённых весов. Desktop API остаётся
на `analysis: not_available`.

## Почему v1 не обучает «правильность»

IRDS содержит binary correctness labels, но сама статья указывает, что **98% incorrect
движений выполнены patient cohort**, а correct/incorrect — субъективная бинарная
аннотация (88% agreement после пересмотра). Такая метка серьёзно смешана с cohort,
длительностью попытки и доступными человеку движениями. Модель качества на этих данных
могла бы ошибочно наказывать людей за сходство с patient cohort. Мы её намеренно не
обучали.

## Контроль и воспроизводимость

`download.py` проверяет license и MD5 до обучения; `train.py` сохраняет configs,
split manifest, audit, weights hashes и predictions; `verify_run.py` повторно грузит
checkpoint на untouched test coordinates и проверяет split/duplicate leakage.

На зафиксированном окружении (Python 3.12.14, PyTorch 2.14.0, macOS ARM64) повторное
обучение с тем же seed дало bitwise-identical CNN weights, history и test predictions.
Это не обещание битовой идентичности на другой ОС или версиях библиотек.

## До выпуска модели в продукт

Нужны совместимая pose schema для webcam, отдельное согласие на data collection,
предварительно заданный protocol, разметка упражнений и ошибок несколькими экспертами,
participant-disjoint external test, проверка разных камер/ракурсов/освещения,
calibration/abstention evaluation, human factors и safety review. Только после этого
можно рассматривать ограниченный, не медицинский feedback.
