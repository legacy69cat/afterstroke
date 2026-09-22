import { useState } from "react";
import { api, downloadBlob, Exercise, PoseCaptureSummary } from "./api";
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
      });
      setSaved(item);
      resetPose();
      setNotes("");
      setMessage("Keypoints сохранены только на этом компьютере. Видео не сохранялось.");
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Не удалось сохранить keypoints.");
    } finally {
      setSaving(false);
    }
  }

  async function exportCapture() {
    if (!saved) return;
    try {
      const result = await api(`/research/pose-captures/${saved.id}`);
      downloadBlob(new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }), `rehabbridge-pose-${saved.id}.json`);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Не удалось выгрузить keypoints.");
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
          {saved && <div className="saved-capture"><p>Последняя запись: {saved.frame_count} кадров · {Math.round(saved.duration_ms / 1000)} с.</p><button type="button" className="secondary" onClick={() => void exportCapture()}>Выгрузить JSON</button></div>}
        </div>
      </div>
    </section>
  );
}
