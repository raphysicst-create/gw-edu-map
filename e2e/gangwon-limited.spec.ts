import { test, expect as baseExpect } from "@playwright/test";

test.use({ reducedMotion: "reduce" });
test.setTimeout(90_000);
const expect = baseExpect.configure({ timeout: 20_000 });

// Keep real education data, but avoid public tile downloads in automated runs.
test.beforeEach(async ({ page }) => {
  await page.route("https://tile.openstreetmap.org/**", route => route.fulfill({
    contentType: "image/png",
    headers: { "access-control-allow-origin": "*" },
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"),
  }));
});

for (const [name, width, height] of [
  ["desktop", 1440, 900], ["laptop", 1024, 768],
  ["tablet", 768, 1024], ["mobile", 390, 844], ["compact-mobile", 360, 640],
] as const) {
  test(`2026 national-source release at ${name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await page.setViewportSize({ width, height });
    await page.goto("/?indicator=students_total&region=51110");
    await expect(page.getByText("2026년 통계", { exact: true })).toBeVisible();
    const totals = page.getByRole("definition");
    await expect(totals.filter({ hasText: "131,193" })).toBeVisible();
    await expect(totals.filter({ hasText: /^632교$/ })).toBeVisible();
    await expect(page.locator("#school-map")).toHaveAttribute("data-map-ready", "true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    expect(errors).toEqual([]);
    await page.screenshot({ path: `test-results/gangwon-limited-${name}.png`, fullPage: true });
  });
}

test("new closed inventory loads and old Jeonbuk URL stays cleared", async ({ page }) => {
  await page.goto("/?indicator=closed_schools&region=52110");
  await expect(page.getByText("2026년 통계", { exact: true })).toBeVisible();
  await expect(page.locator("body")).toContainText("폐교 수");
  await expect(page.locator("body")).toContainText("선택 해제됨, 전체 보기");
  await expect(page.locator("body")).not.toContainText("전북");
});

test("verified policy topics expose real resources and source limitations", async ({ page }) => {
  await page.goto("/?view=issues&issue=reading&region=51110");
  await expect(page.getByText("춘천교육문화관", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "공식 위치 출처" }).first()).toHaveAttribute("href", /data.go.kr/);
  await page.goto("/?view=issues&issue=reading&region=51210");
  await expect(page.getByRole("region", { name: "교육 자원 목록" })).toContainText("기존 부지 좌표는 표시하지 않음");
  await page.goto("/?view=issues&issue=care&region=51130");
  await expect(page.getByRole("region", { name: "교육 자원 목록" })).toContainText("다함께돌봄센터");
  await expect(page.locator("body")).toContainText("다함께돌봄센터 등재 수");
  await page.goto("/?view=issues&issue=special-education&region=51110");
  await expect(page.getByRole("region", { name: "특수교육 분리 추이" })).toBeVisible();
  await page.goto("/?view=issues&issue=closed-assets&region=51830");
  await expect(page.getByRole("region", { name: "폐교재산 목록" })).toContainText("수록 6건 · 미활용 3건");
  await page.goto("/?view=issues&issue=wellbeing&region=51820");
  await expect(page.getByText("강원고성교육지원청 Wee센터", { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: "test-results/gangwon-wellbeing.png", fullPage: true });
  await page.goto("/?view=issues&issue=ai-education");
  await expect(page.locator("body")).toContainText("강원 전체 27개교");
});

test("career support regions and AI school matches preserve source conflicts", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/?view=issues&issue=career&region=51170");
  const resources = page.getByRole("region", { name: "교육 자원 목록" });
  await expect(resources).toContainText("강원동해센터");
  await expect(resources).toContainText("등록 운영기관 주소: 강원특별자치도 원주시");
  await expect(resources.getByRole("link", { name: "강원동해센터 공식 안내" })).toHaveAttribute("href", /ggoomgil.go.kr.*sno=327/);
  await expect(page.locator("body")).toContainText("강원 전체 18곳");
  await page.goto("/?view=issues&issue=ai-education&region=51130");
  await expect(resources).toContainText("강원온라인학교");
  await expect(resources).toContainText("학교 통계 모집단에 없어 위치 점 미제공");
  await expect(page.locator("#school-map")).toHaveAttribute("data-map-ready", "true");
  await page.screenshot({ path: "test-results/gangwon-ai-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?view=issues&issue=ai-education&region=51170");
  await expect(resources).toContainText("무릉초등학교");
  await expect(resources).toContainText("지역 불일치");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  expect(errors).toEqual([]);
  await page.screenshot({ path: "test-results/gangwon-ai-mobile.png", fullPage: true });
});

test("basic-learning shows regional clinic sources and separates Sokcho from Yangyang", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/?view=issues&issue=basic-learning&region=51110");
  await expect(page.locator("#school-map")).toHaveAttribute("data-map-ready", "true");
  const resources = page.getByRole("region", { name: "교육 자원 목록" });
  await expect(resources).toContainText("춘천 학습종합클리닉센터");
  await expect(resources).toContainText("033-259-1615");
  await expect(resources.getByRole("link", { name: "춘천 학습종합클리닉센터 공식 안내" })).toHaveAttribute("href", /gwcce.gwe.go.kr/);
  await expect(page.locator("body")).toContainText("지역 센터 안내 18곳");
  await expect(page.locator("body")).toContainText("공식 자료 확인 2026-09-26");
  await page.screenshot({ path: "test-results/gangwon-basic-learning-desktop.png", fullPage: true });
  await page.goto("/?view=issues&issue=basic-learning&region=51210");
  await expect(resources).toContainText("속초 학습종합클리닉센터");
  await expect(resources).not.toContainText("639-9232");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?view=issues&issue=basic-learning&region=51830");
  await expect(resources).toContainText("양양교육지원센터 학습종합클리닉센터");
  await expect(resources).toContainText("033-670-9232");
  await expect(resources.getByRole("link", { name: "담당 업무·전화 출처" })).toHaveAttribute("href", /jobShare/);
  await expect(resources.getByRole("link", { name: "양양교육지원센터 학습종합클리닉센터 공식 안내" })).toHaveAttribute("href", /m=080501/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  expect(errors).toEqual([]);
  await page.screenshot({ path: "test-results/gangwon-basic-learning-mobile.png", fullPage: true });
});

test("real school coordinates and official special-school sources are connected", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?view=schools&school=kedi-420041050");
  await page.getByRole("button", { name: "학교 탐색", exact: true }).click();
  await expect(page.getByText("강원대학교사범대학부설고등학교").first()).toBeVisible();
  await expect(page.getByText("위치 자료 없음 · 지도에 표시할 수 없습니다.")).toHaveCount(0);
  await expect(page.getByTestId("school-result-count")).toContainText("지도 표시 가능 640개");
  await page.goto("/?view=schools&school=kedi-420061800");
  await page.getByRole("button", { name: "학교 탐색", exact: true }).click();
  await expect(page.getByText("강원명진학교").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "학교 공식 위치 안내" }).first()).toHaveAttribute("href", /mj.gwe.sc.kr/);
  await page.screenshot({ path: "test-results/gangwon-limited-school-mobile.png" });
});

test("without WebGL the region table and school search still work", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args) {
      if (args[0] === "webgl2") return null;
      return original.apply(this, args);
    } as typeof original;
  });
  await page.goto("/?view=schools");
  await expect(page.getByText("이 환경에서는 지도를 표시할 수 없어 표로 보여드립니다")).toBeVisible();
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(19);
  await page.getByPlaceholder("학교 이름을 입력하세요").fill("강원체육중학교");
  await page.getByRole("button", { name: /강원체육중학교/ }).click();
  await expect(page.getByRole("heading", { name: "강원체육중학교", exact: true })).toBeVisible();
  await expect(page.getByText("위치 자료 없음 · 지도에 표시할 수 없습니다.")).toHaveCount(0);
});

test("manifest load failure retries into the limited release", async ({ page }) => {
  let calls = 0;
  let fail = true;
  await page.route("**/data/manifest.json", async route => {
    calls++;
    if (fail) await route.fulfill({ status: 503, body: "temporarily unavailable" });
    else await route.continue();
  });
  await page.goto("/");
  await expect(page.getByText("데이터를 불러오지 못했습니다.")).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(page.getByText("2026년 통계", { exact: true })).toBeVisible();
  expect(calls).toBeGreaterThanOrEqual(2);
});

test("real five-year series loads with the latest release", async ({ page }) => {
  await page.goto("/?view=statistics&indicator=students_total&region=51110");
  await expect(page.getByRole("img", { name: /2022년부터 2026년까지/ })).toBeVisible();
  const response = await page.request.get("/data/manifest.json");
  const manifest = await response.json();
  expect(manifest.latestYear).toBe(2026);
  expect(manifest.indicators.students_total.years).toEqual([2022, 2023, 2024, 2025, 2026]);
  const schools = await (await page.request.get(`/data/${manifest.files["schools.json"].path}`)).json();
  expect(schools.schools).toHaveLength(640);
  expect(schools.schools.every((s: { lat: number; lng: number }) => Number.isFinite(s.lat) && Number.isFinite(s.lng))).toBe(true);
});
