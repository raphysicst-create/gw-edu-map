import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { buildHistory, roadAddress, type Lineage, type Survey, type SurveyRow } from "../../scripts/pipeline/lib/history";
import * as reviewed from "../../scripts/pipeline/gangwon/school-lineage";
import { checkHistory } from "../../src/lib/history/check";
import { YEARLY_FIELDS, type SchoolHistoryFile } from "../../src/lib/history/types";
import { bundleForYear, changesSince, factsForYear, schoolPeaks, schoolsForYear, turnover } from "../../src/lib/history/year";
import type { DataBundle } from "../../src/lib/data/types";
import type { IndicatorFile, SeriesFile } from "../../src/lib/indicators/types";
import type { EducationIssuesFile } from "../../src/lib/issues/types";
import type { SchoolsFile } from "../../src/lib/schools/types";
import { readReleased, releaseManifest } from "../unit/releaseFixture";

const NOTHING: Lineage = { renames: [], closed: [], formerSites: [], opened: [], sameSite: [], newCodes: [] };
const SOURCE = { name: "KESS", url: "https://kess.kedi.re.kr" };

function row(name: string, students: number, over: Partial<SurveyRow> = {}): SurveyRow {
  return {
    regionCode: "51130", level: "elem", name, branch: false, closed: false,
    address: "강원특별자치도 원주시 중앙로 1", students, classes: 6, teachers: 9, entrants: 5,
    specialClasses: 1, specialStudents: 2, ...over,
  };
}
const survey = (year: number, ...rows: SurveyRow[]): Survey => ({ year, referenceDate: `${year}-04-01`, rows });
const school = (id: string, kediCode: string) => ({ id, kediCode });
const build = (surveys: Survey[], schools: ReturnType<typeof school>[], lineage: Lineage) => buildHistory(surveys, schools, lineage, SOURCE);

describe("roadAddress", () => {
  it.each([
    ["강원도 원주시 흥업면 사제로 101흥업초등학교 (흥업면)", "원주시 사제로 101"],
    ["강원도 인제군 서화면 금강로 1801-42. 서화초등학교서성분교 (서화면)", "인제군 금강로 1801-42"],
    ["강원도 삼척시 도계읍 도계느티로 36. 도계중학교 (도계읍. 도계중학교)", "삼척시 도계느티로 36"],
    ["강원특별자치도 고성군 토성면 아야진길 15아야진길15", "고성군 아야진길 15"],
    ["강원특별자치도 춘천시 신북읍 상천1길. 31 (신북읍)", "춘천시 상천1길 31"],
    ["강원특별자치도 화천군 하남면 논미1길 153논미분교", "화천군 논미1길 153"],
    ["강원특별자치도 태백시 장성로 265(장성동) 109-3", "태백시 장성로 265"],
  ])("reads the street and number out of %s", (raw, expected) => {
    expect(roadAddress(raw)).toBe(expected);
  });

  it.each([
    ["강원도 횡성군 둔내면 둔내로 47. 6 (둔내면)", "강원도 횡성군 둔내면 둔내로47번길 6(둔내면)"],
    ["강원도 원주시 부론면부귀로 35", "강원특별자치도 원주시 부론면 부귀로 35부론중학교"],
    ["강원도 원주시 정중앙로. 658번길 19", "강원도 원주시 정중앙로658번길 19"],
  ])("reads two spellings of one address alike", (one, other) => {
    expect(roadAddress(one)).toBe(roadAddress(other));
  });

  it("throws on an address without a street", () => {
    expect(() => roadAddress("강원특별자치도 원주시")).toThrow(/원주시/);
  });
});

