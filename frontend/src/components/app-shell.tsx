"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { Icon, IconName } from "./icons";

type NavItem = { id: string; label: string; shortLabel?: string; icon: IconName };
type HeaderPanel = "language" | "notifications" | "profile" | "accessibility" | "help" | "safety" | null;
type LanguageCode = "ru" | "kk" | "en";
type TextSize = "small" | "normal" | "large";

const appNav: NavItem[] = [
  { id: "today", label: "Сегодня", icon: "home" },
  { id: "exercises", label: "Упражнения", icon: "movement" },
  { id: "movement", label: "Движение", icon: "movement" },
  { id: "speech", label: "Речь", icon: "speech" },
  { id: "progress", label: "Прогресс", icon: "progress" },
  { id: "history", label: "История", icon: "session" },
  { id: "profile", label: "Профиль", icon: "profile" }
];

const desktopNav = appNav.filter((item) => item.id !== "profile");
const mobileNav = appNav.filter((item) => ["today", "exercises", "speech", "progress", "profile"].includes(item.id));

const languages: Array<{ code: LanguageCode; label: string; short: string }> = [
  { code: "ru", label: "Русский", short: "RU" },
  { code: "kk", label: "Қазақша", short: "KZ" },
  { code: "en", label: "English", short: "EN" }
];

const notificationsSeed = [
  "Сегодня запланировано занятие",
  "Речевая оценка сохранена",
  "Не забудьте отметить самочувствие"
];

export function defaultRouteForRole() {
  return "today";
}

function Brand() {
  return (
    <div className="brand brand--institutional" aria-label="RehabBridge">
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 44 44" focusable="false">
          <path className="brand-mark__field" d="M22 4c9.8 0 18 8.2 18 18s-8.2 18-18 18S4 31.8 4 22 12.2 4 22 4Z" />
          <path className="brand-mark__route" d="M11 25c4.8-8.8 10.6 5.6 15.1-2.9 2.1-4 4.6-5.7 7.9-5.1" />
          <circle cx="11" cy="25" r="2.2" />
          <circle cx="34" cy="17" r="2.2" />
        </svg>
      </span>
      <span className="brand-word">RehabBridge</span>
    </div>
  );
}

function storageGet<T extends string>(key: string, fallback: T): T {
  if (typeof window === "undefined" || typeof window.localStorage?.getItem !== "function") return fallback;
  return (window.localStorage.getItem(key) as T | null) ?? fallback;
}

function storageSet(key: string, value: string) {
  if (typeof window === "undefined" || typeof window.localStorage?.setItem !== "function") return;
  window.localStorage.setItem(key, value);
}

function Popover({
  title,
  children,
  align = "right"
}: {
  title: string;
  children: ReactNode;
  align?: "left" | "right";
}) {
  return (
    <div className={`header-popover header-popover--${align}`} role="dialog" aria-label={title}>
      <h2>{title}</h2>
      {children}
    </div>
  );
}

