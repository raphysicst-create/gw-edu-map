"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { DataContext, useData, type DataState } from "../data/DataProvider";
import type { DataBundle } from "../data/types";
import { useMapQuery } from "../state/urlState";
import { checkHistory } from "./check";
import type { SchoolHistoryFile } from "./types";
import { bundleForYear, schoolPeaks } from "./year";

export interface YearState {
  /** Every survey the app has, oldest first. */
  years: readonly number[];
  /** The survey on screen. */
  year: number;
  /** A chosen survey whose data is still on its way; the screen keeps showing `year` until then. */
  pending: number | null;
  /** Why the year cannot be changed right now, if it cannot. */
  fixedBecause: string | null;
  error: string | null;
  setYear: (year: number) => void;
  retry: () => void;
  /** Starts loading the yearly file before a year is chosen. */
  prepare: () => void;
}

const nothing = () => {};
const YearContext = createContext<YearState>({ years: [], year: 0, pending: null, fixedBecause: null, error: null, setYear: nothing, retry: nothing, prepare: nothing });
const LatestContext = createContext<DataState | null>(null);
const HistoryContext = createContext<SchoolHistoryFile | null>(null);

async function loadHistory(bundle: DataBundle, signal: AbortSignal): Promise<SchoolHistoryFile> {
  const response = await fetch("/history/school-history.json", { cache: "no-cache", signal }).catch(() => null);
  if (!response?.ok) throw new Error("연도별 자료를 불러오지 못했습니다.");
  const file = (await response.json().catch(() => null)) as SchoolHistoryFile | null;
  // The release and this file are published apart; never mix schools that do not belong together.
  const fits = file?.version === 1 && file.years.at(-1) === bundle.manifest.latestYear && !checkHistory(file, bundle.schools, bundle.series.students_total).length;
  if (!fits) throw new Error("연도별 자료가 지금 통계와 맞지 않습니다.");
  return file;
}

/**
 * Puts one survey on the whole screen. Everything below it reads the chosen
 * year through useData()/useBundle() as if it were the only one; the few parts
 * that must stay on the newest survey use useLatestData(). The yearly file is
 * loaded the first time a year, or a part of the screen, asks for it.
 */
export function YearProvider({ children }: { children: ReactNode }) {
  const data = useData();
  const query = useMapQuery();
  const [requested, setRequested] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ history: SchoolHistoryFile } | { error: string } | null>(null);
  const [opened, setOpened] = useState(false);
  const prepare = useCallback(() => setRequested(true), []);
  const retry = useCallback(() => {
    setResult(null);
    setAttempt((n) => n + 1);
  }, []);

  const bundle = data.status === "ready" ? data.bundle : null;
  const latest = bundle?.manifest.latestYear ?? 0;
  const surveys = bundle?.manifest.indicators.students_total;
  const years = surveys?.status === "available" ? surveys.years : [];
  const fixedBecause = !bundle ? null
    : query.issueId ? "교육문제는 최신 조사로 봅니다"
    : bundle.manifest.indicators[query.indicatorId].years.length < 2 ? "해마다 조사한 값이 없는 지표입니다"
    : null;
  const wanted = query.year !== null && years.includes(query.year) && !fixedBecause ? query.year : latest;
  if (wanted !== latest && !requested) setRequested(true);

  useEffect(() => {
    if (!bundle || !requested) return;
    const controller = new AbortController();
    loadHistory(bundle, controller.signal).then(
      (history) => { if (!controller.signal.aborted) setResult({ history }); },
      (error: Error) => { if (!controller.signal.aborted) setResult({ error: error.message }); },
    );
    return () => controller.abort();
  }, [bundle, requested, attempt]);

  const history = result && "history" in result ? result.history : null;
  const year = history ? wanted : latest;
  const pending = !result && wanted !== latest ? wanted : null;
  // A link to an earlier year waits for it; a screen already in use never goes blank.
  const waiting = !bundle || (pending !== null && !opened);
  if (!waiting && !opened) setOpened(true);

  const peaks = useMemo(() => (bundle && history ? schoolPeaks(bundle.schools.schools, history) : null), [bundle, history]);
  const shown = useMemo<DataState>(() => {
    if (!bundle) return data;
    if (waiting) return { status: "loading" };
    return history && peaks ? { status: "ready", bundle: { ...bundleForYear(bundle, history, year), schoolPeaks: peaks } } : data;
  }, [data, bundle, waiting, history, peaks, year]);

  return (
    <LatestContext.Provider value={data}>
      <HistoryContext.Provider value={history}>
        <YearContext.Provider value={{
          years, year, pending, fixedBecause, retry, prepare,
          error: result && "error" in result ? result.error : null,
          setYear: (next) => query.setYear(next === latest ? null : next),
        }}>
          <DataContext.Provider value={shown}>{children}</DataContext.Provider>
        </YearContext.Provider>
      </HistoryContext.Provider>
    </LatestContext.Provider>
  );
}

export function useYear(): YearState {
  return useContext(YearContext);
}

/** Ties a chart over the years to the survey on screen. Empty while that cannot change: the chart then keeps its own year. */
export function useYearOfChart(): { year?: number; onYear?: (year: number) => void } {
  const { years, year, pending, fixedBecause, setYear } = useYear();
  return years.length < 2 || fixedBecause ? {} : { year: pending ?? year, onYear: setYear };
}

/** The newest survey, whatever year is on screen. */
export function useLatestData(): DataState {
  const data = useData();
  return useContext(LatestContext) ?? data;
}

/** Every survey of every school; null until it has been loaded, which this starts once it is `wanted`. */
export function useSchoolHistory(wanted = true): SchoolHistoryFile | null {
  const { prepare } = useYear();
  useEffect(() => { if (wanted) prepare(); }, [wanted, prepare]);
  return useContext(HistoryContext);
}
