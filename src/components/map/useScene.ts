"use client";

import { useCallback, useEffect } from "react";
import { parseAsString, useQueryStates } from "nuqs";

const parsers = { scene: parseAsString, schoolChart: parseAsString };

/** The flat map unless the address asks for the light map. Older shared links are normalized without restoring removed display modes. */
export function useScene() {
  const [query, setQuery] = useQueryStates(parsers, { history: "replace", shallow: true });
  const scene = query.scene === "light" ? "light" as const : "flat" as const;
  useEffect(() => {
    if (query.scene !== scene || query.schoolChart !== null) {
      void setQuery({ scene, schoolChart: null });
    }
  }, [query.scene, query.schoolChart, scene, setQuery]);
  const setScene = useCallback((next: "light" | "flat") => { void setQuery({ scene: next }, { history: "push" }); }, [setQuery]);
  return { scene, setScene };
}
