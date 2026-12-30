import { openPanel, openMapSettings, expect, test } from "./fixtures";
import type { Page } from "@playwright/test";
import type { WebMercatorViewport } from "@deck.gl/core";

type School = { id: string; name: string; lng: number; lat: number };
async function mapState(page: Page) {
  return page.evaluate(() => {
    const deck = window.__jbmap!.deck;
    const layers = deck.props.layers as unknown as ({ id: string; props: { data: School[]; getRadius: number; visible: boolean } } | null)[];
    const labels = layers.find(layer => layer?.id === "school-labels");
    return {
      pitch: (deck.getViewports()[0] as WebMercatorViewport).pitch,
      ids: layers.filter(Boolean).map(layer => layer!.id),
      radius: layers.find(layer => layer?.id === "schools")?.props.getRadius,
      labelIds: labels?.props.visible ? labels.props.data.map(school => school.id) : [],
    };
  });
}

test("이전 원통 링크도 점으로 열리고 삭제한 설정은 나타나지 않는다", async ({ page }) => {
  await page.goto("/?schoolChart=columns&scene=city&region=51110&view=schools");
  await openPanel(page);
  await openMapSettings(page);
  await expect(page).toHaveURL(/scene=flat/);
  await expect(page).not.toHaveURL(/schoolChart=/);
  await expect(page.getByText("평면 지도 · 현황판 점", { exact: true })).toBeVisible();
  for (const name of ["입체 현황판", "자동", "원통"]) {
    await expect(page.getByRole("radio", { name, exact: true })).toHaveCount(0);
  }
  await expect(page.getByRole("button", { name: "학교명", exact: true })).toHaveCount(0);
  const state = await mapState(page);
  expect(state.pitch).toBe(0);
  expect(state.radius).toBe(5);
  expect(state.ids).toContain("schools");
  expect(state.ids).not.toContain("school-columns");
  await expect.poll(async () => (await mapState(page)).ids).toContain("education-density");
  await page.reload();
  await openPanel(page);
  expect((await mapState(page)).pitch).toBe(0);
});

for (const width of [1600, 390]) {
  test(`${width}px에서 점을 클릭하면 해당 학교명만 표시되고 닫으면 사라진다`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?region=51110&view=schools");
    await openPanel(page);
    await page.getByRole("searchbox", { name: "학교명 검색" }).fill("강원테스트초등학교");
    await expect(page.getByTestId("school-result-count")).toContainText("검색 결과 1개");
    // On mobile, close the drawer before interacting with the canvas.
    const close = page.getByRole("button", { name: "패널 닫기", exact: true });
    if (await close.isVisible()) await close.click();
    const point = await page.evaluate(() => {
      const deck = window.__jbmap!.deck;
      const layers = deck.props.layers as unknown as { id: string; props: { data: School[] } }[];
      const school = layers.find(layer => layer?.id === "schools")!.props.data[0];
      const old = deck.getViewports()[0];
      (deck as unknown as { _onViewStateChange: (args: unknown) => void })._onViewStateChange({
        viewId: old.id, interactionState: {},
        viewState: { longitude: school.lng, latitude: school.lat, zoom: 16, pitch: 0, bearing: 0, minZoom: 7.5, maxZoom: 18, transitionDuration: 0 },
      });
      return school;
    });
    await expect.poll(() => page.evaluate(() => window.__jbmap!.deck.getViewports()[0].zoom)).toBeCloseTo(16, 2);
    await expect(page.locator("#school-map")).toHaveAttribute("data-labels-ready", "true");
    expect((await mapState(page)).labelIds).toEqual([]);
    const pixel = await page.evaluate(school => {
      const [x, y] = window.__jbmap!.deck.getViewports()[0].project([school.lng, school.lat]);
      return { x, y };
    }, point);
    const bounds = (await page.locator("#school-map").boundingBox())!;
    if (width === 1600) {
      await page.mouse.move(bounds.x + pixel.x, bounds.y + pixel.y);
      const tooltip = page.locator(".deck-tooltip");
      await expect(tooltip).toContainText("강원테스트초등학교");
      // The whole tooltip lies on the map, not one map height above it.
      await expect.poll(async () => {
        const box = await tooltip.boundingBox();
        return !!box && box.x >= bounds.x && box.y >= bounds.y && box.x + box.width <= bounds.x + bounds.width && box.y + box.height <= bounds.y + bounds.height;
      }).toBe(true);
    }
    await page.mouse.click(bounds.x + pixel.x, bounds.y + pixel.y);
    await expect(page.getByTestId("school-hud")).toContainText("강원테스트초등학교");
    await expect.poll(async () => (await mapState(page)).labelIds).toEqual([point.id]);
    await page.getByRole("button", { name: "학교 HUD 닫기", exact: true }).click();
    await expect.poll(async () => (await mapState(page)).labelIds).toEqual([]);
    expect((await mapState(page)).pitch).toBe(0);
    expect(errors).toEqual([]);
    await page.screenshot({ path: `test-results/flat-school-dots-${width}.png` });
  });
}
