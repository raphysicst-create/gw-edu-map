import { test, expect } from "@playwright/test";

for (const width of [1600, 390]) {
  test(`deployed map normalizes legacy chart links at ${width}px`, async ({ page }) => {
    const site = process.env.DEPLOYMENT_URL;
    test.skip(!site, "Requires a deployed site URL");
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${site}/?scene=city&schoolChart=columns&region=51110&indicator=students_total`);
    await expect(page.locator("#school-map")).toHaveAttribute("data-map-ready", "true");
    await expect(page).toHaveURL(/scene=flat/);
    await expect(page).not.toHaveURL(/schoolChart=/);
    await page.locator("summary").filter({ hasText: "지도 설정" }).click();
    await expect(page.getByText("평면 지도 · 현황판 점", { exact: true })).toBeVisible();
    await expect(page.getByRole("radio", { name: "원통", exact: true })).toHaveCount(0);
    await expect(page.getByTestId("school-chart-legend")).toHaveCount(0);
    await page.screenshot({ path: `test-results/deployed-school-dots-${width}.png` });
    expect(errors).toEqual([]);
  });
}
