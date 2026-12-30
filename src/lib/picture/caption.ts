/**
 * What a saved picture or film of the map says about itself. It leaves the app,
 * so it has to name its metric, its place, its day and its sources on its own.
 * Pure: no React, no canvas.
 */
import type { DataBundle } from "../data/types";
import { isRegionCode, regionName } from "../geo/regions";
import { indicatorById } from "../indicators/registry";
import type { IssueMapModel } from "../issues/types";
import { METRIC_RAMP, MISSING_COLOR, type MapMetricSpec, type MetricColor } from "../mapMetrics";
import { ACTIVE_PROFILE } from "../profiles";
import { chartValueText } from "../schools/chart";
import type { School } from "../schools/types";
import { valueMap } from "../stats";
import { formatWithUnit } from "../tooltipText";

export interface PictureCaption {
  title: string;
  /** The chosen place in one word or two, as the name of the file has it. */
  place: string;
  /** The place with its value. */
  headline: string;
  /** The survey, where there are several to play through. */
  year: number | null;
  /** For a film: what became of the value since the first survey. As many lines in every year, though some may be empty. */
  change: string[];
  details: string[];
  legend: { key: string | null; items: { label: string; color: MetricColor }[] };
  note: string;
  source: string;
}

/** What the map draws at the moment. */
export interface Drawn {
  /** In the colours that are on the map: those of the light map are not those of the flat one. */
  metric: MapMetricSpec;
  density: boolean;
  /** The light map, which stands on real terrain. */
  world: boolean;
}

export interface PictureOf {
  /** The survey on screen. */
  bundle: DataBundle;
  indicatorId: string;
  drawn: Drawn;
  issue?: IssueMapModel | null;
  region?: string | null;
  compare?: string | null;
  school?: School | null;
  /** What narrows the schools on the map. */
  level?: School["level"] | "all";
  name?: string;
  change?: string[];
}

const LEVEL_NAMES: Record<School["level"], string> = { elem: "초등학교", mid: "중학교", high: "고등학교", special: "특수학교" };
const BORDERS = "국가데이터처 SGIS";
const TERRAIN = "Mapzen(USGS·NOAA) 가공";
/** The people who opened the picture did not see the app. */
export const APP_NAME = `${ACTIVE_PROFILE.province.name} 교육지도`;
export const APP_NOTICE = "개인 제작 업무 참고용 · 교육청 공식 서비스 아님";

export function pictureCaption({ bundle, indicatorId, drawn, issue = null, region = null, compare = null, school = null, level = "all", name = "", change = [] }: PictureOf): PictureCaption {
  const { metric, density, world } = drawn, def = indicatorById(indicatorId), file = bundle.indicators[indicatorId];
  if (!def || !file) throw new Error(`pictureCaption: no data for "${indicatorId}"`);
  const values = valueMap(file);
  const nameOf = (code: string) => (isRegionCode(code) ? regionName(code) : code);
  const regionText = (code: string) => {
    const value = values.get(code);
    return `${nameOf(code)} ${issue ? issue.regions.find((row) => row.code === code)?.text ?? "자료 없음" : value == null ? "자료 없음" : formatWithUnit(def, value)}`;
  };
  // A metric of whole 시군 has nothing to say about one school.
  const one = metric.kind === "region" ? null : school;
  const shown = [level === "all" ? "" : LEVEL_NAMES[level], name.trim() && `이름에 ‘${name.trim()}’`].filter(Boolean);
  const from = issue ? [...new Set(issue.sources.map((source) => source.name))] : [file.source.name];
  const indicator = bundle.manifest.indicators[indicatorId];

  return {
    title: metric.title,
    place: one?.name ?? (region ? nameOf(region) : ACTIVE_PROFILE.province.shortName),
    headline: one ? `${one.name} ${chartValueText(metric.value(one), metric.unit)}` : region ? regionText(region) : metric.summary,
    year: !issue && indicator.status === "available" && indicator.years.length > 1 ? file.year : null,
    change: one ? [] : change,
    details: [
      metric.date.replace(/^기준 (.+)$/, "$1 기준"),
      ...(compare && region && compare !== region ? [`비교: ${regionText(compare)}`] : []),
      ...(shown.length ? [`지도에 표시: ${shown.join(", ")}`] : []),
    ],
    legend: density
      ? { key: "학교 주변 상대 집중도", items: METRIC_RAMP.map((color, i) => ({ color, label: i === 0 ? "낮음" : i === METRIC_RAMP.length - 1 ? "높음" : "" })) }
      : {
        key: metric.kind === "region" ? "시군 단위" : null,
        items: [
          ...metric.legend.map((item) => (item.label === "0" ? { ...item, label: `0${metric.unit}` } : item)),
          // The schools are on this map as well, without a value of their own.
          ...(metric.kind === "region" ? [{ label: "학교 위치", color: MISSING_COLOR }] : []),
        ],
      },
    note: metric.note,
    source: [
      `자료: ${from.join(", ")}`,
      `학교 위치: ${bundle.schools.source.location?.name ?? "학교 공식 안내"}`,
      `경계: ${BORDERS}`,
      ...(world ? [`지형 음영: ${TERRAIN}`] : []),
    ].join(" · "),
  };
}

/** "강원교육지도_학생수_원주시_2026.png", or with the first and the last survey of a film. */
export function pictureName({ title, place, year }: PictureCaption, extension: string, film?: readonly [number, number]): string {
  const parts = [`${ACTIVE_PROFILE.province.shortName}교육지도`, title, place, film ? film.join("-") : year];
  return `${parts.filter((part) => part !== null).join("_").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ")}.${extension}`;
}
