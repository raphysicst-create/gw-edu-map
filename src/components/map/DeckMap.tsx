"use client";

import { ACTIVE_PROFILE } from "@/lib/profiles";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  schoolChartMetric,
  chartValueText,
} from "@/lib/schools/chart";
import { makeDensityLayer, makeSpecialSchoolLayer, supportsDensity } from "./layers/metricLayers";
import MetricLegend from "@/components/panels/MetricLegend";
import { buildMapMetric, type MapMetricSpec } from "@/lib/mapMetrics";
import DeckGL from "@deck.gl/react";
import { ScatterplotLayer } from "@deck.gl/layers";
import type { DeckGLRef } from "@deck.gl/react";
import { Deck, MapView, WebMercatorViewport } from "@deck.gl/core";
import type {
  LayersList,
  PickingInfo,
  MapViewState,
  ViewStateChangeParameters,
  Viewport,
} from "@deck.gl/core";
import { LightTheme, ResetViewWidget, ZoomWidget } from "@deck.gl/widgets";
import "@deck.gl/widgets/stylesheet.css";

import {
  isRegionCode,
  regionName,
  REGION_CODES,
  type RegionCode,
} from "@/lib/geo/regions";
import { declutterLabels, type LabelCandidate } from "./declutterLabels";
import type { EducationIssuesFile, IssueMapModel, IssueResource } from "@/lib/issues/types";
import type { School } from "@/lib/schools/types";
import { readEmdPref, writeEmdPref } from "@/components/map/emdPref";
import { readBasemapPref, writeBasemapPref } from "@/components/map/basemapPref";
import { CONTROLLER, VIEW_LIMITS } from "@/components/map/camera";
import type { MapViewport } from "@/components/world/cameraSync";
import { marksFor, placeKey } from "@/components/world/marks";
import { nightMetric } from "@/components/world/nightMetric";
import { pillarAt, ramp, STREET_FROM, STREET_TO } from "@/components/world/scale";
import { useWorld } from "@/components/world/useWorld";
import WorldCanvas, { type WorldHandle } from "@/components/world/WorldCanvas";
import { ZoomFade } from "@/components/world/ZoomFade";
import { scenePitch } from "./scene";
import { useScene } from "./useScene";
import { useShoot, type Shoot } from "./useShoot";
import {
  makeBasemapWashLayer,
  makeBasemapLayer,
  makeOpenStreetMapLayer,
  type BasemapStatus,
} from "@/components/map/layers/basemapLayer";
import { makeEmdBoundaryLayer } from "@/components/map/layers/emdLayer";
import { makeRegionLabelLayer } from "@/components/map/layers/labelLayer";
import {
  hasCoordinates,
  makeSchoolLabelsLayer,
} from "@/components/map/layers/schoolLayers";
import { makeSchoolTooltip, makeTooltip } from "@/components/map/tooltip";
import MapOverlay, { type MapOverlayItem } from "@/components/map/MapOverlay";
import SchoolHud from "@/components/map/SchoolHud";
import { HUD_THEME, THEME } from "@/lib/theme";
import { useHudLayout } from "./useHudLayout";
import { useCamera } from "@/components/map/useCamera";
import { GANGWON_EXTERNAL_MAPS } from "@/lib/profiles/external-maps";
import { useEmdBoundaries } from "@/components/map/useEmdBoundaries";
import { useFontGate } from "@/components/map/useFontGate";
import { useRegionKeyboardNav } from "@/components/map/useRegionKeyboardNav";
import { useBundle } from "@/lib/data/DataProvider";
import { indicatorById } from "@/lib/indicators/registry";
import {
  collisionPriorityFromRank,
  displayLabel,
  rank,
  valueMap,
} from "@/lib/stats";
import {
  makeLinesOf,
  formatWithUnit,
  schoolTooltipLines,
} from "@/lib/tooltipText";
import { regionRankList, selectionAnnouncement } from "@/lib/selection";
import { useReducedMotion } from "@/lib/useReducedMotion";
import {
  makeFlatRegionsLayer,
  makeFlatSchoolsLayer,
  makeGeographyLayer,
} from "@/components/map/layers/flatMapLayers";

/** Room kept free above the land of the light map for what stands in the north. */
const LIGHT_HEADROOM = { desktop: 56, phone: 44 };
/** From this zoom on single lights stand far enough apart to be pressed without choosing a 시군 first. */
const PRESS_LIGHTS_FROM = 9.6;
/** Tiles are fetched a little before they become visible over the land of the light map. */
const TILES_FROM = STREET_FROM - 1;
/** Streets are darkened by multiplying, which keeps roads and rivers in the picture. */
const NIGHT_TINT: [number, number, number] = [88, 112, 124];
const STREET_FADE = [new ZoomFade({ from: STREET_FROM, to: STREET_TO })];
const TERRAIN_ATTRIBUTION = "지형: Mapzen(USGS·NOAA) 가공";
/** Without a level of its own, the map lets the lights in between its canvas and its buttons. */
const BETWEEN = { zIndex: "auto" };

/** onViewStateChange 스로틀 간격(ms). */
const ZOOM_THROTTLE_MS = 100;

// e2e-only bridge (see e2e/select-region.spec.ts): only ever written when
// NEXT_PUBLIC_E2E=1 (a build-time-inlined env var — see playwright.config.ts's
// webServer.env), never read/written in normal production use.
//
// `events` — CI Linux fix (ci-linux-fixes branch): a small ring of recent
// region-click/pick attempts (handleRegionClick/handleDeckClick below), so
// e2e/select-region.spec.ts's canvas-click test can dump *why* a click
// didn't select a region (never picked at all vs. picked-then-lost) instead
// of only ever seeing the URL's end state.
//
// `selectRegion` — CI Linux fix: exposes handleRegionClick directly. CI runs
// 35542371166 and 35544350592 showed `events` staying completely empty
// (not even a "miss" deck-click) across 6+ synthetic mouse down/up attempts
// spanning 2 separate page loads, even with every readiness gate already
// satisfied — i.e. mjolnir.js's tap gesture recognizer never fires deck.gl's
// onClick at all for the lifetime of some Linux+swiftshader page sessions.
// The canvas-click e2e test uses this to drive the SAME selection codepath
// on Linux CI, so the URL/panel/Esc assertions still exercise the real
// feature there — only the unreliable synthetic gesture is bypassed, never
// the coverage (see the test's own comment for the full reasoning).
declare global {
  interface Window {
    __jbmap?: {
      deck: Deck;
      events?: JbmapEvent[];
      selectRegion?: (code: string) => void;
    };
  }
}

interface JbmapEvent {
  /** "region-click": the regions/region-islands layer's own onClick fired (always a hit, some region code). "deck-click": DeckGL's top-level onClick fired (every click, hit or miss — `picked` distinguishes). */
  type: "region-click" | "deck-click";
  code?: string;
  picked: boolean;
  t: number;
}

const E2E = process.env.NEXT_PUBLIC_E2E === "1";
function recordE2eEvent(event: JbmapEvent) {
  if (!E2E || typeof window === "undefined" || !window.__jbmap) return;
  (window.__jbmap.events ??= []).push(event);
}

// NEXT_PUBLIC_* vars are inlined into the client bundle at build time, so
// this never changes at runtime — no point re-reading it per render. Empty
// string (Next.js's own behavior for an unset NEXT_PUBLIC_* var at runtime,
// vs. simply undefined at build time) is treated the same as "no key" by
// every `VWORLD_KEY &&` gate below.
const VWORLD_KEY = GANGWON_EXTERNAL_MAPS.basemap ? process.env.NEXT_PUBLIC_VWORLD_KEY : undefined;

