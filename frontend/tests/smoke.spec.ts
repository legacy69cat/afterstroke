import { expect, test } from "@playwright/test";

async function completeOnboarding(page: import("@playwright/test").Page) {
  await expect(page.getByRole("heading", { name: "С чем хотите поработать?" })).toBeVisible();
  await page.getByRole("button", { name: "Дальше" }).click();
  await page.getByRole("button", { name: "Поднимаю, но с трудом" }).click();
  await page.getByRole("button", { name: "Дальше" }).click();
  await page.getByText("Быстро устаю").click();
  await page.getByRole("button", { name: "Дальше" }).click();
  await page.getByRole("button", { name: "10 минут" }).click();
  await page.getByRole("button", { name: "Создать план на сегодня" }).click();
}

test("login screen is usable for a personal rehab user", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Вход" })).toBeVisible();
  await expect(page.getByText("Домашняя реабилитация с упражнениями для движения и речи")).toBeVisible();
  await expect(page.getByRole("button", { name: "Тестовый вход пользователя" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("patient@rehabbridge.example.com");
});

test("user completes onboarding, starts an exercise and saves feedback", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await completeOnboarding(page);
  await expect(page.getByRole("heading", { name: "Сегодня", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Начать" }).first()).toBeVisible();

  const navName = page.viewportSize()?.width && page.viewportSize()!.width < 820 ? "Мобильная навигация" : "Основная навигация";
  await page.getByRole("navigation", { name: navName }).getByRole("button", { name: "Упражнения" }).click();
  await expect(page.getByRole("heading", { name: "Упражнения" })).toBeVisible();
  await page.getByRole("button", { name: "Начать" }).first().click();
  await expect(page.getByRole("dialog", { name: /Подъём руки|Отведение руки|Короткая запись|Спокойное чтение/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Больно" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Слишком сложно" })).toBeVisible();
  await page.getByRole("button", { name: "Готово" }).click();
  await expect(page.getByRole("heading", { name: "Как прошло?" })).toBeVisible();
  await page.getByRole("button", { name: "Сохранить результат" }).click();
  await expect(page.getByRole("status")).toContainText("сохранена");
});

test("speech module remains available as self-assessment", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.evaluate(() => {
    localStorage.setItem("rehabbridge_onboarding_done", "true");
    localStorage.setItem("rehabbridge_goals", JSON.stringify(["movement", "speech"]));
  });
  await page.reload();
  const navName = page.viewportSize()?.width && page.viewportSize()!.width < 820 ? "Мобильная навигация" : "Основная навигация";
  await page.getByRole("navigation", { name: navName }).getByRole("button", { name: "Речь" }).click();
  await expect(page.getByRole("heading", { name: "Речь" })).toBeVisible();
  await expect(page.getByText("Речевая оценка не является диагнозом")).toBeVisible();
  await page.getByRole("button", { name: "Начать запись" }).click();
  await expect(page.getByRole("dialog", { name: /Короткая запись речи/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Устал" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Сложно говорить" })).toBeVisible();
});
