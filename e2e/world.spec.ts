import { WebMercatorViewport } from "@deck.gl/core";
import { expect, test, type Page } from "@playwright/test";

import { pillarOnScreen } from "../src/components/world/scale";
import type { SchoolsFile } from "../src/lib/schools/types";

// The published data, not the synthetic fixture: one light has to stand for one real pupil.
// These browsers draw on the CPU, where a frame of lights takes long: one still picture per state is enough.
test.use({ contextOptions: { reducedMotion: "reduce" }, viewport: { width: 1280, height: 800 } });
test.slow();

const map = (page: Page) => page.locator("#school-map");
const lights = (page: Page) => page.locator("#world-canvas");
const lit = (page: Page) => expect(map(page)).toHaveAttribute("data-world", "webgl2", { timeout: 60_000 });
const toggle = (page: Page, name: "입체 지도" | "평면 지도") => page.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.route(/tile\.openstreetmap\.org|vworld\.kr/, (route) => route.abort());
});

async function schoolsOf(page: Page) {
  const { dataVersion } = await (await page.request.get("/data/manifest.json")).json() as { dataVersion: string };
  return ((await (await page.request.get(`/data/releases/${dataVersion}/schools.json`)).json()) as SchoolsFile).schools;
}

/** Presses the upper part of the light of a school. */
async function pressLight(page: Page, school: { lng: number; lat: number; students: number | null }, share = 0.85) {
  const view = await page.evaluate(() => {
    const [{ width, height, longitude, latitude, zoom, pitch }] = window.__jbmap!.deck.getViewports() as unknown as Record<string, number>[];
    return { width, height, longitude, latitude, zoom, pitch };
  });
  const { foot, top } = pillarOnScreen(new WebMercatorViewport(view), school, school.students! / 1420);
  expect(foot[1] - top[1]).toBeGreaterThan(25);
  const box = (await page.locator("#deckgl-overlay").boundingBox())!;
  const [x, y] = ([0, 1] as const).map((axis) => foot[axis] + (top[axis] - foot[axis]) * share);
  await page.mouse.click(box.x + x, box.y + y, { delay: 80 });
}

test("첫 화면은 평면 지도이고, 버튼으로 입체 지도를 열고 닫는다", async ({ page }) => {
  const asked: string[] = [], errors: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/world/")) asked.push(request.url()); });
  page.on("console", (message) => { if (message.type() === "error" && !message.text().includes("ERR_FAILED")) errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?world=gl");
  await expect(map(page)).toHaveAttribute("data-map-ready", "true", { timeout: 30_000 });
  await expect(map(page)).toHaveAttribute("data-world", "off");
  expect(asked).toEqual([]);

  await toggle(page, "입체 지도").click();
  await lit(page);
  await expect(page).toHaveURL(/scene=light/);
  await expect(lights(page)).toHaveAttribute("data-lights", "131193");
  await expect(page.getByTestId("metric-legend")).toContainText("빛 하나 = 학생 1명");
  await expect(page.getByTestId("terrain-attribution")).toBeVisible();

  await toggle(page, "평면 지도").click();
  await expect(lights(page)).toHaveCount(0);
  await expect(page).toHaveURL(/scene=flat/);
  expect(await page.evaluate(() => (window.__jbmap!.deck.getViewports()[0] as unknown as { pitch: number }).pitch)).toBe(0);

  // deck.gl reports a layer it could not take back only in the console.
  await expect(map(page)).toHaveAttribute("data-map-ready", "true");
  await page.goBack();
  await lit(page);
  await expect(lights(page)).toHaveAttribute("data-lights", "131193");
  expect(errors).toEqual([]);
});

test("입체 지도를 그릴 수 없으면 알리고 평면 지도를 보여준다", async ({ page }) => {
  await page.goto("/?world=0&scene=light");
  const notice = page.getByText("입체 지도를 열 수 없어 평면 지도로 보여줍니다.");
  await expect(notice).toBeVisible();
  await expect(map(page)).toHaveAttribute("data-map-ready", "true", { timeout: 30_000 });
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await expect(notice).toHaveCount(0);
  await expect(toggle(page, "입체 지도")).toBeVisible();
});

test("지형 파일을 받지 못해도 평면 지도로 돌아오고 다시 열 수 있다", async ({ page }) => {
  await page.route("**/world/world.json", (route) => route.abort());
  await page.goto("/?world=gl&scene=light");
  await expect(page.getByText("입체 지도를 열 수 없어 평면 지도로 보여줍니다.")).toBeVisible({ timeout: 30_000 });
  await page.unroute("**/world/world.json");
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await toggle(page, "입체 지도").click();
  await lit(page);
});

test("전체 화면에서 빛을 누르면 그 시군이, 시군 안에서 누르면 그 학교가 선택된다", async ({ page }) => {
  const schools = (await schoolsOf(page)).filter((s): s is typeof s & { lng: number; lat: number } => s.lng !== null && s.lat !== null);
  const largest = (code: string) => schools.filter((s) => s.regionCode === code).reduce((a, b) => ((a.students ?? 0) > (b.students ?? 0) ? a : b));
  await page.goto("/?world=gl&scene=light");
  await lit(page);
  // Seen from the south this light rises over the sea and the land of its neighbours.
  await pressLight(page, largest("51150"));
  await expect(page).toHaveURL(/region=51150/);

  await page.goto("/?world=gl&scene=light&region=51130");
  await lit(page);
  const school = largest("51130");
  // Above the lights of its neighbours, some of which stand in front of it.
  await pressLight(page, school, 0.95);
  await expect(page.getByTestId("school-hud")).toContainText(school.name);
});

test("지표를 바꾸면 빛 대신 기둥이나 시군 색으로 보여준다", async ({ page }) => {
  await page.goto("/?world=gl&scene=light&indicator=students_per_class");
  await lit(page);
  await expect(lights(page)).toHaveAttribute("data-lights", "0");
  await page.goto("/?world=gl&scene=light&indicator=teachers_total");
  await lit(page);
  await expect(lights(page)).toHaveAttribute("data-lights", "14826");
  await expect(page.getByTestId("metric-legend")).toContainText("빛 하나 = 교원 1명");
});
