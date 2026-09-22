import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  api,
  downloadBlob,
  Exercise,
  formatTime,
  Profile,
  Session,
} from "./api";
import { SessionPlayer } from "./session-player";
import { PoseCaptureLab } from "./pose-capture-lab";
import "@fontsource/noto-sans/400.css";
import "@fontsource/noto-sans/500.css";
import "@fontsource/noto-sans/600.css";
import "./style.css";

type Page = "today" | "exercises" | "history" | "progress" | "profile" | "research";
const navigation: [Page, string][] = [
  ["today", "Сегодня"],
  ["exercises", "Упражнения"],
  ["progress", "Прогресс"],
  ["history", "История"],
  ["profile", "Профиль"],
];
const date = (value: string) =>
  new Date(value).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
  });
const mood = {
  none: "нет",
  mild: "немного",
  strong: "сильная",
  medium: "средняя",
};

function App() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [page, setPage] = useState<Page>("today");
  const [active, setActive] = useState<Session | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState("all");
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(() => Date.now());

  async function load() {
    try {
      const [p, e, s] = await Promise.all([
        api<Profile>("/profile"),
        api<Exercise[]>("/exercises"),
        api<Session[]>("/sessions"),
      ]);
      setProfile(p);
      setExercises(e);
      setSessions(s);
      setLoaded(true);
      setError("");
      setNow(Date.now());
    } catch (caught) {
      setError((caught as Error).message);
    }
  }
  useEffect(() => {
    void Promise.resolve().then(load);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle(
      "large-text",
      profile?.large_text ?? false,
    );
  }, [profile?.large_text]);
  useEffect(() => {
    document.getElementById("main")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [page, active, loaded, profile?.onboarding_completed]);
  async function action(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const completed = sessions.filter(
    (session) => session.status === "completed",
  );
  const draft = sessions.find((session) => session.status === "draft");
  const week = completed.filter(
    (session) => now - new Date(session.completed_at!).getTime() < 7 * 86400000,
  );
  const days = new Set(
    week.map((session) =>
      new Date(session.completed_at!).toLocaleDateString("en-CA"),
    ),
  ).size;
  const planned = exercises
    .filter((exercise) => profile?.goals.includes(exercise.type))
    .filter(
      (exercise, index, items) =>
        items.findIndex((item) => item.type === exercise.type) === index,
    );

  async function start(exercise: Exercise) {
    if (draft) {
      setActive(draft);
      return;
    }
    await action(async () => {
      const session = await api<Session>("/sessions", "POST", {
        exercise_id: exercise.id,
        baseline: !completed.some((item) => item.exercise_id === exercise.id),
      });
      setActive(session);
    });
  }

  if (active && profile) {
    const exercise = exercises.find((item) => item.id === active.exercise_id)!;
    return (
      <SessionPlayer
        key={active.id}
        initial={active}
        exercise={exercise}
        profile={profile}
        onExit={() => {
          setActive(null);
          setMessage("Занятие сохранено на компьютере.");
          void load();
        }}
      />
    );
  }
  return (
    <>
      <a className="skip" href="#main">
        Перейти к содержимому
      </a>
      <header className="app-header">
        <div className="brand">
          <span>RehabBridge</span>
          <small>Домашняя практика</small>
        </div>
        <span className="local-label">На этом компьютере · без облака</span>
      </header>
      {loaded && profile?.onboarding_completed && (
        <nav className="top-nav" aria-label="Основная навигация">
          {navigation.map(([id, label]) => (
            <button
              type="button"
              key={id}
              aria-current={page === id ? "page" : undefined}
              onClick={() => {
                setPage(id);
                setMessage("");
                setError("");
              }}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
      <main id="main" className="content" tabIndex={-1}>
        {error && (
          <div className="error" role="alert">
            {error}
            <button
              type="button"
              className="secondary"
              onClick={() => void load()}
            >
              Повторить загрузку
            </button>
          </div>
        )}
        {message && (
          <div role="status" className="notice row-between">
            {message}
            <button
              className="text-action"
              type="button"
              onClick={() => setMessage("")}
            >
              Закрыть
            </button>
          </div>
        )}
        {!loaded ? (
          <p aria-busy={!error}>
            {error
              ? "Приложение пока не подключено к локальному хранилищу."
              : "Открываем ваши занятия…"}
          </p>
        ) : profile && !profile.onboarding_completed ? (
          <ProfileForm
            initial={profile}
            onboarding
            busy={busy}
            onSave={(value) =>
              action(async () => {
                setProfile(await api<Profile>("/profile", "PUT", value));
              })
            }
          />
        ) : (
          <>
            {page === "today" && (
              <>
                <div className="page-heading">
                  <div>
                    <p className="section-label">
                      {date(new Date().toISOString())}
                    </p>
                    <h1>
                      {profile?.name ? `${profile.name}, сегодня` : "Сегодня"}
                    </h1>
                    <p>Движение и речь в комфортном темпе.</p>
                  </div>
                  <span className="edition">
                    Настольная версия
                    <br />
                    Без автоматической оценки
                  </span>
                </div>
                {draft && (
                  <section className="resume">
                    <div>
                      <h2>Продолжить незавершённое</h2>
                      <p>
                        {draft.name} · {formatTime(draft.elapsed_seconds)}
                      </p>
                    </div>
                    <button type="button" onClick={() => setActive(draft)}>
                      Открыть черновик
                    </button>
                  </section>
                )}
                <div className="home-grid">
                  <section aria-labelledby="plan-title">
                    <div className="section-heading">
                      <h2 id="plan-title">Ваша практика</h2>
                      <span>Выберите удобное занятие</span>
                    </div>
                    {planned.map((exercise, index) => (
                      <article
                        className={`plan-row ${index === 0 ? "lead-row" : ""}`}
                        key={exercise.id}
                      >
                        <span className="ordinal">0{index + 1}</span>
                        <div>
                          <p className="section-label">{exercise.area}</p>
                          <h3>{exercise.name}</h3>
                          <p>
                            {Math.min(
                              profile?.duration ?? 5,
                              exercise.duration / 60,
                            )}{" "}
                            минут — ориентир, не обязательная цель
                          </p>
                          <p className="muted">
                            {exercise.type === "movement"
                              ? "Камера-зеркало · ваш и технический счёт повторов"
                              : "Микрофон · прослушивание своей записи"}
                          </p>
                          <button
                            type="button"
                            disabled={busy || Boolean(draft)}
                            onClick={() => void start(exercise)}
                          >
                            Начать занятие <span aria-hidden="true">→</span>
                          </button>
                        </div>
                      </article>
                    ))}
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => setPage("exercises")}
                    >
                      Выбрать другое упражнение →
                    </button>
                  </section>
                  <section className="personal-summary">
                    <h2>За последние 7 дней</h2>
                    <p className="large-number">
                      {week.length}
                      <span>завершённых занятий</span>
                    </p>
                    <p>Практика в {days} из 7 дней.</p>
                    <p>
                      Движение:{" "}
                      {week.filter((s) => s.type === "movement").length}
                      <br />
                      Речь: {week.filter((s) => s.type === "speech").length}
                    </p>
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => setPage("progress")}
                    >
                      Посмотреть прогресс →
                    </button>
                    <hr />
                    <h3>Последняя запись</h3>
                    {completed[0] ? (
                      <>
                        <p>{completed[0].name}</p>
                        <p className="muted">
                          {date(completed[0].completed_at!)} ·{" "}
                          {formatTime(completed[0].elapsed_seconds)}
                        </p>
                      </>
                    ) : (
                      <p>
                        Здесь появится ваше первое завершённое занятие.
                        Примерных результатов нет.
                      </p>
                    )}
                  </section>
                </div>
                <Safety />
              </>
            )}
            {page === "exercises" && (
              <>
                <PageHeading
                  title="Упражнения"
                  subtitle="Инструкции, камера и запись речи. Вы выбираете темп и время остановки."
                />
                <div
                  className="filter-bar"
                  role="group"
                  aria-label="Направление"
                >
                  {[
                    ["all", "Все"],
                    ["movement", "Движение"],
                    ["speech", "Речь"],
                  ].map(([id, label]) => (
                    <button
                      className="secondary"
                      type="button"
                      aria-pressed={filter === id}
                      key={id}
                      onClick={() => setFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {draft && (
                  <p className="notice">
                    Сначала продолжите или удалите незавершённое занятие в
                    истории.{" "}
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => setActive(draft)}
                    >
                      Открыть
                    </button>
                  </p>
                )}
                <div className="exercise-list">
                  {exercises
                    .filter((e) => filter === "all" || e.type === filter)
                    .map((exercise) => (
                      <article key={exercise.id}>
                        <div>
                          <span className="section-label">{exercise.area}</span>
                          <h2>{exercise.name}</h2>
                          <p>{exercise.steps[0]}</p>
                          <p className="muted">
                            До {exercise.duration / 60} минут · остановитесь
                            раньше, если нужно
                          </p>
                        </div>
                        <button
                          type="button"
                          className="secondary"
                          disabled={busy || Boolean(draft)}
                          onClick={() => void start(exercise)}
                        >
                          Открыть
                        </button>
                      </article>
                    ))}
                </div>
                <Safety />
              </>
            )}
            {page === "progress" && (
              <>
                <PageHeading
                  title="Ваш прогресс"
                  subtitle="Только ваши занятия и ваши отметки. Эти данные не оценивают восстановление функций."
                />
                <section className="progress-intro">
                  <strong>{week.length} занятий за 7 дней</strong>
                  <span>
                    {week.reduce((sum, s) => sum + s.elapsed_seconds, 0) >= 60
                      ? Math.floor(
                          week.reduce((sum, s) => sum + s.elapsed_seconds, 0) /
                            60,
                        ) + " минут практики"
                      : "Меньше минуты практики"}
                  </span>
                </section>
                <h2>Сравнение с первым занятием</h2>
                <p className="muted">
                  Сравниваем одинаковые упражнения. Ваш счёт и технический счёт
                  камеры — ориентиры; больше повторов не обязательно означает улучшение.
                </p>
                {exercises
                  .filter((e) => completed.some((s) => s.exercise_id === e.id))
                  .map((exercise) => {
                    const records = completed.filter(
                      (s) => s.exercise_id === exercise.id,
                    );
                    const first = records.at(-1)!;
                    const last = records[0];
                    return (
                      <section className="baseline-section" key={exercise.id}>
                        <h3>{exercise.name}</h3>
                        <div className="table-scroll">
                          <table>
                            <caption>Первая и последняя запись</caption>
                            <thead>
                              <tr>
                                <th>Запись</th>
                                <th>Время</th>
                                {exercise.type === "movement" && (
                                  <th>Ручной счёт</th>
                                )}
                                {exercise.type === "movement" && (
                                  <th>Камера</th>
                                )}
                                <th>Боль</th>
                                <th>Усталость</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(first.id === last.id
                                ? [first]
                                : [first, last]
                              ).map((s, i) => (
                                <tr key={s.id}>
                                  <th>
                                    {i === 0 ? "Первая" : "Последняя"} ·{" "}
                                    {date(s.started_at)}
                                  </th>
                                  <td>{formatTime(s.elapsed_seconds)}</td>
                                  {exercise.type === "movement" && (
                                    <td>{s.manual_reps}</td>
                                  )}
                                  {exercise.type === "movement" && (
                                    <td>{s.technical_reps ?? "—"}</td>
                                  )}
                                  <td>{s.pain ? mood[s.pain] : "—"}</td>
                                  <td>{s.fatigue ? mood[s.fatigue] : "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {records.length < 2 && (
                          <p className="muted">
                            Для сравнения нужно ещё одно занятие.
                          </p>
                        )}
                      </section>
                    );
                  })}
                {!completed.length && (
                  <Empty text="Завершите первое занятие. Здесь появится ваша личная точка отсчёта." />
                )}
                <p className="notice">
                  Амплитуда, точность движений, расшифровка и речевые признаки
                  пока не измеряются. Обученная модель не подключена.
                </p>
              </>
            )}
            {page === "history" && (
              <>
                <PageHeading
                  title="История занятий"
                  subtitle="Записи сохраняются на этом компьютере. Их можно прослушать, выгрузить или удалить."
                />
                {!sessions.length && (
                  <Empty text="Пока нет занятий. Начните с движения или речи." />
                )}
                {sessions.map((session) => (
                  <article className="history-entry" key={session.id}>
                    <div className="row-between">
                      <div>
                        <span className="section-label">
                          {date(session.started_at)} ·{" "}
                          {session.status === "draft"
                            ? "Не завершено"
                            : "Сохранено"}
                        </span>
                        <h2>{session.name}</h2>
                      </div>
                      <span>{formatTime(session.elapsed_seconds)}</span>
                    </div>
                    <p>
                      {session.type === "movement"
                        ? `${session.manual_reps} повторов · ваш счёт${session.technical_reps != null ? ` · ${session.technical_reps} по камере` : ""}`
                        : "Речевая практика"}
                      {session.pain && ` · боль: ${mood[session.pain]}`}
                      {session.fatigue &&
                        ` · усталость: ${mood[session.fatigue]}`}
                    </p>
                    {session.safety_event && (
                      <p className="notice">
                        Была отмечена остановка из-за{" "}
                        {session.safety_event === "pain" ? "боли" : "сложности"}
                        .
                      </p>
                    )}
                    {session.notes && (
                      <p className="note-text">{session.notes}</p>
                    )}
                    {session.has_audio && (
                      <audio
                        aria-label={`Запись: ${session.name}`}
                        controls
                        preload="none"
                        src={`/api/desktop/sessions/${session.id}/audio`}
                      />
                    )}
                    <div className="actions">
                      {session.status === "draft" && (
                        <button
                          type="button"
                          onClick={() => setActive(session)}
                        >
                          Продолжить
                        </button>
                      )}
                      {session.has_audio && (
                        <button
                          className="secondary"
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void action(async () => {
                              const response = await fetch(
                                `/api/desktop/sessions/${session.id}/audio`,
                              );
                              if (!response.ok)
                                throw new Error("Не удалось выгрузить запись.");
                              const blob = await response.blob();
                              downloadBlob(
                                blob,
                                `rehabbridge-${session.id}.${blob.type.includes("ogg") ? "ogg" : blob.type.includes("wav") ? "wav" : "webm"}`,
                              );
                            })
                          }
                        >
                          Выгрузить аудио
                        </button>
                      )}
                      <button
                        className="text-action danger-text"
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Удалить это занятие и его аудио? Отменить удаление нельзя.",
                            )
                          )
                            void action(async () => {
                              await api(`/sessions/${session.id}`, "DELETE");
                              await load();
                            });
                        }}
                      >
                        Удалить занятие
                      </button>
                    </div>
                  </article>
                ))}
              </>
            )}
            {page === "profile" && profile && (
              <>
                <PageHeading
                  title="Профиль и настройки"
                  subtitle="Один личный профиль на этом компьютере. Регистрация в облаке не требуется."
                />
                <ProfileForm
                  initial={profile}
                  busy={busy}
                  onSave={(value) =>
                    action(async () => {
                      setProfile(await api<Profile>("/profile", "PUT", value));
                      setMessage("Настройки сохранены.");
                    })
                  }
                />
                <section className="data-section">
                  <h2>Ваши данные</h2>
                  <p>
                    Журнал и аудио хранятся локально. Защитите вход в учётную
                    запись компьютера. База данных не зашифрована приложением.
                  </p>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      void action(async () => {
                        const data = await api("/export");
                        downloadBlob(
                          new Blob([JSON.stringify(data, null, 2)], {
                            type: "application/json",
                          }),
                          "rehabbridge-journal.json",
                        );
                      })
                    }
                  >
                    Выгрузить журнал JSON
                  </button>
                  <p className="muted">
                    Аудиозаписи выгружаются отдельно из истории. Ничего не
                    отправляется для обучения моделей.
                  </p>
                </section>
                <section className="data-section research-entry">
                  <h2>Помочь улучшить распознавание движения</h2>
                  <p>
                    Можно добровольно собрать локальные keypoints одной попытки
                    движения. Видео и звук не сохраняются; автоматического
                    feedback нет.
                  </p>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setPage("research")}
                  >
                    Открыть технический режим
                  </button>
                </section>
              </>
            )}
            {page === "research" && (
              <PoseCaptureLab
                exercises={exercises}
                onClose={() => setPage("profile")}
              />
            )}
          </>
        )}
      </main>
      <footer className="app-footer">
        <span>RehabBridge · локальная практика</span>
        <span>Не заменяет медицинскую помощь. Остановитесь при боли.</span>
      </footer>
    </>
  );
}

function ProfileForm({
  initial,
  onboarding = false,
  busy,
  onSave,
}: {
  initial: Profile;
  onboarding?: boolean;
  busy: boolean;
  onSave: (p: Profile) => Promise<void>;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      className="profile-form"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave({ ...value, onboarding_completed: true });
      }}
    >
      {onboarding && (
        <>
          <p className="section-label">Первый запуск</p>
          <h1>С чего начнём?</h1>
          <p>
            Настроим домашнюю практику. Камера и микрофон включаются только по
            вашему действию.
          </p>
        </>
      )}
      <label htmlFor="name">
        Как к вам обращаться? <span className="muted">Необязательно</span>
      </label>
      <input
        id="name"
        maxLength={80}
        value={value.name}
        onChange={(event) => setValue({ ...value, name: event.target.value })}
        autoComplete="given-name"
      />
      <fieldset>
        <legend>Что хотите практиковать?</legend>
        {[
          ["movement", "Рука и плечо"],
          ["speech", "Речь и произношение"],
        ].map(([id, label]) => (
          <label key={id} className="check">
            <input
              type="checkbox"
              checked={value.goals.includes(id as "movement" | "speech")}
              onChange={(event) =>
                setValue({
                  ...value,
                  goals: event.target.checked
                    ? [...value.goals, id as "movement" | "speech"]
                    : value.goals.filter((goal) => goal !== id),
                })
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
      <label htmlFor="duration">Удобная продолжительность</label>
      <select
        id="duration"
        value={value.duration}
        onChange={(event) =>
          setValue({
            ...value,
            duration: Number(event.target.value) as 5 | 10 | 15,
          })
        }
      >
        <option value={5}>5 минут</option>
        <option value={10}>10 минут</option>
        <option value={15}>15 минут</option>
      </select>
      <p className="muted">
        Это ориентир для вас. Приложение не повышает нагрузку автоматически.
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={value.voice}
          onChange={(event) =>
            setValue({ ...value, voice: event.target.checked })
          }
        />
        Читать инструкцию при старте занятия
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.large_text}
          onChange={(event) =>
            setValue({ ...value, large_text: event.target.checked })
          }
        />
        Крупный текст
      </label>
      <p className="notice">
        Используйте только знакомые и допустимые для вас упражнения. Если не
        уверены в ограничениях после травмы или операции, сначала обсудите их со
        специалистом.
      </p>
      <button type="submit" disabled={busy || !value.goals.length}>
        {busy
          ? "Сохраняем…"
          : onboarding
            ? "Перейти к занятиям"
            : "Сохранить настройки"}
      </button>
    </form>
  );
}
function PageHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <h2>Начните со своей первой записи</h2>
      <p>{text}</p>
    </div>
  );
}
function Safety() {
  return (
    <details className="safety">
      <summary>Когда нужно остановиться</summary>
      <p>
        Не выполняйте движения через боль. Сделайте паузу при усталости или
        головокружении. При резком ухудшении речи, внезапной слабости или других
        экстренных симптомах прекратите занятие и обратитесь в местную
        экстренную службу.
      </p>
      <p>
        Приложение не определяет заболевания и не оценивает правильность
        упражнения. Инструкции и длительность не являются персональными
        медицинскими рекомендациями.
      </p>
    </details>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
