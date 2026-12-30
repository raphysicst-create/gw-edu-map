"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { FlyToInterpolator, WebMercatorViewport } from "@deck.gl/core";
import { EMPTY_INSETS, type MapInsets } from "./useHudLayout";
import { ringsOf, unionBbox, type RegionFeature } from "@/lib/geo/geo";
import { fitOverview, fitRegion, fitTilted } from "./camera";
import { scenePitch, type Scene } from "./scene";
import type { RegionsFeatureCollection } from "@/lib/data/types";
import type { School } from "@/lib/schools/types";

/** Keep the interpolator and controller's zoom-derived pitch identical.
 * Changing pitch after interpolation would interrupt deck.gl's own flight. */
class SceneFlyToInterpolator extends FlyToInterpolator {
  constructor(private scene: Scene, private mobile: boolean) { super({ speed: 1.5 }); }
  override interpolateProps(...args: Parameters<FlyToInterpolator["interpolateProps"]>) {
    const view = super.interpolateProps(...args);
    return { ...view, pitch: scenePitch(this.scene, view.zoom, this.mobile), bearing: 0 };
  }
}

/** Enough of the border to frame it. */
const borderOf = (features: readonly RegionFeature[]) =>
  features.flatMap((feature) => ringsOf(feature).flatMap((ring) => ring.filter((_, i) => i % 5 === 0)));

type OverviewViewState = ReturnType<typeof fitOverview>;
export type CameraViewState = OverviewViewState & {
  transitionInterpolator?: FlyToInterpolator;
  transitionDuration?: number | "auto";
  _nonce: number;
};

export function useCamera(
  containerRef: RefObject<HTMLDivElement | null>,
  regions: RegionsFeatureCollection,
  selectedCode: string | null,
  reduceMotion: boolean,
  selectedSchool: School | null = null,
  focusNonce = 0,
  scene: Scene = "city",
  mobile = false,
  insets: MapInsets | null = EMPTY_INSETS,
) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const [cameraViewState, setCameraViewState] =
    useState<CameraViewState | null>(null);
  const [reselectNonce, setReselectNonce] = useState(0);
  const latest = useRef<CameraViewState | null>(null);
  const previous = useRef<{
    code: string | null;
    schoolId: string | null;
    focus: number;
    reselect: number;
    scene: Scene;
    mobile: boolean;
  } | null>(null);
  const sequence = useRef(0);
  const reselect = useCallback(() => setReselectNonce((n) => n + 1), []);
  const rememberViewState = useCallback((view: Record<string, unknown>) => {
    latest.current = { ...latest.current, ...view } as CameraViewState;
  }, []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width > 0 && height > 0)
        setSize((old) =>
          old?.width === width && old?.height === height
            ? old
            : { width, height },
        );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [containerRef]);

  const flatOverview = useMemo(
    () =>
      size && insets
        ? fitOverview(
            unionBbox(regions.features),
            regions.features.map((f) => f.properties.labelPoint),
            { width: Math.max(160, size.width - insets.left - insets.right), height: Math.max(160, size.height - insets.top - insets.bottom) },
            "road",
          )
        : null,
    [size, regions, insets],
  );

  const frameView = useCallback((target: OverviewViewState, school = false) => {
    if (!size || !insets) return target;
    const pitch = scenePitch(scene, target.zoom, mobile);
    const viewport = new WebMercatorViewport({ ...target, ...size, pitch, bearing: 0 });
    const availableHeight = Math.max(80, size.height - insets.top - insets.bottom);
    const x = insets.left + (size.width - insets.left - insets.right) / 2;
    const y = insets.top + availableHeight * (school ? .65 : .5);
    return { ...target, ...viewport.panByPosition([target.longitude, target.latitude], [x, y]), pitch };
  }, [size, insets, scene, mobile]);

  /** The light map fits the tilted land itself instead of the box around it. */
  const frameLand = useCallback(
    (target: OverviewViewState, features: readonly RegionFeature[], maxZoom: number) =>
      scene === "light" && size && insets
        ? { ...fitTilted(target, borderOf(features), size, insets, scenePitch(scene, target.zoom, mobile), maxZoom), pitch: scenePitch(scene, target.zoom, mobile) }
        : frameView(target),
    [scene, size, insets, mobile, frameView],
  );
  const framedOverview = useMemo(
    () => (flatOverview ? frameLand(flatOverview, regions.features, 14) : null),
    [flatOverview, frameLand, regions],
  );

  useEffect(() => {
    if (!size || !flatOverview || !framedOverview || !insets) return;
    const before = previous.current;
    const current = latest.current;
    let target: OverviewViewState | CameraViewState | null = null;
    if (
      (!before || before.focus !== focusNonce || before.schoolId !== (selectedSchool?.id ?? null)) &&
      selectedSchool?.lat != null &&
      selectedSchool.lng != null
    ) {
      const maxZoom = 18;
      target = frameView({
        ...framedOverview,
        longitude: selectedSchool.lng,
        latitude: selectedSchool.lat,
        zoom: Math.min(maxZoom, Math.max(current?.zoom ?? 0, 16)),
      }, true);
    } else if (
      !before ||
      before.code !== selectedCode ||
      before.reselect !== reselectNonce ||
      (before.scene !== scene && !selectedSchool)
    ) {
      const region = regions.features.find(
        (f) => f.properties.code === selectedCode,
      );
      const shot = region
        ? frameLand(fitRegion(region.properties.bbox, { width: Math.max(160, size.width - insets.left - insets.right), height: Math.max(160, size.height - insets.top - insets.bottom) }, { mode: "road" }), [region], 12)
        : framedOverview;
      // Another view alone opens on the same subject, but leaves a place that has been zoomed into.
      const sameSubject = before && before.code === selectedCode && before.reselect === reselectNonce;
      if (!sameSubject || !current || current.zoom <= shot.zoom + 1) target = shot;
    }
    const sceneOnly = !target && current && (before?.scene !== scene || before?.mobile !== mobile);
    if (sceneOnly) target = current;
    previous.current = {
      scene, mobile,
      schoolId: selectedSchool?.id ?? null,
      code: selectedCode,
      focus: focusNonce,
      reselect: reselectNonce,
    };
    if (!target) return;
    const next: CameraViewState = {
      ...target,
      pitch: scenePitch(scene, target.zoom, mobile),
      bearing: 0,
      transitionInterpolator: new SceneFlyToInterpolator(scene, mobile),
      transitionDuration: reduceMotion || !current ? 0 : 550,
      _nonce: ++sequence.current,
    };
    latest.current = next;
    setCameraViewState(next);
  }, [
    size,
    flatOverview, framedOverview,
    regions,
    selectedCode,
    selectedSchool,
    focusNonce,
    reselectNonce,
    reduceMotion,
    scene, mobile, insets, frameView, frameLand,
  ]);

  return { overview: framedOverview, cameraViewState, reselect, rememberViewState };
}