export function AppShell({
  userName,
  active,
  onNavigate,
  onLogout,
  children
}: {
  role: string;
  userName: string;
  active: string;
  onNavigate: (item: string) => void;
  onLogout: () => void;
  children: ReactNode;
}) {
  const [openPanel, setOpenPanel] = useState<HeaderPanel>(null);
  const [language, setLanguage] = useState<LanguageCode>(() => storageGet<LanguageCode>("rehabbridge_language", "ru"));
  const [textSize, setTextSize] = useState<TextSize>(() => storageGet<TextSize>("rehabbridge_text_size", "normal"));
  const [highContrast, setHighContrast] = useState(() => storageGet<string>("rehabbridge_high_contrast", "false") === "true");
  const [reducedMotion, setReducedMotion] = useState(() => storageGet<string>("rehabbridge_reduced_motion", "false") === "true");
  const [voiceGuidance, setVoiceGuidance] = useState(() => storageGet<string>("rehabbridge_voice_guidance", "true") !== "false");
  const [notifications, setNotifications] = useState(() => notificationsSeed.map((text, index) => ({ id: index + 1, text, unread: index !== 1 })));
  const [toast, setToast] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  const currentLanguage = languages.find((item) => item.code === language) ?? languages[0];
  const unreadCount = notifications.filter((item) => item.unread).length;

  useEffect(() => {
    const scale = textSize === "small" ? 0.92 : textSize === "large" ? 1.16 : 1;
    document.documentElement.style.setProperty("--user-text-scale", String(scale));
    document.documentElement.classList.toggle("user-high-contrast", highContrast);
    document.documentElement.classList.toggle("user-reduced-motion", reducedMotion);
    storageSet("rehabbridge_text_size", textSize);
    storageSet("rehabbridge_high_contrast", String(highContrast));
    storageSet("rehabbridge_reduced_motion", String(reducedMotion));
    storageSet("rehabbridge_voice_guidance", String(voiceGuidance));
    return () => {
      document.documentElement.style.removeProperty("--user-text-scale");
      document.documentElement.classList.remove("user-high-contrast", "user-reduced-motion");
    };
  }, [highContrast, reducedMotion, textSize, voiceGuidance]);

  useEffect(() => {
    if (!openPanel) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenPanel(null);
    }
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpenPanel(null);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [openPanel]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function togglePanel(panel: HeaderPanel) {
    setOpenPanel((current) => current === panel ? null : panel);
  }

  function chooseLanguage(code: LanguageCode) {
    setLanguage(code);
    storageSet("rehabbridge_language", code);
    setOpenPanel(null);
    setToast("Язык интерфейса будет применён после обновления страницы.");
  }

  function navigateAndClose(item: string) {
    onNavigate(item);
    setOpenPanel(null);
  }

  function logout() {
    setOpenPanel(null);
    onLogout();
  }

  return (
    <div className="app-shell app-shell--patient">
      <div className="app-stage">
        <header className="app-header" ref={rootRef}>
          <div className="utility-strip" aria-label="Служебная навигация">
            <span>RehabBridge</span>
            <div>
              <div className="header-action" data-header-popover-root>
                <button type="button" aria-expanded={openPanel === "help"} onClick={() => togglePanel("help")}>Помощь</button>
              </div>
              <div className="header-action" data-header-popover-root>
                <button type="button" aria-expanded={openPanel === "safety"} onClick={() => togglePanel("safety")}>Безопасность</button>
              </div>
              <div className="header-action header-action--language" data-header-popover-root>
                <button type="button" aria-haspopup="menu" aria-expanded={openPanel === "language"} onClick={() => togglePanel("language")}>
                  Язык: {currentLanguage.short}
                </button>
              </div>
            </div>
          </div>
          <div className="app-topbar">
            <div className="topbar-brand">
              <Brand />
              <span>Домашняя реабилитация</span>
            </div>
            <nav className="top-nav" aria-label="Основная навигация">
              {desktopNav.map((item) => (
                <button key={item.id} type="button" aria-current={active === item.id ? "page" : undefined} onClick={() => onNavigate(item.id)}>
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
            <div className="topbar-actions">
              <div className="header-action" data-header-popover-root>
                <button className="notification-button" type="button" aria-label={unreadCount ? `Уведомления, ${unreadCount} непрочитанных` : "Уведомления"} aria-expanded={openPanel === "notifications"} onClick={() => togglePanel("notifications")}>
                  <Icon name="bell" />
                  {unreadCount > 0 && <span className="notification-dot" aria-hidden="true">{unreadCount}</span>}
                </button>
                {openPanel === "notifications" && (
                  <Popover title="Уведомления">
                    <div className="notification-list" role="list">
                      {notifications.length ? notifications.map((item) => (
                        <div key={item.id} className={item.unread ? "is-unread" : ""} role="listitem">
                          <span aria-hidden="true" />
                          <p>{item.text}</p>
                        </div>
                      )) : <p className="empty-popover">Новых уведомлений нет</p>}
                    </div>
                    <div className="popover-actions">
                      <button type="button" onClick={() => setNotifications((items) => items.map((item) => ({ ...item, unread: false })))}>Отметить все как прочитанные</button>
                      <button type="button" onClick={() => navigateAndClose("history")}>Открыть историю</button>
                    </div>
                  </Popover>
                )}
              </div>
              <div className="header-action profile-menu" data-header-popover-root>
                <button className="profile-menu__button" type="button" aria-label={`${userName}, меню профиля`} aria-haspopup="menu" aria-expanded={openPanel === "profile"} onClick={() => togglePanel("profile")}>
                  <span>{userName.slice(0, 1)}</span>
                  <strong>{userName}</strong>
                </button>
                {openPanel === "profile" && (
                  <Popover title="Профиль">
                    <div className="profile-menu__identity">
                      <span>{userName.slice(0, 1)}</span>
                      <div><strong>{userName}</strong><p>Домашняя реабилитация</p></div>
                    </div>
                    <div className="menu-list" role="menu">
                      <button type="button" role="menuitem" onClick={() => navigateAndClose("profile")}>Профиль</button>
                      <button type="button" role="menuitem" onClick={() => setOpenPanel("accessibility")}>Доступность</button>
                      <button type="button" role="menuitem" onClick={() => setOpenPanel("language")}>Язык</button>
                      <button type="button" role="menuitem" onClick={() => setOpenPanel("help")}>Помощь</button>
                      <button type="button" role="menuitem" onClick={logout}>Выйти</button>
                    </div>
                  </Popover>
                )}
                {openPanel === "accessibility" && (
                  <Popover title="Доступность">
                    <div className="accessibility-menu">
                      <fieldset>
                        <legend>Размер текста</legend>
                        {[
                          ["small", "Меньше"],
                          ["normal", "Обычный"],
                          ["large", "Больше"]
                        ].map(([value, label]) => (
                          <button key={value} type="button" aria-pressed={textSize === value} onClick={() => setTextSize(value as TextSize)}>{label}</button>
                        ))}
                      </fieldset>
                      <label><input type="checkbox" checked={highContrast} onChange={(event) => setHighContrast(event.target.checked)} /> Высокий контраст</label>
                      <label><input type="checkbox" checked={voiceGuidance} onChange={(event) => setVoiceGuidance(event.target.checked)} /> Голосовые подсказки</label>
                      <label><input type="checkbox" checked={reducedMotion} onChange={(event) => setReducedMotion(event.target.checked)} /> Уменьшить анимации</label>
                    </div>
                  </Popover>
                )}
                {openPanel === "language" && (
                  <Popover title="Язык интерфейса">
                    <div className="menu-list" role="menu">
                      {languages.map((item) => (
                        <button key={item.code} type="button" role="menuitemradio" aria-checked={language === item.code} onClick={() => chooseLanguage(item.code)}>
                          <span>{item.label}</span>
                          {language === item.code && <Icon name="check" />}
                        </button>
                      ))}
                    </div>
                  </Popover>
                )}
                {openPanel === "help" && (
                  <Popover title="Помощь">
                    <p>Если занятие не запускается, проверьте камеру или микрофон и попробуйте ещё раз.</p>
                    <button type="button" onClick={() => navigateAndClose("profile")}>Открыть профиль</button>
                  </Popover>
                )}
                {openPanel === "safety" && (
                  <Popover title="Безопасность">
                    <p>Остановитесь при боли, головокружении, резкой слабости или ухудшении речи. При ухудшении состояния обратитесь за медицинской помощью.</p>
                  </Popover>
                )}
              </div>
            </div>
          </div>
        </header>
        <main id="main" className="app-main">{children}</main>
      </div>

      {toast && <div className="toast-message" role="status">{toast}</div>}

      <nav className="bottom-nav" aria-label="Мобильная навигация">
        {mobileNav.map((item) => (
          <button key={item.id} type="button" aria-current={active === item.id ? "page" : undefined} onClick={() => onNavigate(item.id)}>
            <Icon name={item.icon} />
            <span>{item.shortLabel ?? item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