/** Task C — shown under the "배경 지도" MapOverlay control while the basemap is not `off`. No "기준일" word, no date string — those two specifically break e2e/closed-schools.spec.ts's footer-source assertions and tests/components/Footer.test.tsx's 기준일 count (see task-C-brief.md). */
const BASEMAP_ATTRIBUTION = "배경지도 © 국토교통부 브이월드(VWorld)";

function nameOf(code: string): string {
  return isRegionCode(code) ? regionName(code) : code;
}

const VIEW = new MapView();

// 추가 요구 #4: 16px margin (deck.gl/widgets' own default is 12px);
// The light widget theme matches the paper atlas panels.
// A MODULE constant,
// not an inline object literal inside the component — Task 6, Section C.3
// ("widgetThemeStyle 등 매 렌더 새 객체를 모듈 상수로"): an inline literal would be
// a NEW object reference every render, pointlessly changing the wrapper
// div's `style` prop identity every time.
const WIDGET_THEME_STYLE: CSSProperties = {
  ...LightTheme,
  "--widget-margin": "16px",
  "--button-size": "46px",
  "--button-corner-radius": `${HUD_THEME.radius}px`,
  "--button-background": HUD_THEME.panelFill,
  "--button-stroke": HUD_THEME.border,
  "--button-icon-idle": THEME.inkMuted,
  "--button-icon-hover": THEME.accent,
  "--button-shadow": "0 2px 8px rgba(37,55,46,.06)",
} as CSSProperties;

export interface DeckMapProps {
  mapMetric?: MapMetricSpec;
  compareCode?: RegionCode | null;
  emphasizeZero?: boolean;
  issueModel?: IssueMapModel | null;
  schoolFacts?: EducationIssuesFile | null;
  schools?: School[];
  /** The chosen school, also in a survey it is not part of. Without it the map looks among the schools of the bundle. */
  selectedSchool?: School | null;
  schoolFocusNonce?: number;
  /** Set while a picture or a film of the map is taken. */
  shoot?: Shoot | null;
  /** Whether there is a map that can be drawn. */
  onLive?: (live: boolean) => void;
  statisticsVisible?: boolean;
  interactionBlocked?: boolean;
  indicatorId: string;
  /** Selection truth lives in the URL (useMapQuery().regionCode) — DeckMap only renders/reacts to it. */
  selectedCode: RegionCode | null;
  /** Called with a region code on click/keyboard selection, or null to deselect (Esc / empty-space click). */
  onSelect: (code: RegionCode | null) => void;
  /** The currently-highlighted school (map point click / RegionPanel row click), or null. Task 4B — owned by Dashboard (not the URL), mirrored by RegionPanel's row highlight. */
  highlightedSchoolId: string | null;
  /** Called with a school id to highlight it, or null to clear. DeckMap itself handles the "click the same point again -> clear" toggle before calling this. */
  onHighlightSchool: (id: string | null, origin?: "map") => void;
  onSchoolStatistics?: (code: RegionCode) => void;
}

