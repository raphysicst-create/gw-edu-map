import { openPanel, test, expect, docShot } from "./fixtures";

for (const [width, height] of [[1440, 900], [1024, 768], [390, 844], [360, 640]]) {
  test(`관제실 ${width}×${height}: 지도 영역과 HUD가 컨트롤을 가리지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?view=schools&scene=flat&region=51110");
    await openPanel(page);
    await page.getByTestId("school-row-e2e-school-01").click();
    await expect(page.locator("#school-map")).toHaveAttribute("data-map-ready", "true", { timeout: 20_000 });
    await page.locator("#school-map").scrollIntoViewIfNeeded();
    const hud = page.getByTestId("school-hud");
    await expect(hud).toBeVisible();
    await expect.poll(() => page.evaluate(() => {
      const card = document.querySelector('[data-testid="school-hud"]')!.getBoundingClientRect();
      const map = document.getElementById("school-map")!.getBoundingClientRect();
      const obstacles = Array.from(document.querySelectorAll('[data-map-obstacle], .deck-widget')).map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height);
      return {
        fullMap: map.width > 0 && map.height > 0 && map.left >= 0 && map.right <= innerWidth && map.top >= 0 && map.bottom <= innerHeight,
        fits: card.left >= 0 && card.right <= innerWidth && card.top >= 0 && card.bottom <= innerHeight,
        overlaps: obstacles.some((r) => card.left < r.right && card.right > r.left && card.top < r.bottom && card.bottom > r.top),
        horizontalScroll: document.documentElement.scrollWidth > innerWidth,
      };
    })).toEqual({ fullMap: true, fits: true, overlaps: false, horizontalScroll: false });
    await expect(page.getByRole("button", { name: "학교 HUD 닫기" })).toBeInViewport();
    if (width >= 1024) {
      const metrics = page.getByRole("navigation", { name: "전체 지도 지표" });
      await expect(metrics.getByRole("button")).toHaveCount(5);
      for (const button of await metrics.getByRole("button").all()) {
        await expect(button).toBeInViewport();
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(36);
      }
      await page.getByRole("button", { name: /^그 외 전체 지표/ }).click();
      await page.getByRole("dialog", { name: "전체 지표 선택" }).getByRole("radio", { name: "학급수", exact: true }).click();
      await expect(page).toHaveURL(/indicator=classes_total/);

    }
    await docShot(page, `control-room-${width}`);
    await page.getByRole("button", { name: "학교·통계", exact: true }).click();
    await expect(page.getByRole("searchbox", { name: "학교명 검색" })).toBeVisible();
    expect((await page.locator("#school-map").boundingBox())!.width).toBeLessThanOrEqual(width);
    if (width < 1024) await page.getByRole("button", { name: "패널 닫기", exact: true }).click();
    else await page.getByTestId("school-row-e2e-school-01").click();
    await expect(hud).toBeVisible();
    if (width < 1024) {
      await page.locator("summary").filter({ hasText: "지도 설정" }).click();
      await expect(hud).toHaveCount(0);
      await page.locator("summary").filter({ hasText: "지도 설정" }).click();
      await expect(hud).toBeVisible();
    }
    if (width === 1440) {
      await expect.poll(() => page.evaluate(() => window.__jbmap!.deck.getViewports()[0].zoom)).toBeCloseTo(16, 2);
      const marker = page.locator('[data-testid="school-hud-anchor"] circle').first();
      const before = Number(await marker.getAttribute("cx"));
      const { x: dragX, y: dragY } = await page.locator("canvas").evaluate(canvas => {
        const box = canvas.getBoundingClientRect();
        for (const vertical of [0.8, 0.6, 0.4, 0.2]) {
          for (const horizontal of [0.8, 0.6, 0.4]) {
            const x = box.x + box.width * horizontal, y = box.y + box.height * vertical;
            if (document.elementFromPoint(x, y) === canvas && document.elementFromPoint(x - 64, y) === canvas) return { x, y };
          }
        }
        throw new Error("No unobstructed canvas area for dragging");
      });
      await page.mouse.move(dragX, dragY);
      await page.mouse.down();
      await page.mouse.move(dragX - 64, dragY, { steps: 10 });
      await page.mouse.up();
      await expect.poll(async () => Math.abs(Number(await marker.getAttribute("cx")) - before)).toBeGreaterThan(20);
      await expect(hud).toBeVisible();
    }
  });
}