describe("buildHistory", () => {
  it("lets a school become a 분교장 only where the review says so", () => {
    const surveys = [
      survey(2022, row("오음초등학교", 8), row("유촌초등학교", 30, { address: "강원도 원주시 다른로 3" })),
      survey(2023, row("유촌초등학교오음분교장", 6, { branch: true, kediCode: "1" }), row("유촌초등학교", 28, { address: "강원도 원주시 다른로 3", kediCode: "2" })),
    ];
    const rename = { regionCode: "51130", level: "elem" as const, from: "오음초등학교", to: "유촌초등학교오음분교장", since: 2023 };
    expect(() => build(surveys, [school("A", "1"), school("B", "2")], { ...NOTHING, renames: [rename] })).toThrow(/본교 before and 분교장 now/);
    const file = build(surveys, [school("A", "1"), school("B", "2")], { ...NOTHING, renames: [{ ...rename, toBranch: true }] });
    expect(file.schools.A.formerNames).toEqual([{ name: "오음초등학교", until: 2022, main: true }]);
  });

  it("joins the years of a renamed school at one address", () => {
    const file = build(
      [survey(2022, row("옛초등학교", 30)), survey(2023, row("새초등학교", 20, { kediCode: "1" }))],
      [school("A", "1")],
      { ...NOTHING, renames: [{ regionCode: "51130", level: "elem", from: "옛초등학교", to: "새초등학교", since: 2023 }] },
    );
    expect(file.schools.A.students).toEqual([30, 20]);
    expect(file.schools.A.formerNames).toEqual([{ name: "옛초등학교", until: 2022 }]);
  });

  it("refuses a rename when the two names stood at different addresses", () => {
    expect(() => build(
      [survey(2022, row("옛초등학교", 30)), survey(2023, row("새초등학교", 20, { kediCode: "1", address: "강원특별자치도 원주시 다른로 9" }))],
      [school("A", "1")],
      { ...NOTHING, renames: [{ regionCode: "51130", level: "elem", from: "옛초등학교", to: "새초등학교", since: 2023 }] },
    )).toThrow(/옛초등학교.*중앙로 1.*다른로 9/);
  });

  it("names every school whose disappearance nobody has explained", () => {
    expect(() => build(
      [survey(2022, row("가초등학교", 30), row("나초등학교", 4)), survey(2023, row("가초등학교", 28, { kediCode: "1" }))],
      [school("A", "1")], NOTHING,
    )).toThrow(/2022.*나초등학교/);
  });

  it("names a school that appears without being listed as opened", () => {
    expect(() => build(
      [survey(2022, row("가초등학교", 30)), survey(2023, row("가초등학교", 28, { kediCode: "1" }), row("나초등학교", 4, { kediCode: "2" }))],
      [school("A", "1"), school("B", "2")], NOTHING,
    )).toThrow(/나초등학교.*2023/);
  });

  it("keeps a closed school with nulls after it closed, once the survey itself says 폐교", () => {
    const closed = { id: "closed:na", regionCode: "51130", level: "elem" as const, name: "나초등학교", lastYear: 2022, lat: 37.3, lng: 127.9, near: "옥도면 어떤섬" };
    const open = [survey(2022, row("가초등학교", 30), row("나초등학교", 4)), survey(2023, row("가초등학교", 28, { kediCode: "1" }))];
    expect(() => build(open, [school("A", "1")], { ...NOTHING, closed: [closed] })).toThrow(/나초등학교.*폐교/);

    open[1].rows.push(row("나초등학교", 0, { closed: true }));
    const file = build(open, [school("A", "1")], { ...NOTHING, closed: [closed] });
    expect(file.closed).toHaveLength(1);
    expect(file.closed[0]).toMatchObject({ id: "closed:na", closedIn: 2023, near: "옥도면 어떤섬", students: [4, null], entrants: [5, null] });
    expect(file.schools.A.students).toEqual([30, 28]);
  });

  it("tells an unexplained move from a listed one", () => {
    const surveys = [
      survey(2022, row("가초등학교", 30, { address: "강원도 원주시 옛길 3" })),
      survey(2023, row("가초등학교", 90, { kediCode: "1" })),
    ];
    expect(() => build(surveys, [school("A", "1")], NOTHING)).toThrow(/가초등학교.*옛길 3.*중앙로 1/);
    const site = { schoolId: "A", from: 2022, to: 2022, lat: 37.35, lng: 127.95, near: "구암동" };
    expect(build(surveys, [school("A", "1")], { ...NOTHING, formerSites: [site] }).schools.A.formerSites)
      .toEqual([{ from: 2022, to: 2022, lat: 37.35, lng: 127.95, near: "구암동" }]);
    expect(build(surveys, [school("A", "1")], { ...NOTHING, sameSite: ["A"] }).schools.A.formerSites).toBeUndefined();
  });

  it("refuses a former site in years when the address did not change", () => {
    expect(() => build(
      [survey(2022, row("가초등학교", 30)), survey(2023, row("가초등학교", 28, { kediCode: "1" }))],
      [school("A", "1")],
      { ...NOTHING, formerSites: [{ schoolId: "A", from: 2022, to: 2022, lat: 37.35, lng: 127.95 }] },
    )).toThrow(/A.*2022/);
  });

  it("refuses a school whose KEDI code changed until someone has reviewed it", () => {
    const surveys = [survey(2024, row("가초등학교", 30, { kediCode: "0" })), survey(2025, row("가초등학교", 28, { kediCode: "1" }))];
    expect(() => build(surveys, [school("A", "1")], NOTHING)).toThrow(/2025 가초등학교.*0.*1/);
    expect(build(surveys, [school("A", "1")], { ...NOTHING, newCodes: [{ schoolId: "A", year: 2025 }] }).schools.A.students).toEqual([30, 28]);
  });

  it("refuses a blank value instead of passing it off as a year the school was closed", () => {
    expect(() => build([survey(2023, row("가초등학교", 28, { kediCode: "1", teachers: null }))], [school("A", "1")], NOTHING))
      .toThrow(/가초등학교.*teachers/);
  });
});

