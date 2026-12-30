import { expect, test, type Page } from "@playwright/test";

// The published data, not the synthetic fixture: the years must add up to what was published.
test.use({ contextOptions: { reducedMotion: "reduce" }, viewport: { width: 1280, height: 800 } });
test.slow();

const bar = (page: Page) => page.getByRole("group", { name: "조사 연도" });
const year = (page: Page, value: number) => bar(page).getByRole("radio", { name: `${value}년` });
const students = (page: Page) => page.locator(".cyber-kpi-rail");
const ready = (page: Page) => expect(page.locator("#school-map")).toHaveAttribute("data-map-ready", "true", { timeout: 60_000 });

test.beforeEach(async ({ page }) => {
  await page.route(/tile\.openstreetmap\.org|vworld\.kr/, (route) => route.abort());
});

test("연도를 고르면 숫자·목록·기준일이 함께 그 해로 바뀐다", async ({ page }) => {
  const asked: string[] = [], errors: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/history/")) asked.push(request.url()); });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?world=gl");
  await ready(page);
  await expect(students(page)).toContainText("131,193");
  expect(asked).toEqual([]);

  const top = async () => (await page.locator("#school-map").boundingBox())!.y;
  const before = await top();
  await year(page, 2022).check();
  await expect(students(page)).toContainText("147,101");
  await expect(page.getByTestId("topbar-reference-date")).toHaveText("기준 2022-04-01");
  await expect(page.getByText("2022년 통계", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/year=2022/);
  // The map must not jump while the years go by.
  expect(await top()).toBe(before);

  await page.reload();
  await expect(students(page)).toContainText("147,101");
  await year(page, 2026).check();
  await expect(students(page)).toContainText("131,193");
  await expect(page).not.toHaveURL(/year=/);
  expect(errors).toEqual([]);
});

test("재생하면 2022년부터 2026년까지 차례로 지나가고 멈춘다", async ({ page }) => {
  await page.goto("/?world=gl");
  await ready(page);
  await page.evaluate(() => {
    const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
    const note = () => { const now = document.querySelector<HTMLInputElement>('input[name="survey-year"]:checked')?.value; if (now && seen.at(-1) !== now) seen.push(now); };
    new MutationObserver(note).observe(document.querySelector(".atlas-timeline")!, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await bar(page).getByRole("button", { name: "2022년부터 재생" }).click();
  await expect(bar(page).getByRole("button", { name: "멈춤" })).toBeVisible();
  await expect(year(page, 2026)).toBeChecked({ timeout: 40_000 });
  await expect(bar(page).getByRole("button", { name: "2022년부터 재생" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(["2026", "2022", "2023", "2024", "2025", "2026"]);
  await expect(students(page)).toContainText("131,193");
});

test("입체 지도의 빛 수도 그 해 학생 수가 되고, 꺼지고 켜진 빛을 센다", async ({ page }) => {
  await page.goto("/?world=gl&scene=light&year=2022");
  const lights = page.locator("#world-canvas");
  await expect(lights).toHaveAttribute("data-lights", "147101", { timeout: 60_000 });
  await expect(page.getByTestId("light-turnover")).toHaveCount(0);
  await year(page, 2026).check();
  await expect(lights).toHaveAttribute("data-lights", "131193", { timeout: 30_000 });
  await expect(page.getByTestId("light-turnover")).toHaveText("꺼진 빛 21,639 · 켜진 빛 5,731");
});

test("지금은 없는 학교를 옛 연도에서 열고, 연도를 넘겨도 선택이 이어진다", async ({ page }) => {
  await page.goto("/?world=gl&year=2023&school=kedi-427921452");
  await ready(page);
  const panel = page.locator("#school-map");
  await expect(panel).toContainText("오음초등학교");
  await expect(panel).toContainText("2025년 조사부터 폐교");
  await year(page, 2024).check();
  await expect(panel).toContainText("유촌초등학교오음분교장");
  await year(page, 2025).check();
  await expect(students(page)).toContainText("136,246");
  await expect(page).toHaveURL(/school=kedi-427921452/);
  await expect(panel).toContainText("유촌초등학교오음분교장");
});

test("해마다 조사하지 않은 지표에서는 까닭을 알린다", async ({ page }) => {
  await page.goto("/?world=gl&year=2023&indicator=closed_schools");
  await ready(page);
  await expect(page.getByText("해마다 조사한 값이 없는 지표입니다")).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await expect(students(page)).toContainText("131,193");
});

test("연도별 자료를 받지 못하면 최신 화면에 머물고 다시 시도할 수 있다", async ({ page }) => {
  await page.route("**/history/school-history.json", (route) => route.abort());
  await page.goto("/?world=gl");
  await ready(page);
  await year(page, 2023).click(); // Not check(): the choice does not hold.
  await expect(bar(page).getByRole("alert")).toContainText("연도별 자료를 불러오지 못했습니다.");
  await expect(students(page)).toContainText("131,193");
  await page.unroute("**/history/school-history.json");
  await bar(page).getByRole("button", { name: "다시 시도" }).click();
  await expect(students(page)).toContainText("143,844");
});

test.describe("휴대전화", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("화면 폭을 넘지 않고 손가락으로 누를 만큼 크다", async ({ page }) => {
    await page.goto("/?world=gl&year=2023");
    await ready(page);
    await expect(students(page)).toContainText("143,844");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const target of [...await bar(page).locator("label").all(), bar(page).getByRole("button")]) {
      const box = (await target.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
  });
});
