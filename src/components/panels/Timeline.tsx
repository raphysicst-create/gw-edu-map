"use client";

import { useEffect, useEffectEvent, useState, type KeyboardEvent } from "react";

import type { DataBundle } from "@/lib/data/types";
import { PROVINCE_CODE, regionName } from "@/lib/geo/regions";
import { useYear } from "@/lib/history/YearProvider";
import { indicatorById } from "@/lib/indicators/registry";
import { ACTIVE_PROFILE } from "@/lib/profiles";
import { useMapQuery } from "@/lib/state/urlState";
import { trend } from "@/lib/stats";
import { formatChangeSince } from "@/lib/tooltipText";
import { useTurnover } from "./useTurnover";

/** Long enough to read the caption of one survey before the next one arrives. */
const STEP_MS = 1400;

/** Chooses which survey the whole screen shows, or plays through all of them. `lights`: the map draws a light for every person. */
export default function Timeline({ bundle, lights = false }: { bundle: DataBundle; lights?: boolean }) {
  const { indicatorId, regionCode } = useMapQuery();
  const { years, year, pending, fixedBecause, error, setYear, retry, prepare } = useYear();
  const [playing, setPlaying] = useState(false);
  if (playing && (fixedBecause || error)) setPlaying(false);
  const counts = useTurnover(indicatorId, regionCode, lights && !fixedBecause);

  const advance = useEffectEvent(() => {
    const next = years[years.indexOf(year) + 1];
    if (next === undefined || next === years[years.length - 1]) setPlaying(false);
    if (next !== undefined) setYear(next);
  });
  useEffect(() => {
    if (!playing || pending !== null) return;
    const timer = setTimeout(advance, STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, pending, year]);

  const def = indicatorById(indicatorId);
  if (!def || years.length < 2) return null;
  if (fixedBecause) return <p className="atlas-timeline-notice">{fixedBecause}</p>;

  const first = years[0];
  const last = years[years.length - 1];
  const chosen = pending ?? year;
  const start = chosen === last ? first : chosen;
  const series = bundle.series[indicatorId];
  const values = new Map(series ? trend(series, regionCode ?? PROVINCE_CODE).map((row) => [row.year, row.value]) : []);
  const [then, now] = [values.get(first), values.get(year)];

  const pick = (next: number) => {
    setPlaying(false);
    setYear(next);
  };
  const jump = (event: KeyboardEvent<HTMLFieldSetElement>) => {
    const target = event.key === "Home" ? first : event.key === "End" ? last : null;
    if (target === null) return;
    event.preventDefault();
    pick(target);
    event.currentTarget.querySelector<HTMLInputElement>(`input[value="${target}"]`)?.focus();
  };

  return (
    <fieldset className="atlas-timeline" onPointerEnter={prepare} onFocus={prepare} onKeyDown={jump}>
      <legend className="sr-only">조사 연도</legend>
      <button
        type="button"
        className="atlas-timeline-play"
        aria-label={playing ? "멈춤" : `${start}년부터 재생`}
        title={playing ? "멈춤" : `${start}년부터 재생`}
        onClick={() => {
          if (!playing && start !== chosen) setYear(start);
          setPlaying(!playing);
        }}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d={playing ? "M4 3h3v10H4zM9 3h3v10H9z" : "M4 2.5v11L13.5 8z"} /></svg>
      </button>
      <div className="atlas-timeline-stops">
        {years.map((stop) => (
          <label key={stop} data-chosen={stop === chosen} data-passed={stop < chosen} data-pending={stop === pending}>
            <input type="radio" name="survey-year" value={stop} checked={stop === chosen} onChange={() => pick(stop)} aria-label={`${stop}년`} />
            <span aria-hidden="true">{stop}</span>
          </label>
        ))}
      </div>
      <div className="atlas-timeline-caption" aria-live={playing ? "off" : "polite"}>
        {error ? <span role="alert">{error} <button type="button" onClick={retry}>다시 시도</button></span>
          : pending !== null ? <span>{pending}년 자료 불러오는 중…</span>
          : <>
            <span><span className="sr-only">{regionCode ? regionName(regionCode) : ACTIVE_PROFILE.province.shortName} {def.label} </span>
              {year === first ? `${first}년부터 비교합니다` : then != null && now != null ? formatChangeSince(def, first, now - then) : ""}</span>
            {counts && <span data-testid="light-turnover" title={`${first}년과 ${year}년 사이에 학교마다 줄고 늘어난 수를 따로 더한 값`}>
              꺼진 빛 <strong>{counts.gone.toLocaleString("ko-KR")}</strong> · 켜진 빛 <strong>{counts.come.toLocaleString("ko-KR")}</strong>
            </span>}
          </>}
      </div>
    </fieldset>
  );
}
