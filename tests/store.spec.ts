import { test, expect } from "@playwright/test";
import path from "node:path";
import { readFile } from "node:fs/promises";
async function login(page: import("@playwright/test").Page) {
  await page.goto("/admin");
  await page
    .getByLabel("Электронная почта", { exact: true })
    .fill("e2e@example.invalid");
  await page
    .getByLabel("Пароль", { exact: true })
    .fill("Test-Only-E2E-Password-9Z!");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Всё начинается здесь." }),
  ).toBeVisible();
}
test("home, images and responsive layout", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Сильная основа. Большие возможности." }),
  ).toBeVisible();
  // The seeded server and workstation have zero stock.
  await expect(page.locator(".product-card")).toHaveCount(3);
  await expect(page.locator(".product-grid")).not.toContainText("teamRAY R2224");
  await expect
    .poll(() =>
      page
        .locator("img")
        .evaluateAll((images) =>
          images.every(
            (i) =>
              (i as HTMLImageElement).complete &&
              (i as HTMLImageElement).naturalWidth > 0,
          ),
        ),
    )
    .toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath("home.png"),
    fullPage: true,
  });
});
test("catalog search, filter, comparison and favorites", async ({ page }) => {
  await page.goto("/catalog");
  await page
    .getByRole("textbox", { name: "Поиск по названию, артикулу или бренду" })
    .fill("ГРАВИТОН");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await expect(page.locator(".product-card")).toHaveCount(2);
  await page
    .getByRole("button", { name: "Сравнить: Гравитон KV-3 Автор", exact: true })
    .click();
  await page
    .getByRole("button", {
      name: "В избранное: Гравитон KV-3 Автор",
      exact: true,
    })
    .click();
  await page.goto("/compare");
  await expect(page.locator(".compare-table")).toContainText(
    "Гравитон KV-3 Автор",
  );
  await page.goto("/favorites");
  await expect(page.locator(".product-card")).toHaveCount(1);
  await page.goto("/catalog?category=laptops");
  await expect(page.locator(".product-card")).toHaveCount(1);
  await page.goto("/catalog?registryOnly=true");
  await expect(
    page.getByRole("heading", { name: "Ничего не найдено" }),
  ).toBeVisible();
});
test("stale cart entries cannot be quoted or exported", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("ai-cart", JSON.stringify(["available", "removed"].map((id) => ({
      product: { id, name: id, sku: id, stock: 5, price: 888888 },
      quantity: 1,
    }))));
  });
  await page.route("**/api/catalog/products/removed", (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page.route("**/api/catalog/products/available", (route) =>
    route.fulfill({ json: {
      id: "available", name: "available", slug: "available", sku: "A1",
      imageUrl: "/images/product-placeholder.svg", price: 125, stock: 2,
    } }),
  );
  await page.goto("/cart");
  const download = page.getByRole("button", { name: "Спецификация CSV" });
  const submit = page.getByRole("button", { name: "Получить предложение" });
  await expect(page.getByText("Товар недоступен", { exact: true })).toBeVisible();
  await expect(page.locator(".cart-items")).not.toContainText("888");
  await expect(download).toBeDisabled();
  await expect(submit).toBeDisabled();
  await page.getByRole("button", { name: "Удалить removed" }).click();
  await expect(page.locator(".summary-total")).toContainText("125");
  await expect(download).toBeEnabled();
  await expect(submit).toBeEnabled();
});
test("quote checkout persists and reaches administration", async ({
  page,
}, testInfo) => {
  await page.goto("/catalog/icl-raybook-s1420");
  await page
    .getByRole("button", { name: "Добавить в заявку", exact: true })
    .click();
  await page.getByRole("link", { name: "Корзина", exact: true }).click();
  await page
    .getByLabel("Количество ICL Raybook S1420", { exact: true })
    .fill("2");
  await page.reload();
  await expect(
    page.getByLabel("Количество ICL Raybook S1420", { exact: true }),
  ).toHaveValue("2");
  await page
    .getByLabel("Организация", { exact: true })
    .fill(`E2E ${testInfo.project.name}`);
  await page.getByLabel("ИНН", { exact: true }).fill("7707083893");
  await page
    .getByLabel("Контактное лицо", { exact: true })
    .fill("Тестовый менеджер");
  await page.getByLabel("Телефон", { exact: true }).fill("+70000000000");
  await page
    .getByLabel("Электронная почта", { exact: true })
    .fill("test@example.invalid");
  await page.getByRole("checkbox").check();
  await page
    .getByRole("button", { name: "Получить предложение", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Спасибо. Задача принята." }),
  ).toBeVisible();
  await login(page);
  await page.getByRole("button", { name: /^Заявки/ }).click();
  await expect(
    page
      .locator(".quote-row")
      .filter({ hasText: `E2E ${testInfo.project.name}` }),
  ).toBeVisible();
  await page
    .locator(".quote-row")
    .filter({ hasText: `E2E ${testInfo.project.name}` })
    .locator("summary")
    .click();
  const row = page
    .locator(".quote-row")
    .filter({ hasText: `E2E ${testInfo.project.name}` });
  await row
    .getByLabel("Статус заявки", { exact: true })
    .selectOption("processing");
  await expect(row.locator("summary")).toContainText("В работе");
});
test("administrator creates edits and archives a product", async ({
  page,
}, testInfo) => {
  await login(page);
  await page.getByRole("button", { name: "Товары", exact: true }).click();
  await page
    .getByRole("button", { name: "Добавить товар", exact: true })
    .click();
  const suffix = `${testInfo.project.name}-${Date.now()}`;
  const name = `E2E Workstation ${suffix}`;
  await page.getByLabel("Название", { exact: true }).fill(name);
  await page.getByLabel("Артикул", { exact: true }).fill(`E2E-${suffix}`);
  await page
    .getByLabel("Адрес карточки", { exact: false })
    .fill(`e2e-${suffix}`);
  await page
    .getByLabel("Короткое описание", { exact: true })
    .fill("Тестовая рабочая станция");
  await page
    .getByLabel("Полное описание", { exact: true })
    .fill("Проверка создания карточки и публикации");
  await page.getByLabel("Значение 1", { exact: true }).fill("Intel Core i5");
  await page.getByLabel("Значение 2", { exact: true }).fill("16 ГБ");
  await page.getByLabel("Цена, ₽", { exact: true }).fill("50000");
  await page.getByLabel("Остаток, шт.", { exact: true }).fill("5");
  await page.getByLabel("Показывать в каталоге", { exact: true }).check();
  await page
    .getByRole("button", { name: "Сохранить товар", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Ваше оборудование." }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: `Редактировать ${name}`, exact: true })
    .click();
  await page.getByLabel("Цена, ₽", { exact: true }).fill("51000");
  await page
    .getByRole("button", { name: "Сохранить товар", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Ваше оборудование." }),
  ).toBeVisible();
  await page.goto(`/catalog/e2e-${suffix}`);
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.locator(".detail-price")).toContainText("51 000");
  await page.goto("/admin");
  await page.getByRole("button", { name: "Товары", exact: true }).click();
  await page
    .getByRole("button", { name: `Снять с публикации ${name}`, exact: true })
    .click();
  await page
    .getByRole("button", { name: "Снять с публикации", exact: true })
    .click();
  await expect(page.locator("tr").filter({ hasText: name })).toContainText(
    "Черновик",
  );
  await page.goto(`/catalog/e2e-${suffix}`);
  await expect(
    page.getByRole("heading", { name: "Товар недоступен" }),
  ).toBeVisible();
});
test("supplier import validates previews and commits", async ({ page }) => {
  await login(page);
  await page
    .getByRole("button", { name: "Поставщики и реестр", exact: true })
    .click();
  await page.getByText("Ручной импорт и настройки подключений", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Импорт из файла" })).toBeVisible();
  const directory = page.getByRole("region", { name: "Поставщики", exact: true });
  await expect(directory.locator(".supplier-row")).toHaveCount(30);
  await directory.getByRole("button", { name: "Из таблицы", exact: true }).click();
  await expect(directory.locator(".supplier-row")).toHaveCount(26);
  for (const name of ["Группа Астра", "Partners Group", "Компания РМ", "Электронный мир"])
    await expect(directory.locator(".supplier-row").filter({ hasText: name })).toHaveCount(1);
  await expect(page.locator(".supplier-row").filter({ hasText: "Не настроен" }).first()).toBeVisible();
  const input = page.getByLabel("Файл", { exact: true });
  const template = path.resolve("public/templates/supplier.json");
  const unavailable = JSON.parse(await readFile(template, "utf8"));
  // Desktop and mobile run against one API. The unavailable row must remain a new
  // product in both runs, since losing stock on an existing ID is a valid update.
  unavailable.products[0].externalId = "ABSENT";
  unavailable.products[0].product.slug = "sample-absent";
  unavailable.products[0].product.sku = "SAMPLE-ABSENT";
  unavailable.products[0].product.stock = 0;
  await input.setInputFiles({ name: "no-stock.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(unavailable)) });
  await page.getByRole("button", { name: "Проверить файл", exact: true }).click();
  await expect(page.getByText(/Пропущено строк — 1/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Применить импорт", exact: true })).toHaveCount(0);
  await input.setInputFiles(template);
  await page
    .getByRole("button", { name: "Проверить файл", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Проверка завершена" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Применить импорт", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Импорт выполнен" }),
  ).toBeVisible();
});

test("supplier intervals respect the minimum for each adapter", async ({ page }) => {
  await login(page);
  await page.route("**/api/admin/supplier-sync", (route) =>
    route.fulfill({ json: [60, 360].map((minimumIntervalMinutes) => ({
      code: "test-" + minimumIntervalMinutes, name: "Тест " + minimumIntervalMinutes,
      ready: true, enabled: false, lastStatus: "idle", intervalMinutes: 360, minimumIntervalMinutes,
    })) }));
  await page.getByRole("button", { name: "Поставщики и реестр", exact: true }).click();
  const hourly = page.getByLabel("Интервал обновления Тест 60", { exact: true });
  const slow = page.getByLabel("Интервал обновления Тест 360", { exact: true });
  await expect(hourly.locator("option")).toHaveText(["Раз в 1 ч", "Раз в 2 ч", "Раз в 3 ч", "Раз в 6 ч", "Раз в 12 ч", "Раз в 24 ч"]);
  await expect(slow.locator("option")).toHaveText(["Раз в 6 ч", "Раз в 12 ч", "Раз в 24 ч"]);
  await hourly.selectOption("60");
  await expect(page.getByText("Изменения расписания ещё не сохранены.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("supplier cost stays in the editor and retail price reaches a saved cart", async ({ page }, testInfo) => {
  await login(page);
  const suffix = `${testInfo.project.name}-${Date.now()}`;
  const name = `Test price ${suffix}`;
  const slug = `retail-${suffix}`;
  const item = JSON.parse(await readFile(path.resolve("public/templates/supplier.json"), "utf8")).products[0];
  Object.assign(item.product, { name, slug, sku: slug, isDemo: false, price: null, useSupplierPrice: true });
  const { token } = await (await page.request.get("/api/auth/csrf")).json();
  const result = await page.request.post("/api/admin/imports/products", {
    headers: { "X-CSRF-TOKEN": token },
    data: { supplierCode: "retail-test", dryRun: false, products: [{
      externalId: suffix, product: item.product,
      offer: { price: 10.1, currency: "RUB", stock: 5, observedAt: new Date().toISOString(), manufacturerPartNumber: slug },
    }] },
  });
  expect(result.ok()).toBe(true);
  await page.getByRole("button", { name: "Товары", exact: true }).click();
  await page.getByLabel("Найти товар в админке").fill(slug);
  await page.getByRole("button", { name: `Редактировать ${name}`, exact: true }).click();
  await expect(page.locator(".supplier-offers-panel")).toContainText("Наценка составляет 15%");
  await expect(page.locator(".supplier-offers-table")).toContainText("10,1");
  await expect(page.getByLabel("Цена, ₽", { exact: true })).toHaveValue("11.62");
  await page.getByLabel("Показывать в каталоге", { exact: true }).check();
  await page.getByRole("button", { name: "Сохранить товар", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ваше оборудование." })).toBeVisible();
  await page.goto(`/catalog/${slug}`);
  await expect(page.locator(".detail-price")).toContainText("11,62");
  const product = await (await page.request.get(`/api/catalog/products/${slug}`)).json();
  expect(product.price).toBe(11.62);
  expect(product).not.toHaveProperty("markupPercent");
  expect(product).not.toHaveProperty("offers");
  await page.evaluate((product) => {
    localStorage.setItem("ai-cart", JSON.stringify([{ product: { ...product, price: 10.1 }, quantity: 2 }]));
  }, product);
  await page.goto("/cart");
  await expect(page.locator(".cart-items")).toContainText("11,62");
  await expect(page.locator(".cart-items")).toContainText("23,24");
  await expect(page.locator(".cart-items")).not.toContainText("10,10");
});
