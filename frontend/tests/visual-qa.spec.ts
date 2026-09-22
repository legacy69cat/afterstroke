import { expect, test } from "@playwright/test";
import path from "node:path";

const screenshots = path.resolve("..", "docs", "screenshots", "after");
const sizes = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "390x844", width: 390, height: 844 },
  { name: "320x568", width: 320, height: 568 },
];

async function expectNoHorizontalOverflow(page: import("@playwright/test").Page) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    offenders: Array.from(document.querySelectorAll<HTMLElement>("body *"))
      .map((element) => ({ tag: element.tagName, className: element.className, right: element.getBoundingClientRect().right, width: element.getBoundingClientRect().width }))
      .filter((item) => item.right > document.documentElement.clientWidth + 2)
      .sort((a, b) => b.right - a.right)
      .slice(0, 8),
  }));
  expect(dimensions.scrollWidth, JSON.stringify(dimensions.offenders)).toBeLessThanOrEqual(dimensions.clientWidth + 1);
}

async function loginReady(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.evaluate(() => localStorage.setItem("rehabbridge_onboarding_done", "true"));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Сегодня", exact: true })).toBeVisible();
}

test("personal rehab interface passes responsive and accessibility matrix", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Explicit viewport matrix runs once.");
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.setViewportSize({ width: 1024, height: 768 });
  await loginReady(page);
  await expect(page.locator(".app-sidebar")).toHaveCount(0);
  await expect(page.getByText("Добавить пациента")).toHaveCount(0);

  for (const size of sizes) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(screenshots, `patient-${size.name}.png`), fullPage: false });
  }

  await page.setViewportSize({ width: 844, height: 390 });
  await page.getByRole("button", { name: "Начать" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("button", { name: "Больно" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Слишком сложно" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: path.join(screenshots, "movement-landscape-844x390.png"), fullPage: false });
  await page.getByRole("button", { name: "Завершить" }).click();

  await page.setViewportSize({ width: 512, height: 384 });
  await expectNoHorizontalOverflow(page);
  await page.keyboard.press("Tab");
  const focused = await page.evaluate(() => document.activeElement?.tagName);
  expect(focused).not.toBe("BODY");
  await page.screenshot({ path: path.join(screenshots, "patient-text-200.png"), fullPage: false });

  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => {
    const heading = document.querySelector("h1");
    if (heading) heading.textContent = "Қалпына келтіру жаттығуларының қауіпсіз және түсінікті ұзақ атауы";
  });
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: path.join(screenshots, "patient-long-kazakh-320x568.png"), fullPage: false });

  expect(errors).toEqual([]);
});
