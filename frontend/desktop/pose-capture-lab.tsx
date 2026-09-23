import { useEffect, useState } from "react";
import {
  api,
  downloadBlob,
  Exercise,
  PoseCaptureAnnotation,
  PoseCaptureSummary,
  PoseValidationReport,
} from "./api";
import { useMedia } from "./use-media";
import { usePoseCapture } from "./pose-capture";

export function PoseCaptureLab({
  exercises,
  onClose,
}: {
  exercises: Exercise[];
  onClose: () => void;
}) {
  const movement = exercises.filter((exercise) => exercise.type === "movement");
  const [exerciseId, setExerciseId] = useState(movement[0]?.id ?? "");
  const [consent, setConsent] = useState(false);
  const [notes, setNotes] = useState("");
  const [capturing, setCapturing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<PoseCaptureSummary | null>(null);
  const [captures, setCaptures] = useState<PoseCaptureSummary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [annotation, setAnnotation] = useState<PoseCaptureAnnotation>({
    manual_rep_count: null,
    participant_code: null,
    cycle_label: "not_recorded",
    body_position: "not_recorded",
    camera_view: "not_recorded",
    movement_side: "not_recorded",
    dataset_status: "unreviewed",
    review_notes: "",
  });
  const [annotationSaving, setAnnotationSaving] = useState(false);
  const [validation, setValidation] = useState<PoseValidationReport | null>(null);
  const [validating, setValidating] = useState(false);
  const [message, setMessage] = useState("");
  const { attachVideo, videoElement, ...media } = useMedia();
  const {
    canvas: poseCanvas,
    state: poseState,
    error: poseError,
    frameCount,
    tracking,
    durationMs,
    start: startPose,
    stop: stopPose,
    reset: resetPose,
  } = usePoseCapture(videoElement);

  useEffect(() => {
    let current = true;
    void api<PoseCaptureSummary[]>("/research/pose-captures")
      .then((list) => { if (current) setCaptures(list); })
      .catch((caught) => {
        if (current) setMessage(caught instanceof Error ? caught.message : "Не удалось открыть локальные записи.");
      });
    return () => { current = false; };
  }, []);

  function selectCapture(capture: PoseCaptureSummary) {
    setSelectedId(capture.id);
    setAnnotation(capture.annotation);
    setMessage("");
  }

  async function startCapture() {
    setMessage("");
    const started = await startPose();
    setCapturing(started);
  }

  function stopCapture() {
    const frames = stopPose();
    setCapturing(false);
    if (frames.length < 10) setMessage("Недостаточно устойчиво распознанных кадров. Попробуйте ещё раз, чтобы в кадре были плечи, локти и кисти.");
  }

  async function saveCapture() {
    const frames = stopPose();
    setCapturing(false);
    if (frames.length < 10) {
      setMessage("Для сохранения нужно не менее 10 кадров за 1,5 секунды. Видео не сохранено.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const item = await api<PoseCaptureSummary>("/research/pose-captures", "POST", {
        exercise_id: exerciseId,
        consent_to_local_keypoints: true,
        protocol_version: "pose-capture-v1",
        frames,
        notes,
        annotation,
      });
      setSaved(item);
      setSelectedId(item.id);
      setCaptures((value) => [item, ...value]);
      resetPose();
      setNotes("");
      setMessage("Keypoints сохранены только на этом компьютере. Видео не сохранялось.");
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Не удалось сохранить keypoints.");
    } finally {
      setSaving(false);
    }
  }

  async function exportCapture(capture: PoseCaptureSummary) {
    if (!window.confirm("Выгрузить технические coordinates? В файле нет видео или звука, но keypoints могут описывать особенности движения.")) return;
    try {
      const result = await api(`/research/pose-captures/${capture.id}`);
      downloadBlob(new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }), `rehabbridge-pose-${capture.id}.json`);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Не удалось выгрузить keypoints.");
    }
  }

  async function saveAnnotation() {
    if (!selectedId) return;
    setAnnotationSaving(true);
    setMessage("");
    try {
      const updated = await api<PoseCaptureSummary>(`/research/pose-captures/${selectedId}/annotation`, "PUT", annotation);
      setCaptures((value) => value.map((capture) => capture.id === updated.id ? updated : capture));
      setSaved((value) => value?.id === updated.id ? updated : value);
      setMessage("Ручная техническая разметка сохранена локально.");
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Не удалось сохранить разметку.");
    } finally {
      setAnnotationSaving(false);
    }
  }

  async function deleteCapture(capture: PoseCaptureSummary) {
    if (!window.confirm("Удалить эту локальную запись keypoints? Это действие нельзя отменить.")) return;
    try {
      await api<void>(`/research/pose-captures/${capture.id}`, "DELETE");
      setCaptures((value) => value.filter((item) => item.id !== capture.id));
      if (selectedId === capture.id) setSelectedId("");
      if (saved?.id === capture.id) setSaved(null);
      setMessage("Локальная запись удалена.");
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Не удалось удалить запись.");
    }
  }

  async function runValidation() {
    setValidating(true);
    setMessage("");
    try {
      const report = await api<PoseValidationReport>("/research/pose-captures/validation");
      setValidation(report);
      if (!report.captures) {
        setMessage("Для проверки отметьте пример как пригодный для исследования и укажите ручной счёт повторов.");
      }
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Не удалось выполнить локальную техническую проверку.");
    } finally {
      setValidating(false);
    }
  }

  return (
    <section className="pose-lab" aria-labelledby="pose-capture-title">
      <div className="row-between">
        <div>
          <p className="section-label">Технический режим</p>
          <h2 id="pose-capture-title">Сбор keypoints для улучшения движения</h2>
        </div>
        <button type="button" className="quiet" onClick={onClose}>
          Назад к профилю
        </button>
      </div>
      <p>
        Этот режим сохраняет только координаты 33 точек позы и вашу выбранную метку упражнения. Видео, изображения и аудио не записываются. Данные остаются на компьютере, пока вы сами их не выгрузите или удалите.
      </p>
      <p className="notice">
        Это сбор технических данных, а не оценка упражнения. Приложение не подсказывает, правильно ли вы двигаетесь, и не меняет план занятий.
      </p>
      <div className="pose-lab-grid">
        <div>
          <div className={`pose-preview ${media.cameraOn ? "pose-preview-active" : ""}`}>
            <video ref={attachVideo} autoPlay muted playsInline aria-label="Камера для локального извлечения keypoints" />
            <canvas ref={poseCanvas} aria-hidden="true" />
            {!media.cameraOn && <p>Включите камеру. Расположите плечи, локти и кисти в кадре.</p>}
          </div>
          <div className="media-caption">
            <span>{capturing ? "Keypoints извлекаются локально. Видео не сохраняется." : "Камера выключается отдельной кнопкой."}</span>
            {media.cameraOn ? (
              <button type="button" className="text-action" onClick={() => { stopPose(); setCapturing(false); media.disableCamera(); }}>
                Выключить камеру
              </button>
            ) : (
              <button type="button" className="secondary" disabled={media.busy} onClick={() => void media.enable("camera")}>
                {media.busy ? "Подключаем…" : "Включить камеру"}
              </button>
            )}
          </div>
          {media.error && <p className="error" role="alert">{media.error}</p>}
          {poseError && <p className="error" role="alert">{poseError}</p>}
        </div>
        <div className="pose-controls">
          <label htmlFor="capture-exercise">Какое упражнение вы записываете?</label>
          <select id="capture-exercise" value={exerciseId} disabled={capturing || saving} onChange={(event) => setExerciseId(event.target.value)}>
            {movement.map((exercise) => <option value={exercise.id} key={exercise.id}>{exercise.name}</option>)}
          </select>
          <fieldset className="capture-context" disabled={capturing || saving}>
            <legend>Контекст записи <span className="muted">для будущей технической проверки</span></legend>
            <label htmlFor="participant-code">Код участника <span className="muted">только число, не имя</span></label>
            <input id="participant-code" type="number" min="1" max="1000000" value={annotation.participant_code ?? ""} onChange={(event) => setAnnotation((value) => ({ ...value, participant_code: event.target.value === "" ? null : Number(event.target.value) }))} />
            <label htmlFor="cycle-label">Ручная метка попытки <span className="muted">не является оценкой здоровья</span></label>
            <select id="cycle-label" value={annotation.cycle_label} onChange={(event) => setAnnotation((value) => ({ ...value, cycle_label: event.target.value as PoseCaptureAnnotation["cycle_label"] }))}>
              <option value="not_recorded">Не указана</option><option value="complete_cycle">Завершённый цикл</option><option value="partial_attempt">Неполная попытка</option>
            </select>
            <label htmlFor="manual-reps">Повторы, посчитанные вручную <span className="muted">необязательно</span></label>
            <input id="manual-reps" type="number" min="0" max="1000" value={annotation.manual_rep_count ?? ""} onChange={(event) => setAnnotation((value) => ({ ...value, manual_rep_count: event.target.value === "" ? null : Number(event.target.value) }))} />
            <div className="capture-context-grid">
              <label>Положение
                <select value={annotation.body_position} onChange={(event) => setAnnotation((value) => ({ ...value, body_position: event.target.value as PoseCaptureAnnotation["body_position"] }))}>
                  <option value="not_recorded">Не указано</option><option value="seated">Сидя</option><option value="standing">Стоя</option>
                </select>
              </label>
              <label>Ракурс камеры
                <select value={annotation.camera_view} onChange={(event) => setAnnotation((value) => ({ ...value, camera_view: event.target.value as PoseCaptureAnnotation["camera_view"] }))}>
                  <option value="not_recorded">Не указан</option><option value="front">Спереди</option><option value="left">Слева</option><option value="right">Справа</option>
                </select>
              </label>
              <label>Рабочая сторона
                <select value={annotation.movement_side} onChange={(event) => setAnnotation((value) => ({ ...value, movement_side: event.target.value as PoseCaptureAnnotation["movement_side"] }))}>
                  <option value="not_recorded">Не указана</option><option value="left">Левая</option><option value="right">Правая</option><option value="both">Обе</option>
                </select>
              </label>
            </div>
          </fieldset>
          <label className="check">
            <input type="checkbox" checked={consent} disabled={capturing || saving} onChange={(event) => setConsent(event.target.checked)} />
            Я понимаю, что будут сохранены только keypoints выбранной попытки на этом компьютере. Видео и звук не сохраняются.
          </label>
          <p className="muted">Сначала включите камеру. Затем нажмите «Начать сбор», выполните одну попытку в комфортном диапазоне и остановите сбор. Лимит — 60 секунд или 300 кадров.</p>
          <dl className="capture-metrics">
            <div><dt>Сохранено кадров</dt><dd>{frameCount}</dd></div>
            <div><dt>Видимость верхней части тела</dt><dd>{Math.round(tracking * 100)}%</dd></div>
            <div><dt>Длительность</dt><dd>{(durationMs / 1000).toFixed(1)} с</dd></div>
          </dl>
          <div className="actions">
            {!capturing ? (
              <button type="button" disabled={!media.cameraOn || !consent || media.busy || poseState === "loading" || saving} onClick={() => void startCapture()}>
                {poseState === "loading" ? "Открываем датчик…" : "Начать сбор"}
              </button>
            ) : (
              <button type="button" className="secondary" onClick={stopCapture}>Остановить сбор</button>
            )}
            <button type="button" className="secondary" disabled={capturing || saving || !frameCount} onClick={resetPose}>
              Очистить попытку
            </button>
          </div>
          <label htmlFor="capture-note">Заметка <span className="muted">необязательно</span></label>
          <textarea id="capture-note" maxLength={500} disabled={capturing || saving} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Например: сидя, камера справа" />
          <button type="button" disabled={capturing || saving || !consent || frameCount < 10} onClick={() => void saveCapture()}>
            {saving ? "Сохраняем keypoints…" : "Сохранить keypoints локально"}
          </button>
          {message && <p className="notice" role="status">{message}</p>}
          {saved && <div className="saved-capture"><p>Последняя запись: {saved.frame_count} кадров · {Math.round(saved.duration_ms / 1000)} с.</p><button type="button" className="secondary" onClick={() => void exportCapture(saved)}>Выгрузить JSON</button></div>}
        </div>
      </div>
      <section className="capture-library" aria-labelledby="capture-library-title">
        <div className="section-heading">
          <div><h3 id="capture-library-title">Локальные технические записи</h3><span>{captures.length} шт.</span></div>
          <button type="button" className="secondary validation-trigger" disabled={validating} onClick={() => void runValidation()}>
            {validating ? "Проверяем…" : "Проверить технический счёт"}
          </button>
        </div>
        {validation && <section className="validation-report" aria-live="polite" aria-labelledby="validation-title">
          <div>
            <h4 id="validation-title">Локальная проверка счёта</h4>
            <p>{validation.captures ? `Проверено записей: ${validation.captures}.` : "Подходящих размеченных записей пока нет."}</p>
          </div>
          {!!validation.captures && <div className="validation-summary" role="list" aria-label="Сводка технической проверки">
            {Object.entries(validation.by_exercise).map(([exercise, result]) => {
              const name = movement.find((item) => item.id === exercise)?.name ?? exercise;
              return <div key={exercise} role="listitem"><strong>{name}</strong><span>{result.captures} записей · средняя ошибка {result.mean_absolute_error} · совпадение {Math.round(result.exact_match_rate * 100)}%</span></div>;
            })}
          </div>}
          <p className="muted">{validation.warning}</p>
        </section>}
        {!captures.length ? <p className="muted">Сохранённых keypoints пока нет.</p> : <div className="capture-library-grid">
          <div className="capture-list" role="list">
            {captures.map((capture) => <div role="listitem" key={capture.id}><button type="button" className={capture.id === selectedId ? "capture-row selected" : "capture-row"} onClick={() => selectCapture(capture)}>
              <span>{capture.exercise_name}</span><small>{capture.frame_count} кадров · {capture.annotation.dataset_status === "usable" ? "готово" : capture.annotation.dataset_status === "exclude" ? "исключено" : "не проверено"}</small>
            </button></div>)}
          </div>
          {selectedId && <div className="annotation-panel">
            <h4>Ручная разметка</h4>
            <p className="muted">Эти поля заполняются человеком и не являются выводом приложения.</p>
            <label htmlFor="annotation-reps">Повторы вручную</label>
            <input id="annotation-reps" type="number" min="0" max="1000" value={annotation.manual_rep_count ?? ""} onChange={(event) => setAnnotation((value) => ({ ...value, manual_rep_count: event.target.value === "" ? null : Number(event.target.value) }))} />
            <label htmlFor="annotation-participant-code">Код участника <span className="muted">только число, не имя</span></label>
            <input id="annotation-participant-code" type="number" min="1" max="1000000" value={annotation.participant_code ?? ""} onChange={(event) => setAnnotation((value) => ({ ...value, participant_code: event.target.value === "" ? null : Number(event.target.value) }))} />
            <label htmlFor="annotation-cycle-label">Ручная метка попытки</label>
            <select id="annotation-cycle-label" value={annotation.cycle_label} onChange={(event) => setAnnotation((value) => ({ ...value, cycle_label: event.target.value as PoseCaptureAnnotation["cycle_label"] }))}>
              <option value="not_recorded">Не указана</option><option value="complete_cycle">Завершённый цикл</option><option value="partial_attempt">Неполная попытка</option>
            </select>
            <label htmlFor="sample-status">Статус примера</label>
            <select id="sample-status" value={annotation.dataset_status} onChange={(event) => setAnnotation((value) => ({ ...value, dataset_status: event.target.value as PoseCaptureAnnotation["dataset_status"] }))}>
              <option value="unreviewed">Не проверено</option><option value="usable">Можно использовать в исследовании</option><option value="exclude">Не использовать</option>
            </select>
            <label htmlFor="review-notes">Заметка проверяющего <span className="muted">необязательно</span></label>
            <textarea id="review-notes" maxLength={500} value={annotation.review_notes} onChange={(event) => setAnnotation((value) => ({ ...value, review_notes: event.target.value }))} />
            <div className="actions"><button type="button" disabled={annotationSaving} onClick={() => void saveAnnotation()}>{annotationSaving ? "Сохраняем…" : "Сохранить разметку"}</button><button type="button" className="secondary" onClick={() => { const capture = captures.find((item) => item.id === selectedId); if (capture) void exportCapture(capture); }}>Выгрузить JSON</button><button type="button" className="danger" onClick={() => { const capture = captures.find((item) => item.id === selectedId); if (capture) void deleteCapture(capture); }}>Удалить</button></div>
          </div>}
        </div>}
      </section>
    </section>
  );
}
