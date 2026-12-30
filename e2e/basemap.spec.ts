import { openPanel, openMapSettings, expect, test } from "./fixtures";

test("키 없이 일반 지도를 표시하고 VWorld 위성 선택은 적용하지 않는다", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("edu-map:gangwon:basemap:v1", "satellite"));
  let vworldRequests = 0;
  page.on("request", request => { if (request.url().includes("api.vworld.kr")) vworldRequests++; });
  await page.goto("/");
  await expect(page.locator('[data-map-ready="true"]')).toBeAttached({ timeout: 20000 });
  await openMapSettings(page);
  await expect(page.getByRole("radio", { name: "일반 지도", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#school-map")).toHaveAttribute("data-basemap", "osm");
  await expect(page.getByTestId("basemap-attribution")).toContainText("OpenStreetMap");
  await expect(page.getByRole("radio", { name: "위성" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "야간" })).toHaveCount(0);
  await expect(page.locator("#school-map")).toHaveAttribute("data-basemap-status", "ready");
  expect(vworldRequests).toBe(0);
  await page.getByRole("radio", { name: "경계만", exact: true }).click();
  await expect(page.locator("#school-map")).toHaveAttribute("data-basemap", "off");
  await page.getByRole("radio", { name: "일반 지도", exact: true }).click();
  await expect(page.locator("#school-map")).toHaveAttribute("data-basemap", "osm");
  expect(await page.evaluate(() => localStorage.getItem("edu-map:gangwon:basemap:v1"))).toBe("base");
  await page.reload();
  await expect(page.locator('[data-map-ready="true"]')).toBeAttached({ timeout: 20000 });
  await openMapSettings(page);
  await expect(page.getByRole("radio", { name: "위성" })).toHaveCount(0);
  // addInitScript restores the legacy preference on every navigation.
  expect(await page.evaluate(() => localStorage.getItem("edu-map:gangwon:basemap:v1"))).toBe("satellite");
  await expect(page.locator("#school-map")).toHaveAttribute("data-basemap", "osm");
  expect(vworldRequests).toBe(0);
});

test("이전 입체 설정과 링크도 평면으로 열리며 학교 선택은 새로고침 후 유지된다", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => localStorage.setItem("edu-map:gangwon:scene:v1", "city"));
  let terrainRequests = 0;
  page.on("request", request => { if (request.url().includes("/api/terrain/")) terrainRequests++; });
  await page.goto("/?view=schools&scene=city&schoolChart=auto");
  await openPanel(page);
  await page.getByRole("searchbox", { name: "학교명 검색" }).fill("강원테스트초등학교");
  await page.locator('[data-testid^="school-row-"]').first().click();
  for (let visit = 0; visit < 2; visit++) {
    await expect(page.getByRole("heading", { name: "강원테스트초등학교" })).toBeVisible();
    await expect(page).toHaveURL(/school=e2e-school-01/);
    await expect(page).toHaveURL(/scene=flat/);
    await expect(page).not.toHaveURL(/schoolChart=/);
    await expect.poll(() => page.evaluate(() => window.__jbmap!.deck.getViewports()[0].zoom)).toBeCloseTo(16, 2);
    expect(await page.evaluate(() => (window.__jbmap!.deck.getViewports()[0] as import("@deck.gl/core").WebMercatorViewport).pitch)).toBe(0);
    expect(terrainRequests).toBe(0);
    if (visit === 0) await page.reload();
  }
});
