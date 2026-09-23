import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  Exercise,
  Feedback,
  feedbackOf,
  formatTime,
  Profile,
  Session,
} from "./api";
import { useMedia } from "./use-media";
import { useMovementGuide } from "./movement-guide";

export function SessionPlayer({
  initial,
  exercise,
  profile,
  onExit,
}: {
  initial: Session;
  exercise: Exercise;
  profile: Profile;
  onExit: () => void;
}) {
  const [data, setData] = useState<Feedback>(() => feedbackOf(initial));
  const current = useRef(data);
  useEffect(() => {
    current.current = data;
  }, [data]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [running, setRunning] = useState(false);
  const clock = useRef<{ start: number; elapsed: number } | null>(null);
  const [review, setReview] = useState(Boolean(initial.safety_event));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("Черновик сохранён");
  const [consent, setConsent] = useState(false);
  const [uploaded, setUploaded] = useState(initial.has_audio);
  const [uploadedBlob, setUploadedBlob] = useState<Blob | null>(null);
  const [manual, setManual] = useState(false);
  const { attachVideo, videoElement, ...media } = useMedia();
  const {
    canvas: movementCanvas,
    error: movementError,
    reps: movementReps,
    incomplete: movementIncomplete,
    fast: movementFast,
    quality: movementQuality,
    prompt: movementPrompt,
    start: startMovementGuide,
    stop: stopMovementGuide,
    snapshot: movementSnapshot,
  } = useMovementGuide(videoElement, exercise.id, initial.technical_reps ?? 0);
  const technicalStarted = useRef(initial.technical_reps !== null && initial.technical_reps !== undefined);
  const finishing = useRef(false);
  useEffect(() => {
    if (exercise.type !== "movement" || !technicalStarted.current) return;
    current.current = { ...current.current, technical_reps: movementReps };
    setData(current.current);
  }, [exercise.type, movementReps]);
  useEffect(() => {
    if (!media.cameraOn) stopMovementGuide();
  }, [media.cameraOn, stopMovementGuide]);

  const persist = useCallback(
    (value: Feedback) => {
      const task = queue.current
        .catch(() => {})
        .then(() => api(`/sessions/${initial.id}`, "PUT", value));
      queue.current = task;
      return task;
    },
    [initial.id],
  );
  useEffect(() => {
    const interval = setInterval(() => {
      if (finishing.current) return;
      void persist(current.current)
        .then(() => setSaved("Черновик сохранён на компьютере"))
        .catch(() =>
          setSaved("Не удалось сохранить черновик. Не закрывайте приложение."),
        );
    }, 5000);
    return () => clearInterval(interval);
  }, [persist]);
  useEffect(() => {
    if (!running) return;
    const interval = setInterval(() => {
      if (!clock.current) return;
      const elapsed = Math.min(
        7200,
        clock.current.elapsed +
          Math.floor((performance.now() - clock.current.start) / 1000),
      );
      setData((value) => ({ ...value, elapsed_seconds: elapsed }));
      if (elapsed === 7200) {
        clock.current = null;
        setRunning(false);
      }
    }, 250);
    return () => clearInterval(interval);
  }, [running]);
  useEffect(() => {
    function unload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener("beforeunload", unload);
      window.speechSynthesis?.cancel();
    };
  }, []);

  function patch(value: Partial<Feedback>) {
    current.current = { ...current.current, ...value };
    setData(current.current);
  }
  function pause() {
    if (clock.current) {
      const elapsed =
        clock.current.elapsed +
        Math.floor((performance.now() - clock.current.start) / 1000);
      current.current = {
        ...current.current,
        elapsed_seconds: Math.min(7200, elapsed),
      };
      setData(current.current);
    }
    clock.current = null;
    setRunning(false);
    media.stopRecording();
    if (exercise.type === "movement") {
      stopMovementGuide();
      if (technicalStarted.current) patch({ technical_reps: movementSnapshot().reps });
    }
    window.speechSynthesis?.cancel();
  }
  function speak() {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(exercise.steps[data.step]);
    speech.lang = "ru-RU";
    speech.rate = 0.85;
    window.speechSynthesis.speak(speech);
  }
  function start() {
    if (exercise.type === "movement" && media.cameraOn) {
      void startMovementGuide().then((started) => {
        if (started) {
          technicalStarted.current = true;
          patch({ technical_reps: movementSnapshot().reps });
        }
      });
    }
    clock.current = { start: performance.now(), elapsed: data.elapsed_seconds };
    setRunning(true);
    if (profile.voice) speak();
  }
  function safety(event: "pain" | "difficulty") {
    pause();
    patch({
      safety_event: event,
      ...(event === "difficulty" ? { difficulty: "hard" as const } : {}),
    });
    void persist(current.current).catch(() =>
      setError(
        "Не удалось сохранить отметку остановки. Нажмите «Сохранить и выйти» ещё раз.",
      ),
    );
    setReview(true);
  }
  async function saveAudio() {
    if (!media.blob || uploadedBlob === media.blob) return;
    if (!consent)
      throw new Error(
        "Подтвердите сохранение аудио на компьютере или удалите запись.",
      );
    let response: Response;
    try {
      response = await fetch(`/api/desktop/sessions/${initial.id}/audio`, {
        method: "PUT",
        headers: {
          "Content-Type": media.blob.type,
          "X-Audio-Consent": "local-recording",
        },
        body: media.blob,
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new Error(
        "Локальный сервис не отвечает. Запись остаётся в этом окне. Повторите сохранение.",
      );
    }
    if (!response.ok)
      throw new Error(
        "Не удалось сохранить запись. Попробуйте ещё раз, не закрывая занятие.",
      );
    setUploadedBlob(media.blob);
    setUploaded(true);
  }
  async function finish(complete: boolean) {
    if (finishing.current || media.recording) return;
    pause();
    finishing.current = true;
    setSaving(true);
    setError("");
    try {
      const technical = exercise.type === "movement" && technicalStarted.current ? movementSnapshot().reps : null;
      const finalValue = { ...current.current, technical_reps: technical };
      current.current = finalValue;
      setData(finalValue);
      await persist(finalValue);
      await saveAudio();
      if (complete)
        await api(`/sessions/${initial.id}/complete`, "POST", current.current);
      onExit();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Не удалось сохранить занятие.",
      );
    } finally {
      finishing.current = false;
      setSaving(false);
    }
  }

  return (
    <main className="practice" id="main" tabIndex={-1}>
      <header className="practice-header">
        <div>
          <span className="section-label">
            {exercise.type === "movement" ? "Движение" : "Речь"} /{" "}
            {initial.baseline ? "Первое занятие" : "Практика"}
          </span>
          <h1>{exercise.name}</h1>
        </div>
        <button
          type="button"
          className="quiet"
          disabled={saving || media.recording}
          onClick={() => void finish(false)}
        >
          Сохранить и выйти
        </button>
      </header>
      {initial.baseline && (
        <p className="notice">
          Это ваша личная точка отсчёта, не медицинский тест. Сохраняются время,
          ваши отметки и самочувствие.
        </p>
      )}
      <div className="practice-grid">
        <section className="media-column" aria-label="Камера и микрофон">
          <div
            className={`camera-stage ${media.cameraOn ? "camera-active" : ""}`}
          >
            <video
              ref={attachVideo}
              autoPlay
              muted
              playsInline
              aria-label="Зеркальное изображение с камеры"
            />
            {exercise.type === "movement" && media.cameraOn && <canvas ref={movementCanvas} className="movement-overlay" aria-hidden="true" />}
            {!media.cameraOn && (
              <div className="camera-empty">
                <span className="camera-symbol" aria-hidden="true">
                  ◉
                </span>
                <h2>
                  {exercise.type === "speech"
                    ? "Камера как зеркало"
                    : "Место для вашего движения"}
                </h2>
                <p>
                  {exercise.type === "speech"
                    ? "Смотрите на артикуляцию, если это помогает. Камера необязательна."
                    : "Поставьте камеру на устойчивую поверхность. Плечи и рука должны помещаться в кадре."}
                </p>
                <button
                  type="button"
                  disabled={media.busy || review}
                  onClick={() => void media.enable("camera")}
                >
                  {media.busy ? "Подключаем…" : "Включить камеру"}
                </button>
              </div>
            )}
          </div>
          <div className="media-caption">
            <span>{exercise.type === "movement" ? "Видео не записывается. Технический счёт работает только локально." : "Видео не записывается. Автоматического анализа нет."}</span>
            {media.cameraOn && (
              <button
                type="button"
                className="text-action"
                onClick={() => { stopMovementGuide(); media.disableCamera(); }}
              >
                Выключить камеру
              </button>
            )}
          </div>
          {exercise.type === "movement" && !media.cameraOn && (
            <label className="check">
              <input
                type="checkbox"
                checked={manual}
                onChange={(event) => setManual(event.target.checked)}
              />
              Заниматься без камеры, с ручным счётом
            </label>
          )}
          {exercise.type === "speech" && (
            <section className="microphone-panel">
              <div className="row-between">
                <h2>Микрофон</h2>
                <button
                  type="button"
                  className="secondary"
                  disabled={media.busy || media.recording || review}
                  onClick={() => void media.enable("mic")}
                >
                  {media.micOn ? "Переподключить" : "Проверить микрофон"}
                </button>
              </div>
              {media.micOn && (
                <button
                  type="button"
                  className="text-action"
                  disabled={media.busy}
                  onClick={media.disableMicrophone}
                >
                  Выключить микрофон
                </button>
              )}
              {media.micOn && (
                <>
                  <label htmlFor="volume">
                    Скажите короткую фразу. Уровень входящего звука
                  </label>
                  <meter id="volume" min="0" max="100" value={media.level} />
                  <p className="muted">
                    {media.level > 3
                      ? "Слышен входящий звук"
                      : "Микрофон подключён. Сейчас тихо."}
                  </p>
                </>
              )}
              <label className="check">
                <input
                  type="checkbox"
                  checked={consent}
                  disabled={media.recording || Boolean(media.blob)}
                  onChange={(event) => setConsent(event.target.checked)}
                />
                Разрешаю записать и сохранить аудио этого занятия только на этом
                компьютере.
              </label>
              <div className="actions">
                <button
                  type="button"
                  className={media.recording ? "danger" : "secondary"}
                  disabled={
                    !media.micOn ||
                    (!media.recording && (!consent || !running || review))
                  }
                  onClick={() => {
                    if (media.recording) media.stopRecording();
                    else media.startRecording();
                  }}
                >
                  {media.recording
                    ? "Остановить запись"
                    : media.blob
                      ? "Записать заново"
                      : "Записать речь"}
                </button>
                <span role="status">
                  {media.recording
                    ? "Идёт запись · максимум 3 минуты"
                    : "Запись начнётся по кнопке"}
                </span>
              </div>
              {(media.audioUrl || uploaded) && (
                <>
                  <label>Ваша запись</label>
                  <audio
                    controls
                    src={
                      media.audioUrl ||
                      `/api/desktop/sessions/${initial.id}/audio`
                    }
                  />
                  <p className="muted">
                    {media.blob && uploadedBlob !== media.blob
                      ? "Запись ещё не сохранена. Нажмите «Сохранить и выйти» или завершите занятие."
                      : "Запись сохранена на компьютере."}
                  </p>
                </>
              )}
              <p className="muted">
                Расшифровка и оценка речи пока не подключены. Можно
                практиковаться без записи.
              </p>
            </section>
          )}
          {media.error && (
            <div className="error" role="alert">
              {media.error}
            </div>
          )}
          {exercise.type === "movement" && movementError && <div className="error" role="alert">{movementError}</div>}
        </section>
        <section className="instruction-column">
          {!review ? (
            <>
              <div className="row-between">
                <span className="section-label">
                  Шаг {data.step + 1} из {exercise.steps.length}
                </span>
                <button type="button" className="text-action" onClick={speak}>
                  Прочитать вслух
                </button>
              </div>
              <h2 className="instruction">{exercise.steps[data.step]}</h2>
              <div className="actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={data.step === 0}
                  onClick={() => patch({ step: data.step - 1 })}
                >
                  Назад
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={data.step >= exercise.steps.length - 1}
                  onClick={() => patch({ step: data.step + 1 })}
                >
                  Дальше
                </button>
              </div>
              <div className="session-clock">
                <span>Время занятия</span>
                <strong aria-label="Длительность занятия">
                  {formatTime(data.elapsed_seconds)}
                </strong>
                <span>{running ? "Занятие идёт" : "На паузе"}</span>
              </div>
              {exercise.type === "movement" && (
                <div className="manual-counter">
                  <span>Ваш счёт повторов</span>
                  <div>
                    <button
                      type="button"
                      className="secondary"
                      aria-label="Убрать один повтор"
                      disabled={!data.manual_reps || !running}
                      onClick={() =>
                        patch({ manual_reps: data.manual_reps - 1 })
                      }
                    >
                      −
                    </button>
                    <output>{data.manual_reps}</output>
                    <button
                      type="button"
                      disabled={!running || data.manual_reps >= 1000}
                      onClick={() =>
                        patch({ manual_reps: data.manual_reps + 1 })
                      }
                    >
                      Повтор выполнен
                    </button>
                  </div>
                </div>
              )}
              {exercise.type === "movement" && media.cameraOn && (
                <section className="technical-counter" aria-live="polite">
                  <div className="row-between"><h3>Счёт с камеры</h3><span>технический ориентир</span></div>
                  <p className="technical-count">{movementReps} <span>повторов</span></p>
                  <p>{movementPrompt}</p>
                  <p className="muted">Видимость: {Math.round(movementQuality * 100)}% · неполные попытки: {movementIncomplete} · быстрые: {movementFast}</p>
                  <p className="muted">Камера оценивает только заметное изменение позы. Это не проверка правильности, амплитуды или безопасности упражнения.</p>
                </section>
              )}
              <div className="actions">
                <button
                  type="button"
                  disabled={
                    !running &&
                    (data.elapsed_seconds >= 7200 ||
                      (exercise.type === "movement" &&
                        !media.cameraOn &&
                        !manual))
                  }
                  onClick={() => { if (running) pause(); else start(); }}
                >
                  {running
                    ? "Пауза"
                    : data.elapsed_seconds
                      ? "Продолжить"
                      : "Начать занятие"}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={data.elapsed_seconds < 1}
                  onClick={() => {
                    pause();
                    setReview(true);
                  }}
                >
                  Завершить
                </button>
              </div>
              <div className="safety-actions">
                <button
                  type="button"
                  className="danger"
                  onClick={() => safety("pain")}
                >
                  Больно
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => safety("difficulty")}
                >
                  {exercise.type === "speech"
                    ? "Сложно говорить"
                    : "Слишком сложно"}
                </button>
              </div>
              <p className="muted">
                Остановитесь при боли или ухудшении самочувствия. Не старайтесь
                увеличить амплитуду через дискомфорт.
              </p>
            </>
          ) : (
            <>
              <h2>Как прошло занятие?</h2>
              {data.safety_event && (
                <p className="notice">
                  Занятие остановлено. Отдохните. При боли или ухудшении
                  обратитесь за медицинской помощью. Нагрузка автоматически не
                  увеличивается.
                </p>
              )}
              <FeedbackChoices
                label="Была боль?"
                value={data.pain}
                options={[
                  ["none", "Нет"],
                  ["mild", "Немного"],
                  ["strong", "Сильная"],
                ]}
                onChange={(pain) => patch({ pain })}
              />
              <FeedbackChoices
                label="Усталость"
                value={data.fatigue}
                options={[
                  ["none", "Нет"],
                  ["medium", "Средняя"],
                  ["strong", "Сильная"],
                ]}
                onChange={(fatigue) => patch({ fatigue })}
              />
              <FeedbackChoices
                label="Сложность"
                value={data.difficulty}
                options={[
                  ["easy", "Легко"],
                  ["normal", "Нормально"],
                  ["hard", "Сложно"],
                ]}
                onChange={(difficulty) => patch({ difficulty })}
              />
              <label htmlFor="session-notes">Заметка для себя</label>
              <textarea
                id="session-notes"
                maxLength={2000}
                value={data.notes}
                onChange={(event) => patch({ notes: event.target.value })}
              />
              <p>
                {formatTime(data.elapsed_seconds)}
                {exercise.type === "movement"
                  ? ` · ${data.manual_reps} повторов по вашей отметке${movementReps ? ` · ${movementReps} по камере` : ""}`
                  : " · речевая практика"}
              </p>
              <button
                type="button"
                disabled={
                  saving ||
                  media.recording ||
                  !data.pain ||
                  !data.fatigue ||
                  !data.difficulty ||
                  data.elapsed_seconds < 1
                }
                onClick={() => void finish(true)}
              >
                {saving ? "Сохраняем…" : "Сохранить занятие"}
              </button>
              {!data.safety_event && (
                <button
                  type="button"
                  className="text-action"
                  onClick={() => setReview(false)}
                >
                  Вернуться к упражнению
                </button>
              )}
            </>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <p className="save-status" role="status">
            {saved}
          </p>
        </section>
      </div>
    </main>
  );
}

function FeedbackChoices<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="choice-group">
        {options.map(([id, text]) => (
          <label key={id} className={value === id ? "selected" : ""}>
            <input
              type="radio"
              name={label}
              checked={value === id}
              onChange={() => onChange(id)}
            />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
