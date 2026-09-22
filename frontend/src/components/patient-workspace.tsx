"use client";

import { useMemo, useState } from "react";
import type { Patient } from "@/lib/api";
import { latestMovement, latestSpeech, RehabSession, weeklyCompletion } from "@/lib/rehab-store";
import { Icon } from "./icons";
import type { ExerciseMode } from "./exercise-player";
import { MicrophoneCheckDialog } from "./microphone-check";
import {
  Button, CheckboxField, InlineNotice, PageHeader, SegmentedControl, TrendChart
} from "./ui";

type Props = {
  active: string;
  patient?: Patient;
  sessionsCompleted: number;
  sessions: RehabSession[];
  onNavigate: (id: string) => void;
  onStartExercise: (mode: ExerciseMode) => void;
};

type Goal = "movement" | "speech";

const goalOptions: Array<{ id: Goal | "soon-balance-gait" | "soon-posture" | "soon-cognitive" | "soon-hand" | "soon-daily"; label: string; soon?: boolean }> = [
  { id: "movement", label: "Рука и плечо" },
  { id: "speech", label: "Речь и произношение" },
  { id: "soon-balance-gait", label: "Ходьба и баланс", soon: true },
  { id: "soon-posture", label: "Осанка", soon: true },
  { id: "soon-cognitive", label: "Память и внимание", soon: true },
  { id: "soon-hand", label: "Мелкая моторика", soon: true },
  { id: "soon-daily", label: "Daily recovery", soon: true }
];

const movementLevels = ["Поднимаю свободно", "Поднимаю, но с трудом", "Движение ограничено", "Не уверен"];
const speechLevels = ["Чёткость речи", "Темп речи", "Запинки и паузы", "Отдельные звуки", "Хочу отслеживать прогресс"];
const limits = ["Нет", "Иногда есть дискомфорт", "Есть боль при движении", "Быстро устаю", "Нужна помощь другого человека", "Не уверен"];
const timeOptions = ["5 минут", "10 минут", "15 минут"];

const movementExercises = [
  { title: "Подъём руки перед собой", goal: "Первичная точка отсчёта комфортной амплитуды", duration: "5 минут", reps: "5 повторов", safety: "Остановитесь при боли", full: "Рука поднялась до комфортной высоты и вернулась вниз", incomplete: "Амплитуда заметно ниже вашей комфортной зоны", tooFast: "Полный цикл быстрее 1.2 секунды", mode: "movement-baseline" as ExerciseMode },
  { title: "Отведение руки в сторону", goal: "Контроль движения плеча", duration: "5 минут", reps: "5 повторов", safety: "Двигайтесь в комфортной зоне", full: "Рука отведена в сторону и возвращена вниз", incomplete: "Движение не завершено", tooFast: "Повтор быстрее 1.2 секунды", mode: "movement" as ExerciseMode },
  { title: "Сгибание локтя", goal: "Плавное движение руки", duration: "4 минуты", reps: "8 повторов", safety: "Не задерживайте дыхание", full: "Локоть согнут и разогнут в удобном темпе", incomplete: "Сгибание начато, но не завершено", tooFast: "Рывок быстрее 1 секунды", mode: "movement" as ExerciseMode },
  { title: "Круг плечом", goal: "Мягкая подвижность плеча", duration: "4 минуты", reps: "6 повторов", safety: "Сделайте паузу при усталости", full: "Небольшой круг плечом без боли", incomplete: "Круг прерван или слишком короткий", tooFast: "Круг выполнен рывком", mode: "movement" as ExerciseMode },
  { title: "Сжатие и расслабление кисти", goal: "Лёгкая активация кисти", duration: "3 минуты", reps: "10 повторов", safety: "Отслеживание кисти подключается при доступности камеры", full: "Кисть сжата и расслаблена", incomplete: "Сжатие или расслабление не завершено", tooFast: "Серия слишком быстрая для отслеживания", mode: "movement" as ExerciseMode }
];

