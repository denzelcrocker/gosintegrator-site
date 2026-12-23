import { expect, test, type Page } from "@playwright/test";

const images = ["/images/laptop.png", "/images/monitor.png", "/images/desktop.png"];
const missing = "/images/missing-product-photo.jpg";

async function openProduct(page: Page, gallery: string[]) {
  await page.route("**/api/catalog/products/gallery-test", route => route.fulfill({ json: {
    id: "gallery", slug: "gallery-test", sku: "G-12", name: "Оборудование для офиса",
    brand: "Марка", category: "computers", stock: 5, price: 12000, summary: "Краткое описание",
    imageUrl: gallery[0], images: gallery, description: "Полное описание\nВторой абзац",
    specifications: [{ name: "Код", value: "A".repeat(220) }, { name: "Память", value: "16 ГБ" }],
  } }));
  await page.route("**" + missing, route => route.fulfill({ status: 404, body: "" }));
  await page.goto("/catalog/gallery-test");
  await expect(page.getByRole("heading", { name: "Оборудование для офиса" })).toBeVisible();
}

test("product gallery supports thumbnails, keyboard, a dialog and small screens", async ({ page }, testInfo) => {
  await openProduct(page, [...images, images[0]]);
  const region = page.getByRole("region", { name: "Фотографии товара" });
  await expect(region.locator(".gallery-strip button")).toHaveCount(3);
  const preview = region.getByRole("button", { name: "Увеличить фотографию" });
  await expect(preview.locator("img")).toHaveAttribute("src", images[0]);
  const second = region.getByRole("button", { name: "Фотография 2 из 3" });
  await second.click();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(preview.locator("img")).toHaveAttribute("src", images[1]);
  await preview.click();
  const dialog = page.getByRole("dialog", { name: "Просмотр фотографий" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(dialog.locator("img")).toHaveAttribute("src", images[2]);
  await dialog.getByRole("button", { name: "Следующая фотография" }).click();
  await expect(dialog.locator("img")).toHaveAttribute("src", images[0]);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(preview).toBeFocused();
  await expect(page.getByText("Второй абзац", { exact: false })).toBeVisible();
  await expect(page.locator(".detail-specs").getByText("16 ГБ", { exact: true })).toBeVisible();
  await expect(page.locator(".spec-table").getByText("16 ГБ", { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("gallery.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("broken cover falls back to another view without broken thumbnails", async ({ page }) => {
  await openProduct(page, [missing, images[1], images[2]]);
  await expect(page.locator(".gallery-preview img")).toHaveAttribute("src", images[1]);
  await expect(page.locator(".gallery-strip button")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Фотография 1 из 2" })).toHaveAttribute("aria-pressed", "true");
});

test("unavailable image has a local fallback and no dead zoom button", async ({ page }) => {
  await openProduct(page, [missing]);
  await expect(page.locator(".detail-image > img")).toHaveAttribute("src", "/images/product-placeholder.svg");
  await expect(page.getByRole("button", { name: "Увеличить фотографию" })).toHaveCount(0);
  await expect(page.getByText("Фотография пока недоступна")).toBeVisible();
});
