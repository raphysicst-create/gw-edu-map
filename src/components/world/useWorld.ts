"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { preload } from "react-dom";
import type { WorldAssets } from "./assets";
import { worldChoice } from "./capability";
import { ARRIVE_MS } from "./scale";

let loading: Promise<WorldAssets> | null = null;
/** The land, fetched once per page. */
function loadAssets(): Promise<WorldAssets> {
  loading ??= fetch("/world/world.json").then((response) => {
    if (!response.ok) throw new Error(`world.json: HTTP ${response.status}`);
    return response.json() as Promise<WorldAssets>;
  }).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/**
 * Whether the light map is drawn, and what is known of it so far. Anything
 * that goes wrong ends in `on: false`, which is the flat map. Nothing is
 * fetched or probed before it is `wanted` for the first time.
 */
export function useWorld(wanted: boolean, reduceMotion: boolean) {
  const choice = useMemo(() => (wanted ? worldChoice() : null), [wanted]);
  const [failed, setFailed] = useState(false);
  const [assets, setAssets] = useState<WorldAssets | null>(null);
  const [backend, setBackend] = useState<string | null>(null);
  const [landed, setLanded] = useState(false);
  const able = choice !== "off" && !failed;
  const on = wanted && able;
  const onFail = useCallback(() => { setFailed(true); setBackend(null); }, []);
  /** Lets the next request try again, for a file may only have been unreachable for a moment. */
  const forgive = useCallback(() => setFailed(false), []);
  useEffect(() => {
    if (!on) return;
    let dropped = false;
    // The scene itself asks for these only once its code is here.
    for (const url of ["/world/relief.webp", "/world/edges.jpg"]) preload(url, { as: "image", crossOrigin: "anonymous" });
    loadAssets().then((next) => { if (!dropped) setAssets(next); }, (error: unknown) => {
      if (dropped) return;
      console.warn("light map unavailable", error);
      onFail();
    });
    return () => { dropped = true; };
  }, [on, onFail]);
  useEffect(() => {
    if (!backend) return;
    const timer = setTimeout(() => setLanded(true), reduceMotion ? 0 : ARRIVE_MS);
    return () => { clearTimeout(timer); setLanded(false); };
  }, [backend, reduceMotion]);
  return { on, /** It was asked for, but this device cannot draw it. */ unavailable: wanted && !able, webglOnly: choice === "webgl", assets, /** Set once the scene is on screen. */ backend: on ? backend : null, /** Set once its lights have come down. */ landed: on && landed, onReady: setBackend, onFail, forgive };
}
