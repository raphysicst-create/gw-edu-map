import XLSX from "xlsx";
import { createRequire } from "node:module";
const { JSDOM } = createRequire(import.meta.url)("jsdom") as { JSDOM: new (html: string) => { window: { document: Document } } };
import { ACTIVE_PROFILE } from "../../../src/lib/profiles";
import type { ClosedSchoolRow } from "../../../src/lib/closedSchools/types";
import type { IssueResource, IssueSource } from "../../../src/lib/issues/types";

const regions = ACTIVE_PROFILE.regions;
const table = (bytes: Uint8Array) => {
  const book = XLSX.read(bytes, { type: "buffer" });
  return XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[book.SheetNames[0]], { header: 1, defval: null });
};
const count = (value: unknown) => {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw new Error(`폐교 집계 숫자 오류: ${value}`);
  return value;
};

/** The management workbook has 17 offices, with Sokcho/Yangyang combined. */
export function parseClosedInventory(summaryBytes: Uint8Array, unusedBytes: Uint8Array, referenceDate = "2026-06-01") {
  const summary = table(summaryBytes), raw = table(unusedBytes);
  if (referenceDate === "2026-06-01" ? !String(summary[0]?.[0]).includes("2026. 6. 1.") : referenceDate !== "2026-09-01" || summary[0]?.[0] !== "폐 교 재 산 관 리 현 황") throw new Error("폐교 기준일·형식 변경: 재검토 필요");
  const current = summary.find(r => r[0] === "당월")!;
  const cumulative = count(current[1]), disposed = count(current[2]), inUse = count(current[5]), unused = count(current[10]);
  if (cumulative !== disposed + inUse + unused || count(current[3]) + count(current[4]) !== inUse) throw new Error("폐교 도 합계 불일치");
  const header = summary.findIndex(r => r[0] === "구분" && r[1] === "춘천");
  if (header < 0) throw new Error("교육지원청별 표 누락");
  const retained: Record<string, number | null> = Object.fromEntries(regions.map(r => [r.code, null]));
  const officeUnused = new Map<string, number>();
  const officeUsage = new Map<string, { selfUse: number; leased: number }>();
  let total = 0;
  for (let col = 1; col <= 17; col++) {
    const office = String(summary[header][col]).replace(/\s/g, "");
    const remaining = count(summary[header + 5][col]) - count(summary[header + 1][col]);
    // Blank cells in the source's additive table are checked through residuals,
    // not generally treated as zero in arbitrary datasets.
    const unusedValue = summary[header + 4][col];
    const used = Number(summary[header + 2][col] ?? 0) + Number(summary[header + 3][col] ?? 0);
    const unusedCount = unusedValue === null ? remaining - used : count(unusedValue);
    if (unusedCount < 0 || remaining !== used + unusedCount) throw new Error(`폐교 지역 합계 불일치: ${office}`);
    officeUnused.set(office, unusedCount);
    officeUsage.set(office, { selfUse: Number(summary[header + 2][col] ?? 0), leased: Number(summary[header + 3][col] ?? 0) });
    total += remaining;
    if (office === "속초양양") continue;
    const region = regions.find(r => r.name.slice(0, -1) === office);
    if (!region) throw new Error(`폐교 지역 해석 실패: ${office}`);
    retained[region.code] = remaining;
  }
  if (total !== inUse + unused) throw new Error("지역별 보유재산 합계 불일치");
  const rows: ClosedSchoolRow[] = [];
  const offices: string[] = [];
  for (const row of raw.filter(r => typeof r[0] === "number")) {
    if (count(row[0]) !== rows.length + 1) throw new Error("미활용 순번 누락");
    const name = String(row[2]);
    let address = String(row[4]);
    const office = String(row[1]).replace(/\s/g, "");
    const region = regions.find(r => address.startsWith(r.name + " ")) ?? regions.find(r => r.name.slice(0, -1) === office);
    if (region && !address.startsWith(region.name + " ")) address = `${region.name} ${address}`;
    const date = typeof row[3] === "number" ? XLSX.SSF.parse_date_code(row[3]) : null;
    if (!region || !date || !name.includes("초") || ![row[5], row[7]].every(n => n === null || (typeof n === "number" && n >= 0))) throw new Error(`미활용 행 해석 실패: ${name}`);
    rows.push({ regionCode: region.code, name, year: date.y, level: "elem", usage: "미활용", address, siteArea: row[5] as number | null, buildingArea: row[7] as number | null });
    offices.push(String(row[1]).replace(/\s/g, ""));
  }
  if (rows.length !== unused || new Set(rows.map(r => r.name + r.address)).size !== rows.length) throw new Error("미활용 상세 합계/중복 오류");
  for (const [office, n] of officeUnused) if (offices.filter(o => o === office).length !== n) throw new Error(`미활용 상세·집계 대조 실패: ${office}`);
  const yearHeader = summary[2], yearCounts = summary[3];
  const recent = yearHeader.reduce<number>((sum, y, i) => sum + (typeof y === "number" && y >= 2017 && y <= 2026 ? count(yearCounts[i]) : 0), 0);
  return { rows, retained, cumulative, disposed, inUse, unused, recent, officeUsage };
}