const speechExercises = [
  { title: "Речевая оценка", goal: "Темп, паузы и чёткость", duration: "3 минуты", safety: "Это не диагноз", mode: "speech-assessment" as ExerciseMode },
  { title: "Речевое дыхание", goal: "Спокойный выдох перед фразой", duration: "4 минуты", safety: "Остановитесь при головокружении", mode: "speech" as ExerciseMode },
  { title: "Повторение слогов", goal: "Чёткость звуков", duration: "5 минут", safety: "Можно повторить позже", mode: "speech" as ExerciseMode },
  { title: "Чтение короткого текста", goal: "Темп и паузы", duration: "5 минут", safety: "Говорите в удобном темпе", mode: "speech" as ExerciseMode },
  { title: "Описание картинки", goal: "Связная речь", duration: "5 минут", safety: "Используйте короткие фразы", mode: "speech" as ExerciseMode },
  { title: "Плавность речи", goal: "Медленное произношение фраз", duration: "4 минуты", safety: "Сделайте паузу при усталости", mode: "speech" as ExerciseMode }
];

function readGoals(): Goal[] {
  if (typeof window === "undefined") return ["movement", "speech"];
  try {
    const saved = JSON.parse(localStorage.getItem("rehabbridge_goals") ?? "[]") as Goal[];
    return saved.length ? saved : ["movement", "speech"];
  } catch {
    return ["movement", "speech"];
  }
}

function SafetyStrip() {
  return (
    <details className="safety-strip">
      <summary><Icon name="warning" /> Когда нужно остановиться</summary>
      <p>Остановитесь при боли, резкой усталости, головокружении, внезапной слабости или ухудшении речи. При ухудшении состояния обратитесь к специалисту или в экстренную службу.</p>
    </details>
  );
}

function formatSessionDate(value: string) {
  return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" }).format(new Date(value));
}

