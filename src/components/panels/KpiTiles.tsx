import type { DataBundle } from "@/lib/data/types";
import { PROVINCE_CODE } from "@/lib/geo/regions";
import { indicatorById } from "@/lib/indicators/registry";
import { deltaPrevYear, trend, valueMap } from "@/lib/stats";

/**
 * Province-wide totals stay fixed as the selected map indicator changes.
 * TopBar also uses this list to anchor its reference date to the overview.
 */
export const KPI_INDICATOR_IDS = ["students_total", "schools_total", "teachers_total", "classes_total"] as const;

const KPI_LABELS: Record<(typeof KPI_INDICATOR_IDS)[number], string> = {
  students_total: "전체 학생",
  schools_total: "전체 학교",
  teachers_total: "전체 교원",
  classes_total: "전체 학급",
};

export interface KpiTilesProps {
  indicators: DataBundle["indicators"];
  series: DataBundle["series"];
  manifest: DataBundle["manifest"];
}

function requireIndicator(id: string) {
  const def = indicatorById(id);
  if (!def) throw new Error(`KpiTiles: unknown indicator id "${id}"`);
  return def;
}

export default function KpiTiles({ indicators, series, manifest }: KpiTilesProps) {
  const latestYear = manifest.latestYear;

  return (
    <dl className="atlas-kpi-grid" aria-label="강원 전체 주요 통계">
      {KPI_INDICATOR_IDS.map((id) => {
        const def = requireIndicator(id);
        const file = indicators[id];
        const value = file ? valueMap(file).get(PROVINCE_CODE) ?? null : null;

        const seriesFile = series[id];
        const rows = seriesFile ? trend(seriesFile, PROVINCE_CODE) : [];
        const latestIdx = rows.findIndex((r) => r.year === latestYear);
        const prevYear = latestIdx > 0 ? rows[latestIdx - 1].year : null;
        const delta = seriesFile ? deltaPrevYear(seriesFile, PROVINCE_CODE, latestYear) : null;

        // Preserve a true zero change; omit comparisons only when prior data
        // is absent. Color follows the indicator's meaning, not its raw sign.
        const isWarn = delta !== null && delta > 0 && def.polarity === "higherWorse";
        const isGoodChange =
          delta !== null &&
          delta !== 0 &&
          ((def.polarity === "higherBetter" && delta > 0) || (def.polarity === "higherWorse" && delta < 0));
        const isBadChange =
          delta !== null &&
          delta !== 0 &&
          ((def.polarity === "higherBetter" && delta < 0) || (def.polarity === "higherWorse" && delta > 0));
        const deltaClass = isGoodChange ? "text-positive-text" : isBadChange ? "text-warning-text" : "text-ink-muted";
        const deltaText =
          delta === null ? "—" : delta === 0 ? "±0" : `${delta > 0 ? "▲" : "▼"} ${def.format(Math.abs(delta))}`;
        const deltaTitle = delta === 0 && prevYear !== null
          ? prevYear === latestYear - 1 ? "전년과 동일" : `${prevYear}년과 동일`
          : undefined;

        return (
          <div
            key={id}
            data-testid={`kpi-tile-${id}`}
            title={prevYear !== null ? `${prevYear} → ${latestYear}` : undefined}
            className="cyber-kpi"
          >
            <dt className="atlas-kpi-label">{KPI_LABELS[id]}</dt>
            <dd
              data-testid={`kpi-value-${id}`}
              className="atlas-kpi-value tabular-nums"
            >
              {value === null ? "—" : def.format(value)}
              {value !== null && <span className="atlas-kpi-unit">{def.unit}</span>}
            </dd>
            {delta !== null && <dd
              data-testid={`kpi-delta-${id}`}
              data-tone={isWarn ? "warn" : "neutral"}
              title={deltaTitle}
              className={`atlas-kpi-delta tabular-nums ${deltaClass}`}
            >
              {deltaText}
              <span className="atlas-kpi-comparison">
                {prevYear === latestYear - 1 ? "전년 대비" : `${prevYear}년 대비`}
              </span>
            </dd>}
            {/* Keeps the line, so that nothing below it moves while the years play. */}
            {delta === null && latestIdx === 0 && rows.length > 1 && <dd className="atlas-kpi-delta text-ink-muted">첫 조사 연도</dd>}
          </div>
        );
      })}
    </dl>
  );
}