/** Same-date national directory is reconciled against the education office workbook. */
export function completeClosedInventory(raw: unknown, summary: ReturnType<typeof parseClosedInventory>) {
  if (!Array.isArray(raw)) throw new Error("전체 폐교 명단 형식 오류");
  const selected = raw.filter(r => r.INSTT_CODE === "7801000");
  if (selected.length !== summary.inUse + summary.unused) throw new Error("전체 폐교 명단 보유 합계 불일치");
  const cleanName = (s: string) => s.replace(/\(구\)|\s/g, "").replace("문혜초교대곡분교장", "문혜초대곡분교장").replace("화촌초율촌분교장", "남산초율촌분교장");
  const matchedUnused = new Set<string>();
  const corrections: { name: string; field: string; original: string | number | null; corrected: string | number | null; evidence: string }[] = [];
  const rows: ClosedSchoolRow[] = selected.map(r => {
    const correctChogye = r.CLS_CO_NM === "(구)초계초등학교" && r.SGG_NM === "인제군" && r.ED_NM === "인제교육지원청" && r.LNMADR === "강원특별자치도 고성군 거진읍 대대리 315-1" && r.CLS_CO_YR === "1995" && r.PRCUSE_STUS_SE_NM === "자체활용";
    const region = regions.find(region => region.name === (correctChogye ? "고성군" : r.SGG_NM));
    if (correctChogye) corrections.push({ name: r.CLS_CO_NM, field: "region", original: r.SGG_NM, corrected: "고성군", evidence: "동일 행 소재지 고성군 및 같은 날짜 교육청 집계 대조: 고성 자체활용 1, 인제 자체활용 0. 보정 후 17개 교육지원청 합계 일치." });
    const level = ({ 초등학교: "elem", 중학교: "mid", 고등학교: "high", 특수학교: "special" } as const)[r.SCHL_RK_SE_NM as "초등학교"];
    const numeric = (v: string) => v === "" ? null : Number(v);
    let siteArea = numeric(r.SITE), buildingArea = numeric(r.BLDG_TOTAREA);
    const year = Number(r.CLS_CO_YR);
    if (!region || !level || r.CRTR_YMD !== "2026-09-01" || r.CTPV_ED_NM !== "강원특별자치도교육청" || !["자체활용", "대부", "미활용"].includes(r.PRCUSE_STUS_SE_NM) || !Number.isInteger(year) || year < 1900 || year > 2026 || [siteArea, buildingArea].some(n => n !== null && (!Number.isFinite(n) || n < 0))) throw new Error(`폐교 상세 근거 오류: ${r.CLS_CO_NM}`);
    const office = ["속초시", "양양군"].includes(region.name) ? "속초양양" : region.name.slice(0, -1);
    if (!correctChogye && r.ED_NM !== `${office}교육지원청`) throw new Error(`폐교 소속 지역 불일치: ${r.CLS_CO_NM}`);
    const address = r.RDNMADR || r.LNMADR;
    if (r.PRCUSE_STUS_SE_NM === "미활용") {
      const matches = summary.rows.filter(s => cleanName(s.name) === cleanName(r.CLS_CO_NM) && s.regionCode === region.code && s.year === year && (s.siteArea === siteArea || (r.CLS_CO_NM === "(구)문곡초 덕상분교장" && siteArea === 7145 && s.siteArea === 7946)));
      if (matches.length !== 1 || matchedUnused.has(matches[0].name)) throw new Error(`폐교 미활용 명단 교차 연결 실패: ${r.CLS_CO_NM}`);
      matchedUnused.add(matches[0].name);
      const official = matches[0];
      for (const [field, original, corrected] of [["siteArea", siteArea, official.siteArea], ["buildingArea", buildingArea, official.buildingArea]] as const) if (original !== corrected) corrections.push({ name: r.CLS_CO_NM, field, original, corrected, evidence: "동일 기준일 교육청 직접 게시 미활용 상세명단의 학교명·시군·폐교연도 유일 일치 행을 우선 사용" });
      siteArea = official.siteArea; buildingArea = official.buildingArea;

    }
    if (!new RegExp(`^강원(?:특별자치도|도) ${region.name} `).test(address)) throw new Error(`폐교 주소 지역 불일치: ${r.CLS_CO_NM}`);
    return { regionCode: region.code, name: r.CLS_CO_NM, year, level, usage: r.PRCUSE_STUS_SE_NM, address, siteArea, buildingArea };
  });
  if (matchedUnused.size !== summary.unused || new Set(rows.map(r => `${r.regionCode}:${r.name}`)).size !== rows.length) throw new Error("폐교 미활용 범위·중복 오류");
  for (const region of regions) {
    const actual = rows.filter(r => r.regionCode === region.code);
    if (summary.retained[region.code] !== null && actual.length !== summary.retained[region.code]) throw new Error(`폐교 보유 지역 합계 불일치: ${region.name}`);
    if (actual.filter(r => r.usage === "미활용").length !== summary.rows.filter(r => r.regionCode === region.code).length) throw new Error(`폐교 미활용 지역 합계 불일치: ${region.name}`);
  }
  for (const [office, expected] of summary.officeUsage) {
    const group = rows.filter(r => office === "속초양양" ? ["51210", "51830"].includes(r.regionCode) : regions.find(region => region.code === r.regionCode)?.name.slice(0, -1) === office);
    if (group.filter(r => r.usage === "자체활용").length !== expected.selfUse || group.filter(r => r.usage === "대부").length !== expected.leased) throw new Error(`폐교 활용구분별 지역 합계 불일치: ${office}`);
  }
  return { ...summary, rows, retained: Object.fromEntries(regions.map(r => [r.code, rows.filter(x => x.regionCode === r.code).length])), corrections };
}

