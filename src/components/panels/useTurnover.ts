"use client";

import { useMemo } from "react";
import type { RegionCode } from "@/lib/geo/regions";
import { useLatestData, useSchoolHistory, useYear } from "@/lib/history/YearProvider";
import { turnover } from "@/lib/history/year";

/** The yearly values that lights stand for. */
const FIELDS = { students_total: "students", teachers_total: "teachers", special_students: "specialStudents" } as const;

/** How many lights went out and came on since the first survey, in the province or in one 시군. Null where there are no such lights, and until the yearly file is here, which this loads. */
export function useTurnover(indicatorId: string, regionCode: RegionCode | null, shown: boolean): { gone: number; come: number } | null {
  const { years, year } = useYear();
  const latest = useLatestData();
  const field = shown && years.length > 1 ? FIELDS[indicatorId as keyof typeof FIELDS] : undefined;
  const history = useSchoolHistory(!!field);
  return useMemo(() => {
    if (!field || !history || year === years[0] || latest.status !== "ready") return null;
    // A school is either open today or in the list of closed ones, whatever year is on screen.
    const here = regionCode
      ? new Set([...latest.bundle.schools.schools, ...history.closed].filter((school) => school.regionCode === regionCode).map((school) => school.id))
      : undefined;
    return turnover(history, field, years[0], year, here);
  }, [history, field, year, years, regionCode, latest]);
}
