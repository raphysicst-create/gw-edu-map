import type { School } from "./schools/types";
import type { DataBundle } from "./data/types";
import type { EducationIssuesFile, IssueMapModel } from "./issues/types";
import { schoolChartMetric } from "./schools/chart";
import { indicatorById } from "./indicators/registry";
import { displayLabel, valueMap } from "./stats";
import { NULL_COLOR, paletteFor, regionColorScale, surveyedValues } from "./colors";
import { PROVINCE_CODE, REGION_CODES } from "./geo/regions";
import { ACTIVE_PROFILE } from "./profiles";
import { formatWithUnit } from "./tooltipText";

export type MetricColor = [number, number, number, number];
export type MapMetricKind = "density" | "value" | "category" | "region";
export interface MapMetricSpec {
  kind: MapMetricKind;
  title: string;
  unit: string;
  date: string;
  note: string;
  maximum: number;
  proportional?: boolean;
  regionOverlay?: boolean;
  summary: string;
  specialEducation: boolean;
  unavailableReason?: string;
  value: (school: School) => number | null;
  color: (school: School) => MetricColor;
  regionColor: (code: string) => MetricColor;
  legend: { label: string; color: MetricColor }[];
}

export const METRIC_RAMP: MetricColor[] = paletteFor("neutral").map((color) => [...color, 255]);
export const SPECIAL_RAMP: MetricColor[] = [
  [221, 216, 229, 255],
  [188, 178, 204, 255],
  [155, 140, 177, 255],
  [122, 102, 149, 255],
  [91, 72, 118, 255],
];
export const MISSING_COLOR: MetricColor = [...NULL_COLOR, 220];
export const ZERO_COLOR: MetricColor = [224, 225, 215, 230];
const number = (value: number) =>
  value.toLocaleString("ko-KR", { maximumFractionDigits: 1 });
const DENSITY_IDS = ["students_total", "classes_total", "teachers_total"];