export function parseLibraries(html: string): IssueResource[] {
  const document = new JSDOM(html).window.document;
  const resources = [...document.querySelectorAll("article.modal_library_info")].map(node => {
    const name = node.querySelector("h3")?.textContent?.trim();
    const address = node.querySelector("dt.address + dd")?.textContent?.trim();
    const phone = node.querySelector("dt.tel + dd")?.textContent?.trim() ?? null;
    const region = regions.find(r => address?.includes(` ${r.name} `));
    if (!name || !address || !region) throw new Error(`도서관 원문 해석 실패: ${name}`);
    return { issue: "reading", metric: "libraries", name, address, phone, regionCode: region.code, schoolId: null, detail: "교육청 통합도서관 공식 기관 목록 · 확인 2026-09-26" };
  });
  if (resources.length !== 22 || new Set(resources.map(r => r.name)).size !== 22) throw new Error("공식 도서관 22개관 대조 실패");
  return resources;
}

const normalizedAddress = (address: string, name: string) => address
  .replace(/강원(?:특별자치도|도)/g, "강원")
  .replace(/\([^)]*\)/g, "")
  .replaceAll(name, "")
  .replace(/\s/g, "");

/** Use only the education office's reviewed snapshot, not similarly named libraries. */
export function attachLibraryLocations(resources: IssueResource[], raw: unknown, source: IssueSource): IssueResource[] {
  if (!Array.isArray(raw)) throw new Error("도서관 위치 파일 형식 오류");
  const rows = raw.filter(r => r.INSTT_CODE === "7801000" && r.REFERENCE_DATE === "2026-05-18");
  if (rows.length !== 22) throw new Error("교육청 도서관 위치 22건 대조 실패");
  return resources.map(resource => {
    // The current directory explicitly lists construction and a temporary office
    // in another district. The older coordinate is not a visitor location.
    if (resource.name === "속초교육문화관" && resource.address?.includes("개축 공사 부지") && resource.address.includes("임시 사무실")) {
      return { ...resource, detail: `${resource.detail}. 개축 중으로 고성군 임시 사무실 안내가 있음. 기존 부지 좌표는 표시하지 않음. 기관 소속 지역은 속초로 집계.` };
    }
    const candidates = rows.filter(r => r.LBRRY_NM === resource.name && r.SIGNGU_NM === regions.find(region => region.code === resource.regionCode)?.name);
    const row = candidates[0];
    if (candidates.length !== 1 || !resource.address || normalizedAddress(row.RDNMADR, resource.name) !== normalizedAddress(resource.address, resource.name)) throw new Error(`도서관 위치의 이름·지역·주소 불일치: ${resource.name}`);
    const lat = Number(row.LATITUDE), lng = Number(row.LONGITUDE);
    if (!row.LATITUDE || !row.LONGITUDE || !Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error(`도서관 좌표 누락: ${resource.name}`);
    return { ...resource, lat, lng, locationSource: source };
  });
}

/** All six filtered pages are required; partial pagination must never become zero. */
export function parseTogetherCareCenters(pages: string[]): IssueResource[] {
  if (pages.length !== 6) throw new Error("다함께돌봄 전체 6페이지 필요");
  const resources: IssueResource[] = [];
  for (const html of pages) {
    const document = new JSDOM(html).window.document;
    if (document.querySelector("strong.pc_blue")?.textContent?.trim() !== "56") throw new Error("다함께돌봄 총 건수 변경: 재검토 필요");
    const rows = [...document.querySelectorAll("tbody tr")].filter(node => node.querySelector("td.bbs_tit"));
    for (const node of rows) {
      const row = [...node.querySelectorAll("td")].map(cell => cell.textContent!.trim());
      const region = regions.find(r => r.name === row[2]);
      if (Number(row[0]) !== resources.length + 1 || row[1] !== "강원특별자치도" || !region || !row[3] || !row[4].includes(region.name)) throw new Error(`다함께돌봄 행·지역 오류: ${row[3]}`);
      resources.push({ issue: "care", metric: "together-care-centers", name: row[3], regionCode: region.code, address: row[4], phone: row[5] || null, schoolId: null,
        detail: "국가아동권리보장원 다함께돌봄센터 등재 명단 · 확인 2026-09-26. 지역아동센터·학교 돌봄과 별도. 같은 주소의 별도 등재 항목 포함. 운영·이용 가능 여부는 기관에 확인. 공식 좌표가 없어 주소와 시군 집계만 표시." });
    }
  }
  if (resources.length !== 56 || new Set(resources.map(r => r.name + r.address)).size !== 56) throw new Error("다함께돌봄 56건·중복 대조 실패");
  return resources;
}

export function parseDesignations(html: string) {
  const text = new JSDOM(html).window.document.body.textContent!.replace(/\s+/g, " ");
  const decline = /강원\s*\(12\)\s*([^]*?)충북/.exec(text)?.[1];
  const attention = /관심지역 18개([^]*?)인구감소지수/.exec(text)?.[1];
  if (!decline || !attention) throw new Error("행안부 지정 표 해석 실패");
  const result = Object.fromEntries(regions.map(r => [r.code, decline.includes(r.name) ? "decline" as const : attention.includes(`강원 ${r.name}`) ? "attention" as const : "none" as const]));
  if (Object.values(result).filter(v => v === "decline").length !== 12 || Object.values(result).filter(v => v === "attention").length !== 4) throw new Error("강원 인구감소·관심지역 합계 불일치");
  return result;
}

export function parseWeeCenters(html: string): IssueResource[] {
  const document = new JSDOM(html).window.document;
  const rows = [...document.querySelectorAll("tbody tr")];
  if (rows.length !== Number(document.querySelector("#cnt")?.textContent)) throw new Error("Wee센터 전체 페이지 취득 누락");
  const resources: IssueResource[] = [];
  for (const node of rows) {
    const row = [...node.querySelectorAll("td")].map(cell => cell.textContent!.trim());
    const address = row[3]?.replace(/^강원(?:특별자치도|도)?\s*/, "");
    const region = regions.find(r => address?.startsWith(r.name + " "));
    if (!region) continue;
    if (row[2] !== "위(Wee) 센터") throw new Error("Wee센터 종류 혼합");
    const mapUrl = node.querySelector("a.map-link")?.getAttribute("href");
    const coordinates = mapUrl && /^https:\/\/map\.kakao\.com\/link\/map\/[^,]+,([\d.]+),([\d.]+)$/.exec(mapUrl);
    if (!coordinates) throw new Error(`Wee센터 공식 위치 링크 누락: ${row[1]}`);
    resources.push({ issue: "wellbeing", metric: "wee-centers", name: row[1], address: row[3], phone: row[4] || null, regionCode: region.code, schoolId: null,
      lat: Number(coordinates[1]), lng: Number(coordinates[2]),
      locationSource: { name: "공식 Wee 기관찾기 위치 안내", url: "https://www.wee.go.kr/center?menuId=MENU002100100000000&cntrTypeCd=1&rowCnt=300&pageNum=1", checkedAt: "2026-09-26" },
      detail: "공식 Wee 기관찾기 확인 2026-09-26. 센터 소재지 기준이며 이용 가능 여부·지원 범위를 뜻하지 않음. 속초양양센터는 속초 소재. 가정형·병원형 센터와 Wee스쿨은 제외." });
  }
  if (resources.length !== 17 || new Set(resources.map(r => r.name)).size !== 17) throw new Error(`강원 Wee센터 17곳 대조 실패: ${resources.length}`);
  return resources;
}
