"use client";

import { parseAsString, useQueryState } from "nuqs";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import IssueExplorer from "@/components/panels/IssueExplorer";
import { DataAvailability, IssueAvailability } from "@/components/panels/DataAvailability";
import { useIssueData } from "@/lib/issues/useIssueData";
import { issueById } from "@/lib/issues/registry";
import { buildIssueModel } from "@/lib/issues/model";
import SchoolExplorer from "@/components/panels/SchoolExplorer";
import { filterSchools, type SchoolFilters } from "@/lib/schools/filter";
import { hasCoordinates } from "@/components/map/layers/schoolLayers";
import MapShell from "@/components/map/MapShell";
import Footer from "@/components/panels/Footer";
import { chartValueText } from "@/lib/schools/chart";
import { buildMapMetric } from "@/lib/mapMetrics";
import RegionList from "@/components/panels/RegionList";
import RegionPanel from "@/components/panels/RegionPanel";
import Timeline from "@/components/panels/Timeline";
import TopBar from "@/components/panels/TopBar";
import { useScene } from "@/components/map/useScene";
import type { Shoot } from "@/components/map/useShoot";
import { useTurnover } from "@/components/panels/useTurnover";
import SavePicture from "@/components/picture/SavePicture";
import { changeText } from "@/lib/history/change";
import { pictureCaption, type Drawn } from "@/lib/picture/caption";
import { DataProvider, useData, useRetry } from "@/lib/data/DataProvider";
import type { DataBundle } from "@/lib/data/types";
import type { RegionCode } from "@/lib/geo/regions";
import { absentSchool, factsForYear } from "@/lib/history/year";
import { useLatestData, useSchoolHistory, useYear, YearProvider } from "@/lib/history/YearProvider";
import { indicatorById } from "@/lib/indicators/registry";
import { MAP_VIEWS, useMapQuery } from "@/lib/state/urlState";

function CenteredMessage({ children }: { children: ReactNode }) {
  return (
    <div className="atlas-empty-state flex items-center justify-center px-6 text-center text-sm text-ink-muted">
      {children}
    </div>
  );
}

/**
 * Task 6, Section A.5 — DataProvider's error state: shows the underlying
 * cause (load.ts's fetchJson throws e.g. "loadBundle: failed to fetch
 * /data/regions.geojson (HTTP 404)" — filename + HTTP status already
 * embedded in the message for the common "file missing/renamed" case) and a
 * "다시 시도" button that re-runs the SAME load from scratch via
 * DataProvider's useRetry().
 */
function DataErrorMessage({ error }: { error: string }) {
  const retry = useRetry();
  return (
    <div className="atlas-empty-state flex flex-col items-center justify-center gap-3 px-6 text-center text-sm text-ink-muted">
      <p>데이터를 불러오지 못했습니다.</p>
      <p className="max-w-md text-xs text-ink-muted">{error}</p>
      <button
        type="button"
        onClick={retry}
        className="rounded bg-ink/5 px-3 py-1.5 text-ink hover:bg-ink/15"
      >
        다시 시도
      </button>
    </div>
  );
}

