/**
 * The shape of public/history/school-history.json (npm run data:history). No
 * React import: the pipeline writes the file with the same types the app reads
 * it with.
 */
import type { SchoolLevel } from "../indicators/types";

export const YEARLY_FIELDS = ["students", "classes", "teachers", "entrants", "specialClasses", "specialStudents"] as const;
export type YearlyField = (typeof YEARLY_FIELDS)[number];

/**
 * One value per survey, in the order of `SchoolHistoryFile.years`. `null`
 * means the school was not open in that survey, never "0" and never "the
 * survey did not say": the pipeline refuses a file where those would mix.
 */
export type YearlyValues = Record<YearlyField, (number | null)[]>;

/** Where a school stood in earlier surveys, when that is not where it stands now. */
export interface FormerSite {
  /** First and last survey at this site. */
  from: number;
  to: number;
  lat: number;
  lng: number;
  /** Set when the exact point is not known: what the point stands for, as in "북방면 중심". */
  near?: string;
}

export interface FormerName {
  name: string;
  /** Last survey that used the name. */
  until: number;
  /** The school was a 본교 under this name and is a 분교장 now. */
  main?: true;
}

export interface SchoolHistory extends YearlyValues {
  /** Earlier names, oldest first, each with the last survey that used it. */
  formerNames?: FormerName[];
  formerSites?: FormerSite[];
}

/** A school that was open in an earlier survey and is gone from the latest one. */
export interface ClosedSchool extends SchoolHistory {
  id: string;
  name: string;
  level: SchoolLevel;
  branch: boolean;
  regionCode: string;
  lat: number;
  lng: number;
  near?: string;
  /** First survey that lists it as 폐교. */
  closedIn: number;
}

export interface HistorySource {
  name: string;
  url: string;
}

export interface SchoolHistoryFile {
  version: 1;
  years: number[];
  /** 조사 기준일 of each year, in the same order. */
  referenceDates: string[];
  source: HistorySource;
  /** Keyed by the `id` of the release's schools.json; every school there has an entry. */
  schools: Record<string, SchoolHistory>;
  closed: ClosedSchool[];
}
