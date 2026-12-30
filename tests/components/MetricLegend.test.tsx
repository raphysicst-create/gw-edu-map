import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import MetricLegend from "@/components/panels/MetricLegend";
import type { MapMetricSpec } from "@/lib/mapMetrics";

const metric: MapMetricSpec = {
  kind: "region",
  title: "학생수",
  unit: "명",
  date: "기준 2022-04-01",
  note: "시군 전체 집계 · 학교별 값으로 배분하지 않습니다.",
  summary: "강원 전체 147,101명",
  maximum: 48200,
  specialEducation: false,
  value: () => null,
  color: () => [37, 99, 79, 255],
  regionColor: () => [37, 99, 79, 255],
  legend: [
    { label: "1,000–13,456명", color: [227, 235, 226, 255] },
    { label: "13,456–48,200명", color: [53, 107, 82, 255] },
    { label: "자료 없음", color: [220, 220, 220, 255] },
  ],
};

describe("MetricLegend", () => {
  it("starts compact, with endpoint values and a discoverable expansion control", () => {
    render(<MetricLegend metric={metric} density={false} />);
    expect(screen.getByTestId("legend-indicator-label")).toHaveTextContent("학생수");
    expect(screen.getByText("강원 전체 147,101명")).not.toBeVisible();
    expect(screen.getByText("1,000")).toBeVisible();
    expect(screen.getByText("48,200명")).toBeVisible();
    expect(screen.getByRole("button", { name: "범례 펼치기" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByTestId("legend-description")).not.toBeVisible();
  });

  it("reveals exact full ranges and source context by keyboard, then collapses", async () => {
    const user = userEvent.setup();
    render(<MetricLegend metric={metric} density={false}><a href="#sources">출처 보기</a></MetricLegend>);
    await user.tab();
    await user.keyboard("{Enter}");
    const toggle = screen.getByRole("button", { name: "범례 펼치기" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const list = screen.getByRole("list", { name: "전체 색상 구간" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    for (const item of metric.legend) expect(within(list).getByText(item.label)).toBeVisible();
    expect(screen.getByText(metric.date)).toBeVisible();
    expect(screen.getByTestId("legend-description")).toHaveTextContent(metric.note);
    expect(screen.getByRole("link", { name: "출처 보기" })).toBeVisible();
    await user.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: "출처 보기" })).not.toBeInTheDocument();
  });

  it("keeps zero and missing categories in details without using them as the high endpoint", async () => {
    const user = userEvent.setup();
    const withZero: MapMetricSpec = {
      ...metric,
      legend: [...metric.legend, { label: "0명 (60명 이하에 포함)", color: [224, 225, 215, 230] }],
    };
    render(<MetricLegend metric={withZero} density={false} selectedRegionSummary="춘천시 30,046명" />);
    expect(screen.getByText("춘천시 30,046명")).not.toBeVisible();
    expect(screen.getByText("48,200명")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "범례 펼치기" }));
    expect(screen.getByText("춘천시 30,046명")).toBeVisible();
    expect(screen.getByText("0명 (60명 이하에 포함)")).toBeVisible();
    expect(screen.getByText(metric.summary)).toBeVisible();
  });
});