/** One unfiltered province-wide scale shared by points, columns and the legend. */
export function buildMapMetric(
  bundle: DataBundle,
  indicator: string,
  issue: IssueMapModel | null | undefined,
  facts?: EducationIssuesFile | null,
  requestedIssueId?: string | null,
): MapMetricSpec {
  const def = indicatorById(indicator);
  if (!def) throw new Error(`Unknown map indicator: ${indicator}`);
  const availability = requestedIssueId ? bundle.manifest.issues[requestedIssueId] : bundle.manifest.indicators[indicator];
  if (!issue && availability.status === "unavailable") return {
    kind: "region", title: requestedIssueId ? ACTIVE_PROFILE.policy.issues.find(i => i.id === requestedIssueId)?.title ?? def.label : def.label, unit: def.unit, date: "자료 미제공", note: availability.reason, unavailableReason: availability.reason,
    maximum: 0, summary: "자료 미제공", specialEducation: false,
    value: () => null, color: () => MISSING_COLOR, regionColor: () => MISSING_COLOR,
    legend: [{ label: "자료 미제공", color: MISSING_COLOR }],
  };
  const metric = schoolChartMetric(indicator, issue?.metric, facts);
  const value = metric?.value ?? (() => null);
  const population =
    issue?.metric === "school-size" ? issue.schools :
    issue && ["special-classes", "special-students"].includes(issue.metric)
      ? bundle.schools.schools.filter((s) => s.level !== "special")
      : bundle.schools.schools;
  const values = population.map(value);
  // With the yearly file here, one scale for all surveys: a height or a colour means the same number in each.
  const maximum = Math.max(
    issue ? 0 : bundle.schoolPeaks?.[indicator] ?? 0,
    ...values.filter((v): v is number => v !== null && Number.isFinite(v)),
  );
  const hasSchoolLocations = population.some(school => school.lat !== null && school.lng !== null);
  const kind: MapMetricKind = !metric || !hasSchoolLocations
    ? "region"
    : metric.heightMode
      ? "category"
      : !issue && DENSITY_IDS.includes(indicator)
        ? "density"
        : "value";
  const specialEducation =
    issue?.issue.id === "special-education" ||
    (!issue && ["special_classes", "special_students"].includes(indicator));
  const title =
    issue?.title ??
    `${displayLabel(def, bundle.series)}${specialEducation ? " · 특수학교 포함" : ""}`;
  const unit = metric?.unit ?? def.unit;
  const map = valueMap(bundle.indicators[indicator]);
  const regional = regionColorScale(bundle, def);
  const ramp = specialEducation ? SPECIAL_RAMP : METRIC_RAMP;
  const categoryColor: MetricColor = specialEducation
    ? [122, 102, 149, 255]
    : indicator === "schools_total" && !issue
      ? [53, 107, 82, 255]
      : [175, 105, 72, 255];
  const color = (school: School): MetricColor => {
    if (issue?.metric === "ai-focus-schools") return [77, 112, 146, 255];
    if (issue?.metric === "school-size") {
      const n = school.students;
      return n === null ? MISSING_COLOR : n === 0 ? ZERO_COLOR : n <= 60 ? [69, 124, 100, 255] : n >= 1000 ? [122, 102, 149, 255] : [77, 112, 146, 255];
    }
    if (kind === "region") return MISSING_COLOR;
    const v = value(school);
    if (v === null || !Number.isFinite(v)) return MISSING_COLOR;
    if (v === 0) return ZERO_COLOR;
    if (kind === "category") return categoryColor;
    return ramp[Math.min(4, Math.floor((v / Math.max(1, maximum)) * 5))];
  };

  const change = !issue && indicator === "students_change_5y";
  const extent = Math.max(
    1,
    ...REGION_CODES.map((code) => Math.abs(map.get(code) ?? 0)),
  );
  const changeColor = (v: number): MetricColor => {
    const end = v < 0 ? [166, 101, 69] : [37, 99, 79];
    const middle = [230, 229, 216];
    return [
      ...end.map((c, i) => Math.round(middle[i] + ((c - middle[i]) * Math.abs(v)) / extent)),
      255,
    ] as MetricColor;
  };
  const regionColor = (code: string): MetricColor => {
    if (issue)
      return issue.regions.find((r) => r.code === code)?.color ?? MISSING_COLOR;
    const v = map.get(code);
    if (v == null) return MISSING_COLOR;
    if (change) return changeColor(v);
    return [...regional.colorOf(code).slice(0, 3), 255] as MetricColor;
  };

  let legend: MapMetricSpec["legend"];
  if (kind === "region") {
    const palette = paletteFor(def.polarity);
    legend =
      issue?.legend ??
      (change
        ? [-extent, 0, extent].map((v) => ({
            label: `${number(v)}%`,
            color: changeColor(v),
          }))
        : regional.ticks.slice(0, -1).map((v, i) => ({
            label: `${number(v)}–${number(regional.ticks[i + 1])}${unit}`,
            color: [...palette[i], 255] as MetricColor,
          })));
  } else if (kind === "category") {
    legend = [
      { label: "해당 학교", color: categoryColor },
      { label: "해당 없음", color: ZERO_COLOR },
    ];
  } else {
    const integerCounts = kind === "density" || specialEducation;
    legend = ramp.map((c, i) => {
      const low = integerCounts
        ? Math.max(1, Math.ceil((maximum * i) / 5))
        : (maximum * i) / 5;
      const high = integerCounts
        ? i === 4
          ? maximum
          : Math.ceil((maximum * (i + 1)) / 5) - 1
        : (maximum * (i + 1)) / 5;
      return { label: `${number(low)}–${number(high)}${unit}`, color: c };
    });
    legend = [...legend, { label: "0", color: ZERO_COLOR }];
  }
  if (
    kind === "value" &&
    maximum <= 5 &&
    maximum > 0 &&
    values.every((v) => v === null || Number.isInteger(v))
  ) {
    legend = Array.from({ length: maximum }, (_, i) => ({
      label: `${i + 1}${unit}`,
      color: ramp[Math.min(4, Math.floor(((i + 1) / maximum) * 5))],
    }));
    legend.push({ label: "0", color: ZERO_COLOR });
  }
  const hasMissing =
    kind === "region"
      ? issue
        ? issue.regions.some((r) => r.value === null)
        : REGION_CODES.some((code) => map.get(code) == null)
      : values.some((v) => v === null || !Number.isFinite(v));
  if (hasMissing && !legend.some((item) => item.label === "자료 없음")) {
    legend = [...legend, { label: "자료 없음", color: MISSING_COLOR }];
  }
  const note =
    issue?.note ??
    (kind === "density"
      ? "학교 위치를 기준으로 한 분포입니다. 거주지나 통학권을 뜻하지 않습니다."
      : kind === "region"
        ? `시군 전체 집계 · 학교별 값으로 배분하지 않습니다.${!hasSchoolLocations ? " 공식 학교 좌표 미확보로 시군 집계를 표시합니다." : ""}${regional.colorBuckets === "quantile" && !change ? " 색 구간: 고유값 5분위." : ""}${surveyedValues(bundle, indicator) && !change ? " 모든 조사 연도에 같은 색 구간을 씁니다." : ""}`
        : kind === "category"
          ? "본교 기준 · 분교 제외. 학교수는 해당 여부로 표시합니다."
          : specialEducation
            ? "일반학교 특수학급과 특수학교를 포함한 집계 · ◆ 특수학교"
            : `${ACTIVE_PROFILE.province.shortName} 전체 학교 기준 · 진한 색은 큰 값이며 적정·과밀 판정이 아닙니다.`);
  if (issue?.metric === "school-size") legend = [
    { label: "1~60명", color: [69,124,100,255] },
    { label: "61~999명", color: [77,112,146,255] },
    { label: "1,000명 이상", color: [122,102,149,255] },
    { label: "0명 (60명 이하에 포함)", color: ZERO_COLOR },
    { label: "자료 없음", color: MISSING_COLOR },
  ];
  if (issue?.regionOverlay) legend = issue.legend;
  const province = map.get(PROVINCE_CODE);
  const summary =
    issue?.provinceText ??
    `${ACTIVE_PROFILE.province.shortName} 전체 ${province == null ? "자료 없음" : formatWithUnit(def, province)}`;
  return {
    kind,
    proportional: issue?.metric === "school-size" || (issue?.issue.id === "special-education" && issue.metric !== "special-schools"),
    regionOverlay: issue?.regionOverlay,
    title,
    unit,
    maximum,
    summary,
    value,
    color,
    regionColor,
    legend,
    specialEducation,
    date: issue?.date ?? `기준 ${bundle.indicators[indicator]?.referenceDate ?? "미확인"}`,
    note,
  };
}
