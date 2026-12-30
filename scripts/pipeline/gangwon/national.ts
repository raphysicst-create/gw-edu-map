import { CONTACT_SOURCE_IDS, CONTACT_SLUGS, attachBasicContacts } from "./basic-contacts";
import { BASIC_SOURCE_IDS, BASIC_SCOPE, BASIC_CHECKED_AT, parseBasicLearning } from "./basic-learning";
import basicReviewed from "../../../data/manual/gangwon/basic-learning.json";
import { AI_ID, AI_SCOPE, CAREER_ID, CAREER_SCOPE, parseAiSchools, parseCareerCenters } from "./career-ai";
/** National KESS + KOIES files, explicitly authorized on 2026-09-26. */
import { readFile } from "node:fs/promises";
import { ACTIVE_PROFILE } from "../../../src/lib/profiles";
import type { School, SchoolsFile } from "../../../src/lib/schools/types";
import type { EducationIssuesFile, SchoolIssueFacts } from "../../../src/lib/issues/types";
import type { IndicatorFile, SeriesFile } from "../../../src/lib/indicators/types";
import { buildCharset } from "../build-charset";
import { normalizeSchoolName, parseLocationCsv, type LocationRow } from "../lib/schools";
import { compileGangwonRelease } from "./compile";
import { aggregateGangwonSchoolIndicators, ruralStatus, SCHOOL_INDICATOR_IDS } from "./aggregate";
import { parseSchoolWorkbook, type MoeSchoolParseResult } from "./moe";
import { assertPublishable, assertSourceBytes, sourcePath, sha256, type SourceRegister } from "./source-register";
import locationCorrections from "../../../data/manual/gangwon/location-corrections.json";
import { pointInPolygon } from "../lib/point-in-polygon";
import type { FeatureCollection, Polygon, MultiPolygon } from "geojson";
import { attachLibraryLocations, parseClosedInventory, completeClosedInventory, parseDesignations, parseLibraries, parseWeeCenters, parseTogetherCareCenters } from "./supplement";

export const NATIONAL_YEARS = [2022, 2023, 2024, 2025, 2026] as const;
export const LOCATION_SOURCE_ID = "koies-school-locations-20260320";
const CARE_SOURCE_IDS = Array.from({ length: 6 }, (_, i) => `ncrc-together-care-20260926-page-${i + 1}`);
export const SPECIAL_SCHOOL_CODES = ["420061800", "420062400", "420063015", "420063020", "420063200", "420063300", "420063314", "420063500", "420063600"];
export const NATIONAL_SOURCE_IDS = [...NATIONAL_YEARS.map(year => `kess-school-level-${year}`), LOCATION_SOURCE_ID, ...SPECIAL_SCHOOL_CODES.map(code => `gwe-school-map-${code}`), "gwe-closed-20260901", "gwe-unused-20260901", "gwe-closed-directory-20260901", "gwe-libraries-20260926", "mois-designations-20260926", "nypi-wee-20260926", "gwe-library-locations-20260518", ...CARE_SOURCE_IDS, ...BASIC_SOURCE_IDS, ...CONTACT_SOURCE_IDS, CAREER_ID, AI_ID];
type LocationCorrection = typeof locationCorrections[number];

/** Unique, same-region/level/branch matches only; collisions are never guessed. */
export function matchNationalLocations(schools: School[], locations: LocationRow[], corrections: LocationCorrection[] = []) {
  const key = (s: { name: string; regionCode: string; level: string; branch: boolean }) =>
    `${s.regionCode}|${s.level}|${s.branch}|${normalizeSchoolName(s.name)}`;
  const counts = new Map<string, number>();
  for (const s of schools) counts.set(key(s), (counts.get(key(s)) ?? 0) + 1);
  const used = new Set<string>();
  const matches = new Map<string, LocationRow>();
  const unmatched: { id: string; name: string; reason: string }[] = [];
  for (const school of schools) {
    const candidates = locations.filter(loc => key(loc) === key(school) && loc.status === "운영");
    let location = candidates.length === 1 && counts.get(key(school)) === 1 ? candidates[0] : undefined;
    const correction = corrections.find(c => c.kediCode === school.kediCode);
    if (!location && correction) {
      const candidate = locations.find(l => l.id === correction.locationId);
      if (candidate && school.name === correction.schoolName && candidate.name === correction.locationName && candidate.regionCode === school.regionCode && candidate.level === school.level && candidate.status === "운영" && candidate.address === correction.address && school.address?.startsWith(correction.address)) location = candidate;
      else throw new Error(`수동 위치 대응 근거 불일치: ${school.name}`);
    }
    if (!location || used.has(location.id) || !Number.isFinite(location.lat) || !Number.isFinite(location.lng) || location.lat < 37 || location.lat > 39 || location.lng < 126 || location.lng > 130) {
      unmatched.push({ id: school.id, name: school.name, reason: school.level === "special" ? "위치 원천에 특수학교 미수록" : "동일 시군·학교급·본분교·학교명 위치를 유일하게 확인하지 못함" });
      continue;
    }
    used.add(location.id);
    matches.set(school.id, location);
  }
  return { matches, unmatched };
}

