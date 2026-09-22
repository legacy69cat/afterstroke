import { expect, test } from "@playwright/test";
import path from "node:path";

const screenshots = path.resolve("..", "docs", "screenshots");

async function loginReady(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.evaluate(() => localStorage.setItem("rehabbridge_onboarding_done", "true"));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Сегодня", exact: true })).toBeVisible();
}

test("capture personal login and home", async ({ page }, testInfo) => {
  const suffix = testInfo.project.name;
  await page.goto("/login");
  await page.screenshot({
    path: path.join(screenshots, "after", `login-${suffix}.png`),
    fullPage: true,
  });
  await loginReady(page);
  await page.screenshot({
    path: path.join(screenshots, "after", `patient-${suffix}.png`),
    fullPage: true,
  });
});

test("capture exercises, progress and exercise mode", async ({ page }, testInfo) => {
  await loginReady(page);
  await page.getByRole("navigation", { name: testInfo.project.name === "mobile" ? "Мобильная навигация" : "Основная навигация" }).getByRole("button", { name: "Упражнения" }).click();
  await page.screenshot({
    path: path.join(screenshots, "after", `exercises-${testInfo.project.name}.png`),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Начать" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.screenshot({
    path: path.join(screenshots, "after", `movement-${testInfo.project.name}.png`),
    fullPage: false,
  });
  await page.getByRole("button", { name: "Завершить" }).click();
  await page.getByRole("navigation", { name: testInfo.project.name === "mobile" ? "Мобильная навигация" : "Основная навигация" }).getByRole("button", { name: "Прогресс" }).click();
  await page.screenshot({
    path: path.join(screenshots, "after", `progress-${testInfo.project.name}.png`),
    fullPage: true,
  });
});
