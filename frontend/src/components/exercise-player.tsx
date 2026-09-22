"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./icons";
import { MicrophoneCheckDialog } from "./microphone-check";
import { Button, IconButton, ProgressBar } from "./ui";

export type ExerciseMode = "movement-baseline" | "movement" | "speech-assessment" | "speech" | "hand" | "cognitive";
export type ExerciseCompletion = {
  mode: ExerciseMode;
  elapsed: number;
  repCount: number;
  incompleteReps: number;
  tooFastReps: number;
  estimatedRom: number;
  safetyEvent?: "pain" | "too_hard";
};

const copy = {
  "movement-baseline": {
    eyebrow: "Движение",
    title: "Подъём руки перед собой",
    instruction: "Первое занятие создаёт вашу личную точку отсчёта. Это не медицинский тест. Медленно поднимите руку до комфортной высоты и опустите.",
    icon: "movement" as const
  },
  movement: {
    eyebrow: "Движение",
    title: "Отведение руки в сторону",
    instruction: "Двигайтесь медленно в комфортной зоне. Камера оценивает повторы и ориентировочную амплитуду.",
    icon: "movement" as const
  },
  "speech-assessment": {
    eyebrow: "Речевая оценка",
    title: "Короткая запись речи",
    instruction: "Прочитайте фразу или опишите картинку в привычном темпе. Результат покажет речевые признаки, а не диагноз.",
    icon: "speech" as const
  },
  speech: {
    eyebrow: "Речевая тренировка",
    title: "Спокойное чтение",
    instruction: "Прочитайте фразу в привычном темпе: «Сегодня я уделяю время своему восстановлению».",
    icon: "speech" as const
  },
  hand: {
    eyebrow: "Тренировка руки",
    title: "Последовательное нажатие",
    instruction: "Касайтесь появляющихся целей по порядку. Работайте в удобном темпе.",
    icon: "hand" as const
  },
  cognitive: {
    eyebrow: "Память и внимание",
    title: "Повторите последовательность",
    instruction: "Запомните порядок карточек, затем выберите их в той же последовательности.",
    icon: "cognitive" as const
  }
};

type AudioCueProvider = {
  speak: (text: string) => void;
};

function createAudioCueProvider(): AudioCueProvider {
  return {
    speak(text: string) {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "ru-RU";
      utterance.rate = 0.92;
      utterance.volume = 0.75;
      window.speechSynthesis.speak(utterance);
    }
  };
}

function InlineSafetyMessage({ message }: { message: string }) {
  return (
    <div className="session-safety-message" role="status">
      <Icon name="warning" />
      <p>{message}</p>
    </div>
  );
}

