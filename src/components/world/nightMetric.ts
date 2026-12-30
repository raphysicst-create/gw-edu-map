import { METRIC_RAMP, MISSING_COLOR, SPECIAL_RAMP, ZERO_COLOR, type MapMetricSpec, type MetricColor } from "@/lib/mapMetrics";

/** A value in the colours of the light map, which stands on dark ground. */
export interface NightMetric extends MapMetricSpec {
  /** What one light stands for. No colour of its own means that of the school. Null when the value does not count people. */
  light: { person: string; color: MetricColor | null } | null;
}

export const LIGHT_COLORS = {
  student: [255, 178, 84, 255],
  teacher: [114, 229, 189, 255],
  special: [176, 185, 255, 255],
} satisfies Record<string, MetricColor>;

const NIGHT_RAMP: MetricColor[] = [[70, 122, 112, 255], [86, 158, 134, 255], [114, 192, 152, 255], [158, 220, 174, 255], [212, 246, 206, 255]];
const NIGHT_SPECIAL: MetricColor[] = [[106, 100, 148, 255], [130, 122, 176, 255], [154, 146, 204, 255], [182, 174, 230, 255], [214, 208, 252, 255]];
const NIGHT_ZERO: MetricColor = [150, 164, 158, 230];
const NIGHT_MISSING: MetricColor = [98, 110, 106, 220];

const key = (color: readonly number[]) => color.join();
const NIGHT = new Map<string, MetricColor>([
  ...METRIC_RAMP.map((color, i) => [key(color), NIGHT_RAMP[i]] as const),
  ...SPECIAL_RAMP.map((color, i) => [key(color), NIGHT_SPECIAL[i]] as const),
  [key(ZERO_COLOR), NIGHT_ZERO],
  [key(MISSING_COLOR), NIGHT_MISSING],
]);
/** Steps of a scale have a counterpart; other colours keep their hue and become lighter. */
const night = (color: MetricColor): MetricColor =>
  NIGHT.get(key(color)) ?? [...color.slice(0, 3).map((c) => Math.round(c + (255 - c) * 0.35)), color[3]] as MetricColor;

/** Colours of whole 시군 stay as they are: they cover the ground, so the legend of the flat map holds. */
export function nightMetric(metric: MapMetricSpec, indicatorId: string, issueMetric?: string): NightMetric {
  if (metric.kind === "region") return { ...metric, light: null };
  const light = metric.unit !== "명" ? null
    : metric.specialEducation ? { person: issueMetric ? "특수학급 학생" : "특수학급·특수학교 학생", color: LIGHT_COLORS.special }
    : !issueMetric && indicatorId === "teachers_total" ? { person: "교원", color: LIGHT_COLORS.teacher }
    : { person: "학생", color: issueMetric === "school-size" ? null : LIGHT_COLORS.student };
  const legend = metric.legend.map((item) => ({ ...item, color: night(item.color) }));
  const height = metric.kind === "category"
    ? "기둥은 해당 학교의 자리만 나타내며 높이는 모두 같습니다."
    : `높이는 값에 정비례합니다(가장 높은 학교 ${metric.maximum.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}${metric.unit}).`;
  return {
    ...metric,
    light,
    // Every dot of the flat map has one size here; height tells the amount.
    proportional: false,
    color: (school) => (light?.color && metric.value(school) ? light.color : night(metric.color(school))),
    legend: metric.regionOverlay ? metric.legend
      : light?.color ? [{ label: `빛 하나 = ${light.person} 1명`, color: light.color }, ...legend.filter(({ label }) => label === "0" || label === "자료 없음")]
      : legend,
    note: `${light ? `빛 하나가 ${light.person} 한 명입니다. ` : ""}${height} 산은 음영으로만 나타냅니다. ${metric.note.replace("진한 색은", "밝은 색은")}`,
  };
}
