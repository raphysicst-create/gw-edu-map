"use client";

import { useId, useState, type ReactNode } from "react";
import type { MapMetricSpec } from "@/lib/mapMetrics";
import { ACTIVE_PROFILE } from "@/lib/profiles";
import { METRIC_RAMP } from "@/lib/mapMetrics";

export default function MetricLegend({
  metric,
  density,
  densityUnavailable = false,
  children,
  schoolSelected = false,
  selectedRegionSummary,
}: {
  metric: MapMetricSpec;
  density: boolean;
  densityUnavailable?: boolean;
  children?: ReactNode;
  schoolSelected?: boolean;
  selectedRegionSummary?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const legend = density
    ? METRIC_RAMP.map((color, i) => ({
        color,
        label: i === 0 ? "낮음" : i === METRIC_RAMP.length - 1 ? "높음" : `집중도 ${i + 1}구간`,
      }))
    : metric.legend;
  // Missing/zero swatches are separate categories, not the high end of a ramp.
  // Keep every exact category in the expanded list below.
  const range = legend.filter((item) =>
    !["자료 없음", "자료 미제공"].includes(item.label) &&
    !/^0(?:명|개교|개|곳|학급)?(?:$|\s*\()/.test(item.label),
  );
  const compactLegend = range.length ? range : legend;
  const rangeStart = compactLegend[0]?.label.split(/[–~]/)[0] ?? "";
  const rangeEnd = compactLegend.at(-1)?.label.split(/[–~]/).at(-1) ?? "";
  const summary = selectedRegionSummary || metric.summary;

  return (
    <section
      aria-label="선택 지표 범례"
      data-testid="metric-legend"
      data-map-obstacle="legend"
      data-school-selected={schoolSelected}
      className="cyber-legend cyber-frame pointer-events-auto p-3"
    >
      <div className="atlas-legend-heading">
        <h2
          data-testid="legend-indicator-label"
          className="atlas-legend-title min-w-0 truncate font-medium"
          title={metric.title}
        >
          {metric.title}
        </h2>
        <button
          type="button"
          aria-label="범례 펼치기"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded((value) => !value)}
          className="min-h-9 shrink-0 rounded-md px-2 text-xs font-medium text-accent-text"
        >
          {expanded ? "접기 −" : "범례 +"}
        </button>
      </div>
      <div className="atlas-legend-scale" aria-label="색상 범위 요약 · 전체 구간은 범례 펼치기에서 확인">
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-sm" aria-hidden="true">
          {compactLegend.map((item, index) => (
            <span
              key={index}
              className="min-w-0 flex-1"
              style={{ backgroundColor: `rgb(${item.color.slice(0, 3).join(",")})` }}
            />
          ))}
        </div>
        <div className="mt-1 flex justify-between gap-3 text-xs leading-4 tabular-nums text-ink-muted">
          <span className="min-w-0 truncate" title={rangeStart}>{rangeStart}</span>
          {compactLegend.length > 1 && <span className="min-w-0 truncate text-right" title={rangeEnd}>{rangeEnd}</span>}
        </div>
      </div>
      <div id={detailsId} className="cyber-legend-body" hidden={!expanded}>
        <p className="mb-3 text-sm font-medium">{summary}</p>
        <ul className="space-y-2" aria-label="전체 색상 구간">
          {legend.map((item, index) => (
            <li key={index} className="flex items-start gap-2 text-xs leading-relaxed tabular-nums">
              <span
                className="mt-1 h-2.5 w-5 shrink-0 rounded-sm border border-ink/10"
                style={{ backgroundColor: `rgb(${item.color.slice(0, 3).join(",")})` }}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs leading-relaxed text-ink-muted">
          {density
            ? "상대 집중도 · 낮음 → 높음"
            : metric.regionOverlay ? "시군 면: 학생 증감률 · 원: 작은학교" : metric.kind === "region"
              ? "시군 단위"
              : `학교 단위 · ${ACTIVE_PROFILE.province.shortName} 전체 기준`}
          <span className="block">{metric.date}</span>
        </p>
        {selectedRegionSummary && <p className="mt-2 text-xs leading-relaxed text-ink-muted">{metric.summary}</p>}
        {metric.proportional && <p className="mt-2 text-xs leading-relaxed text-ink-muted">원 크기: 학교별 수치 · 최소 크기는 선택 편의를 위한 표시입니다.</p>}
        {metric.regionOverlay && <p className="mt-2 text-xs leading-relaxed text-ink-muted">● 학생 60명 이하 본교 · 주황 테두리: 신입생 0명 강조 시</p>}
        {metric.specialEducation && <p className="mt-2 text-xs leading-relaxed text-ink-muted">● 일반학교 특수학급 · ◆ 특수학교 (별도 집계)</p>}
        <p data-testid="legend-description" className="mt-3 text-xs leading-relaxed text-ink-muted">
          {metric.note}
        </p>
        {children}
        {densityUnavailable && (
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            이 기기에서는 학교별 수치로 표시합니다.
          </p>
        )}
      </div>
    </section>
  );
}
