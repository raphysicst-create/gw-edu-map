import { openPanel, expect, test } from "./fixtures";
import { EDUCATION_ISSUES } from "../src/lib/issues/registry";

const question = "학생이 줄어드는 지역의 학교는 어떤 상황인가?";
const special = "일반학교 특수학급과 특수학교는 어디에 분포하는가?";
const ready = async (page: import("@playwright/test").Page) => {
  await expect(page.locator('[data-map-ready="true"]')).toBeAttached({
    timeout: 20000,
  });
};

test("교육문제에서 지정 현황·관련 학교·URL을 함께 탐색하고 복원한다", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?view=schools");
  await openPanel(page);
  await ready(page);
  await expect(page.getByRole("button", { name: "학교 탐색" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page
    .getByRole("searchbox", { name: "학교명 검색" })
    .fill("강원테스트초등학교");
  await page.getByRole("button", { name: "교육문제", exact: true }).click();
  await page
    .getByRole("button", { name: new RegExp(question.replace("?", "")) })
    .click();
  await expect(
    page.getByRole("heading", { name: question, exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "인구감소지역 지정", exact: true }).click();
  await expect(
    page.getByText("인구감소지역 10곳 · 관심지역 1곳", { exact: true }).first(),
  ).toBeVisible();
  const compare = page.getByRole("region", { name: "교육문제 시군 비교" });
  await compare.getByRole("button", { name: /횡성군/ }).click();
  await expect(page).toHaveURL(/region=51730/);
  await expect(
    page
      .getByRole("region", { name: "교육문제 지역 상세" })
      .getByRole("heading", { name: "횡성군 함께 살펴보기" }),
  ).toBeVisible();
  await page
    .getByRole("tabpanel", { name: "교육문제", exact: true })
    .getByRole("button", { name: "소규모학교 비율", exact: true })
    .click();
  await expect(page).toHaveURL(/issueMetric=small-share/);
  const count = await page.getByTestId("issue-school-count").innerText();
  expect(count).not.toContain("목록 0개");
  await page.reload();
  await openPanel(page);
  await ready(page);
  await expect(
    page.getByRole("tabpanel", { name: "교육문제", exact: true }).getByRole("button", { name: "소규모학교 비율", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("issue-school-count")).toHaveText(count);
  const related = page.getByRole("region", { name: "교육문제 관련 학교" });
  await related.locator('button[data-testid^="issue-school-"]').first().click();
  await expect(page.getByRole("region", { name: "선택한 학교" })).toBeVisible();
  await expect(page).toHaveURL(/issue=regional-sustainability/);
  await openPanel(page);
  await page.getByRole("button", { name: "이 지역 학교 검색 →" }).click();
  await expect(
    page.getByRole("searchbox", { name: "학교명 검색" }),
  ).toHaveValue("");
  await expect(
    page.getByRole("combobox", { name: "시군", exact: true }),
  ).toHaveValue("51730");
  await expect(page).toHaveURL(/issue=regional-sustainability/);
  expect(errors).toEqual([]);
});

test("특수학교는 지도·집계·목록에 포함하고 일반학교 특수학급과 분리한다", async ({
  page,
}) => {
  await page.goto(
    "/?view=issues&issue=special-education&issueMetric=special-classes",
  );
  await openPanel(page);
  await ready(page);
  await expect(
    page.getByRole("heading", { name: special, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("강원 전체 559학급", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "특수학교 수", exact: true }).click();
  await expect(page.getByTestId("issue-school-count")).toHaveText(
    "목록 11개 · 지도 표시 가능 11개",
  );
  await page.locator('button[data-testid^="issue-school-"]').first().click();
  await expect(page.getByRole("region", { name: "선택한 학교" })).toBeVisible();
  const dots = await page.evaluate(() => {
    const layer = window
      .__jbmap!.deck.props.layers?.flat()
      .find(
        (l) => l && typeof l === "object" && "id" in l && l.id === "schools-special",
      );
    return layer && "props" in layer
      ? (layer.props.data as unknown[]).length
      : -1;
  });
  expect(dots).toBe(11);
});

test("학교 규모·작은학교·폐교 주제는 각각의 지도 표현과 URL 상태를 제공한다", async ({
  page,
}) => {
  await page.goto(
    "/?view=issues&issue=school-size&issueLevel=elem&region=51110&compareRegion=51130",
  );
  await openPanel(page);
  await ready(page);
  await expect(
    page.getByRole("heading", { name: "학교급별 학생 분포와 작은학교는 어떻게 다른가?" }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "학교 규모 구간" })).toContainText(
    "1,000명 이상2개교",
  );
  await expect(page.getByRole("region", { name: "두 지역 비교" })).toContainText(
    "지표춘천시원주시",
  );
  await page.getByRole("combobox", { name: "규모 비교 학교급" }).selectOption("mid");
  await expect(page).toHaveURL(/issueLevel=mid/);
  await expect(page.getByRole("region", { name: "학교 규모 구간" })).toContainText(
    "61~999명12개교",
  );

  await page.goto(
    "/?view=issues&issue=regional-sustainability&issueMetric=decline-small&region=51730",
  );
  await openPanel(page);
  await ready(page);
  await page.getByRole("checkbox", { name: "신입생 0명 학교 강조" }).check();
  await expect(page).toHaveURL(/zeroEntrants=on/);
  await expect(page.getByTestId("metric-legend")).toContainText(
    "시군 면: 학생 증감률 · 원: 작은학교",
  );

  await page.goto(
    "/?view=issues&issue=closed-assets&issueMetric=unused-share&region=51130",
  );
  await openPanel(page);
  await ready(page);
  const assets = page.getByRole("region", { name: "폐교재산 목록" });
  await expect(assets).toContainText("수록 14건 · 미활용 9건 · 64.3%");
  await expect(assets).toContainText("강원 합성 폐교 01 · 미활용");
  await expect(page.getByTestId("issue-school-count")).toHaveCount(0);
});

test("교육문제 자료 실패는 기존 검색에 영향을 주지 않고 재시도할 수 있다", async ({
  page,
}) => {
  let fail = true;
  await page.route("**/data/releases/**/education-issues.json", async (route) => {
    if (fail) await route.fulfill({ status: 503, body: "unavailable" });
    else await route.fallback();
  });
  await page.goto("/?view=issues");
  await openPanel(page);
  await expect(
    page.getByRole("tabpanel", { name: "교육문제" }).getByRole("alert"),
  ).toContainText("education-issues.json (HTTP 503)");
  await page.getByRole("button", { name: "학교 탐색" }).click();
  await expect(
    page.getByRole("searchbox", { name: "학교명 검색" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "교육문제", exact: true }).click();
  fail = false;
  await page.getByRole("button", { name: "다시 시도", exact: true }).click();
  await expect(
    page.getByRole("button", { name: new RegExp(question.replace("?", "")) }),
  ).toBeVisible();
});

test("모바일에서 질문·학교 선택 후 정보 패널을 다시 열어도 교육문제가 유지된다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    "/?view=issues&issue=regional-sustainability&issueMetric=small-share&region=51730",
  );
  await openPanel(page);
  await ready(page);
  await page.locator('button[data-testid^="issue-school-"]').first().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("school-hud")).toBeVisible();
  await expect(page.getByRole("button", { name: /학교 정보 보기/ })).toHaveCount(0);
  await page.getByRole("button", { name: "학교·통계", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "교육문제", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("알 수 없는 질문은 목록, 다른 주제 지표는 기본 지표로 돌아간다", async ({
  page,
}) => {
  await page.goto("/?view=issues&issue=not-a-question");
  await openPanel(page);
  await expect(
    page.getByRole("heading", { name: "우리 지역 교육, 어디부터 살펴볼까요?" }),
  ).toBeVisible();
  await page.goto(
    "/?view=issues&issue=special-education&issueMetric=designation",
  );
  await openPanel(page);
  await expect(
    page.getByRole("button", { name: "일반학교 특수학급 수", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

for (const [id, count] of [
  ["basic-learning", "18곳"],
  ["reading", "18곳"],
  ["care", "56곳"],
  ["wellbeing", "18곳"],
  ["career", "18곳"],
  ["ai-education", "18개교"],
] as const) {
  test(`${id} 공식 자원·시군 지도를 연다`, async ({ page }) => {
    await page.goto(`/?view=issues&issue=${id}`);
    await openPanel(page);
    await expect(page.getByRole("heading", { name: EDUCATION_ISSUES.find(issue => issue.id === id)!.question })).toBeVisible();
    await expect(page.getByRole("region", { name: "교육 자원 목록" })).toBeVisible();
    await expect(page.getByText(count, { exact: false }).first()).toBeVisible();
    await expect(page.getByRole("region", { name: "교육문제 시군 비교" })).toBeVisible();
  });
}

test("다함께돌봄센터의 합성 전체 명단과 공식 좌표가 있는 점을 표시한다", async ({ page }) => {
  await page.goto("/?view=issues&issue=care&issueMetric=together-care-centers");
  await openPanel(page);
  await ready(page);
  await expect(page.getByText("강원 전체 56곳", { exact: true }).first()).toBeVisible();
  const points = await page.evaluate(() => {
    const layer = window.__jbmap!.deck.props.layers?.flat().find(
      (value) => value && typeof value === "object" && "id" in value && value.id === "issue-resources",
    );
    return layer && "props" in layer ? (layer.props.data as unknown[]).length : -1;
  });
  expect(points).toBe(56);
  await expect(page.getByRole("region", { name: "교육 자원 목록" }).getByRole("link", { name: "공식 위치 출처" }).first()).toBeVisible();
});
