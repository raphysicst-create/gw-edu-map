import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });

async function swipeUp(page: Page, x: number, y: number) {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 10; step++) {
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - step * 12 }] });
      await page.waitForTimeout(20);
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await session.detach();
  }
}

for (const region of [null, "51110"]) {
  test(`모바일 통계 카드에서 페이지 스와이프: ${region ?? "전체"}`, async ({ page }) => {
    await page.goto(`/?view=statistics&scene=flat${region ? `&region=${region}` : ""}`);
    const panel = page.locator(".atlas-statistics-panel [role=tabpanel]");
    await expect(panel).toBeVisible();
    // Place the top of the inline card in the middle of the viewport.
    await panel.evaluate(element => {
      const shell = element.closest(".cyber-shell")!;
      shell.scrollTop += element.getBoundingClientRect().top - 240;
    });
    const before = await page.locator(".cyber-shell").evaluate(el => el.scrollTop);
    await swipeUp(page, 195, 450);
    await expect.poll(() => page.locator(".cyber-shell").evaluate(el => el.scrollTop)).toBeGreaterThan(before + 50);
  });
}
