"use client";

import { useEffect } from "react";
import { parseAsString, useQueryStates } from "nuqs";

const parsers = { scene: parseAsString, schoolChart: parseAsString };

/** Normalize older shared links without restoring removed display modes. */
export function useScene() {
  const [query, setQuery] = useQueryStates(parsers, { history: "replace", shallow: true });
  useEffect(() => {
    if (query.scene !== "flat" || query.schoolChart !== null) {
      void setQuery({ scene: "flat", schoolChart: null });
    }
  }, [query.scene, query.schoolChart, setQuery]);
  return { scene: "flat" as const };
}
