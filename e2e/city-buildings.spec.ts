import { openMapSettings, test, expect } from "./fixtures";
import type { WebMercatorViewport } from "@deck.gl/core";
import type { Page } from "@playwright/test";

async function move(page: Page, zoom: number) {
  await page.evaluate(zoom => {
    const deck = window.__jbmap!.deck;
    const old = deck.getViewports()[0] as WebMercatorViewport;
    (deck as unknown as { _onViewStateChange: (args: unknown) => void })._onViewStateChange({
      viewId: old.id, interactionState: {},
      viewState: { longitude: 127.73, latitude: 37.88, zoom, pitch: old.pitch, bearing: 0, minZoom: 7.5, maxZoom: 18, transitionDuration: 0 },
    });
  }, zoom);
}

async function hasBuildingLayer(page: Page) {
  return page.evaluate(() => window.__jbmap!.deck.props.layers?.flat().some(layer =>
    layer && "id" in layer && String(layer.id).startsWith("buildings-"),
  ) ?? false);
}

for (const width of [1600, 390]) {
  test(`${width}px에서 이전 입체 링크도 확대·새로고침 후 평면이며 건물을 요청하지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let requests = 0;
    await page.route("**/api/buildings/**", route => { requests++; return route.fulfill({ status: 503, body: "{}" }); });
    await page.goto("/?scene=city");
    for (let visit = 0; visit < 2; visit++) {
      await openMapSettings(page);
      await expect(page.locator("#school-map")).toHaveAttribute("data-map-ready", "true");
      await expect(page.getByText("평면 지도 · 현황판 점", { exact: true })).toBeVisible();
      await expect(page.getByRole("radio", { name: "입체 현황판" })).toHaveCount(0);
      await move(page, 16);
      await expect.poll(() => page.evaluate(() => window.__jbmap!.deck.getViewports()[0].zoom)).toBeCloseTo(16, 2);
      await expect(page).toHaveURL(/scene=flat/);
      expect(await page.evaluate(() => (window.__jbmap!.deck.getViewports()[0] as WebMercatorViewport).pitch)).toBe(0);
      expect(await hasBuildingLayer(page)).toBe(false);
      expect(requests).toBe(0);
      if (visit === 0) await page.reload();
    }
  });
}
