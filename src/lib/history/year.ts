/**
 * An earlier survey in the shapes the app already draws, so the map, legend
 * and panels need no idea of time. Pure functions, no React import: the
 * pipeline validates the published files through the same code.
 */
import type { ReleaseManifest } from "../data/release";
import type { DataBundle } from "../data/types";
import { PROVINCE_CODE } from "../geo/regions";
import type { IndicatorFile } from "../indicators/types";
import type { EducationIssuesFile, SchoolIssueFacts } from "../issues/types";
import { schoolChartMetric } from "../schools/chart";
import type { School, SchoolSourceInfo } from "../schools/types";
import type { SchoolHistory, SchoolHistoryFile, YearlyField } from "./types";

function yearIndex(history: SchoolHistoryFile, year: number): number {
  const index = history.years.indexOf(year);
  if (index < 0) throw new Error(`school-history.json has no ${year} survey`);
  return index;
}

const openIn = (school: SchoolHistory, index: number) => school.students[index] !== null;

const nameIn = (school: SchoolHistory, year: number) => school.formerNames?.find((former) => year <= former.until);

/** The schools open in one survey, with the name, place and numbers they had in it. */
export function schoolsForYear(schools: readonly School[], history: SchoolHistoryFile, year: number, statisticsSource?: SchoolSourceInfo): School[] {
  const index = yearIndex(history, year);
  const inYear = <T extends Pick<School, "name" | "branch">>(school: T, past: SchoolHistory) => {
    const [students, classes, teachers] = [past.students[index], past.classes[index], past.teachers[index]];
    const former = nameIn(past, year);
    const branch = school.branch && !former?.main;
    return {
      ...school,
      name: former?.name ?? school.name, branch, students, classes, teachers,
      studentsPerClass: students !== null && classes ? students / classes : null,
      small: !branch && students !== null && students <= 60,
      status: `${year}년 조사`,
      statisticsSource,
    };
  };
  const open = schools.flatMap((school): School[] => {
    const past = history.schools[school.id];
    if (!past || !openIn(past, index)) return [];
    const site = past.formerSites?.find((former) => former.from <= year && year <= former.to);
    const shown = inYear(school, past);
    // The survey row and the address are those of the newest survey.
    delete shown.sourceRecord;
    if (site) { delete shown.address; delete shown.locationSource; }
    return [{
      ...shown,
      ...(site ? { lat: site.lat, lng: site.lng, near: site.near } : {}),
      ...(shown.name !== school.name || site ? { later: { ...(shown.name !== school.name ? { name: school.name } : {}), ...(site ? { moved: true as const } : {}) } } : {}),
    }];
  });
  const closed = history.closed.filter((school) => openIn(school, index)).map(({ id, name, level, branch, regionCode, lat, lng, near, closedIn, ...past }): School => {
    const shown = inYear({ id, name, level, branch, regionCode, lat, lng, ...(near ? { near } : {}) }, past);
    return { ...shown, later: { ...(shown.name !== name ? { name } : {}), closedIn } };
  });
  return [...open, ...closed];
}

/** A known school in a survey it is not part of, so that its card can stay open while the years play. */
export function absentSchool(schools: readonly School[], history: SchoolHistoryFile, id: string, year: number): School | null {
  const closed = history.closed.find((school) => school.id === id);
  const past = closed ?? history.schools[id];
  if (!past || openIn(past, yearIndex(history, year))) return null;
  const numbers = { students: null, classes: null, teachers: null, studentsPerClass: null, small: false };
  if (closed) {
    const { name, level, branch, regionCode, lat, lng, near } = closed;
    return { id, name, level, branch, regionCode, lat, lng, ...(near ? { near } : {}), ...numbers, status: `${closed.closedIn}년 조사부터 폐교` };
  }
  const school = schools.find((one) => one.id === id);
  if (!school) return null;
  const opened = history.years[past.students.findIndex((value) => value !== null)];
  return { ...school, ...numbers, statisticsSource: undefined, status: `${opened}년 조사부터 있는 학교` };
}

/** What the schools, or those `among` them, lost and gained between two surveys, added up school by school. The totals only tell the difference of the two. */
export function turnover(history: SchoolHistoryFile, field: YearlyField, from: number, to: number, among?: ReadonlySet<string>): { gone: number; come: number } {
  const [before, after] = [yearIndex(history, from), yearIndex(history, to)];
  const sum = { gone: 0, come: 0 };
  for (const [id, school] of [...Object.entries(history.schools), ...history.closed.map((one) => [one.id, one] as const)]) {
    if (among && !among.has(id)) continue;
    const change = (school[field][after] ?? 0) - (school[field][before] ?? 0);
    if (change < 0) sum.gone -= change;
    else sum.come += change;
  }
  return sum;
}

