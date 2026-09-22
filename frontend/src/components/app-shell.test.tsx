import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./app-shell";
import { MicrophoneCheckDialog } from "./microphone-check";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("AppShell", () => {
  it("renders patient-first navigation without a sidebar", () => {
    render(
      <AppShell role="patient" userName="User" active="today" onNavigate={vi.fn()} onLogout={vi.fn()}>
        <p>Content</p>
      </AppShell>
    );
    const navigation = screen.getByRole("navigation", { name: "Основная навигация" });
    expect(navigation).toHaveTextContent("Сегодня");
    expect(navigation).toHaveTextContent("Упражнения");
    expect(navigation).toHaveTextContent("Речь");
    expect(navigation).toHaveTextContent("Прогресс");
    expect(navigation).toHaveTextContent("История");
    expect(navigation).not.toHaveTextContent("Профиль");
    expect(screen.getByLabelText("User, меню профиля")).toBeInTheDocument();
    expect(navigation).not.toHaveTextContent("Пациенты");
    expect(document.querySelector(".app-sidebar")).not.toBeInTheDocument();
  });

  it("opens language dropdown and stores selected language", () => {
    render(
      <AppShell role="patient" userName="User" active="today" onNavigate={vi.fn()} onLogout={vi.fn()}>
        <p>Content</p>
      </AppShell>
    );
    fireEvent.click(screen.getByRole("button", { name: /Язык: RU/ }));
    expect(screen.getByRole("dialog", { name: "Язык интерфейса" })).toBeVisible();
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Қазақша/ }));
    expect(localStorage.getItem("rehabbridge_language")).toBe("kk");
    expect(screen.getByRole("status")).toHaveTextContent("Язык интерфейса");
  });

  it("opens notifications and marks all as read", () => {
    render(
      <AppShell role="patient" userName="User" active="today" onNavigate={vi.fn()} onLogout={vi.fn()}>
        <p>Content</p>
      </AppShell>
    );
    fireEvent.click(screen.getByRole("button", { name: /Уведомления/ }));
    expect(screen.getByRole("dialog", { name: "Уведомления" })).toBeVisible();
    expect(screen.getByText("Сегодня запланировано занятие")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Отметить все как прочитанные" }));
    expect(screen.getByRole("button", { name: "Уведомления" })).toBeVisible();
  });

  it("opens profile menu, accessibility controls and logout", () => {
    const onLogout = vi.fn();
    render(
      <AppShell role="patient" userName="Алексей" active="today" onNavigate={vi.fn()} onLogout={onLogout}>
        <p>Content</p>
      </AppShell>
    );
    fireEvent.click(screen.getByLabelText("Алексей, меню профиля"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Доступность" }));
    fireEvent.click(screen.getByRole("button", { name: "Больше" }));
    expect(localStorage.getItem("rehabbridge_text_size")).toBe("large");
    fireEvent.click(screen.getByLabelText("Алексей, меню профиля"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Выйти" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });
});

describe("MicrophoneCheckDialog", () => {
  it("checks microphone permission successfully", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: vi.fn() }]
        })
      }
    });
    render(<MicrophoneCheckDialog open onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Проверить микрофон" }));
    await waitFor(() => expect(screen.getByText("Скажите короткую фразу. Звук не отправляется и не сохраняется.")).toBeVisible());
  });

  it("shows a friendly message when microphone is denied", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(new DOMException("denied", "NotAllowedError"))
      }
    });
    render(<MicrophoneCheckDialog open onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Проверить микрофон" }));
    await waitFor(() => expect(screen.getByText("Нет доступа к микрофону")).toBeVisible());
    expect(screen.getByText("Доступ к микрофону запрещён. Разрешите доступ в настройках браузера и повторите проверку.")).toBeVisible();
  });
});