function DashboardInner({
  bundle,
  indicatorId,
  regionCode,
  setRegion,
  exploreRequest,
}: {
  bundle: DataBundle;
  indicatorId: string;
  regionCode: RegionCode | null;
  setRegion: (code: RegionCode | null) => void;
  exploreRequest: number;
}) {
  const def = indicatorById(indicatorId);
  if (!def) throw new Error(`Dashboard: unknown indicatorId "${indicatorId}"`);
  const {
    view: tab,
    setView: setTab,
    issueId,
    issueMetric,
    setIssue,
    setIssueMetric,
    setIndicator,
    issueLevel, compareRegion, zeroEntrants,
  } = useMapQuery();
  const [highlightedSchoolId, setHighlightedSchoolId] = useQueryState(
    "school",
    parseAsString.withOptions({ history: "push", shallow: true }),
  );
  // `bundle` is the survey on screen. The education questions exist only for the newest one.
  const latestData = useLatestData();
  const latest = latestData.status === "ready" ? latestData.bundle : bundle;
  const { years, year, fixedBecause, error: historyError } = useYear();
  const { scene } = useScene();
  const searchScope = issueId ?? "indicators";
  const [search, setSearch] = useState({
    scope: searchScope,
    name: "",
    level: "all" as SchoolFilters["level"],
  });
  const name = search.scope === searchScope ? search.name : "";
  const level = search.scope === searchScope ? search.level : "all";
  const setName = (next: string) =>
    setSearch({ scope: searchScope, name: next, level });
  const setLevel = (next: SchoolFilters["level"]) =>
    setSearch((previous) => ({
      scope: searchScope,
      name: previous.scope === searchScope ? previous.name : "",
      level: next,
    }));

  const { state: issueState, retry: retryIssues } = useIssueData(
    !!issueId ||
      tab === "issues" ||
      ["special_classes", "special_students", "zero_entrant_schools"].includes(
        indicatorId,
      ),
    latest.schools,
    latest.manifest,
  );
  // A school of another survey is only known once the yearly file is here.
  const strangeSchool = years.length > 1 && highlightedSchoolId !== null && !bundle.schools.schools.some((s) => s.id === highlightedSchoolId);
  const history = useSchoolHistory(strangeSchool);
  const facts = useMemo(() => {
    if (issueState.status !== "ready") return null;
    return history && bundle.manifest.latestYear !== latest.manifest.latestYear ? factsForYear(issueState.data, history, year) : issueState.data;
  }, [issueState, history, bundle, latest, year]);
  const issueModel = useMemo(() => {
    const definition = issueById(issueId);
    return definition && bundle.manifest.issues[definition.id].status === "available" && issueState.status === "ready"
      ? buildIssueModel(bundle, issueState.data, definition, issueMetric, issueLevel)
      : null;
  }, [issueId, issueMetric, issueState, bundle, issueLevel]);
  const mapMetric = useMemo(
    () =>
      buildMapMetric(
        bundle,
        indicatorId,
        issueModel,
        facts,
        issueId,
      ),
    [bundle, indicatorId, issueModel, facts, issueId],
  );
  const needsFacts =
    !!issueId ||
    ["special_classes", "special_students", "zero_entrant_schools"].includes(
      indicatorId,
    );
  const unavailable = issueId && bundle.manifest.issues[issueId]?.status === "unavailable"
    ? bundle.manifest.issues[issueId]
    : bundle.manifest.indicators[indicatorId];
  const unavailableReason = unavailable?.status === "unavailable" ? unavailable.reason : null;
  const metricPending = !unavailableReason && needsFacts && issueState.status !== "ready" && issueState.status !== "unavailable";
  const initiallyUnlocated = bundle.schools.schools.some((s) => s.id === highlightedSchoolId && !hasCoordinates(s));
  const [panelOpen, setPanelOpen] = useState(() => (tab !== "schools" || initiallyUnlocated) && typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches);
  const [collapsed, setCollapsed] = useState(false);
  const isSheetOpen = panelOpen && tab !== "statistics";
  const [handledExplore, setHandledExplore] = useState(0);
  if (handledExplore !== exploreRequest) {
    setHandledExplore(exploreRequest);
    setCollapsed(false);
    setPanelOpen(typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches);
  }
  const [schoolFocusNonce, setSchoolFocusNonce] = useState(0);
  const panelRef = useRef<HTMLElement>(null);
  const panelButtonRef = useRef<HTMLButtonElement>(null);
  const panelReturnFocusRef = useRef<HTMLElement | null>(null);
  const filteredSchools = useMemo(
    () =>
      filterSchools(issueModel?.schools ?? bundle.schools.schools, {
        name,
        level,
        regionCode,
      }),
    [bundle.schools, name, level, regionCode, issueModel],
  );
  const mapSchools = useMemo(() => {
    if (!issueModel) return filteredSchools;
    const base = [...issueModel.schools];
    if (issueModel.issue.id === "special-education") {
      const ids = new Set(base.map(s => s.id));
      base.push(...bundle.schools.schools.filter(s => s.level === "special" && !ids.has(s.id)));
    }
    return filterSchools(base, { name, level, regionCode: null });
  }, [issueModel, filteredSchools, bundle, name, level]);
  const selectedSchool = useMemo(() => {
    const shown = mapSchools.find((s) => s.id === highlightedSchoolId);
    if (shown || !highlightedSchoolId || !history || issueModel) return shown ?? null;
    const absent = absentSchool(latest.schools.schools, history, highlightedSchoolId, year);
    return (absent && filterSchools([absent], { name, level, regionCode })[0]) || null;
  }, [mapSchools, highlightedSchoolId, history, issueModel, latest, year, name, level, regionCode]);
  // ---- pictures of the map
  const [saving, setSaving] = useState(false);
  const [shoot, setShoot] = useState<Shoot | null>(null);
  const [live, setLive] = useState(false);
  const countsLights = scene === "light" && !issueId && mapMetric.kind !== "region" && !fixedBecause && mapMetric.unit === "명";
  const turnover = useTurnover(indicatorId, regionCode, countsLights);
  const captionOf = useCallback((drawn: Drawn, film: boolean) => {
    const change = film ? [changeText(bundle, indicatorId, regionCode, years, year) ?? ""] : [];
    if (film && drawn.world && countsLights) change.push(turnover ? `꺼진 빛 ${turnover.gone.toLocaleString("ko-KR")} · 켜진 빛 ${turnover.come.toLocaleString("ko-KR")}` : "");
    return pictureCaption({
      bundle, indicatorId, drawn, issue: issueModel, region: regionCode, compare: compareRegion, school: selectedSchool, level, name,
      change,
    });
  }, [bundle, indicatorId, regionCode, years, year, issueModel, compareRegion, selectedSchool, level, name, turnover, countsLights]);

  const lookingForSchool = strangeSchool && !history && !historyError;
  useEffect(() => {
    if (highlightedSchoolId && !selectedSchool && !lookingForSchool)
      void setHighlightedSchoolId(null, { history: "replace" });
  }, [highlightedSchoolId, selectedSchool, lookingForSchool, setHighlightedSchoolId]);

  useEffect(() => {
    if (!selectedSchool || hasCoordinates(selectedSchool) || tab === "statistics" || collapsed) return;
    if (window.matchMedia("(max-width: 1023px)").matches && !panelOpen) return;
    panelRef.current
      ?.querySelector('[aria-label="선택한 학교"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [selectedSchool, tab, collapsed, panelOpen]);

  useEffect(() => {
    if (!panelOpen && collapsed) return;
    const previous =
      panelReturnFocusRef.current ??
      (document.activeElement as HTMLElement | null);
    const opener = panelButtonRef.current;
    const shouldMoveFocus = isSheetOpen || !!panelReturnFocusRef.current;
    panelReturnFocusRef.current = null;
    if (shouldMoveFocus) {
      panelRef.current
        ?.querySelector<HTMLButtonElement>('[aria-label="패널 닫기"]')
        ?.focus();
    }
    const close = (event: KeyboardEvent) => {
      const target = event.target;
      const otherDialog = target instanceof HTMLElement && target.closest('[role="dialog"]') && !panelRef.current?.contains(target);
      if (event.key === "Escape" && !event.defaultPrevented && !otherDialog) {
        event.preventDefault();
        event.stopImmediatePropagation();
        setPanelOpen(false);
        setCollapsed(true);
      }
    };
    document.addEventListener("keydown", close, true);
    return () => {
      document.removeEventListener("keydown", close, true);
      if (shouldMoveFocus) {
        if (previous?.isConnected && previous.getClientRects().length) previous.focus();
        else opener?.focus();
      }
    };
  }, [panelOpen, isSheetOpen, collapsed]);

  useEffect(() => {
    const compact = window.matchMedia("(max-width: 1023px)");
    const resize = () => {
      setPanelOpen(compact.matches && !collapsed);
    };
    compact.addEventListener("change", resize);
    return () => compact.removeEventListener("change", resize);
  }, [collapsed]);

  const selectSchool = (id: string | null) => {
    if (issueModel && id) {
      const school = mapSchools.find(s => s.id === id);
      if (school && regionCode && school.regionCode !== regionCode) setRegion(school.regionCode as RegionCode);
    }
    setHighlightedSchoolId(id);
    setSchoolFocusNonce((n) => n + 1);
    if (id && bundle.schools.schools.some((s) => s.id === id && hasCoordinates(s))) {
      setPanelOpen(false);
      setCollapsed(true);
      requestAnimationFrame(() => document.getElementById("school-map")?.focus());
      return;
    }
    if (id) {
      setCollapsed(false);
      setPanelOpen(window.matchMedia("(max-width: 1023px)").matches);
    }
  };
  const changeFilters = (filters: SchoolFilters) => {
    setName(filters.name);
    setLevel(filters.level);
    if (filters.regionCode !== regionCode)
      setRegion(filters.regionCode as RegionCode | null);
  };
  const showStatistics = (code: RegionCode) => {
    setRegion(code);
    setTab("statistics", { preserveIssue: !!issueModel });
    setCollapsed(false);
    setPanelOpen(window.matchMedia("(max-width: 1023px)").matches);
  };

  return (
    <div className="atlas-workspace min-h-0 min-w-0">
      <span
        aria-live="polite"
        className="sr-only"
        data-testid="indicator-announcement"
      >{`지표 변경: ${mapMetric.title}`}</span>
      <div className="atlas-stage">
        {isSheetOpen && (
          <button
            type="button"
            aria-label="패널 바깥 닫기"
            onClick={() => { setPanelOpen(false); setCollapsed(true); }}
            className="cyber-explorer-backdrop lg:hidden"
          />
        )}
        <aside
          ref={panelRef}
          data-map-obstacle="panel"
          data-open={!collapsed}
          aria-label="학교 탐색 및 시군 통계"
          role={isSheetOpen ? "dialog" : undefined}
          aria-modal={isSheetOpen ? true : undefined}
          onKeyDown={(event) => {
            if (!isSheetOpen || event.key !== "Tab") return;
            const items = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>(
                'button, input, select, a[href], summary, [tabindex="0"]',
              ),
            ).filter(
              (el) =>
                el.getClientRects().length &&
                el.tabIndex >= 0 &&
                !el.hasAttribute("disabled"),
            );
            const first = items[0],
              last = items[items.length - 1];
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }}
          className={`cyber-explorer cyber-frame ${tab === "statistics" ? "atlas-statistics-panel" : ""} ${panelOpen || (tab === "statistics" && !collapsed) ? "flex" : "hidden"} ${collapsed ? "lg:hidden" : "lg:flex"} flex-col`}
        >
          <div className="atlas-panel-tabs flex shrink-0 items-center gap-1 border-b border-line px-3 py-2">
            <div
              role="tablist"
              aria-label="탐색 유형"
              className="flex flex-1 gap-1"
            >
              {MAP_VIEWS.map((value, index) => (
                <button
                  type="button"
                  role="tab"
                  id={`tab-${value}`}
                  aria-controls={`panel-${value}`}
                  aria-selected={tab === value}
                  tabIndex={tab === value ? 0 : -1}
                  key={value}
                  onClick={() => setTab(value)}
                  onKeyDown={(event) => {
                    if (
                      ["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                        event.key,
                      )
                    ) {
                      event.preventDefault();
                      const next =
                        event.key === "Home"
                          ? MAP_VIEWS[0]
                          : event.key === "End"
                            ? MAP_VIEWS[MAP_VIEWS.length - 1]
                            : MAP_VIEWS[
                                (index +
                                  (event.key === "ArrowRight"
                                    ? 1
                                    : MAP_VIEWS.length - 1)) %
                                  MAP_VIEWS.length
                              ];
                      setTab(next);
                      document.getElementById(`tab-${next}`)?.focus();
                    }
                  }}
                  className={`min-h-11 rounded-lg px-3 text-sm ${tab === value ? "bg-accent-soft font-semibold text-accent-text" : "text-ink-muted hover:bg-paper"}`}
                >
                  {value === "schools"
                    ? "학교 탐색"
                    : value === "issues"
                      ? "교육문제"
                      : "시군 통계"}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-label="패널 닫기"
              onClick={() => {
                setPanelOpen(false);
                setCollapsed(true);
              }}
              className="min-h-11 min-w-11 rounded-lg text-ink-muted hover:bg-paper"
            >
              ✕
            </button>
          </div>
          <div
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
            role="tabpanel"
            id={`panel-${tab}`}
            aria-labelledby={`tab-${tab}`}
          >
            {tab === "schools" ? (
              <SchoolExplorer
                metric={mapMetric}
                schools={filteredSchools}
                filters={{ name, level, regionCode }}
                onFilters={changeFilters}
                selectedSchoolId={highlightedSchoolId}
                selectedSchool={selectedSchool && !hasCoordinates(selectedSchool) ? selectedSchool : null}
                onSelect={selectSchool}
                onStatistics={showStatistics}
              />
            ) : tab === "issues" ? (
              issueState.status === "unavailable" || (issueId && bundle.manifest.issues[issueId]?.status === "unavailable") ? (
                <IssueAvailability manifest={bundle.manifest} selected={issueId} onSelect={setIssue} />
              ) : issueState.status === "ready" ? (
                <IssueExplorer
                  bundle={bundle}
                  data={issueState.data}
                  model={issueModel}
                  issueId={issueId}
                  region={regionCode}
                  schools={filteredSchools}
                  selectedSchool={selectedSchool}
                  onIssue={(id) => {
                    setHighlightedSchoolId(null);
                    setIssue(id);
                  }}
                  onMetric={(metric) => {
                    setHighlightedSchoolId(null);
                    setIssueMetric(metric);
                  }}
                  onRegion={setRegion}
                  onSchool={selectSchool}
                  onStatistics={showStatistics}
                  onSearch={(code) => {
                    setName("");
                    setLevel("all");
                    setRegion(code);
                    setTab("schools", { preserveIssue: !!issueModel });
                  }}
                />
              ) : issueState.status === "error" ? (
                <div role="alert" className="space-y-3 text-sm">
                  <p>{issueState.message}</p>
                  <button
                    className="min-h-11 rounded border border-line px-3"
                    onClick={retryIssues}
                  >
                    다시 시도
                  </button>
                </div>
              ) : (
                <p role="status" className="py-8 text-sm text-ink-muted">
                  교육문제 자료 불러오는 중…
                </p>
              )
            ) : (
              <>
                {issueModel ? (
                  <section
                    aria-label="선택 지표 시군 비교"
                    className="space-y-3"
                  >
                    <h2 className="font-semibold">{issueModel.title}</h2>
                    <p className="text-xs text-ink-muted">
                      {issueModel.date} · 시군 전체 집계
                    </p>
                    <p className="text-sm">{issueModel.provinceText}</p>
                    <ul className="space-y-1">
                      {issueModel.regions.map((row) => (
                        <li key={row.code}>
                          <button
                            className="flex min-h-11 w-full items-center justify-between rounded border border-line p-3 text-sm aria-pressed:bg-accent-soft"
                            aria-pressed={regionCode === row.code}
                            onClick={() => setRegion(row.code)}
                          >
                            <span>
                              {
                                bundle.regions.features.find(
                                  (f) => f.properties.code === row.code,
                                )?.properties.name
                              }
                            </span>
                            <span>{row.text}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-ink-muted">{issueModel.note}</p>
                  </section>
                ) : regionCode ? (
                  <RegionPanel
                    bundle={bundle}
                    highlightedSchoolId={highlightedSchoolId}
                    onHighlightSchool={selectSchool}
                    showSchools={false}
                  />
                ) : (
                  <RegionList bundle={bundle} />
                )}
                <footer
                  role="contentinfo"
                  aria-label="데이터 출처"
                  className="mt-4"
                >
                  <Footer manifest={bundle.manifest} />
                </footer>
              </>
            )}
          </div>
        </aside>
        <main inert={isSheetOpen || undefined} className="atlas-map-region relative min-h-0 min-w-0" aria-label="강원 교육 현황 지도">
          <div className="atlas-map-toolbar">
            <h2>{indicatorId === "students_total" && !issueId ? "학생 분포" : mapMetric.title}</h2>
            <span className="atlas-map-unit">{mapMetric.kind === "region" ? "시군 단위" : "학교 단위"}</span>
            <Timeline bundle={bundle} counts={turnover} held={saving} />
            <button type="button" className="atlas-save-button" aria-label="지도 저장" title="지도를 그림이나 영상으로 저장" aria-haspopup="dialog"
              disabled={!live || metricPending || !!unavailableReason} onClick={() => setSaving(true)}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v7.5M4.8 6.6 8 9.8l3.2-3.2M2.5 13.5h11" /></svg>
              <span>저장</span>
            </button>
          </div>
          <div className="atlas-map-content">
          <MapShell
            mapMetric={mapMetric}
            indicatorId={indicatorId}
            selectedCode={regionCode}
            onSelect={setRegion}
            highlightedSchoolId={highlightedSchoolId}
            onHighlightSchool={selectSchool}
            onSchoolStatistics={showStatistics}
            schools={mapSchools}
            selectedSchool={selectedSchool}
            compareCode={compareRegion}
            emphasizeZero={zeroEntrants}
            schoolFocusNonce={schoolFocusNonce}
            shoot={shoot}
            onLive={setLive}
            issueModel={issueModel}
            schoolFacts={facts}
            statisticsVisible={
              tab === "statistics" || mapMetric.kind === "region" || !!mapMetric.regionOverlay
            }
            interactionBlocked={isSheetOpen}
          />
          {metricPending && (
            <div
              role="status"
              className="absolute inset-0 z-20 flex items-center justify-center bg-surface/90 p-6 text-sm"
            >
              {issueState.status === "error" ? (
                <div>
                  <p>선택 지표 자료를 불러오지 못했습니다.</p>
                  <button className="min-h-11 underline" onClick={retryIssues}>
                    다시 시도
                  </button>
                </div>
              ) : (
                "선택한 교육지표 자료를 불러오는 중…"
              )}
            </div>
          )}
          {unavailableReason && <div role="status" className="atlas-map-notice absolute z-20 rounded-lg border border-line bg-paper p-4 text-sm"><p>자료 미제공 · {unavailableReason}</p><button type="button" onClick={() => setIndicator("students_total")} className="mt-3 border border-line bg-surface px-3 text-sm text-accent-text">학생 분포로 돌아가기</button></div>}
          <button
            ref={panelButtonRef}
            type="button"
            onClick={(event) => {
              panelReturnFocusRef.current = event.currentTarget;
              setPanelOpen(window.matchMedia("(max-width: 1023px)").matches);
              setCollapsed(false);
            }}
            data-map-obstacle="explore"
            className="cyber-explore-button cyber-frame min-h-11 px-3 text-sm font-medium"
            aria-expanded={panelOpen || !collapsed}
          >
            학교·통계
          </button>
          {selectedSchool && !hasCoordinates(selectedSchool) && (
            <button
              type="button"
              aria-label={`${selectedSchool.name} 학교 정보 보기`}
              onClick={(event) => {
                panelReturnFocusRef.current = event.currentTarget;
                setPanelOpen(window.matchMedia("(max-width: 1023px)").matches);
                if (tab !== "issues") setTab("schools");
                requestAnimationFrame(() =>
                  panelRef.current
                    ?.querySelector('[aria-label="선택한 학교"]')
                    ?.scrollIntoView({ block: "nearest" }),
                );
              }}
              className={`${panelOpen ? "hidden" : ""} absolute bottom-4 left-16 right-3 z-10 rounded-xl border border-accent/30 bg-surface p-3 text-left text-sm shadow-lg lg:hidden`}
            >
              <span className="font-semibold">{selectedSchool.name}</span>
              <span className="ml-2 text-xs text-ink-muted">
                학교 정보 보기
              </span>
              {mapMetric.kind !== "region" && (
                <span className="block text-xs text-ink-muted">
                  {mapMetric.title} ·{" "}
                  {chartValueText(
                    mapMetric.value(selectedSchool),
                    mapMetric.unit,
                  )}
                </span>
              )}
            </button>
          )}
          </div>
        </main>
      </div>
      <SavePicture open={saving} onOpenChange={setSaving} onShoot={setShoot} captionOf={captionOf} />
      <div className="atlas-page-note"><span>{bundle.schools.referenceDate.stats} 기준 · {bundle.schools.source.stats.name}</span><span>개인 업무 참고용 / 교육청 공식 서비스 아님</span></div>
    </div>
  );
}

function DashboardBody() {
  // URL is the source of truth for indicatorId (nuqs) — this replaces Task
  // 2's local useState. Called unconditionally here (not inside the
  // status === "ready" branch below), so the URL is established immediately
  // and TopBar (rendered regardless of load status) always has it.
  const { indicatorId, regionCode, setRegion } = useMapQuery();
  const state = useData();
  const [exploreRequest, setExploreRequest] = useState(0);
  const bundle = state.status === "ready" ? state.bundle : null;

  return (
    <div className="cyber-shell bg-paper text-ink">
      <TopBar indicatorId={indicatorId} bundle={bundle} preparing={state.status === "preparing"} onExploreIssues={() => setExploreRequest(n => n + 1)} />
      {state.status === "loading" && (
        <CenteredMessage>데이터 불러오는 중…</CenteredMessage>
      )}
      {state.status === "error" && <DataErrorMessage error={state.error} />}
      {state.status === "preparing" && <DataAvailability manifest={state.manifest} />}
      {state.status === "ready" && (
        <DashboardInner
          bundle={state.bundle}
          exploreRequest={exploreRequest}
          indicatorId={indicatorId}
          regionCode={regionCode}
          setRegion={setRegion}
        />
      )}
    </div>
  );
}

export default function Dashboard() {
  return (
    <DataProvider>
      <YearProvider>
        <DashboardBody />
      </YearProvider>
    </DataProvider>
  );
}
