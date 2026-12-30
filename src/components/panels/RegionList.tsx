"use client";

import { regionColorScale } from "@/lib/colors";
import type { DataBundle } from "@/lib/data/types";
import { regionName } from "@/lib/geo/regions";
import { useYearOfChart } from "@/lib/history/YearProvider";
import { indicatorById } from "@/lib/indicators/registry";
import { regionRankList } from "@/lib/selection";
import { displayLabel, rank, valueMap } from "@/lib/stats";
import { useMapQuery } from "@/lib/state/urlState";
import TimeSeriesChart from "@/components/ui/TimeSeriesChart";
import { PROVINCE_CODE } from "@/lib/geo/regions";
import { ACTIVE_PROFILE } from "@/lib/profiles";
import { trend } from "@/lib/stats";

export interface RegionListProps {
  bundle: Pick<DataBundle, "indicators" | "series">;
}

function rgbCss([r, g, b]: readonly number[]): string {
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * The right panel's unselected state: every 시군, ranked by the current
 * indicator (largest value first), each a full-width button. Self-contained
 * like IndicatorMenu — reads `indicatorId` and writes `region` itself via
 * useMapQuery(), so Dashboard only needs to pass the loaded data bundle.
 */
export default function RegionList({ bundle }: RegionListProps) {
  const { indicatorId, setRegion, setIndicator } = useMapQuery();
  const yearOfChart = useYearOfChart();

  const def = indicatorById(indicatorId);
  if (!def) throw new Error(`RegionList: unknown indicatorId "${indicatorId}"`);

  const file = bundle.indicators[indicatorId];
  const map = valueMap(file);
  const label = displayLabel(def, bundle.series);
  const ranks = rank(map);
  const orderedCodes = regionRankList(map);
  const { colorOf } = regionColorScale(bundle, def);
  const provinceTrend = bundle.series[indicatorId] ? trend(bundle.series[indicatorId], PROVINCE_CODE) : [];

  return (
    <div>
      <div className="mb-5">
        <h2 className="text-xl font-semibold tracking-tight">시군별 현황</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">시군을 클릭하거나 목록에서 선택하세요</p>
      </div>
      <p className="mb-3 text-[13px] font-medium text-ink-muted">{label} 기준</p>
      <ul className="divide-y divide-line/70">
        {orderedCodes.map((code) => {
          const value = map.get(code);
          const r = ranks.get(code);
          const [cr, cg, cb] = colorOf(code);
          return (
            <li key={code}>
              <button
                type="button"
                onClick={() => setRegion(code)}
                className="flex min-h-12 w-full items-center gap-2.5 rounded-md px-2 py-3 text-left transition-colors hover:bg-surface"
              >
                <span
                  aria-hidden
                  className="h-3 w-3 shrink-0 rounded-sm ring-1 ring-inset ring-ink/10"
                  style={{ backgroundColor: rgbCss([cr, cg, cb]) }}
                />
                <span className="flex-1 truncate text-sm font-medium text-ink">{regionName(code)}</span>
                <span className="shrink-0 text-[13px] font-semibold tabular-nums text-ink">
                  {value === null || value === undefined ? "자료 없음" : def.format(value)}
                </span>
                <span className="w-8 shrink-0 text-right text-xs tabular-nums text-ink-muted">
                  {r !== undefined ? `${r}위` : "–"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <details className="mt-5 border-t border-line pt-3" data-testid="region-list-trend">
        <summary className="min-h-10 cursor-pointer text-[13px] font-medium text-ink-muted">강원 전체 연도별 추이</summary>
        <TimeSeriesChart
          key={indicatorId}
          data={provinceTrend}
          label={label}
          place={`${ACTIVE_PROFILE.province.shortName} 전체`}
          unit={def.unit}
          format={def.format}
          {...yearOfChart}
          onShowStudents={indicatorId === "students_change_5y" ? () => setIndicator("students_total") : undefined}
        />
      </details>
    </div>
  );
}
