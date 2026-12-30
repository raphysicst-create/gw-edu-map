"use client";

import type { DataBundle } from "@/lib/data/types";
import { ACTIVE_PROFILE } from "@/lib/profiles";
import { useMapQuery, type MapPanelView } from "@/lib/state/urlState";

import IndicatorMenu from "./IndicatorMenu";
import KpiTiles, { KPI_INDICATOR_IDS } from "./KpiTiles";
import MetricCommandRail from "./MetricCommandRail";

export interface TopBarProps {
  indicatorId: string;
  onExploreIssues?: () => void;
  bundle: DataBundle | null;
  preparing?: boolean;
}

const VIEWS: { id: MapPanelView; label: string }[] = [
  { id: "schools", label: "학교 탐색" },
  { id: "issues", label: "교육문제" },
  { id: "statistics", label: "시군 통계" },
];

function SkeletonBar({ className }: { className: string }) {
  return <div aria-hidden className={`animate-pulse rounded bg-ink/10 ${className}`} />;
}

/** One shared navigation for the desktop sidebar and mobile tab strip. */
export default function TopBar({ bundle, onExploreIssues, preparing = false }: TopBarProps) {
  const query = useMapQuery();
  // This date belongs to the fixed province-wide KPIs. A selected map
  // indicator can have a different reference date (for example 폐교).
  const kpiFile = bundle?.indicators[KPI_INDICATOR_IDS[0]];

  return (
    <div className="cyber-command" data-map-obstacle="header">
      <header className="cyber-header atlas-header">
        <span className="cyber-brand">{ACTIVE_PROFILE.province.name} 교육지도</span>
        <a className="atlas-header-context" href="https://blog.naver.com/raphysicst" target="_blank" rel="noopener noreferrer">https://blog.naver.com/raphysicst</a>
        <div className="atlas-header-meta">
          {bundle?.manifest.releaseStatus === "limited" && (
            <span className="atlas-release-status">일부 자료 공개</span>
          )}
          <span data-testid="topbar-reference-date" className="atlas-reference-date tabular-nums">
            {bundle && kpiFile ? `기준 ${kpiFile.referenceDate}` : preparing ? "자료 준비 중" : <SkeletonBar className="h-4 w-24" />}
          </span>
        </div>
      </header>

      <aside className="atlas-sidebar" aria-label="교육지도 탐색">
        <div className="atlas-sidebar-label">탐색</div>
        <nav className="atlas-primary-nav" aria-label="주요 탐색">
          {VIEWS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={query.view === id}
              onClick={() => {
                query.setView(id);
                onExploreIssues?.();
              }}
            >
              <span>{label}</span>
              <span className="atlas-nav-indicator" aria-hidden="true" />
            </button>
          ))}
        </nav>

        {bundle && (
          <>
            <div className="atlas-metric-scroll">
              <MetricCommandRail />
            </div>
            <div className="atlas-all-indicators">
              <IndicatorMenu series={bundle.series} />
            </div>
          </>
        )}
        <div className="atlas-sidebar-scope">
          <strong>{ACTIVE_PROFILE.province.name}</strong>
          <span>18개 시군 · 초·중·고·특수학교</span>
        </div>
      </aside>

      <section className="atlas-overview" aria-label="강원 교육 현황">
        <div className="atlas-overview-heading">
          <div>
            <h1>지역별 교육 현황</h1>
            <p>강원 18개 시군의 학교와 교육 여건을 살펴보세요.</p>
          </div>
          {bundle && <span className="atlas-year">{bundle.manifest.latestYear}년 통계</span>}
        </div>
        <div className="cyber-kpi-rail">
          {bundle ? (
            <KpiTiles indicators={bundle.indicators} series={bundle.series} manifest={bundle.manifest} />
          ) : preparing ? (
            <p className="py-5 text-sm text-ink-muted">공식 자료를 확인하고 있습니다. 확인된 지표부터 공개합니다.</p>
          ) : (
            <div className="grid grid-cols-2 gap-5 py-5 md:grid-cols-4" aria-hidden>
              {Array.from({ length: 4 }).map((_, i) => <SkeletonBar key={i} className="h-20" />)}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