function RecoveryWeek({ sessions }: { sessions: RehabSession[] }) {
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    const key = date.toISOString().slice(0, 10);
    const daySessions = sessions.filter((session) => session.completedAt.slice(0, 10) === key);
    return { date, key, daySessions };
  });
  const labels = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

  return (
    <section className="recovery-week" aria-labelledby="recovery-week-title">
      <div>
        <h2 id="recovery-week-title">Неделя восстановления</h2>
        <p>{weeklyCompletion(sessions)} занятий за последние 7 дней</p>
      </div>
      <ol>
        {days.map((day) => (
          <li key={day.key} className={day.daySessions.length ? "is-done" : ""}>
            <span>{labels[day.date.getDay() === 0 ? 6 : day.date.getDay() - 1]}</span>
            <strong>{day.date.getDate()}</strong>
            <i aria-label={day.daySessions.length ? `${day.daySessions.length} занятий` : "нет занятий"} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function LatestResult({ sessions, onNavigate }: { sessions: RehabSession[]; onNavigate: (id: string) => void }) {
  const movement = latestMovement(sessions);
  const speech = latestSpeech(sessions);
  const movementText = movement
    ? `${movement.fullReps ?? 0} полных повторов, ${movement.incompleteReps ?? 0} неполных, амплитуда около ${movement.estimatedRom ?? 0}°.`
    : "Двигательная точка отсчёта ещё не создана.";
  const speechText = speech
    ? `Темп: ${speech.speechPace ?? "удобный"}, паузы: ${speech.speechPauses ?? "короткие"}.`
    : "Речевая оценка ещё не сохранена.";

  return (
    <div className="latest-result-row">
      <div>
        <h2>Последний результат</h2>
        <p>Движение: {movementText} Речь: {speechText}</p>
      </div>
      <Button variant="secondary" icon="progress" onClick={() => onNavigate("progress")}>Открыть прогресс</Button>
    </div>
  );
}

function RecoveryRouteCard({ onStartExercise, onCheckMicrophone }: { onStartExercise: (mode: ExerciseMode) => void; onCheckMicrophone: () => void }) {
  const route = [
    { label: "Движение", title: "Подъём руки", detail: "5 минут · комфортная зона", action: () => onStartExercise("movement-baseline" as ExerciseMode) },
    { label: "Речь", title: "Короткая запись", detail: "3 минуты · удобный темп", action: onCheckMicrophone },
    { label: "Самочувствие", title: "Боль и усталость", detail: "отметить после занятия", action: undefined }
  ];

  return (
    <section className="recovery-route-card" aria-labelledby="recovery-route-title">
      <div className="recovery-route-card__copy">
        <p className="eyebrow">Панель дня</p>
        <h2 id="recovery-route-title">Короткая практика без перегрузки</h2>
        <p>Сначала движение, затем речь. После занятия отметьте самочувствие — это влияет на следующий план.</p>
      </div>
      <div className="recovery-route-visual" aria-hidden="true">
        <svg viewBox="0 0 360 92" preserveAspectRatio="none">
          <path className="route-line-muted" d="M18 56 C84 18 132 76 190 44 S292 18 342 58" />
          <path className="route-line" d="M18 56 C84 18 132 76 190 44 S292 18 342 58" />
          <circle cx="18" cy="56" r="6" />
          <circle cx="190" cy="44" r="6" />
          <circle cx="342" cy="58" r="6" />
        </svg>
      </div>
      <ol className="recovery-route-steps">
        {route.map((item, index) => (
          <li key={item.label}>
            <span>{index + 1}</span>
            <div>
              <small>{item.label}</small>
              <strong>{item.title}</strong>
              <p>{item.detail}</p>
            </div>
            {item.action && <button type="button" onClick={item.action}>{item.label === "Речь" ? "Проверить" : "Начать"}</button>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Onboarding({ onComplete }: { onComplete: () => void }) {
  const [step, setStep] = useState(0);
  const [goals, setGoals] = useState<Goal[]>(["movement"]);
  const [level, setLevel] = useState(movementLevels[1]);
  const [time, setTime] = useState(timeOptions[1]);

  const activeLevels = goals.includes("movement") && !goals.includes("speech")
    ? movementLevels
    : goals.includes("speech") && !goals.includes("movement")
      ? speechLevels
      : ["Хочу улучшить движение и речь", "Есть заметные трудности", "Нужна помощь другого человека", "Не уверен"];

  function toggleGoal(id: Goal) {
    setGoals((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  const pages = [
    {
      title: "С чем хотите поработать?",
      content: (
        <div className="choice-grid">
          {goalOptions.map((item) => (
            <button key={item.id} disabled={item.soon} className={`${goals.includes(item.id as Goal) ? "is-selected" : ""} ${item.soon ? "is-disabled" : ""}`} onClick={() => !item.soon && toggleGoal(item.id as Goal)}>
              {item.label}
              {item.soon && <small>скоро</small>}
            </button>
          ))}
        </div>
      )
    },
    {
      title: goals.includes("movement") && !goals.includes("speech") ? "Как сейчас двигается рука?" : goals.includes("speech") && !goals.includes("movement") ? "Что хотите улучшить?" : "Какой сейчас уровень сложности?",
      content: <div className="choice-list">{activeLevels.map((item) => <button key={item} className={level === item ? "is-selected" : ""} onClick={() => setLevel(item)}>{item}</button>)}</div>
    },
    {
      title: "Есть ли ограничения?",
      content: <div className="choice-grid">{limits.map((item) => <label key={item} className="check-choice"><input type="checkbox" />{item}</label>)}</div>
    },
    {
      title: "Сколько времени готовы заниматься?",
      content: <div className="choice-grid choice-grid--time">{timeOptions.map((item) => <button key={item} className={time === item ? "is-selected" : ""} onClick={() => setTime(item)}>{item}</button>)}</div>
    }
  ];
  const current = pages[step];

  function complete() {
    const safeGoals = goals.length ? goals : ["movement"];
    localStorage.setItem("rehabbridge_onboarding_done", "true");
    localStorage.setItem("rehabbridge_goals", JSON.stringify(safeGoals));
    localStorage.setItem("rehabbridge_level", level);
    localStorage.setItem("rehabbridge_time", time);
    localStorage.setItem("rehabbridge_voice_guidance", "true");
    onComplete();
  }

  return (
    <section className="onboarding-panel" aria-labelledby="onboarding-title">
      <div className="onboarding-panel__intro">
        <span>Шаг {step + 1} из 4</span>
        <h1 id="onboarding-title">{current.title}</h1>
        <p>RehabBridge помогает практиковать движение руки, плеча и речь дома. Ответы создают стартовый рекомендованный план, а не медицинское назначение.</p>
      </div>
      {current.content}
      <div className="onboarding-panel__actions">
        <Button variant="secondary" disabled={step === 0} onClick={() => setStep((value) => Math.max(0, value - 1))}>Назад</Button>
        <Button disabled={step === 0 && goals.length === 0} onClick={() => step === pages.length - 1 ? complete() : setStep((value) => value + 1)}>
          {step === pages.length - 1 ? "Создать план на сегодня" : "Дальше"}
        </Button>
      </div>
      <InlineNotice>{goals.includes("movement") ? "После onboarding начните с первого занятия для руки и плеча." : "После onboarding начните с первой речевой оценки."} Это не медицинский тест.</InlineNotice>
    </section>
  );
}

function Today({ onNavigate, onStartExercise, onCheckMicrophone, sessionsCompleted, sessions }: Omit<Props, "active"> & { onCheckMicrophone: () => void }) {
  const goals = readGoals();
  const movementFirst = goals.includes("movement");
  const todayDate = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" }).format(new Date());
  const baselineCreated = typeof window !== "undefined" && localStorage.getItem("rehabbridge_movement_baseline_completed") === "true";
  const main = movementFirst
    ? { title: "Подъём руки перед собой", meta: "Первое занятие · 5 минут · движение с камерой", mode: "movement-baseline" as ExerciseMode, icon: "movement" as const }
    : { title: "Речевая оценка", meta: "Первая запись · 3 минуты · речевая оценка", mode: "speech-assessment" as ExerciseMode, icon: "speech" as const };
  const plan = [
    movementFirst && { type: "Движение", title: "Подъём руки перед собой", meta: "5 минут · точка отсчёта движения", secondary: "Настройка камеры", secondaryAction: () => onStartExercise("movement-baseline" as ExerciseMode), mode: "movement-baseline" as ExerciseMode },
    goals.includes("speech") && { type: "Речь", title: "Речевая оценка", meta: "3 минуты · запись речи", secondary: "Проверить микрофон", secondaryAction: onCheckMicrophone, mode: "speech-assessment" as ExerciseMode },
    goals.includes("speech") && { type: "Речь", title: "Речевое дыхание", meta: "4 минуты", secondary: "Можно повторить позже", mode: "speech" as ExerciseMode }
  ].filter(Boolean) as Array<{ type: string; title: string; meta: string; secondary: string; secondaryAction?: () => void; mode: ExerciseMode }>;

  return (
    <>
      <PageHeader
        eyebrow={todayDate}
        title="Сегодня"
        description="Движение и речь в комфортном темпе."
        actions={<span className={`baseline-status ${baselineCreated ? "is-ready" : ""}`}>Точка отсчёта — {baselineCreated ? "создана" : "не создана"}</span>}
      />
      <SafetyStrip />
      <RecoveryRouteCard onStartExercise={onStartExercise} onCheckMicrophone={onCheckMicrophone} />

      <section className="daily-care" aria-labelledby="daily-care-title">
        <div className="daily-care__lead">
          <div>
            <p className="eyebrow">Главное занятие сегодня</p>
            <h2 id="daily-care-title">{main.title}</h2>
            <p>{main.meta}</p>
          </div>
          <Button icon="play" onClick={() => onStartExercise(main.mode)}>Начать</Button>
        </div>

        <ol className="daily-plan-list" aria-label="План на сегодня">
          {plan.map((item, index) => (
            <li key={item.title} className={index === 0 ? "is-current" : ""}>
              <span className="plan-step" aria-hidden="true">{index + 1}</span>
              <div>
                <small>{item.type}</small>
                <strong>{item.title}</strong>
                <p>{item.meta}</p>
              </div>
              {item.secondaryAction ? (
                <button type="button" className="plan-secondary-action" onClick={item.secondaryAction}>{item.secondary}</button>
              ) : (
                <span className="plan-secondary">{item.secondary}</span>
              )}
              <button type="button" onClick={() => onStartExercise(item.mode)}>Начать</button>
            </li>
          ))}
        </ol>
      </section>

      <section className="patient-today patient-today--compact">
        <RecoveryWeek sessions={sessions} />
        <LatestResult sessions={sessions} onNavigate={onNavigate} />

        <section className="wellbeing-check" aria-labelledby="wellbeing-title">
          <h2 id="wellbeing-title">Самочувствие сегодня</h2>
          <div>
            {["Нормально", "Усталость", "Боль", "Сложно"].map((item) => <button key={item}>{item}</button>)}
          </div>
        </section>

        <div className="weekly-summary weekly-summary--inline" aria-label="Прогресс недели">
          <p><strong>{Math.min(sessionsCompleted, 5)} из 5</strong> занятий</p>
          <p><strong>{latestMovement(sessions)?.fullReps ?? 0}</strong> полных повторов</p>
          <p>Речь: <strong>{latestSpeech(sessions)?.speechPauses ?? "ожидает записи"}</strong></p>
        </div>
      </section>
    </>
  );
}

function Exercises({ onStartExercise }: Pick<Props, "onStartExercise">) {
  const [category, setCategory] = useState("Движение");
  const items = category === "Движение" ? movementExercises : speechExercises;
  return (
    <>
      <PageHeader title="Упражнения" description="Движение руки с камерой и речевая оценка для самостоятельных занятий дома." />
      <SegmentedControl label="Категория" active={category} onChange={setCategory} items={[{ id: "Движение", label: "Движение" }, { id: "Речь", label: "Речь" }]} />
      <div className="exercise-library exercise-library--mvp">
        {items.map((exercise) => (
          <article key={exercise.title} className="exercise-row-card">
            <div><span>{category}</span><h2>{exercise.title}</h2><p>{exercise.goal}</p></div>
            <dl>
              <div><dt>Длительность</dt><dd>{exercise.duration}</dd></div>
              {"reps" in exercise && typeof exercise.reps === "string" && <div><dt>Повторы</dt><dd>{exercise.reps}</dd></div>}
              <div><dt>Безопасность</dt><dd>{exercise.safety}</dd></div>
              {"full" in exercise && typeof exercise.full === "string" && <div><dt>Полный повтор</dt><dd>{exercise.full}</dd></div>}
              {"incomplete" in exercise && typeof exercise.incomplete === "string" && <div><dt>Неполный</dt><dd>{exercise.incomplete}</dd></div>}
              {"tooFast" in exercise && typeof exercise.tooFast === "string" && <div><dt>Слишком быстро</dt><dd>{exercise.tooFast}</dd></div>}
            </dl>
            <Button icon="play" onClick={() => onStartExercise(exercise.mode)}>Начать</Button>
          </article>
        ))}
      </div>
      <InlineNotice>Видео не сохраняется по умолчанию. Для движения сохраняются точки движения и агрегированные метрики; видео — только с отдельным согласием.</InlineNotice>
    </>
  );
}

function SpeechPage({ onStartExercise, onCheckMicrophone }: Pick<Props, "onStartExercise"> & { onCheckMicrophone: () => void }) {
  return (
    <>
      <PageHeader title="Речь" description="Речевая оценка и упражнения. Результаты описывают речевые признаки, а не диагноз." />
      <section className="module-intro">
        <span className="module-intro__icon"><Icon name="speech" /></span>
        <div>
          <h2>Речевая оценка</h2>
          <p>Запишите короткую речь. Отчёт покажет расшифровку, темп, паузы, чёткость, звуки для тренировки и сравнение с прошлой записью.</p>
        </div>
        <div className="module-intro__actions">
          <Button className="patient-primary-action" icon="mic" onClick={() => onStartExercise("speech-assessment")}>Начать запись</Button>
          <Button variant="secondary" icon="mic" onClick={onCheckMicrophone}>Проверить микрофон</Button>
        </div>
      </section>
      <section className="speech-result-preview">
        <h2>Как будет выглядеть результат</h2>
        <div><span>Расшифровка</span><p>«Сегодня я уделяю время своему восстановлению»</p></div>
        <div><span>Темп речи</span><p>Удобный темп, без оценки заболевания.</p></div>
        <div><span>Паузы</span><p>Есть несколько длинных пауз — можно потренировать плавность речи.</p></div>
        <div><span>Рекомендованные упражнения</span><p>Речевое дыхание, повторение слогов, медленное произношение фраз.</p></div>
      </section>
      <InlineNotice>Речевая оценка не является диагнозом. При резком ухудшении речи обратитесь за медицинской помощью.</InlineNotice>
    </>
  );
}

function Progress({ sessions }: { sessions: RehabSession[] }) {
  const [period, setPeriod] = useState("week");
  const movement = latestMovement(sessions);
  const speech = latestSpeech(sessions);
  const painAverage = sessions.length ? Math.round(sessions.reduce((sum, item) => sum + item.painLevel, 0) / sessions.length) : 0;
  const fatigueAverage = sessions.length ? Math.round(sessions.reduce((sum, item) => sum + item.fatigueLevel, 0) / sessions.length) : 0;
  return (
    <>
      <PageHeader title="Прогресс" description="Движение и речь сравниваются только с вашей личной точкой отсчёта." />
      <RecoveryWeek sessions={sessions} />
      <section className="patient-progress-summary">
        <div><span>Неделя занятий</span><strong>{weeklyCompletion(sessions)}/5</strong><small>личная регулярность</small></div>
        <div><span>Боль / усталость</span><strong>{painAverage}/10 · {fatigueAverage}/10</strong><small>{sessions.some((item) => item.safetyEvent) ? "были отметки безопасности" : "без усиления боли"}</small></div>
        <div><span>Точка отсчёта</span><strong>личная</strong><small>без сравнения с другими</small></div>
      </section>
      <section className="panel patient-chart-panel">
        <div className="section-heading"><div><h2>Движение</h2><p>Полные повторы, неполные повторы, темп, качество отслеживания и комфортная амплитуда.</p></div><SegmentedControl label="Период" active={period} onChange={setPeriod} items={[{ id: "week", label: "Неделя" }, { id: "month", label: "Месяц" }]} /></div>
        <TrendChart />
        <div className="plain-language-summary"><Icon name="progress" /><div><strong>Что это значит</strong><p>{movement ? `Последнее занятие: ${movement.fullReps ?? 0} полных повторов, ${movement.incompleteReps ?? 0} неполных, амплитуда около ${movement.estimatedRom ?? 0}°.` : "После первого занятия здесь появится сравнение с вашей точкой отсчёта."} Данные ориентировочные и зависят от качества камеры или микрофона.</p></div></div>
      </section>
      <section className="progress-history-grid">
        <article><h2>Речь</h2><p>{speech ? `Последняя запись: ${speech.speechPace}, ${speech.speechPauses}. Чёткость отслеживается как ориентировочный речевой признак.` : "После речевой записи здесь появится динамика темпа, пауз и чёткости."}</p></article>
        <article><h2>Боль и усталость</h2><p>После отметки боли нагрузка не повышается автоматически. При сильной усталости план предлагает паузу или короткую версию.</p></article>
      </section>
    </>
  );
}

function History({ sessions }: { sessions: RehabSession[] }) {
  return (
    <>
      <PageHeader title="История" description="Занятия движения, речевые записи и сравнение с личной точкой отсчёта." />
      <section className="record-section">
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Дата</th><th>Тип</th><th>Сессия</th><th>Ориентировочный результат</th><th>Самочувствие</th></tr></thead><tbody>
          {sessions.map((session) => (
            <tr key={session.id}>
              <td>{formatSessionDate(session.completedAt)}</td>
              <td>{session.type === "movement" ? "Движение" : session.type === "speech" ? "Речь" : "Задание"}</td>
              <td>{session.title}</td>
              <td>{session.type === "movement" ? `${session.fullReps ?? 0} повторов · амплитуда ${session.estimatedRom ?? 0}° · ${session.incompleteReps ?? 0} неполных` : `Темп: ${session.speechPace ?? "—"} · ${session.speechPauses ?? "—"}`}</td>
              <td>Боль {session.painLevel}/10, усталость {session.fatigueLevel}/10</td>
            </tr>
          ))}
        </tbody></table></div>
      </section>
    </>
  );
}

function Profile({ patient }: { patient?: Patient }) {
  return (
    <>
      <PageHeader title="Профиль" description="Цели восстановления, голосовые подсказки, доступ близкого и согласия." />
      <div className="profile-grid">
        <section className="panel">
          <div className="profile-identity"><span className="patient-avatar">{patient?.full_name.slice(0, 1) ?? "П"}</span><div><h2>{patient?.full_name ?? "Мой профиль"}</h2><p>Домашняя реабилитация</p></div></div>
          <dl className="clinical-list"><div><dt>Цель</dt><dd>Рука и плечо, речь и произношение</dd></div><div><dt>Время занятий</dt><dd>10 минут в день</dd></div><div><dt>Голосовые подсказки</dt><dd>Включены</dd></div></dl>
          <Button variant="secondary">Изменить данные</Button>
        </section>
        <section className="panel consent-panel">
          <h2>Доступ близкого</h2>
          <CheckboxField label="Поделиться выполнением занятий" />
          <CheckboxField label="Поделиться самочувствием" />
          <CheckboxField label="Отправлять тревожные сигналы" />
          <p>Близкий видит прогресс и напоминания, но не меняет ваш план.</p>
          <Button variant="secondary">Сохранить</Button>
        </section>
        <section className="panel consent-panel">
          <h2>Данные и согласия</h2>
          <CheckboxField label="Хранить аудиозаписи для речевой оценки" defaultChecked />
          <CheckboxField label="Использовать записи для ориентировочного анализа речевых признаков" defaultChecked />
          <CheckboxField label="Сохранять видео занятий" />
          <p>Видео не сохраняется по умолчанию. Для движения сохраняются точки движения и агрегированные метрики.</p>
        </section>
      </div>
    </>
  );
}

function ValidationMode() {
  return (
    <>
      <PageHeader title="Режим проверки" description="Техническая проверка движения и речи без клинических выводов." />
      <section className="validation-grid">
        <article>
          <h2>Проверка движения</h2>
          <dl><div><dt>participant_id</dt><dd>demo-user</dd></div><div><dt>exercise_type</dt><dd>arm_raise_front</dd></div><div><dt>predicted_reps</dt><dd>5</dd></div><div><dt>manual_reps</dt><dd>5</dd></div><div><dt>rep_count_error</dt><dd>0</dd></div><div><dt>average_rom</dt><dd>64°</dd></div><div><dt>tracking_quality</dt><dd>0.92</dd></div></dl>
          <p>Заметки камеры: человек в кадре, плечо видно, видео не сохранено.</p>
          <Button variant="secondary">Экспорт CSV/JSON</Button>
        </article>
        <article>
          <h2>Проверка речи</h2>
          <dl><div><dt>audio_quality</dt><dd>16 kHz mono</dd></div><div><dt>transcription</dt><dd>mock/Whisper adapter</dd></div><div><dt>feature output</dt><dd>speech_feature_scores</dd></div><div><dt>model_version</dt><dd>provider status</dd></div></dl>
          <p>Ручная расшифровка опциональна. Метки технические и не показываются как диагноз.</p>
          <Button variant="secondary">Экспорт CSV/JSON</Button>
        </article>
      </section>
    </>
  );
}

export function PatientWorkspace(props: Props) {
  const [onboardingDone, setOnboardingDone] = useState(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("rehabbridge_onboarding_done") === "true";
  });
  const [micCheckOpen, setMicCheckOpen] = useState(false);

  const current = useMemo(() => props.active === "plan" ? "today" : props.active, [props.active]);

  if (!onboardingDone) return <Onboarding onComplete={() => setOnboardingDone(true)} />;
  const page = (() => {
    if (current === "today") return <Today {...props} onCheckMicrophone={() => setMicCheckOpen(true)} />;
    if (current === "exercises" || current === "movement") return <Exercises onStartExercise={props.onStartExercise} />;
    if (current === "speech") return <SpeechPage onStartExercise={props.onStartExercise} onCheckMicrophone={() => setMicCheckOpen(true)} />;
    if (current === "progress") return <Progress sessions={props.sessions} />;
    if (current === "history") return <History sessions={props.sessions} />;
    if (current === "validation") return <ValidationMode />;
    return <Profile patient={props.patient} />;
  })();

  return (
    <>
      {page}
      <MicrophoneCheckDialog open={micCheckOpen} onClose={() => setMicCheckOpen(false)} onContinue={() => props.onStartExercise("speech-assessment")} />
    </>
  );
}