export function ExercisePlayer({
  mode,
  onClose,
  onComplete
}: {
  mode: ExerciseMode;
  onClose: () => void;
  onComplete: (completion: ExerciseCompletion) => void;
}) {
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const isMovement = mode.startsWith("movement");
  const isSpeech = mode.startsWith("speech");
  const [cameraReady, setCameraReady] = useState(!isMovement);
  const [recording, setRecording] = useState(!isSpeech && !isMovement);
  const [step, setStep] = useState(0);
  const [feedback, setFeedback] = useState(false);
  const [voiceGuidance, setVoiceGuidance] = useState(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("rehabbridge_voice_guidance") !== "false";
  });
  const [speechResult, setSpeechResult] = useState(false);
  const [safetyMessage, setSafetyMessage] = useState("");
  const [safetyEvent, setSafetyEvent] = useState<"pain" | "too_hard" | undefined>();
  const [micCheckOpen, setMicCheckOpen] = useState(false);
  const cueProvider = useMemo(() => createAudioCueProvider(), []);
  const lastCueAt = useRef(0);
  const content = copy[mode];

  useEffect(() => {
    if (paused || !recording) return;
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [paused, recording]);

  const time = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;
  const repCount = Math.min(5, Math.floor(elapsed / 4));
  const incompleteReps = elapsed > 12 ? 1 : 0;
  const tooFastReps = elapsed > 20 ? 1 : 0;
  const estimatedRom = 58 + Math.min(12, elapsed);
  const currentCue = elapsed > 24 ? "Сделайте паузу, если устали." : elapsed > 18 ? "Двигайтесь чуть медленнее." : repCount > 0 ? "Повтор засчитан." : "Двигайтесь в комфортной зоне.";

  useEffect(() => {
    if (!voiceGuidance || paused || !recording) return;
    if (elapsed === 1 || (elapsed > 0 && elapsed % 12 === 0 && elapsed !== lastCueAt.current)) {
      lastCueAt.current = elapsed;
      cueProvider.speak(elapsed === 1 ? "Двигайтесь в комфортной зоне." : currentCue);
    }
  }, [cueProvider, currentCue, elapsed, paused, recording, voiceGuidance]);

  useEffect(() => {
    localStorage.setItem("rehabbridge_voice_guidance", String(voiceGuidance));
  }, [voiceGuidance]);

  function complete() {
    setFeedback(true);
  }

  function startMovementSession() {
    setCameraReady(true);
    setRecording(true);
    if (voiceGuidance) cueProvider.speak("Начинайте медленно. Остановитесь при боли.");
  }

  function handlePain() {
    setSafetyEvent("pain");
    setSafetyMessage("Занятие остановлено. Не выполняйте движение через боль. В следующий раз RehabBridge предложит более лёгкую нагрузку. Если боль сильная или повторяется, обратитесь к специалисту.");
    setPaused(true);
    setRecording(false);
    setFeedback(true);
    if (voiceGuidance) cueProvider.speak("Сделайте паузу. Остановитесь при боли.");
  }

  function handleTooHard() {
    setSafetyEvent("too_hard");
    setSafetyMessage("Сделайте паузу. Можно выбрать короткое занятие или повторить позже. Нагрузка не будет повышаться автоматически.");
    setPaused(true);
    setRecording(false);
    setFeedback(true);
    if (voiceGuidance) cueProvider.speak("Сделайте паузу.");
  }

  return (
    <div className="exercise-overlay" role="dialog" aria-modal="true" aria-labelledby="exercise-title">
      <header className="exercise-header">
        <div className="exercise-brand">
          <div><span>{content.eyebrow}</span><strong id="exercise-title">{content.title}</strong></div>
        </div>
        <div className="exercise-header__actions">
          <span className="exercise-save-state"><Icon name="check" /> Черновик сохраняется</span>
          <IconButton label="Закрыть занятие" icon="stop" onClick={onClose} />
        </div>
      </header>

      <main className={`exercise-stage exercise-stage--${mode}`}>
        <section className="exercise-instruction">
          <span>Инструкция</span>
          <p>{content.instruction}</p>
          <Button variant="quiet" icon="speech">Повторить инструкцию</Button>
        </section>

        {isMovement && (
          <div className="camera-stage">
            {!cameraReady ? (
              <div className="camera-setup-panel">
                <div className="camera-placeholder">
                  <Icon name="camera" />
                  <strong>Настройте камеру</strong>
                  <p>Поставьте камеру так, чтобы были видны плечи и рука. Встаньте на расстоянии 1.5–2 метра, убедитесь, что достаточно света, и двигайтесь медленно.</p>
                  <small>Видео не сохраняется по умолчанию. Сохраняются точки движения, углы, повторы, ориентировочная амплитуда, темп, неполные повторы и отметки безопасности.</small>
                </div>
                <dl className="camera-readiness" aria-label="Проверка камеры">
                  <div><dt>Человек в кадре</dt><dd className="is-ready">виден</dd></div>
                  <div><dt>Рука видна</dt><dd className="is-ready">видна</dd></div>
                  <div><dt>Качество трекинга</dt><dd className="is-ready">92%</dd></div>
                  <div><dt>Статус</dt><dd className="is-ready">можно начинать</dd></div>
                </dl>
                <Button icon="play" onClick={startMovementSession}>Начать занятие</Button>
              </div>
            ) : (
              <>
                <div className="camera-placeholder">
                  <Icon name="camera" />
                  <strong>Камера готова</strong>
                  <p>Двигайтесь медленно. Не нужно поднимать руку выше комфортного уровня.</p>
                  <small>Контроль движения: базовый режим по точкам движения · качество камеры 92%</small>
                </div>
                <div className="exercise-counters" aria-label="Счётчик занятия">
                  <span><strong>{repCount}/5</strong> повторы</span>
                  <span><strong>{time}</strong> время</span>
                  <span><strong>{estimatedRom}°</strong> ориентировочная амплитуда</span>
                </div>
                <div className="movement-quality">
                  <div><span>Полные повторы</span><strong>{repCount}</strong></div>
                  <div><span>Неполные повторы</span><strong>{incompleteReps}</strong></div>
                  <div><span>Слишком быстрые</span><strong>{tooFastReps}</strong></div>
                  <div><span>Подсказка</span><strong>{currentCue}</strong></div>
                </div>
              </>
            )}
          </div>
        )}

        {isSpeech && (
          <div className="speech-recorder">
            <div className={`record-orbit ${recording ? "is-recording" : ""}`}>
              <Icon name="mic" />
            </div>
            <strong>{time}</strong>
            <p>{recording ? "Идёт запись. Говорите в удобном темпе." : "Когда будете готовы, начните запись."}</p>
            <div className="waveform" aria-label="Уровень микрофона">
              {Array.from({ length: 24 }, (_, index) => <i key={index} style={{ height: `${18 + ((index * 17) % 48)}%` }} />)}
            </div>
            <Button icon={recording ? "stop" : "mic"} onClick={() => {
              setRecording((value) => !value);
              if (recording) setSpeechResult(true);
            }}>
              {recording ? "Остановить запись" : "Начать запись"}
            </Button>
            <Button variant="secondary" icon="mic" onClick={() => setMicCheckOpen(true)}>Проверить микрофон</Button>
            {speechResult && (
              <section className="speech-session-result" aria-label="Ориентировочный речевой результат">
                <h2>Ориентировочный результат</h2>
                <dl>
                  <div><dt>Расшифровка</dt><dd>Сегодня я уделяю время своему восстановлению.</dd></div>
                  <div><dt>Темп речи</dt><dd>Удобный, без спешки.</dd></div>
                  <div><dt>Паузы</dt><dd>Есть короткие паузы.</dd></div>
                  <div><dt>Чёткость</dt><dd>Стоит потренировать отдельные звуки.</dd></div>
                </dl>
                <p>Рекомендуемые упражнения: речевое дыхание, повторение слогов, плавность речи.</p>
              </section>
            )}
          </div>
        )}

        {mode === "hand" && (
          <div className="target-task" aria-label="Задание на последовательное нажатие">
            {[0, 1, 2, 3].map((item) => (
              <button key={item} className={step === item ? "is-active" : step > item ? "is-complete" : ""} onClick={() => step === item && setStep((value) => Math.min(4, value + 1))}>
                {step > item ? <Icon name="check" /> : item + 1}
              </button>
            ))}
          </div>
        )}

        {mode === "cognitive" && (
          <div className="memory-task">
            {[["1", "Лист"], ["2", "Ключ"], ["3", "Чашка"], ["4", "Книга"]].map(([number, label], index) => (
              <button key={number} onClick={() => setStep((value) => Math.min(4, value + 1))} aria-pressed={step > index}>
                <span>{number}</span><strong>{label}</strong>
              </button>
            ))}
          </div>
        )}

        {(mode === "hand" || mode === "cognitive") && (
          <div className="task-progress"><ProgressBar value={step * 25} label="Выполнено" /><span>Точность: {step === 0 ? "—" : `${92 - step}%`}</span></div>
        )}

        {feedback && (
          <section className="session-feedback" aria-labelledby="session-feedback-title">
            <h2 id="session-feedback-title">Как прошло?</h2>
            {safetyMessage && <InlineSafetyMessage message={safetyMessage} />}
            <div><span>Сложность</span><button>Легко</button><button>Нормально</button><button>Сложно</button></div>
            <div><span>Была боль?</span><button>Нет</button><button>Немного</button><button>Сильно</button></div>
            <div><span>Усталость</span><button>Нет</button><button>Средняя</button><button>Сильная</button></div>
            <p>Ответы помогут мягко адаптировать следующий план. Это не медицинское решение.</p>
            <Button icon="check" onClick={() => onComplete({ mode, elapsed, repCount, incompleteReps, tooFastReps, estimatedRom, safetyEvent })}>Сохранить результат</Button>
          </section>
        )}
      </main>

      <footer className="exercise-controls">
        <Button icon="check" onClick={complete}>Готово</Button>
        <Button variant="secondary" icon={paused ? "play" : "pause"} onClick={() => setPaused((value) => !value)}>
          {paused ? "Продолжить" : "Пауза"}
        </Button>
        <div className="exercise-safety-actions">
          {mode.startsWith("speech") ? (
            <>
              <Button variant="quiet" icon="warning" onClick={handleTooHard}>Устал</Button>
              <Button variant="quiet" icon="speech" onClick={handleTooHard}>Сложно говорить</Button>
            </>
          ) : (
            <>
              <Button variant="quiet" icon="pain" onClick={handlePain}>Больно</Button>
              <Button variant="quiet" icon="warning" onClick={handleTooHard}>Слишком сложно</Button>
            </>
          )}
        </div>
        <Button variant="quiet" icon={voiceGuidance ? "bell" : "pause"} onClick={() => setVoiceGuidance((value) => !value)}>
          {voiceGuidance ? "Подсказки вкл." : "Подсказки выкл."}
        </Button>
        <Button variant="secondary" icon="stop" onClick={onClose}>Завершить</Button>
      </footer>
      <MicrophoneCheckDialog open={micCheckOpen} onClose={() => setMicCheckOpen(false)} />
    </div>
  );
}
