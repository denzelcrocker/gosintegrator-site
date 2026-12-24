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

const photoRoot = "https://3logic.ru/pimg/pim/";
const thumbnails = Array.from({ length: 12 }, (_, i) => photoRoot + "100/" + (i + 1) + ".jpg");
const originals = thumbnails.map(url => url.replace("/100/", "/1000/"));

test("a long gallery fetches small previews only within the strip and zooms the original", async ({ page }) => {
  const requests = new Set<string>();
  await page.route(photoRoot + "**", route => {
    requests.add(route.request().url());
    return route.fulfill({ path: "public/images/monitor.png" });
  });
  await openProduct(page, originals);
  const strip = page.locator(".gallery-strip");
  const second = strip.getByRole("button", { name: "Фотография 2 из 12" });
  await expect(second.locator("img")).toHaveAttribute("src", thumbnails[1]);
  await expect.poll(() => requests.has(thumbnails[1])).toBe(true);
  expect([...requests].filter(url => originals.includes(url))).toEqual([originals[0]]);
  expect(requests.has(thumbnails[0]) || requests.has(thumbnails[11])).toBe(false);
  await expect(page.locator(".gallery-modal img")).toHaveCount(0);
  await second.click();
  await expect(page.locator(".gallery-preview img")).toHaveAttribute("src", originals[1]);
  await page.getByRole("button", { name: "Увеличить фотографию" }).click();
  await expect(page.getByRole("dialog").locator("img")).toHaveAttribute("src", originals[1]);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("dialog").locator("img")).toHaveAttribute("src", originals[11]);
  await page.keyboard.press("Escape");
  const last = strip.getByRole("button", { name: "Фотография 12 из 12" });
  await expect(last).toBeInViewport();
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => requests.has(thumbnails[11])).toBe(true);
  await expect(page.locator(".gallery-modal img")).toHaveCount(0);
});

test("a missing small JPEG keeps its original and never rewrites another image URL", async ({ page }) => {
  const unchanged = originals[2] + "?v=1";
  const requests = new Set<string>();
  await page.route(photoRoot + "**", route => {
    const url = route.request().url();
    requests.add(url);
    return route.fulfill(url === thumbnails[1] ? { status: 404 } : { path: "public/images/desktop.png" });
  });
  await openProduct(page, [originals[0], originals[1], unchanged]);
  const strip = page.locator(".gallery-strip");
  await expect.poll(() => requests.has(thumbnails[1]) && requests.has(originals[1])).toBe(true);
  await expect(strip.locator("button")).toHaveCount(3);
  await expect(strip.locator("button").nth(1).locator("img")).toHaveAttribute("src", originals[1]);
  await expect(strip.locator("button").nth(2).locator("img")).toHaveAttribute("src", unchanged);
  await strip.locator("button").nth(1).click();
  await expect(page.locator(".gallery-preview img")).toHaveAttribute("src", originals[1]);
});

test("when both sizes fail only that angle is removed", async ({ page }) => {
  await page.route(photoRoot + "**", route => {
    const url = route.request().url();
    return route.fulfill(url === thumbnails[1] || url === originals[1]
      ? { status: 404 } : { path: "public/images/desktop.png" });
  });
  await openProduct(page, originals.slice(0, 3));
  const strip = page.locator(".gallery-strip");
  await expect(strip.locator("button")).toHaveCount(2);
  await strip.getByRole("button", { name: "Фотография 2 из 2" }).click();
  await expect(page.locator(".gallery-preview img")).toHaveAttribute("src", originals[2]);
});
