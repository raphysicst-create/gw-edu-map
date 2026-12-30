/**
 * Builds public/history/school-history.json, every school of the yearly KESS
 * surveys with its numbers per year, for the timeline of the map. See
 * ../lib/history.ts for how the surveys are joined and school-lineage.ts for
 * the reviewed links.
 *
 * It stands beside the published release, not in it: the release does not say
 * how schools continue over the years, and must not change when that does. The
 * two are checked against each other here, in the tests, and once more by the
 * app (src/lib/history/YearProvider.tsx).
 *
 * The workbooks are not in the repository: npm run data:gangwon:fetch -- <sourceId>.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import mapshaper from "mapshaper";

import { YEARLY_FIELDS } from "../../../src/lib/history/types";
import { checkHistory } from "../../../src/lib/history/check";
import type { SeriesFile } from "../../../src/lib/indicators/types";
import { ACTIVE_PROFILE } from "../../../src/lib/profiles";
import type { SchoolsFile } from "../../../src/lib/schools/types";
import { buildHistory, type Lineage, type Survey, type SurveyRow } from "../lib/history";
import { parseSchoolWorkbook } from "./moe";
import * as reviewed from "./school-lineage";
import { assertSourceBytes, sourcePath, type SourceRegister } from "./source-register";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const DATA = path.join(ROOT, "public/data");
const OUT = path.join(ROOT, "public/history/school-history.json");
const YEARS = [2022, 2023, 2024, 2025, 2026];

const readJson = async <T>(file: string) => JSON.parse(await readFile(file, "utf8")) as T;

async function readSurvey(register: SourceRegister, year: number): Promise<Survey> {
  const id = `kess-school-level-${year}`;
  const source = register.sources.find((one) => one.sourceId === id);
  if (!source?.localPath) throw new Error(`${id}: not in the source register`);
  const bytes = await readFile(sourcePath(ROOT, source.localPath));
  assertSourceBytes(source, bytes);
  const parsed = parseSchoolWorkbook(bytes, id, `${year}-04-01`);
  const codes = new Map(ACTIVE_PROFILE.regions.map((region) => [region.name, region.code]));
  return {
    year, referenceDate: parsed.referenceDate,
    rows: parsed.rows.map((row): SurveyRow => {
      const regionCode = codes.get(row.regionName);
      if (!regionCode || !row.address || row.branch === null) throw new Error(`${year} ${row.name}: no 시군, address or 본분교`);
      return {
        regionCode, level: row.level, name: row.name, branch: row.branch, closed: row.status !== "active", address: row.address,
        ...(row.sourceSchoolIds.kedi ? { kediCode: row.sourceSchoolIds.kedi } : {}),
        ...(Object.fromEntries(YEARLY_FIELDS.map((field) => [field, row.counts[field].value])) as Pick<SurveyRow, (typeof YEARLY_FIELDS)[number]>),
      };
    }),
  };
}

/** The point well inside each 읍·면·동 of a 시군. */
async function middles(release: string, regionCode: string): Promise<Map<string, { lat: number; lng: number }>> {
  const text = await readFile(path.join(release, "emd", `${regionCode}.geojson`), "utf8");
  const output = await mapshaper.applyCommands('-i in.geojson -each "point=[this.innerX, this.innerY]" -o out.geojson format=geojson', { "in.geojson": text });
  const { features } = JSON.parse(output["out.geojson"]) as FeatureCollection<Polygon | MultiPolygon, { name: string; point: [number, number] }>;
  return new Map(features.map(({ properties: { name, point: [lng, lat] } }) => [name, { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 }]));
}

/** The file's own fields on the first line, then one line per school, so that a new survey reads as a diff. */
function linePerSchool(head: object, schools: Record<string, unknown>, closed: readonly unknown[]): string {
  return `${JSON.stringify(head).slice(0, -1)},\n"schools":{\n${Object.entries(schools).map(([id, school]) => `${JSON.stringify(id)}:${JSON.stringify(school)}`).join(",\n")}\n},\n"closed":[\n${closed.map((school) => JSON.stringify(school)).join(",\n")}\n]}\n`;
}

async function main() {
  const { dataVersion } = await readJson<{ dataVersion: string }>(path.join(DATA, "manifest.json"));
  const release = path.join(DATA, "releases", dataVersion);
  const [register, published, students] = await Promise.all([
    readJson<SourceRegister>(path.join(ROOT, "data/sources/gangwon/national-sources.json")),
    readJson<SchoolsFile>(path.join(release, "schools.json")),
    readJson<SeriesFile>(path.join(release, "series/students_total.json")),
  ]);
  const surveys = await Promise.all(YEARS.map((year) => readSurvey(register, year)));

  const places = new Map<string, Map<string, { lat: number; lng: number }>>();
  const middleOf = async (regionCode: string, district: string) => {
    if (!places.has(regionCode)) places.set(regionCode, await middles(release, regionCode));
    const point = places.get(regionCode)!.get(district);
    if (!point) throw new Error(`${regionCode}: no ${district} among the published 읍·면·동`);
    return { ...point, near: `${district} 중심` };
  };
  const closed: Lineage["closed"][number][] = [];
  for (const { site, ...school } of reviewed.closed) {
    const row = surveys.find((survey) => survey.year === school.lastYear)!.rows.find((one) => one.regionCode === school.regionCode && one.level === school.level && one.name === school.name);
    const district = /[시군]\s+([가-힣]+[읍면])/.exec(row?.address ?? "")?.[1];
    if (!row || (!site && !district)) throw new Error(`${school.name}: no 읍·면 in the address of ${school.lastYear}`);
    closed.push({ ...school, id: row.kediCode ? `kedi-${row.kediCode}` : `closed-${school.regionCode}-${school.name}`, ...(site ?? await middleOf(school.regionCode, district!)) });
  }
  const formerSites: Lineage["formerSites"][number][] = [];
  for (const { site, ...move } of reviewed.formerSites) {
    const regionCode = published.schools.find((school) => school.id === move.schoolId)!.regionCode;
    formerSites.push({ ...move, ...("district" in site ? await middleOf(regionCode, site.district) : site) });
  }

  const history = buildHistory(surveys, published.schools, { ...reviewed, closed, formerSites }, { name: "KESS 학교별 주요통계", url: published.source.stats.url });
  const problems = checkHistory(history, published, students);
  if (problems.length) throw new Error(`The history does not match the published release:\n- ${problems.join("\n- ")}`);
  const { schools, closed: gone, ...head } = history;
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, linePerSchool(head, schools, gone));
  console.log(`[history] ${head.years.join(", ")}: ${Object.keys(schools).length} open schools, ${gone.length} closed, ${reviewed.renames.length} renames, ${formerSites.length} former sites`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