export default function DeckMap({
  indicatorId,
  selectedCode,
  onSelect,
  highlightedSchoolId,
  onHighlightSchool,
  onSchoolStatistics,
  schools,
  selectedSchool: chosenSchool,
  schoolFocusNonce = 0,
  shoot = null,
  onLive,
  statisticsVisible = false,
  interactionBlocked = false,
  issueModel = null,
  schoolFacts = null,
  mapMetric,
  compareCode = null,
  emphasizeZero = false,
}: DeckMapProps) {
  const bundle = useBundle();
  const { scene: wantedScene, setScene } = useScene();
  const [mobile, setMobile] = useState(
    () => window.matchMedia("(max-width: 767px)").matches,
  );
  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setMobile(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [settings, setSettings] = useState({ schoolId: highlightedSchoolId, open: false });
  const settingsOpen = settings.schoolId === highlightedSchoolId && settings.open;
  const setSettingsOpen = useCallback((open: boolean) => setSettings({ schoolId: highlightedSchoolId, open }), [highlightedSchoolId]);
  const selectedSchool = chosenSchool !== undefined ? chosenSchool :
    bundle.schools.schools.find((s) => s.id === highlightedSchoolId) ?? null;
  const containerRef = useRef<HTMLDivElement>(null);
  const hudLayout = useHudLayout(containerRef);
  const reduceMotion = useReducedMotion();
  const world = useWorld(wantedScene === "light", reduceMotion);
  // A device that cannot draw the light map gets the flat one at the same address.
  const lightOn = world.on, scene = lightOn ? "light" : "flat";
  const cameraInsets = useMemo(() => {
    if (!hudLayout) return null;
    const { insets } = hudLayout;
    if (!lightOn) return insets;
    // The tilted land is wider than the flat one and would reach under the zoom buttons of a phone.
    return mobile ? { ...insets, top: insets.top + LIGHT_HEADROOM.phone, left: insets.left + (selectedCode ? 48 : 24) } : { ...insets, top: insets.top + LIGHT_HEADROOM.desktop };
  }, [hudLayout, lightOn, mobile, selectedCode]);
  const deckRef = useRef<DeckGLRef | null>(null);
  const clickGestureRef = useRef<{ x: number; y: number; id: number; moved: boolean; handled: boolean } | null>(null);
  const mapReadyRef = useRef(false);
  const lastLabelViewportKey = useRef("");
  const lastLabelUpdateTime = useRef(0);
  const labelUpdateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (labelUpdateTimer.current) clearTimeout(labelUpdateTimer.current);
    },
    [],
  );
  const [labelViewport, setLabelViewport] =
    useState<WebMercatorViewport | null>(null);
  const labelsReadyRef = useRef(false);

  // Task 6, Section A.4 — reduced-motion: zeroes both the camera's
  // transitionDuration (useCamera) and every layer's own `transitions`
  // (regionLayers/labelLayer/schoolLayers' `transitionDuration` option)
  // below, when `prefers-reduced-motion: reduce` is set.
  // Task 6, "현재 코드 상태" — camera state/effects/flyTo live in useCamera
  // now (split out of this file with no intended behavior change); `regions`
  // (not `regionsMain`) is deliberately what's handed in — `properties.bbox`
  // already spans a region's FULL original geometry (mainland + islands), so
  // the camera never clips an island out of frame.
  const { overview, cameraViewState, reselect, rememberViewState } = useCamera(
    containerRef,
    bundle.regions,
    mapMetric?.kind === "region" && !selectedSchool ? null : selectedCode,
    reduceMotion,
    selectedSchool,
    schoolFocusNonce,
    scene,
    mobile,
    cameraInsets,
  );

  // Native context loss is not forwarded to onError by every deck.gl version.
  // Capture on the persistent parent: the canvas is created asynchronously,
  // and webglcontextlost does not bubble. Cleanup also covers Strict Mode.
  const [heatmapSupported, setHeatmapSupported] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onLost = (event: Event) => {
      // The canvas of the light map reports its own loss, which only ends the light map.
      if ((event.target as Element).id === "world-canvas") return;
      event.preventDefault();
      setContextLost(true);
    };
    container.addEventListener("webglcontextlost", onLost, true);
    return () => container.removeEventListener("webglcontextlost", onLost, true);
  }, []);
  const handleDeckError = useCallback((error: Error) => {
    if (error.message.toLowerCase().includes("context")) {
      setContextLost(true);
    } else {
      console.error(error);
    }
  }, []);

  const mapCharset = useMemo(
    () =>
      bundle.charset +
      (issueModel ? issueModel.regions.map((row) => row.text).join("") : ""),
    [bundle.charset, issueModel],
  );
  const { fontReady, fontFamily } = useFontGate(mapCharset);
  // Mirrored into a ref so handleAfterRender (a stable, []-deps callback —
  // see its own comment) can read the LATEST fontReady without itself
  // becoming a new function every time fontReady flips.
  //
  // CI Linux fix (ci-linux-fixes branch, see ci-fix-report.md) — MUST be
  // useLayoutEffect, not useEffect: @deck.gl/react's own <DeckGL> forwards
  // the `layers` prop (which depends on `fontReady`, below) to the
  // underlying Deck instance from ITS OWN layout effect (confirmed:
  // node_modules/@deck.gl/react/dist/deckgl.js uses
  // useIsomorphicLayoutEffect/useLayoutEffect). React flushes ALL layout
  // effects for a commit synchronously, in tree order, before the browser
  // can paint or run a requestAnimationFrame callback — so a layout effect
  // here is guaranteed to update fontReadyRef.current no later than
  // DeckGL's own layout effect pushes the labeled `layers` into deck.
  // A plain (passive) useEffect is NOT guaranteed that ordering: passive
  // effects are flushed via a separate, later (MessageChannel-scheduled)
  // pass, leaving a real window where deck.gl's next render frame could
  // fire — and handleAfterRender read fontReadyRef.current as still false
  // — before this ref updates, silently skipping data-labels-ready on the
  // first labeled frame (the same bug class the rest of this file's CI
  // fixes exist to close, just from the other direction).
  const fontReadyRef = useRef(fontReady);
  useLayoutEffect(() => {
    fontReadyRef.current = fontReady;
  }, [fontReady]);

  // Track zoom for administrative boundaries while keeping the camera uncontrolled.
  const [zoom, setZoom] = useState<number>(VIEW_LIMITS.minZoom);
  const lastZoomUpdateRef = useRef(0);
  const handleViewStateChange = useCallback(
    <T extends MapViewState>({ viewState }: ViewStateChangeParameters<T>) => {
      viewState = {
        ...viewState,
        bearing: 0,
        pitch: scenePitch(scene, Number(viewState.zoom), mobile),
      };
      rememberViewState(viewState);
      const now = Date.now();
      if (now - lastZoomUpdateRef.current < ZOOM_THROTTLE_MS) return viewState;
      lastZoomUpdateRef.current = now;
      const nextZoom = viewState.zoom;
      if (typeof nextZoom !== "number") return;
      // deck.gl/react's <DeckGL> can invoke onViewStateChange synchronously
      // from within its OWN render/transition tick (e.g. mid-FlyTo, or a
      // canvas drag) — calling setState directly from here occasionally lands
      // while a *different* component (ForwardRef(DeckGLWithRef) itself) is
      // still rendering, which React flags: "Cannot update a component while
      // rendering a different component" (confirmed via a real e2e console-
      // error assertion, not just a lint rule — see e2e/select-region.spec.ts's
      // canvas-click test). Deferring one microtask moves the update outside
      // that synchronous call stack (microtasks run after the current script/
      // render finishes, before the next paint) without adding a
      // human-perceptible delay the way a setTimeout(0) macrotask would.
      queueMicrotask(() => setZoom(nextZoom));
      return viewState;
    },
    [rememberViewState, scene, mobile],
  );

  const def = indicatorById(indicatorId);
  if (!def) {
    throw new Error(`DeckMap: unknown indicatorId "${indicatorId}"`);
  }

  const file = bundle.indicators[indicatorId];
  const map = useMemo(() => valueMap(file), [file]);
  const label = useMemo(
    () => displayLabel(def, bundle.series),
    [def, bundle.series],
  );

  // Rank order for keyboard ←/→ cycling ("현재 순위 순") and, indirectly (via
  // the same pure function), RegionList's render order.
  const orderedCodes = useMemo(
    () =>
      issueModel
        ? issueModel.regions.map((row) => row.code)
        : regionRankList(map),
    [map, issueModel],
  );

  // Task B — region-label collision priority (makeRegionLabelLayer's
  // getCollisionPriority/priorityOf — CollisionFilterExtension): reversed
  // value rank (stats.ts's `rank` — 1 = the single biggest value), so a
  // bigger indicator value wins a label collision over a smaller one; a
  // region with no data (absent from `rank`'s map, which omits nulls
  // entirely) gets the lowest priority of ALL, lower than every real rank.
  // Bounded well within CollisionFilterExtension's documented [-1000, 1000]
  // (at most REGION_CODES.length ranks). Independent of `selectedCode` — the
  // selected region's unconditional top priority (1000) is applied inside
  // makeRegionLabelLayer itself, not here.
  const priorityOf = useMemo(() => {
    const ranks = rank(map);
    // B(b) — the rank -> collision-priority mapping itself now lives in
    // stats.ts as a pure, unit-tested helper (collisionPriorityFromRank);
    // this closure only supplies what's specific to THIS render (the rank
    // lookup + REGION_CODES.length).
    return (code: string): number =>
      collisionPriorityFromRank(ranks.get(code), REGION_CODES.length);
  }, [map]);

  const announcement = useMemo(() => {
    if (!selectedCode) return "선택 해제됨, 전체 보기";
    if (issueModel)
      return `${nameOf(selectedCode)} · ${issueModel.title} · ${issueModel.regions.find((row) => row.code === selectedCode)?.text ?? "자료 없음"}`;
    const value = map.get(selectedCode);
    const r = rank(map).get(selectedCode) ?? null;
    const valueText =
      value === null || value === undefined
        ? "자료 없음"
        : formatWithUnit(def, value);
    return selectionAnnouncement({
      name: nameOf(selectedCode),
      label,
      valueText,
      rank: r,
      total: REGION_CODES.length,
    });
  }, [selectedCode, map, def, label, issueModel]);

  const labelTextOf = useCallback(
    (code: string): string => {
      const name = nameOf(code);
      if (code !== selectedCode && zoom < 9) return name;
      if (issueModel)
        return `${name}\n${issueModel.regions.find((row) => row.code === code)?.text ?? "자료 없음"}`;
      if (!statisticsVisible) return name;
      const value = map.get(code);
      if (value === null || value === undefined) return `${name}\n자료 없음`;
      return `${name}\n${def.format(value)}`;
    },
    [map, def, statisticsVisible, issueModel, selectedCode, zoom],
  );

  // Tooltip line assembly (name / value / rank / vsProvince delta) lives in
  // src/lib/tooltipText.ts (Fix round 1, review finding #1) — pure and unit
  // tested there (tests/unit/tooltipText.test.ts), with zero deck.gl/React
  // dependency. makeLinesOf computes rank(map) once per def/label/map
  // change (not per hover) and returns the (code) => string[] tooltip fn.
  const linesOf = useMemo(
    () =>
      issueModel
        ? (code: string) => [
            nameOf(code),
            issueModel.title,
            issueModel.regions.find((row) => row.code === code)?.text ??
              "자료 없음",
            issueModel.date,
          ]
        : makeLinesOf({ def, label, map }),
    [def, label, map, issueModel],
  );

  // Static across indicator switches — regenerating this array on every
  // indicatorId change would give the label TextLayer a new `data` reference
  // each time, defeating deck.gl's diffing (the constraint the task brief
  // calls out explicitly: "매 렌더 새 배열을 만들지 않는다"). Sourced from
  // regionsMain (Task 6, Section C.2): same properties (code/name/labelPoint)
  // as bundle.regions, one feature per region either way. `labelPoint` is
  // already nudged for the 4 시군 that need it (Task B, fix round 1 —
  // build-regions.ts bakes data/manual/label-offsets.json's pixel nudge
  // into labelPoint itself now, not a separate render-time offset).
  // The light map has places of its own that stand clear of the lights.
  const labelPlaces = lightOn ? world.assets?.labels : undefined;
  const labels = useMemo(
    () =>
      bundle.regionsMain.features.map((f) => ({
        code: f.properties.code,
        name: f.properties.name,
        position: labelPlaces?.[f.properties.code] ?? f.properties.labelPoint,
      })),
    [bundle.regionsMain, labelPlaces],
  );

  const characterSet = useMemo(
    () => Array.from(new Set(mapCharset)),
    [mapCharset],
  );

  const views = useMemo(() => VIEW, []);

  const positionedSchools = useMemo(
    () => (schools ?? bundle.schools.schools).filter(hasCoordinates),
    [schools, bundle.schools],
  );
  const dayMetric = useMemo(
    () =>
      mapMetric ?? buildMapMetric(bundle, indicatorId, issueModel, schoolFacts),
    [mapMetric, bundle, indicatorId, issueModel, schoolFacts],
  );
  const lightMetric = useMemo(
    () => (lightOn ? nightMetric(dayMetric, indicatorId, issueModel?.metric) : null),
    [lightOn, dayMetric, indicatorId, issueModel],
  );
  const metricModel = lightMetric ?? dayMetric;

  // ---- the light map, drawn under deck.gl's canvas with deck.gl's own camera
  const worldRef = useRef<WorldHandle | null>(null);
  const lightView = useMemo(() => lightMetric && {
    marks: marksFor({ metric: lightMetric, schools: positionedSchools, selectedCode, compareCode, chosenId: highlightedSchoolId }),
    selectedCode, compareCode,
  }, [lightMetric, positionedSchools, selectedCode, compareCode, highlightedSchoolId]);
  const raised = !!lightView && lightView.marks.kind !== "none";
  /** Share of the full height that the light map gives a school. Null when deck.gl draws the schools itself. */
  const pillarShare = useMemo(() => {
    if (!lightView || lightView.marks.kind === "none") return null;
    const { peak, reach, schools: marks } = lightView.marks;
    const shares = new Map(marks.map(({ key, value }) => [key, Math.min(1, value / peak) * reach]));
    return (school: { id: string; lng: number; lat: number }) => shares.get(placeKey(school)) ?? 0;
  }, [lightView]);
  const currentViewport = useCallback(() => deckRef.current?.deck?.getViewports()[0] as unknown as MapViewport | undefined, []);
  const redraw = useCallback(() => { deckRef.current?.deck?.redraw("light map"); }, []);
  // Always a function: deck.gl calls it without asking.
  const handleBeforeRender = useCallback(() => {
    const viewport = worldRef.current && currentViewport();
    if (viewport) worldRef.current?.draw(viewport);
  }, [currentViewport]);

  const densityRequested = !lightOn && indicatorId === "students_total" && !issueModel && zoom < 13;
  const densityVisible = densityRequested && heatmapSupported;
  const chartMetric = useMemo(
    () => schoolChartMetric(indicatorId, issueModel?.metric, schoolFacts),
    [indicatorId, issueModel, schoolFacts],
  );
  const schoolLabelsVisible = !!highlightedSchoolId;
  const schoolHudLabel = useCallback(
    (school: School) => `${school.name}\n학생 ${school.students === null ? "자료 없음" : `${school.students.toLocaleString("ko-KR")}명`}`,
    [],
  );
  const handleSchoolClick = useCallback(
    (id: string) => { setSettingsOpen(false); onHighlightSchool(id, "map"); },
    [onHighlightSchool, setSettingsOpen],
  );

  const nearbySchoolId = useCallback((x: number, y: number, viewport?: Viewport, deck?: Deck | null) => {
    // Give small school dots a forgiving pointer and touch target, but only
    // once the click is complete: stopping pointerup would leave deck.gl's
    // controller pressed, so later button-free mouse moves would pan the map.
    const radius = mobile ? 14 : 9;
    // Not in any deck.gl layer: pressed anywhere along its height, not only at its foot.
    if (pillarShare) return viewport ? pillarAt(viewport as WebMercatorViewport, positionedSchools, pillarShare, x, y, radius)?.id ?? null : null;
    const hit = deck?.pickObject({ x, y, radius, layerIds: ["schools", "schools-special"] });
    const schoolId = (hit?.object as { id?: string } | undefined)?.id;
    if (schoolId) return schoolId;
    if (!viewport) return null;
    let closest: { id: string; distance: number } | null = null;
    for (const school of positionedSchools) {
      const [schoolX, schoolY] = viewport.project([school.lng, school.lat]);
      const distance = Math.hypot(schoolX - x, schoolY - y);
      if (distance <= radius && (!closest || distance < closest.distance)) {
        closest = { id: school.id, distance };
      }
    }
    return closest?.id ?? null;
  }, [mobile, positionedSchools, pillarShare]);

  /** From far away a press on the light map chooses a 시군, for hundreds of schools share a few pixels there. On the flat map a school always comes first. */
  const schoolsFirstIn = useCallback(
    (viewport?: Viewport) => !pillarShare || selectedCode !== null || (viewport?.zoom ?? 0) >= PRESS_LIGHTS_FROM,
    [pillarShare, selectedCode],
  );
  /** The 시군 whose lights are under the pointer. They rise over the land behind them, often that of another 시군, or over the sea. */
  const regionOfLights = useCallback((x: number, y: number, viewport?: Viewport) => {
    if (!pillarShare || !viewport) return null;
    return pillarAt(viewport as WebMercatorViewport, positionedSchools, pillarShare, x, y, 2)?.regionCode ?? null;
  }, [pillarShare, positionedSchools]);

  const visibleLabels = useMemo(() => {
    const selectedSchools = positionedSchools.filter((school) => school.id === highlightedSchoolId);
    if (!labelViewport || !fontReady)
      return { schools: selectedSchools, regions: labels };
    type Entry =
      | { kind: "school"; value: (typeof positionedSchools)[number] }
      | { kind: "region"; value: (typeof labels)[number] };
    const candidates: LabelCandidate<Entry>[] = labels.map((value) => ({
      value: { kind: "region", value },
      position: value.position,
      text: labelTextOf(value.code),
      size: lightOn && mobile ? 12 : 14,
      padding: 2,
      priority: value.code === selectedCode ? 900 : 800,
    }));
    if (schoolLabelsVisible)
      for (const value of selectedSchools)
        candidates.push({
          value: { kind: "school", value },
          position: [value.lng, value.lat, 0],
          text: schoolHudLabel(value),
          size: 11,
          priority: 1000,
        });
    const context = document.createElement("canvas").getContext("2d");
    const placed = declutterLabels(candidates, labelViewport, (text, size) => {
      if (!context) return text.length * size;
      context.font = `600 ${size}px ${fontFamily}`;
      return context.measureText(text).width;
    });
    return {
      schools: placed.flatMap((entry) =>
        entry.kind === "school" ? [entry.value] : [],
      ),
      regions: placed.flatMap((entry) =>
        entry.kind === "region" ? [entry.value] : [],
      ),
    };
  }, [
    labelViewport,
    fontReady,
    positionedSchools,
    labels,
    labelTextOf,
    fontFamily,
    selectedCode,
    highlightedSchoolId,
    schoolLabelsVisible,
    lightOn, mobile,
    schoolHudLabel,
  ]);

  const getRegionTooltip = useMemo(() => makeTooltip(linesOf), [linesOf]);
  const getSchoolTooltip = useMemo(
    () =>
      makeSchoolTooltip((school) => [
        ...schoolTooltipLines(school),
        ...(chartMetric
          ? [
              `${chartMetric.label}: ${chartValueText(chartMetric.value(school), chartMetric.unit)}`,
            ]
          : []),
      ]),
    [chartMetric],
  );
  // School dots have plain School objects; boundaries have GeoJSON properties.
  const getTooltip = useCallback(
    (info: Parameters<typeof getRegionTooltip>[0]) => {
      // The light map is no deck.gl layer: name what a press here would choose.
      const id = pillarShare && schoolsFirstIn(info.viewport) ? nearbySchoolId(info.x, info.y, info.viewport) : null;
      const school = id && positionedSchools.find((s) => s.id === id);
      if (school) return getSchoolTooltip({ ...info, object: school });
      const code = regionOfLights(info.x, info.y, info.viewport);
      if (code) return getRegionTooltip({ ...info, object: { properties: { code } } });
      return info.layer?.id === "issue-resources"
        ? info.object ? { text: `${(info.object as IssueResource).name}\n${(info.object as IssueResource).address ?? ""}` } : null
      : info.layer?.id?.startsWith("schools") ||
      info.layer?.id === "school-columns"
        ? getSchoolTooltip(info)
        : getRegionTooltip(info);
    },
    [getRegionTooltip, getSchoolTooltip, pillarShare, schoolsFirstIn, nearbySchoolId, regionOfLights, positionedSchools],
  );

  const getCursor = useCallback(
    ({
      isDragging,
      isHovering,
    }: {
      isDragging: boolean;
      isHovering: boolean;
    }) => (isDragging ? "grabbing" : isHovering ? "pointer" : "grab"),
    [],
  );

  // A region was clicked on the canvas (the `regions`/`region-islands`
  // layers' own onClick — see below). Re-clicking the ALREADY-selected
  // region wouldn't change the URL (setRegion would push the same value
  // again), so re-fly the camera anyway via useCamera's `reselect` instead
  // of calling onSelect with a no-op value. Every other click is a genuine
  // selection change; onSelect -> the URL -> useCamera's effect drives the
  // camera instead, exactly like a RegionList click would.
  const handleRegionClick = useCallback(
    (code: string, info?: PickingInfo) => {
      // Defensive: makeRegionsLayer's onClick is typed generically (plain
      // string, from GeoJSON feature properties) — every feature in
      // bundle.regions is in fact one of the 14 시군, but this narrows the
      // type rather than assuming it.
      // A small school dot sits above the pickable region polygon. When a
      // tap lands a few pixels outside the dot, deck.gl reports the polygon
      // and reselecting that region flies the camera back to its overview.
      // Give the visible school point a forgiving hit area first.
      if (info && schoolsFirstIn(info.viewport)) {
        const schoolId = nearbySchoolId(info.x, info.y, info.viewport, info.layer?.context.deck);
        if (schoolId) {
          handleSchoolClick(schoolId);
          return;
        }
      }
      code = (info && regionOfLights(info.x, info.y, info.viewport)) ?? code;
      if (!isRegionCode(code)) return;
      recordE2eEvent({
        type: "region-click",
        code,
        picked: true,
        t: performance.now(),
      });
      if (code === selectedCode) {
        reselect();
      } else {
        onSelect(code);
      }
    },
    [selectedCode, onSelect, reselect, nearbySchoolId, handleSchoolClick, schoolsFirstIn, regionOfLights],
  );

  // Mirrored into a ref (same reasoning/pattern as fontReadyRef above) so
  // window.__jbmap.selectRegion, assigned ONCE inside handleAfterRender's
  // one-time block below, can always dispatch to the LATEST
  // handleRegionClick despite being created before this file has any idea
  // what "latest" will eventually mean. Fixes a real bug caught by CI run
  // 35545008220: an EARLIER version of this fix assigned
  // window.__jbmap.selectRegion from its own separate effect, keyed only on
  // [handleRegionClick] — if that effect's FIRST run happened (as it always
  // does, on mount) before handleAfterRender had yet created window.__jbmap
  // at all, and handleRegionClick's identity never changed again
  // afterward, selectRegion was simply never attached — `?.()` on the
  // resulting `undefined` silently no-opped instead of throwing, which is
  // exactly what that run's log showed (the fallback click loop ran, and
  // failed, as if selectRegion had never been called).
  const handleRegionClickRef = useRef(handleRegionClick);
  useLayoutEffect(() => {
    handleRegionClickRef.current = handleRegionClick;
  }, [handleRegionClick]);

  // Top-level DeckGL click: only handles the "missed everything" case (per
  // the task brief: "DeckGL 의 onClick 에서 info.picked === false 면
  // onSelect(null)"). A click that DID pick a region is handled by the
  // `regions`/`region-islands` layers' own onClick (handleRegionClick)
  // instead — deck.gl fires both for the same click, so this only needs the
  // miss branch.
  const handleDeckClick = useCallback(
    (info: PickingInfo) => {
      // deck.gl calls this for every click it recognizes, also after a layer's
      // own onClick, so the native-click fallback below knows to stay out.
      if (clickGestureRef.current) clickGestureRef.current.handled = true;
      recordE2eEvent({
        type: "deck-click",
        code: (info.object as { properties?: { code?: string } } | undefined)
          ?.properties?.code,
        picked: info.picked,
        t: performance.now(),
      });
      if (!info.picked) {
        const schoolId = schoolsFirstIn(info.viewport) ? nearbySchoolId(info.x, info.y, info.viewport, deckRef.current?.deck) : null;
        const code = schoolId ? null : regionOfLights(info.x, info.y, info.viewport);
        if (schoolId) handleSchoolClick(schoolId);
        else if (code) handleRegionClick(code);
        else if (selectedCode !== null) onSelect(null);
      }
    },
    [selectedCode, onSelect, nearbySchoolId, handleSchoolClick, handleRegionClick, schoolsFirstIn, regionOfLights],
  );

  // Task 6, "현재 코드 상태" — ←/→/Enter cycling + document-level
  // Escape-to-deselect live in useRegionKeyboardNav now (split out of this
  // file with no intended behavior change).
  const { handleWrapperKeyDown } = useRegionKeyboardNav({
    disabled: interactionBlocked,
    orderedCodes,
    selectedCode,
    onSelect,
    reselect,
    highlightedSchoolId,
    onHighlightSchool,
  });

  // 추가 요구 #4: 전체보기(fit-to-overview) + (나침반은 2026-09-21 북쪽 고정·회전
  // 제거와 함께 삭제 — bearing 이 항상 0 이라 의미가 없다) +
  // (Task A) 줌 버튼, bottom-left inside the canvas. All official deck.gl
  // widgets (already a direct dependency) rather than hand-rolled buttons.
  // ResetViewWidget defaults to `deck.props.initialViewState` when its own
  // `initialViewState` prop is unset — which, once a region is selected,
  // would be the REGION's fit (`cameraViewState`), not the true overview.
  // Passing `overview` explicitly keeps "전체보기" always meaning the
  // overview, regardless of what's currently selected (see task-4A-report.md).
  // ZoomWidget is appended LAST (Task A requirement) — confirmed against
  // e2e/a11y.spec.ts's "전체보기/확대/축소 위젯 버튼이 Tab 으로 도달 가능하다" test
  // that Tab order is unaffected by a widget appended after reset-view in
  // this array.
  const widgets = useMemo(
    () => [
      new ResetViewWidget({
        id: "reset-view",
        placement: "bottom-left",
        label: "전체보기",
        initialViewState: overview ?? undefined,
      }),
      new ZoomWidget({
        id: "zoom",
        placement: "bottom-left",
        zoomInLabel: "확대",
        zoomOutLabel: "축소",
      }),
    ],
    [overview],
  );

  const [emdEnabled, setEmdEnabled] = useState(() => readEmdPref());
  const [basemap, setBasemap] = useState(() => readBasemapPref());
  const handleEmdToggle = useCallback(() => {
    setEmdEnabled((prev) => {
      const next = !prev;
      writeEmdPref(next);
      return next;
    });
  }, []);

  const overlayItems = useMemo<MapOverlayItem[]>(() => {
    const items: MapOverlayItem[] = [];
    items.push({
      kind: "segmented",
      id: "basemap",
      label: "배경 지도",
      value: VWORLD_KEY || basemap === "off" ? basemap : "base",
      options: VWORLD_KEY ? [
        { value: "night", label: "야간" },
        { value: "satellite", label: "위성" },
        { value: "base", label: "일반" },
        { value: "off", label: "끄기" },
      ] : [
        { value: "base", label: "일반 지도" },
        { value: "off", label: "경계만" },
      ],
      onChange: (value) => {
        const next = value as typeof basemap;
        setBasemap(next);
        writeBasemapPref(next);
      },
    });
    items.push({
      id: "emd",
      label: "읍면동 경계",
      title: "시군을 선택하고 확대하면 읍면동 경계를 표시합니다",
      pressed: emdEnabled,
      onToggle: handleEmdToggle,
    });
    return items;
  }, [
    emdEnabled,
    handleEmdToggle,
    basemap,
  ]);

  const [basemapStatus, setBasemapStatus] = useState<BasemapStatus>("loading");
  // A picture leaves the app, and the road map is not ours to pass on.
  const posing = shoot !== null, basemapOn = basemap !== "off" && !posing;
  const geographyLayer = useMemo(() => makeGeographyLayer(bundle.regions), [bundle.regions]);
  const basemapLayer = useMemo(
    () => basemap === "off" ? null : VWORLD_KEY
      ? makeBasemapLayer(VWORLD_KEY, basemap)
      : makeOpenStreetMapLayer(setBasemapStatus),
    [basemap],
  );

  // Only ever fetches while emdEnabled AND a 시군 is selected (see
  // useEmdBoundaries' own doc comment for why it's also safe re: e2e's
  // zero-console-error assertions) — null the rest of the time.
  const { data: emdFc, error: emdError, retry: retryEmd } = useEmdBoundaries(selectedCode, emdEnabled, bundle.manifest);

  // The land has its own borders and colours, until the road map covers it. In
  // steps: every step rebuilds the layers.
  const lightReady = lightOn && world.backend !== null;
  const roads = basemapOn && (!!VWORLD_KEY || basemapStatus === "ready");
  const street = !lightReady ? 1 : roads ? Math.round(ramp(STREET_FROM, STREET_TO, zoom) * 8) / 8 : 0;
  // From far away a lit school is its own mark. Closer, and until the lights have come down, a dot shows where it stands.
  const foot = raised && world.landed ? Math.round(ramp(10, 11.5, zoom) * 8) / 8 : 1;

  const layers = useMemo<LayersList>(() => {
    const transitionDuration = 0;
    /** Whole 시군 are coloured, so names stand on those colours. */
    const plates = metricModel.kind === "region" || !!metricModel.regionOverlay;
    const plain: [number, number, number, number] = lightOn ? [96, 158, 162, 200 * street] : [91,119,101,230];
    const chosen: [number, number, number, number] = lightOn ? [140, 236, 232, 255 * street] : [37,99,79,255];
    const compared: [number, number, number, number] = lightOn ? [255, 196, 140, 255 * street] : [150,95,61,255];
    const layerList: LayersList = [
      // Copies: deck.gl cannot take back a layer object it has removed, and the light map removes both.
      lightOn ? null : geographyLayer.clone({}),
      !lightOn ? basemapLayer?.clone({ visible: !posing }) ?? null : zoom >= TILES_FROM ? basemapLayer?.clone({ visible: !posing, extensions: STREET_FADE, tintColor: NIGHT_TINT } as object) ?? null : null,
      !lightOn && VWORLD_KEY && basemapLayer && basemap !== "off" && basemapOn ? makeBasemapWashLayer(basemap) : null,
      makeFlatRegionsLayer(
        bundle.regions,
        selectedCode,
        handleRegionClick,
        issueModel,
      ).clone({
        getFillColor: (f) =>
          (metricModel.kind === "region" || metricModel.regionOverlay)
            ? [...metricModel.regionColor(f.properties.code).slice(0, 3), lightOn ? 255 * street * .6 : basemapOn ? 165 : 255] as [number, number, number, number]
            : [255, 255, 255, 0],
        getLineColor: (f) => f.properties.code === selectedCode ? chosen : f.properties.code === compareCode ? compared : plain,
        getLineWidth: (f) => f.properties.code === selectedCode || f.properties.code === compareCode ? 3 : 1,
        updateTriggers: {
          getFillColor: [metricModel, basemapOn, lightOn, street],
          getLineColor: [selectedCode, compareCode, lightOn, street],
          getLineWidth: [selectedCode, compareCode],
        },
      }),
      densityVisible ? makeDensityLayer(positionedSchools, metricModel, mobile) : null,
      emdEnabled && selectedCode && zoom >= 9 && emdFc
        ? makeEmdBoundaryLayer(emdFc, {
            elevation: 1,
            triggerKey: indicatorId,
            transitionDuration,
          })
        : null,
      makeFlatSchoolsLayer(
        metricModel.specialEducation
          ? positionedSchools.filter((s) => s.level !== "special")
          : positionedSchools,
        highlightedSchoolId,
        handleSchoolClick,
      ).clone({
        getFillColor: (s) => {
          const c = metricModel.color(s);
          if (raised) return [c[0], c[1], c[2], Math.round(c[3] * (metricModel.value(s) ? foot : .4 + .6 * foot))];
          return issueModel && selectedCode && s.regionCode !== selectedCode && s.regionCode !== compareCode ? [c[0],c[1],c[2],65] : c;
        },
        getLineColor: (s) => s.id === highlightedSchoolId ? (lightOn ? [140,236,232,255] : [37,99,79,255]) : emphasizeZero && issueModel?.metric === "decline-small" && schoolFacts?.schools[s.id]?.entrants === 0 ? [168,97,57,255] : lightOn ? [9,24,28,255] : [250,249,245,255],
        getLineWidth: (s) => s.id === highlightedSchoolId || (emphasizeZero && issueModel?.metric === "decline-small" && schoolFacts?.schools[s.id]?.entrants === 0) ? 3 : 1.5,
        getRadius: lightOn ? 1 : 5,
        ...(lightOn ? { radiusScale: 3, radiusMinPixels: 1 } : {}),
        radiusMaxPixels: 5,
        // Under a light the dot only marks the foot, and the light itself is what gets pressed.
        ...(raised ? { pickable: false, radiusScale: 1.6 + 2.4 * ramp(11.6, 14, zoom), stroked: highlightedSchoolId !== null || emphasizeZero } : {}),
        updateTriggers: {
          getFillColor: [metricModel, selectedCode, compareCode, issueModel, raised, foot],
          getLineColor: [highlightedSchoolId, emphasizeZero, issueModel, schoolFacts, lightOn],
          getLineWidth: [highlightedSchoolId, emphasizeZero, issueModel, schoolFacts],
          getRadius: [lightOn],
        },
      }),
      metricModel.specialEducation
        ? makeSpecialSchoolLayer(
            positionedSchools,
            metricModel,
            handleSchoolClick,
          ).clone({ pickable: !raised })
        : null,
      issueModel && schoolFacts?.resources?.length
        ? new ScatterplotLayer<IssueResource>({
            id: "issue-resources",
            data: schoolFacts.resources.filter((resource) =>
              resource.issue === issueModel.issue.id && resource.metric === issueModel.metric &&
              resource.lat != null && resource.lng != null),
            getPosition: (resource) => [resource.lng!, resource.lat!],
            getRadius: 6,
            radiusUnits: "pixels",
            getFillColor: [53, 114, 85, 225],
            getLineColor: [250, 249, 245, 255],
            lineWidthUnits: "pixels",
            getLineWidth: 2,
            stroked: true,
            pickable: true,
            onClick: ({ object }) => {
              if (object?.regionCode) handleRegionClick(object.regionCode);
            },
          })
        : null,
    ];
    if (fontReady) {
      // Screen-space placement above resolves collisions before either text layer draws.
      layerList.push(
        makeSchoolLabelsLayer(visibleLabels.schools, {
          collisionEnabled: false,
          highlightedId: highlightedSchoolId,
          textOf: schoolHudLabel,
          elevationOf: () => 0,
          heightOf: () => 0,
          heightKey: "flat",
          visible: schoolLabelsVisible,
          fontFamily,
          characterSet,
          triggerKey: indicatorId,
          transitionDuration,
          // Below the foot, for the light stands above it.
        }).clone(raised ? { getPixelOffset: [0, 12], getAlignmentBaseline: "top" } : {}),
        makeRegionLabelLayer(visibleLabels.regions, {
          collisionEnabled: false,
          elevationOf: () => 0,
          textOf: labelTextOf,
          triggerKey: indicatorId,
          fontFamily,
          characterSet,
          selectedCode,
          priorityOf,
          transitionDuration,
        }).clone({
          getColor: (item) => {
            if (lightOn && !plates) return [244,250,247,255];
            const color = metricModel.regionColor(item.code);
            const dark = (lightOn || !basemapOn) && plates && color[0] * .299 + color[1] * .587 + color[2] * .114 < 145;
            return dark ? [253,252,248,255] : [37,55,46,255];
          },
          outlineColor: lightOn && !plates ? [6,20,24,240] : [253,252,248,100],
          // On tilted ground names shrink towards the north, so those start larger.
          ...(lightOn ? { outlineWidth: plates || mobile ? .2 : .28, getSize: (item) => (mobile ? 13 : 15) + (mobile ? 3 : 5) * ramp(37.3, 38.3, item.position[1]), sizeMinPixels: 11, sizeMaxPixels: 20 } : {}),
          updateTriggers: { getColor: [metricModel, basemapOn, lightOn], getSize: [lightOn, mobile], getPosition: [indicatorId, selectedCode, labels] },
        }),
      );
    }
    return layerList;
  }, [
    geographyLayer,
    basemapLayer,
    basemap,
    zoom,
    metricModel,
    basemapOn,
    compareCode, emphasizeZero, schoolFacts,
    densityVisible,
    mobile,
    issueModel,
    bundle.regions,
    selectedCode,
    handleRegionClick,
    emdEnabled,
    emdFc,
    indicatorId,
    positionedSchools,
    highlightedSchoolId,
    handleSchoolClick,
    fontReady,
    schoolLabelsVisible,
    schoolHudLabel,
    fontFamily,
    characterSet,
    visibleLabels,
    labels,
    labelTextOf,
    priorityOf,
    lightOn, raised, street, foot, posing,
  ]);

  // Fires every frame. The first frame after the initial view state is
  // ready flips the wrapper's data-map-ready flag (e2e/smoke.spec.ts waits
  // on it) and, in the e2e build only, exposes the live Deck instance so
  // Playwright can project a region's ground point to a canvas pixel
  // (e2e/select-region.spec.ts's canvas-click coverage).
  //
  // CI Linux fix (ci-linux-fixes branch, see ci-fix-report.md) — SEPARATELY,
  // the first frame to occur once fontReadyRef.current is true flips
  // data-labels-ready. This is NOT the same moment as useFontGate's own
  // fontReady (exposed as data-font-ready): fontReady only means the FONT
  // ITSELF finished loading — `layers` below still has to recompute (a
  // normal React effect-driven re-render) and DeckGL still has to process
  // that new `layers` prop and actually draw a frame with the label
  // TextLayer in it, which is when deck.gl SYNCHRONOUSLY builds the
  // TextLayer's SDF atlas (rasterizing all ~316 charset.json glyphs via
  // tiny-sdf — CPU-heavy, main-thread, no `await` to hang a wait on). A
  // Playwright trace from a real CI failure (run 35542371166) showed a
  // single `mouse.move()` taking over 3 SECONDS to resolve — i.e. the main
  // thread was blocked, almost certainly by exactly this — despite the
  // click sequence already having waited for data-font-ready. Once THIS
  // frame has fired, that synchronous work is provably done; e2e waits on
  // data-labels-ready (not data-font-ready) before ever touching the
  // canvas.
  const handleAfterRender = useCallback(() => {
    if (!containerRef.current) return;
    const viewport = deckRef.current?.deck?.getViewports()[0] as
      WebMercatorViewport | undefined;
    if (viewport) {
      const key = [
        viewport.width,
        viewport.height,
        viewport.longitude,
        viewport.latitude,
        viewport.zoom,
        viewport.pitch,
      ].join(",");
      if (
        key !== lastLabelViewportKey.current &&
        performance.now() - lastLabelUpdateTime.current >= 100
      ) {
        lastLabelUpdateTime.current = performance.now();
        if (labelUpdateTimer.current) clearTimeout(labelUpdateTimer.current);
        labelUpdateTimer.current = null;
        lastLabelViewportKey.current = key;
        queueMicrotask(() => {
          setLabelViewport(viewport);
          setZoom(viewport.zoom);
        });
      } else if (
        key !== lastLabelViewportKey.current &&
        !labelUpdateTimer.current
      ) {
        labelUpdateTimer.current = setTimeout(() => {
          labelUpdateTimer.current = null;
          deckRef.current?.deck?.redraw("label placement update");
        }, 100);
      }
    }
    if (!mapReadyRef.current) {
      mapReadyRef.current = true;
      containerRef.current.setAttribute("data-map-ready", "true");
      if (process.env.NEXT_PUBLIC_E2E === "1" && deckRef.current?.deck) {
        window.__jbmap = {
          deck: deckRef.current.deck,
          events: [],
          // Deferred via queueMicrotask — same reasoning as
          // handleViewStateChange's own queueMicrotask(() => setZoom(...))
          // above: this runs from Playwright's page.evaluate(), a foreign
          // call stack outside React's own event handling, and
          // handleRegionClick ultimately calls onSelect -> setRegion ->
          // nuqs's router.push (a synchronous history/URL update). Calling
          // that update synchronously from within page.evaluate() risks
          // the same "update while a different context is mid-callback"
          // hazard that comment already documents, PLUS Playwright's CDP
          // Runtime.callFunctionOn is not guaranteed to tolerate a
          // synchronous navigation-triggering side effect happening on its
          // own call stack. queueMicrotask lets evaluate() return cleanly
          // first; the actual selection update runs a tick later.
          selectRegion: (code: string) => {
            queueMicrotask(() => handleRegionClickRef.current(code));
          },
        };
      }
    }
    if (fontReadyRef.current && !labelsReadyRef.current) {
      labelsReadyRef.current = true;
      containerRef.current.setAttribute("data-labels-ready", "true");
    }
  }, []);

  // ---- pictures
  const handOver = useShoot({
    shoot, deckRef, worldRef,
    drawn: { metric: metricModel, density: densityVisible, world: lightOn },
    ready: fontReady && (!lightOn || world.backend !== null),
  });
  const handleRendered = useCallback(() => { handleAfterRender(); handOver(); }, [handleAfterRender, handOver]);
  useEffect(() => {
    onLive?.(!contextLost);
    return () => onLive?.(false);
  }, [onLive, contextLost]);

  return (
    <div className="atlas-deck-layout">
    <div
      id="school-map"
      ref={containerRef}
      className="hud-map relative h-full w-full bg-paper outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      style={WIDGET_THEME_STYLE}
      tabIndex={0}
      aria-label={`${ACTIVE_PROFILE.province.shortName} 학교 위치 지도`}
      onKeyDown={handleWrapperKeyDown}
      // 사용자 요구(2026-09-21): 지도 위 우클릭은 아무 조작도 아니므로(회전 제거)
      // 브라우저 컨텍스트 메뉴가 뜨지 않게 한다.
      onContextMenu={(event) => event.preventDefault()}
      onPointerDownCapture={(event) => {
        clickGestureRef.current = event.isPrimary && event.button === 0 && event.target instanceof HTMLCanvasElement && event.target.id === "deckgl-overlay"
          ? { x: event.clientX, y: event.clientY, id: event.pointerId, moved: false, handled: false }
          : null;
      }}
      onPointerMoveCapture={(event) => {
        const gesture = clickGestureRef.current;
        if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 6) gesture.moved = true;
      }}
      onPointerCancelCapture={() => { clickGestureRef.current = null; }}
      onClickCapture={(event) => {
        const gesture = clickGestureRef.current;
        clickGestureRef.current = null;
        if (!gesture || gesture.handled || gesture.moved || interactionBlocked || event.button !== 0) return;
        if (!(event.target instanceof HTMLCanvasElement) || event.target.id !== "deckgl-overlay") return;
        // deck.gl's short-tap recognizer can miss a slow click or a busy GPU
        // frame. The native click follows pointerup, so this fallback cannot
        // hide the button release from the map controller. Clicks deck.gl
        // already handled, and drags, skip it.
        const bounds = event.currentTarget.getBoundingClientRect();
        const deck = deckRef.current?.deck, viewport = deck?.getViewports()[0];
        const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
        const schoolId = schoolsFirstIn(viewport) ? nearbySchoolId(x, y, viewport, deck) : null;
        const code = schoolId ? null : regionOfLights(x, y, viewport);
        if (schoolId) handleSchoolClick(schoolId);
        else if (code) handleRegionClick(code);
      }}
      // CI Linux fix — useFontGate's OWN gate: the font itself finished
      // loading. Decoupled from data-map-ready (deck.gl's first render
      // frame, unrelated to fonts). NOT what e2e waits on before touching
      // the canvas, though — see handleAfterRender's comment on
      // data-labels-ready (set imperatively below) for why this alone
      // isn't a safe "labels can actually render" signal.
      data-font-ready={fontReady ? "true" : undefined}
      data-basemap={basemapOn ? (VWORLD_KEY ? "vworld" : "osm") : "off"}
      data-basemap-status={!basemapOn ? "off" : basemapStatus}
      data-world={lightOn ? world.backend ?? "loading" : "off"}
    >
      {lightView && world.assets && labelViewport && (
        <WorldCanvas
          key={mobile ? "phone" : "desktop"}
          ref={worldRef}
          assets={world.assets}
          view={lightView}
          webglOnly={world.webglOnly}
          mobile={mobile}
          reduceMotion={reduceMotion}
          roads={roads}
          posing={shoot}
          viewport={currentViewport}
          redraw={redraw}
          onReady={world.onReady}
          onFail={world.onFail}
        />
      )}
      {cameraViewState && (
        <DeckGL
          ref={deckRef}
          initialViewState={cameraViewState}
          views={views}
          controller={interactionBlocked ? false : { ...CONTROLLER, maxBounds: undefined }}
          layers={layers}
          widgets={widgets}
          getTooltip={getTooltip}
          getCursor={getCursor}
          style={BETWEEN}
          onBeforeRender={handleBeforeRender}
          onAfterRender={handleRendered}
          onClick={handleDeckClick}
          onViewStateChange={handleViewStateChange}
          onDeviceInitialized={(device) => setHeatmapSupported(supportsDensity(device))}
          onError={handleDeckError}
          // Task A — DPR cap: `useDevicePixels` is an ABSOLUTE multiplier when
          // given a number (NOT relative to the device's own DPR) — passing
          // devicePixelRatio straight through supersamples on an already-high-DPR
          // screen. `Math.min(..., 1.5)` caps render resolution without ever
          // exceeding the device's native pixel ratio.
          useDevicePixels={shoot?.ratio ?? Math.min(
            window.devicePixelRatio || 1,
            mobile ? 1 : 1.5,
          )}
        />
      )}
      {selectedSchool && labelViewport && !(settingsOpen && labelViewport.width < 1024) && (
        <SchoolHud
          school={selectedSchool}
          viewport={labelViewport}
          metric={metricModel}
          obstacles={hudLayout?.obstacles}
          pillarShare={!mobile && hasCoordinates(selectedSchool) ? pillarShare?.(selectedSchool) : undefined}
          onClose={() => onHighlightSchool(null)}
          onStatistics={onSchoolStatistics}
        />
      )}

      {emdError && <div role="status" className="absolute bottom-16 left-4 z-20 max-w-sm rounded bg-surface p-3 text-xs">행정동 경계 · {emdError}<button type="button" className="ml-2 min-h-11 underline" onClick={retryEmd}>다시 시도</button></div>}
      <MapOverlay
        collapsible
        expanded={settingsOpen}
        onExpandedChange={setSettingsOpen}
        items={overlayItems}
        action={!world.unavailable && (
          <button type="button" onClick={() => setScene(lightOn ? "flat" : "light")} className="cyber-frame pointer-events-auto px-3 text-xs font-medium text-accent-text">
            {lightOn ? "평면 지도" : "입체 지도"}
          </button>
        )}
      >
        <p className="text-xs text-ink-muted">{lightOn ? "입체 지도 · 높이는 값에 정비례" : "평면 지도 · 현황판 점"}</p>
      </MapOverlay>
      {(world.unavailable || (lightOn && !lightReady)) && (
        <div role="status" className="absolute left-1/2 top-16 z-20 flex w-max max-w-[calc(100%-32px)] -translate-x-1/2 items-center gap-2 rounded bg-white/95 px-3 py-1.5 text-xs text-ink">
          {world.unavailable ? "입체 지도를 열 수 없어 평면 지도로 보여줍니다." : "입체 지도를 준비하고 있습니다."}
          {world.unavailable && (
            <button type="button" onClick={() => { world.forgive(); setScene("flat"); }} className="min-h-6 shrink-0 px-1 font-medium text-accent-text underline">확인</button>
          )}
        </div>
      )}
      {lightOn && street < 1 && (
        <div className="absolute right-1 z-20 rounded bg-black/60 px-2 py-1 text-[10px] text-white/85" style={{ bottom: street > 0 ? 28 : 4 }} data-testid="terrain-attribution">{TERRAIN_ATTRIBUTION}</div>
      )}
      {basemapOn && (!lightOn || street > 0) && (
        <div className="absolute bottom-1 right-1 z-20 rounded bg-white/95 px-2 py-1 text-[10px] text-ink" data-testid="basemap-attribution">
          {VWORLD_KEY ? BASEMAP_ATTRIBUTION : <span>© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">OpenStreetMap</a> contributors</span>}
        </div>
      )}
      {basemapOn && !VWORLD_KEY && basemapStatus === "error" && (!lightOn || zoom >= TILES_FROM) && (
        <p role="status" className="absolute bottom-9 right-2 z-20 max-w-64 rounded bg-white/95 px-2 py-1 text-xs text-ink-muted">배경지도 일부를 불러오지 못했습니다. 시군 경계와 학교 위치는 계속 표시됩니다.</p>
      )}
      {contextLost && (
        <div
          role="alert"
          className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-paper/90 text-center text-sm text-ink"
        >
          <p>그래픽 컨텍스트가 끊겼습니다</p>
          <button
            type="button"
            onClick={() => {
              const url = new URL(window.location.href);
              url.searchParams.set("scene", "flat");
              window.location.assign(url);
            }}
            className="rounded bg-ink/5 px-3 py-1.5 hover:bg-ink/15"
          >
            평면으로 다시 열기
          </button>
        </div>
      )}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </div>
      <MetricLegend
        key={highlightedSchoolId ?? "overview"}
        metric={metricModel}
        density={densityVisible}
        densityUnavailable={densityRequested && !heatmapSupported}
        schoolSelected={!!highlightedSchoolId}
        selectedRegionSummary={selectedCode ? `${nameOf(selectedCode)} · ${issueModel ? issueModel.regions.find((r) => r.code === selectedCode)?.text ?? "자료 없음" : map.get(selectedCode) == null ? "자료 없음" : formatWithUnit(def, map.get(selectedCode)! )}` : undefined}
      />
    </div>
  );
}