export async function compileNationalRelease(root: string, register: SourceRegister) {
  assertPublishable(register, NATIONAL_SOURCE_IDS);
  // Reuse the reviewed government geometry and the existing release contract.
  const { manifest, documents } = await compileGangwonRelease(root, register);
  const sources = NATIONAL_SOURCE_IDS.map(id => register.sources.find(s => s.sourceId === id)!);
  const read = async (id: string) => {
    const source = sources.find(s => s.sourceId === id)!;
    const bytes = await readFile(sourcePath(root, source.localPath!));
    assertSourceBytes(source, bytes);
    return bytes;
  };
  const populations: (MoeSchoolParseResult & { year: number; scopeKey: string })[] = [];
  for (const year of NATIONAL_YEARS) {
    const id = `kess-school-level-${year}`;
    const parsed = parseSchoolWorkbook(await read(id), id, `${year}-04-01`);
    populations.push({ ...parsed, year, scopeKey: "kess-four-levels-closed-excluded-gangwon-18" });
  }
  const latest = populations.at(-1)!;
  const latestSource = sources.find(s => s.sourceId === `kess-school-level-${latest.year}`)!;
  const sourceInfo = { name: latestSource.title, url: latestSource.landingUrl, referenceDate: latest.referenceDate };
  const locationSource = sources.find(s => s.sourceId === LOCATION_SOURCE_ID)!;
  const locationInfo = { name: locationSource.title, url: locationSource.landingUrl, referenceDate: locationSource.referenceDate! };
  const regionCodes = new Map(ACTIVE_PROFILE.regions.map(r => [r.name, r.code]));
  regionCodes.set(ACTIVE_PROFILE.province.name, ACTIVE_PROFILE.province.aggregateCode);
  const code = (name: string) => { const result = regionCodes.get(name); if (!result) throw new Error(`지역 불일치: ${name}`); return result; };
  const scope = `${latest.referenceDate} 강원 초·중·고·특수학교. 폐교 제외·휴교 포함. 학생·학급·교원은 분교 포함, 학교수·소규모 비율은 본교 기준. 위치 기준 ${locationSource.referenceDate}.`;
  const schools: School[] = latest.rows.filter(r => r.status === "active").map(row => {
    const kediCode = row.sourceSchoolIds.kedi;
    if (!kediCode) throw new Error(`최신 학교 공식 코드 누락: ${row.recordId}`);
    const students = row.counts.students.value, classes = row.counts.classes.value;
    return { id: `kedi-${kediCode}`, kediCode, sourceSchoolIds: row.sourceSchoolIds,
      sourceRecord: { sourceId: row.sourceId, sheet: row.sourceSheet, row: row.sourceRow },
      name: row.name, level: row.level, status: row.rawStatus, branch: row.branch === true,
      regionCode: code(row.regionName), address: row.address ?? undefined, lat: null, lng: null,
      students, classes, teachers: row.counts.teachers.value,
      studentsPerClass: students !== null && classes !== null && classes > 0 ? students / classes : null,
      small: row.branch === false && students !== null && students <= 60, statisticsSource: sourceInfo };
  });
  if (new Set(schools.map(s => s.id)).size !== schools.length) throw new Error("최신 학교코드 중복");
  const locations = parseLocationCsv((await read(LOCATION_SOURCE_ID)).toString("utf8"));
  if (locations.regionParseFailures.length) throw new Error("위치 자료의 강원 시군 해석 실패");
  const matching = matchNationalLocations(schools, locations.rows, locationCorrections);
  for (const school of schools) {
    const location = matching.matches.get(school.id);
    if (location) {
      school.lat = location.lat; school.lng = location.lng;
      school.sourceSchoolIds = { ...school.sourceSchoolIds, koies: location.id };
    } else school.locationMissingReason = matching.unmatched.find(s => s.id === school.id)!.reason;
  }
  for (const school of schools.filter(s => s.level === "special")) {
    const id = `gwe-school-map-${school.kediCode}`;
    const source = sources.find(s => s.sourceId === id);
    if (!source) continue;
    const html = (await read(id)).toString("utf8");
    const lat = Number(/var latitude = '([\d.]+)'/.exec(html)?.[1]);
    const lng = Number(/var longitude = '([\d.]+)'/.exec(html)?.[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error(`공식 학교 위치 해석 실패: ${school.name}`);
    school.lat = lat; school.lng = lng; delete school.locationMissingReason;
    school.locationSource = { address: school.address!, url: source.landingUrl, verifiedAt: source.referenceDate!, method: "학교 공식 찾아오시는 길에 게시된 위경도", mapUrl: source.landingUrl };
  }
  const regions = documents["regions.geojson"].data as FeatureCollection<Polygon | MultiPolygon, { code: string }>;
  for (const school of schools.filter(s => s.lat !== null)) {
    const region = regions.features.find(f => f.properties.code === school.regionCode);
    if (!region || !pointInPolygon([school.lng!, school.lat!], region.geometry)) throw new Error(`학교 좌표가 지정 시군 경계 밖: ${school.name}`);
  }
  const schoolIds = [latestSource.sourceId];
  const allYearsIds = NATIONAL_YEARS.map(year => `kess-school-level-${year}`);
  const schoolFile: SchoolsFile = { referenceDate: { stats: latest.referenceDate, location: locationSource.referenceDate }, source: { stats: sourceInfo, location: locationInfo }, schools };
  const locationIds = [LOCATION_SOURCE_ID, ...SPECIAL_SCHOOL_CODES.map(code => `gwe-school-map-${code}`)];
  documents["schools.json"] = { data: schoolFile, sourceIds: [...schoolIds, ...locationIds] };
  const available = (sourceIds: string[], referenceDate: string, scope: string) => ({ status: "available" as const, sourceIds, referenceDate, scope });
  manifest.latestYear = latest.year;
  manifest.sources.push(...sources.map(s => ({ sourceId: s.sourceId, name: s.title, providerName: s.providerName, url: s.landingUrl, referenceDate: s.referenceDate! })));
  manifest.features.schools = available([...schoolIds, ...locationIds], latest.referenceDate, `${scope} 특수학교 위치는 각 학교 공식 안내 확인일 기준.`);
  // Only supplement this year's missing area classification. Never project a
  // 2026 location backwards onto the historical school population.
  for (const row of latest.rows) {
    if (row.status !== "active" || ruralStatus(row) !== null) continue;
    const location = matching.matches.get(`kedi-${row.sourceSchoolIds.kedi}`);
    if (location?.cadastralAddress && row.address?.startsWith(location.address)) {
      row.verifiedAreaAddress = { address: location.cadastralAddress, sourceId: LOCATION_SOURCE_ID, referenceDate: locationSource.referenceDate! };
      if (ruralStatus(row) === null) delete row.verifiedAreaAddress;
    }
  }
  const cellsByYear = populations.map(pop => ({ year: pop.year, cells: aggregateGangwonSchoolIndicators({ ...pop, ...(pop.year === latest.year ? { baseline: populations[0] } : {}) }) }));
  const current = cellsByYear.at(-1)!.cells;
  for (const id of SCHOOL_INDICATOR_IDS) {
    const cells = current.filter(c => c.indicatorId === id);
    const years = id === "students_change_5y" ? [latest.year] : [...NATIONAL_YEARS];
    const sourceIds = id === "students_change_5y" ? [allYearsIds[0], latestSource.sourceId] : id === "rural_school_share" ? [...allYearsIds, LOCATION_SOURCE_ID] : allYearsIds;
    const rows = cells.map(c => ({ regionCode: code(c.regionName), value: c.value, ...(c.level ? { level: c.level } : {}), ...(c.reason ? { missingReason: c.reason } : {}) }));
    const indicator: IndicatorFile = { id, year: latest.year, referenceDate: latest.referenceDate, source: { name: latestSource.title, url: latestSource.landingUrl, year: latest.year }, rows };
    documents[`indicators/${id}.json`] = { data: { ...indicator, scope: id === "rural_school_share" ? `${scope} 주소 구분 결측은 동일 학교·도로명주소의 2026-03-20 공식 지번주소로 보완. 과거 연도에는 적용하지 않음.` : scope, ...(id === "students_change_5y" ? { baselineYear: NATIONAL_YEARS[0] } : {}) }, sourceIds: id === "rural_school_share" || id === "students_change_5y" ? sourceIds : schoolIds };
    const series: SeriesFile = { id, rows: cellsByYear.filter(p => years.includes(p.year)).flatMap(p => p.cells.filter(c => c.indicatorId === id && !c.level).map(c => ({ regionCode: code(c.regionName), year: p.year, value: c.value }))) };
    documents[`series/${id}.json`] = { data: series, sourceIds };
    manifest.indicators[id] = { ...available(sourceIds, latest.referenceDate, id === "students_change_5y" ? `${NATIONAL_YEARS[0]}→${latest.year} 시군 집계 증감률. 동일 학교 추적 패널이 아님.` : scope), years };
  }
  manifest.indicators.classrooms_per_school = { ...available(allYearsIds, latest.referenceDate, "KESS 용어정의의 일반·교과·특별·수준별·기타 교실 합계. 본교 행만 분자·분모에 포함. 분교 행은 합산하지 않음."), years: [...NATIONAL_YEARS] };
  const facts: Record<string, SchoolIssueFacts> = {};
  for (const row of latest.rows.filter(r => r.status === "active")) facts[`kedi-${row.sourceSchoolIds.kedi}`] = {
    kediCode: row.sourceSchoolIds.kedi, sourceRecord: { sourceId: row.sourceId, sheet: row.sourceSheet, row: row.sourceRow }, isMain: row.branch === false,
    status: row.rawStatus === "휴(원)교" ? "휴교" : row.rawStatus === "신설(원)교" ? "신설" : "기존",
    entrants: row.counts.entrants.value, specialClasses: row.counts.specialClasses.value, specialStudents: row.counts.specialStudents.value,
    librarianTeachers: row.counts.librarians.value, counselorTeachers: row.counts.counselors.value };
  const issues: EducationIssuesFile = { version: 1, statsReferenceDate: latest.referenceDate, sources: [{ ...sourceInfo, scope }], schools: facts, designations: Object.fromEntries(ACTIVE_PROFILE.regions.map(r => [r.code, null])) };
  const designationId = "mois-designations-20260926", libraryId = "gwe-libraries-20260926";
  const info = (id: string) => { const s = sources.find(s => s.sourceId === id)!; return { name: s.title, url: s.landingUrl, referenceDate: s.referenceDate!, scope: s.scope }; };
  issues.designations = parseDesignations((await read(designationId)).toString("utf8"));
  issues.sources.unshift(info(designationId));
  const weeId = "nypi-wee-20260926";
  const libraryLocationId = "gwe-library-locations-20260518";
  issues.resources = [...attachLibraryLocations(parseLibraries((await read(libraryId)).toString("utf8")), JSON.parse((await read(libraryLocationId)).toString("utf8")), info(libraryLocationId)), ...parseWeeCenters((await read(weeId)).toString("utf8"))];
  issues.resources.push(...parseTogetherCareCenters(await Promise.all(CARE_SOURCE_IDS.map(async id => (await read(id)).toString("utf8")))));
  // Check both the page and the reviewed image bytes before publishing facts.
  const basicBytes = new Map(await Promise.all(BASIC_SOURCE_IDS.map(async id => [id, await read(id)] as const)));
  issues.resources.push(...parseBasicLearning(new Map(basicReviewed.map(row => [row.slug, basicBytes.get(`gwe-basic-${row.slug}-20260926`)!.toString("utf8")]))));
  issues.resources.push(...parseCareerCenters((await read(CAREER_ID)).toString("utf8")), ...parseAiSchools(await read(AI_ID), schools));
  issues.resources = attachBasicContacts(issues.resources, new Map(await Promise.all(CONTACT_SLUGS.map(async slug => [slug, (await read(`gwe-basic-contact-${slug}-20260927`)).toString("utf8")] as const))));
  for (const resource of issues.resources) {
    if (resource.lat == null && resource.lng == null) continue;
    const region = regions.features.find(f => f.properties.code === resource.regionCode);
    if (!region || resource.lng == null || resource.lat == null || !pointInPolygon([resource.lng, resource.lat], region.geometry)) throw new Error(`시설 좌표가 지정 시군 경계 밖: ${resource.name}`);
  }
  issues.sources.push(info(libraryLocationId));
  const careSource = { ...info(CARE_SOURCE_IDS[0]), referenceDate: undefined, checkedAt: "2026-09-26" };
  issues.resourceSources = { reading: info(libraryId), libraries: info(libraryId), wellbeing: info(weeId), "wee-centers": info(weeId), care: careSource, "together-care-centers": careSource };
  const basicSource = { name: "시군별 공식 학습클리닉 안내 (기관별 링크는 목록 참조)", url: basicReviewed[0].url, checkedAt: BASIC_CHECKED_AT, scope: BASIC_SCOPE, coveredRegions: ACTIVE_PROFILE.regions.map(r => r.code) };
  issues.resourceSources["basic-learning"] = basicSource;
  issues.resourceSources["basic-centers"] = basicSource;
  const careerSource = { ...info(CAREER_ID), referenceDate: undefined, checkedAt: "2026-09-27", coveredRegions: ACTIVE_PROFILE.regions.map(r => r.code) };
  issues.resourceSources.career = careerSource;
  issues.resourceSources["career-centers"] = careerSource;
  issues.resourceSources["ai-education"] = info(AI_ID);
  issues.resourceSources["ai-focus-schools"] = info(AI_ID);
  issues.specialTrends = populations.flatMap(p => [...ACTIVE_PROFILE.regions.map(r => r.name), ACTIVE_PROFILE.province.name].map(regionName => {
    const rows = p.rows.filter(r => r.status === "active" && (regionName === ACTIVE_PROFILE.province.name || r.regionName === regionName));
    const sum = (special: boolean, field: string) => { const values = rows.filter(r => (r.level === "special") === special).map(r => r.counts[field].value); return values.some(v => v === null) ? null : values.reduce<number>((a, v) => a + v!, 0); };
    return { regionCode: code(regionName), year: p.year, regularStudents: sum(false, "specialStudents"), regularClasses: sum(false, "specialClasses"), specialStudents: sum(true, "students"), specialClasses: sum(true, "classes") };
  }));
  const issueIds = [...allYearsIds, designationId, libraryId, weeId, libraryLocationId, ...CARE_SOURCE_IDS, ...BASIC_SOURCE_IDS, ...CONTACT_SOURCE_IDS, CAREER_ID, AI_ID];
  documents["education-issues.json"] = { data: issues, sourceIds: issueIds };
  manifest.features.educationIssues = available(issueIds, latest.referenceDate, "학교 통계·특수교육 분리 추이·행안부 지정 현황·교육청 도서관 22개관·Wee센터 17곳·다함께돌봄센터 등재 56건·지역 학습클리닉 안내 18건. 자료별 기준일은 별도 표기.");
  for (const id of ["school-size", "special-education", "regional-sustainability", "reading", "wellbeing", "care", "basic-learning"]) manifest.issues[id] = available(issueIds, latest.referenceDate, manifest.features.educationIssues.scope!);

  manifest.issues["basic-learning"] = available([...BASIC_SOURCE_IDS, ...CONTACT_SOURCE_IDS], BASIC_CHECKED_AT, `${BASIC_SCOPE} 담당 연락처는 2026-09-27 업무분장으로 보충(18개 지역 연락처 제공).`);
  manifest.issues.career = available([CAREER_ID], "2026-09-27", CAREER_SCOPE);
  manifest.issues["ai-education"] = available([AI_ID, latestSource.sourceId], "2026-03-09", AI_SCOPE);

  const closedIds = ["gwe-closed-20260901", "gwe-unused-20260901", "gwe-closed-directory-20260901"];
  const closed = completeClosedInventory(JSON.parse((await read(closedIds[2])).toString("utf8")), parseClosedInventory(await read(closedIds[0]), await read(closedIds[1]), "2026-09-01"));
  const closedDate = "2026-09-01", provinceCode = ACTIVE_PROFILE.province.aggregateCode;
  const inventorySummary = [...ACTIVE_PROFILE.regions.map(r => ({ regionCode: r.code, retained: closed.retained[r.code], unused: closed.rows.filter(x => x.regionCode === r.code && x.usage === "미활용").length })), { regionCode: provinceCode, retained: closed.inUse + closed.unused, unused: closed.unused }];
  documents["closed-schools.json"] = { sourceIds: closedIds, data: { referenceDate: closedDate, publishedAt: "2026-09-15", source: { ...info(closedIds[0]), year: 2026 }, rows: closed.rows, inventorySummary } };
  const closedScope = "2026-09-01 보유 폐교재산 200건(누적 폐지 491건-처리종결 291건). 전체 명단 200건, 미활용 50건. 동일 기준일 교육청 집계·명단 대조. 속초 0·양양 6으로 분리. 최근 10년은 2017~2026 폐지학교 도 합계만 제공.";
  for (const id of ["closed_schools", "closed_schools_unused", "closed_schools_recent"]) {
    const rows = inventorySummary.map(r => ({ regionCode: r.regionCode, value: id === "closed_schools" ? r.retained : id === "closed_schools_unused" ? r.unused : r.regionCode === provinceCode ? closed.recent : null }));
    documents[`indicators/${id}.json`] = { sourceIds: closedIds, data: { id, year: 2026, referenceDate: closedDate, source: { ...info(closedIds[0]), year: 2026 }, scope: closedScope, rows } };
    documents[`series/${id}.json`] = { sourceIds: closedIds, data: { id, rows: rows.map(r => ({ ...r, year: 2026 })) } };
    manifest.indicators[id] = { ...available(closedIds, closedDate, closedScope), years: [2026] };
  }
  manifest.features.closedSchools = available(closedIds, closedDate, closedScope);
  manifest.issues["closed-assets"] = available(closedIds, closedDate, closedScope);
  const oldCharset = (documents["charset.json"].data as { charset: string }).charset;
  documents["charset.json"] = { data: { charset: buildCharset([oldCharset, ...schools.map(s => s.name)]) }, sourceIds: [...documents["charset.json"].sourceIds, ...schoolIds] };
  documents["provenance.json"] = { sourceIds: manifest.sources.map(s => s.sourceId), data: {
    compilerVersion: "gangwon-national-v1", schoolScope: scope,
    closedInventoryReconciliation: { referenceDate: closedDate, sources: closedIds, corrections: closed.corrections, nameAliases: [["문혜초교 대곡분교장", "문혜초 대곡분교장"], ["화촌초 율촌분교장", "남산초 율촌분교장"]] },
    sources: register.sources.filter(s => manifest.sources.some(m => m.sourceId === s.sourceId)).map(({ sourceId, providerName, title, landingUrl, referenceDate, sha256, license }) => ({ sourceId, providerName, title, landingUrl, referenceDate, sha256, license })),
    yearlyAudits: populations.map(p => ({ year: p.year, ...p.audit })),
    publishedSchoolRecords: schools.length, excludedClosedRecords: latest.rows.filter(r => r.status === "closed").length,
    areaAddressEvidence: latest.rows.filter(r => r.verifiedAreaAddress).map(r => ({ kediCode: r.sourceSchoolIds.kedi, name: r.name, originalAddress: r.address, ...r.verifiedAreaAddress })),
    coordinates: { available: schools.filter(s => s.lat !== null).length, missing: schools.filter(s => s.lat === null).length, referenceDate: locationSource.referenceDate, method: "정규화 학교명·시군·학교급·본분교 유일 매칭 + 근거 있는 수동 대응 + 특수학교 공식 안내. 모든 점 시군 경계 검사", corrections: locationCorrections, unmatched: schools.filter(s => s.lat === null).map(s => ({ id: s.id, name: s.name, reason: s.locationMissingReason })) },
    aggregation: { ratio: "분자 총합 / 분모 총합", missing: "결측을 0으로 바꾸지 않음", baseline: `${NATIONAL_YEARS[0]}→${latest.year} 시군 총계 비교`, historicalSchoolIds: "2022·2023 KESS 원문에는 학교코드가 없어 학교별 시계열 결합에 사용하지 않음" },
    indicatorMissingCells: Object.fromEntries(SCHOOL_INDICATOR_IDS.map(id => [id, current.filter(c => c.indicatorId === id && c.reason).map(({ regionName, level, reason }) => ({ regionName, level, reason }))])) } };
  manifest.dataVersion = `gangwon-${latest.year}-${sha256(Buffer.from(JSON.stringify({ sources: manifest.sources, indicators: manifest.indicators, issues: manifest.issues, features: manifest.features, documents }))).slice(0, 16)}`;
  return { manifest, documents };
}