describe("the published history", () => {
  const history = JSON.parse(readFileSync("public/history/school-history.json", "utf8")) as SchoolHistoryFile;
  const schools = readReleased<SchoolsFile>("schools.json");
  const facts = readReleased<EducationIssuesFile>("education-issues.json");
  const series = (id: string) => readReleased<SeriesFile>(`series/${id}.json`);
  const all = [...Object.values(history.schools), ...history.closed];

  it("belongs to the published release", () => {
    expect(checkHistory(history, schools, series("students_total"))).toEqual([]);
    expect(checkHistory(history, { ...schools, schools: schools.schools.slice(1) })).toContain("it has schools that the release does not");
  });

  it("holds the 640 schools of today and the 18 that closed, as the review lists them", () => {
    expect(history.years).toEqual([2022, 2023, 2024, 2025, 2026]);
    expect(Object.keys(history.schools)).toHaveLength(640);
    expect(history.closed.map(({ name, closedIn }) => [name, closedIn])).toEqual(reviewed.closed.map(({ name, lastYear }) => [name, lastYear + 1]));
    expect(all.flatMap((one) => one.formerNames ?? [])).toHaveLength(reviewed.renames.length);
    expect(all.flatMap((one) => one.formerSites ?? [])).toHaveLength(reviewed.formerSites.length);
    for (const one of all) for (const field of YEARLY_FIELDS) expect(one[field].map((value) => value === null)).toEqual(one.students.map((value) => value === null));
  });

  it("says where a point is only roughly right, and keeps every point inside Gangwon", () => {
    expect(history.closed.filter((one) => !one.near).map(({ name }) => name)).toEqual(["도계여자중학교"]);
    for (const { lat, lng } of [...history.closed, ...all.flatMap((one) => one.formerSites ?? [])]) {
      expect(lat).toBeGreaterThan(37); expect(lat).toBeLessThan(38.7);
      expect(lng).toBeGreaterThan(127); expect(lng).toBeLessThan(129.4);
    }
  });

  it.each(history.years)("adds up to the published totals of every 시군 in %i", (year) => {
    const open = schoolsForYear(schools.schools, history, year), yearly = factsForYear(facts, history, year);
    const sums: Record<string, (one: (typeof open)[number]) => number> = {
      students_total: (one) => one.students!, classes_total: (one) => one.classes!, teachers_total: (one) => one.teachers!,
      schools_total: (one) => (one.branch ? 0 : 1), small_schools: (one) => (one.small ? 1 : 0),
      special_classes: (one) => yearly.schools[one.id].specialClasses!, special_students: (one) => yearly.schools[one.id].specialStudents!,
      zero_entrant_schools: (one) => (yearly.schools[one.id].isMain && yearly.schools[one.id].entrants === 0 ? 1 : 0),
    };
    for (const [id, count] of Object.entries(sums)) for (const { regionCode, value } of series(id).rows.filter((one) => one.year === year)) {
      const sum = open.filter((one) => regionCode === "51000" || one.regionCode === regionCode).reduce((total, one) => total + count(one), 0);
      expect(`${id} ${regionCode} ${sum}`).toBe(`${id} ${regionCode} ${value}`);
    }
  });

  it("gives a school the name, place and kind it had, and says what came later", () => {
    const of = (year: number, id: string) => schoolsForYear(schools.schools, history, year).find((one) => one.id === id);
    expect(of(2023, "kedi-427921452")).toMatchObject({ name: "오음초등학교", branch: false, small: true, near: "간동면 중심", later: { name: "유촌초등학교오음분교장", closedIn: 2025 } });
    expect(of(2024, "kedi-427921452")).toMatchObject({ name: "유촌초등학교오음분교장", branch: true, small: false, later: { closedIn: 2025 } });
    expect(of(2025, "kedi-427921452")).toBeUndefined();
    expect(changesSince(of(2023, "kedi-427921452")!)).toEqual(["이후 이름 유촌초등학교오음분교장", "2025년 조사부터 폐교", "위치 근사 · 간동면 중심"]);
    expect(of(2024, "kedi-420041200")).toBeUndefined(); // 섬강고등학교 opened in 2025.
    const moved = of(2024, "kedi-421121419")!, today = schools.schools.find((one) => one.id === "kedi-421121419")!;
    expect(moved).toMatchObject({ name: "신동초등학교", near: "신사우동 중심", later: { moved: true } });
    expect(moved.address).toBeUndefined();
    expect(of(2025, "kedi-421121419")).toMatchObject({ lat: today.lat, lng: today.lng, address: today.address });
  });

  it("counts lights going out and coming on, not just the net change", () => {
    const { gone, come } = turnover(history, "students", 2022, 2026);
    expect([gone, come, gone - come]).toEqual([21_639, 5_731, 147_101 - 131_193]);
  });

  it("puts one survey into the shape of the newest one", () => {
    const students = readReleased<IndicatorFile>("indicators/students_total.json"), closed = readReleased<IndicatorFile>("indicators/closed_schools.json");
    const bundle = { manifest: releaseManifest, schools, indicators: { students_total: students, closed_schools: closed }, series: { students_total: series("students_total"), closed_schools: series("closed_schools") } } as unknown as DataBundle;
    const past = bundleForYear(bundle, history, 2023);
    expect(past.manifest.latestYear).toBe(2023);
    expect(past.schools.source.stats).toMatchObject({ name: "KESS 2023년 학교별 주요통계", referenceDate: "2023-04-01" });
    expect(past.indicators.students_total).toMatchObject({ year: 2023, referenceDate: "2023-04-01" });
    // What was published once keeps its own date.
    expect(past.indicators.closed_schools).toBe(closed);
    // The 학교급 of the newest survey, added up the same way, are those published.
    const levels = bundleForYear({ ...bundle, manifest: { ...bundle.manifest, latestYear: 2027 } } as DataBundle, history, 2026).indicators.students_total!.rows.filter((one) => one.level);
    const key = (one: { regionCode: string; level?: string }) => `${one.regionCode}/${one.level}`;
    const published = new Map(students.rows.filter((one) => one.level).map((one) => [key(one), one.value]));
    expect(levels.length).toBeGreaterThan(60);
    for (const one of levels) expect([key(one), one.value]).toEqual([key(one), published.get(key(one))]);
  });

  it("knows the tallest school of all surveys", () => {
    expect(schoolPeaks(schools.schools, history)).toMatchObject({ students_total: 1420, teachers_total: 103, classes_total: 62, special_students: 213 });
  });
});