/** What has changed about a school since the survey on screen, in short notes for its card. */
export function changesSince({ later, near }: Pick<School, "later" | "near">): string[] {
  return [
    later?.name && `${later.closedIn ? "이후" : "지금"} 이름 ${later.name}`,
    later?.moved && "그 뒤 지금 위치로 이전",
    later?.closedIn && `${later.closedIn}년 조사부터 폐교`,
    near && `위치 근사 · ${near}`,
  ].filter((note): note is string => !!note);
}

/** The per-school facts that three indicators read, from the survey itself. Teacher placements have no yearly data. */
export function factsForYear(latest: EducationIssuesFile, history: SchoolHistoryFile, year: number): EducationIssuesFile {
  const index = yearIndex(history, year);
  const facts = (past: SchoolHistory, isMain: boolean): SchoolIssueFacts => ({
    isMain, status: `${year}년 조사`,
    entrants: past.entrants[index], specialClasses: past.specialClasses[index], specialStudents: past.specialStudents[index],
  });
  return {
    ...latest,
    statsReferenceDate: history.referenceDates[index],
    schools: Object.fromEntries([
      ...Object.entries(history.schools).map(([id, past]) => [id, past, latest.schools[id]?.isMain ?? true] as const),
      ...history.closed.map((past) => [past.id, past, !past.branch] as const),
    ].filter(([, past]) => openIn(past, index)).map(([id, past, isMain]) => [id, facts(past, isMain || !!nameIn(past, year)?.main)])),
  };
}

/** The highest value of any school in any survey, per indicator: one scale of heights and colours for all years. */
export function schoolPeaks(schools: readonly School[], history: SchoolHistoryFile): Partial<Record<string, number>> {
  const nobody: EducationIssuesFile = { version: 1, statsReferenceDate: "", sources: [], schools: {}, designations: {} };
  const surveys = history.years.map((year) => [schoolsForYear(schools, history, year), factsForYear(nobody, history, year)] as const);
  return Object.fromEntries(["students_total", "classes_total", "teachers_total", "students_per_class", "students_per_teacher", "special_classes", "special_students"]
    .map((id) => [id, Math.max(...surveys.flatMap(([open, facts]) => open.map((school) => schoolChartMetric(id, undefined, facts)?.value(school) ?? 0)))]));
}

/** 학교급 rows of the students in one survey; the published series have totals only. */
function levelRows(schools: readonly School[]): IndicatorFile["rows"] {
  const sums = new Map<string, IndicatorFile["rows"][number] & { value: number }>();
  for (const { regionCode, level, students } of schools) for (const code of [regionCode, PROVINCE_CODE]) {
    const row = sums.get(`${code}/${level}`) ?? { regionCode: code, level, value: 0 };
    row.value += students ?? 0;
    sums.set(`${code}/${level}`, row);
  }
  return [...sums.values()];
}

/** The loaded bundle as of one survey. Indicators without yearly data keep their own file and date. */
export function bundleForYear<B extends DataBundle>(bundle: B, history: SchoolHistoryFile, year: number): B {
  const referenceDate = history.referenceDates[yearIndex(history, year)];
  if (year === bundle.manifest.latestYear) return bundle;
  const { schools, manifest } = bundle;
  const published = (manifest as ReleaseManifest).sources.find((source) => source.sourceId === `kess-school-level-${year}`);
  const source: SchoolSourceInfo = { name: published?.name ?? history.source.name, url: published?.url ?? history.source.url, referenceDate };
  const open = schoolsForYear(schools.schools, history, year, source);
  return {
    ...bundle,
    manifest: { ...manifest, latestYear: year },
    schools: {
      referenceDate: { ...schools.referenceDate, stats: referenceDate },
      source: { ...schools.source, stats: source },
      schools: open,
    },
    indicators: Object.fromEntries(Object.entries(bundle.indicators).map(([id, file]) => {
      const rows = bundle.series[id]?.rows.filter((row) => row.year === year);
      return [id, file && rows?.length
        ? { ...file, year, referenceDate, source: { ...file.source, name: source.name, url: source.url, year }, rows: [...rows.map(({ regionCode, value }) => ({ regionCode, value })), ...(id === "students_total" ? levelRows(open) : [])] }
        : file];
    })),
  };
}
