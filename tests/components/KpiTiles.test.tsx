import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import KpiTiles, { KPI_INDICATOR_IDS } from "@/components/panels/KpiTiles";
import { PROVINCE_CODE } from "@/lib/geo/regions";
import type { IndicatorFile, SeriesFile } from "@/lib/indicators/types";
import { publishedManifest } from "../fixtures/gangwon-release";

function indicatorFile(id: string, value: number): IndicatorFile {
  return {
    id, year: 2026, referenceDate: "2026-04-01",
    source: { name: "KESS 테스트", url: "https://example.com", year: 2026 },
    rows: [{ regionCode: PROVINCE_CODE, value }],
  };
}

function seriesFile(id: string, values: { year: number; value: number | null }[]): SeriesFile {
  return { id, rows: values.map((row) => ({ regionCode: PROVINCE_CODE, ...row })) };
}

function fixture() {
  return {
    indicators: {
      students_total: indicatorFile("students_total", 165958),
      schools_total: indicatorFile("schools_total", 760),
      teachers_total: indicatorFile("teachers_total", 12500),
      classes_total: indicatorFile("classes_total", 7849),
    },
    series: {
      schools_total: seriesFile("schools_total", [{ year: 2025, value: 751 }, { year: 2026, value: 760 }]),
      students_total: seriesFile("students_total", [{ year: 2025, value: 168000 }, { year: 2026, value: 165958 }]),
      teachers_total: seriesFile("teachers_total", [{ year: 2026, value: 12500 }]),
      classes_total: seriesFile("classes_total", [{ year: 2026, value: 7849 }]),
    },
    manifest: publishedManifest([...KPI_INDICATOR_IDS]),
  };
}

describe("KpiTiles", () => {
  it("presents students, schools, teachers and classes in the approved overview order", () => {
    render(<KpiTiles {...fixture()} />);
    expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual(["전체 학생", "전체 학교", "전체 교원", "전체 학급"]);
    expect(screen.getAllByTestId(/^kpi-tile-/).map((tile) => tile.dataset.testid)).toEqual(KPI_INDICATOR_IDS.map((id) => `kpi-tile-${id}`));
  });

  it("renders the province-wide values with their units", () => {
    render(<KpiTiles {...fixture()} />);
    expect(screen.getByTestId("kpi-value-students_total")).toHaveTextContent("165,958명");
    expect(screen.getByTestId("kpi-value-schools_total")).toHaveTextContent("760교");
    expect(screen.getByTestId("kpi-value-teachers_total")).toHaveTextContent("12,500명");
    expect(screen.getByTestId("kpi-value-classes_total")).toHaveTextContent("7,849학급");
  });

  it("shows meaningful increases and decreases with the comparison year", () => {
    render(<KpiTiles {...fixture()} />);
    expect(screen.getByTestId("kpi-delta-schools_total")).toHaveTextContent("▲ 9전년 대비");
    expect(screen.getByTestId("kpi-delta-students_total")).toHaveTextContent("▼ 2,042전년 대비");
    expect(screen.getByTestId("kpi-tile-schools_total")).toHaveAttribute("title", "2025 → 2026");
  });

  it("keeps neutral count changes neutral regardless of their sign", () => {
    render(<KpiTiles {...fixture()} />);
    for (const id of ["schools_total", "students_total"]) {
      expect(screen.getByTestId(`kpi-delta-${id}`)).toHaveAttribute("data-tone", "neutral");
      expect(screen.getByTestId(`kpi-delta-${id}`)).toHaveClass("text-ink-muted");
    }
  });

  it("does not repeat empty comparison messages when no earlier data exists", () => {
    render(<KpiTiles {...fixture()} />);
    expect(screen.queryByTestId("kpi-delta-teachers_total")).not.toBeInTheDocument();
    expect(screen.queryByTestId("kpi-delta-classes_total")).not.toBeInTheDocument();
    expect(screen.queryByText("비교 자료 없음")).not.toBeInTheDocument();
    expect(screen.getByTestId("kpi-tile-teachers_total")).not.toHaveAttribute("title");
  });

  it("preserves a true zero change instead of treating it as missing data", () => {
    const bundle = fixture();
    bundle.series.schools_total = seriesFile("schools_total", [{ year: 2025, value: 760 }, { year: 2026, value: 760 }]);
    render(<KpiTiles {...bundle} />);
    expect(screen.getByTestId("kpi-delta-schools_total")).toHaveTextContent("±0");
    expect(screen.getByTestId("kpi-delta-schools_total")).toHaveAttribute("title", "전년과 동일");
  });

  it("uses the actual baseline year when prior observations are sparse", () => {
    const bundle = fixture();
    bundle.series.schools_total = seriesFile("schools_total", [{ year: 2022, value: 760 }, { year: 2026, value: 760 }]);
    render(<KpiTiles {...bundle} />);
    expect(screen.getByTestId("kpi-tile-schools_total")).toHaveAttribute("title", "2022 → 2026");
    expect(screen.getByTestId("kpi-delta-schools_total")).toHaveTextContent("±02022년 대비");
    expect(screen.getByTestId("kpi-delta-schools_total")).toHaveAttribute("title", "2022년과 동일");
  });

  it("omits a comparison when the earlier observation is null", () => {
    const bundle = fixture();
    bundle.series.teachers_total = seriesFile("teachers_total", [{ year: 2022, value: null }, { year: 2026, value: 12500 }]);
    render(<KpiTiles {...bundle} />);
    expect(screen.queryByTestId("kpi-delta-teachers_total")).not.toBeInTheDocument();
  });

  it("shows an unavailable value without inventing a count when an indicator is missing", () => {
    const bundle = fixture();
    const indicators = { ...bundle.indicators, classes_total: undefined };
    render(<KpiTiles {...bundle} indicators={indicators} />);
    expect(screen.getByTestId("kpi-value-classes_total")).toHaveTextContent("—");
    expect(screen.getAllByTestId(/^kpi-tile-/)).toHaveLength(4);
  });
});
