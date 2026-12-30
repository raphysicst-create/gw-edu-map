import type { DataBundle } from "../data/types";
import { PROVINCE_CODE, type RegionCode } from "../geo/regions";
import { indicatorById } from "../indicators/registry";
import { trend } from "../stats";
import { formatChangeSince } from "../tooltipText";

/** What became of the value on screen since the first survey, or null where a value is missing. */
export function changeText(bundle: DataBundle, indicatorId: string, regionCode: RegionCode | null, years: readonly number[], year: number): string | null {
  const def = indicatorById(indicatorId), series = bundle.series[indicatorId], first = years[0];
  if (!def || !series) return null;
  if (year === first) return `${first}년부터 비교합니다`;
  const values = new Map(trend(series, regionCode ?? PROVINCE_CODE).map((row) => [row.year, row.value]));
  const then = values.get(first), now = values.get(year);
  return then == null || now == null ? null : formatChangeSince(def, first, now - then);
}
