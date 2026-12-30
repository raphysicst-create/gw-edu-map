import * as XLSX from "xlsx";
import { ACTIVE_PROFILE } from "../../../src/lib/profiles";
import type { IssueResource } from "../../../src/lib/issues/types";
import type { School } from "../../../src/lib/schools/types";

export const CAREER_ID = "moe-career-centers-20260927";
export const AI_ID = "gwe-ai-schools-20260309";
export const CAREER_URL = "https://www.ggoomgil.go.kr/front/center/centerInfoList.do";
export const AI_URL = "https://www.gwe.go.kr/main/bbs/view.do?key=m2307211199274&bbsSn=50012";
export const CAREER_SCOPE = "꿈길 강원 진로체험지원센터 등재 18건(2026-09-27 확인). 센터명·소속 교육지원청의 지원 지역별 집계이며 물리적 시설 수나 상담 신청 가능 여부가 아님. 위탁 운영기관 주소가 타 시군일 수 있음. 등록 좌표와 주소의 일치가 확인되지 않아 위치 점은 제공하지 않음.";
export const AI_SCOPE = "강원교육청 2026-03-09 게시 선정 명단 27개교(초 15·중 5·고 7, 운영유형 1: 3·2: 13·3: 11). 선정연도 2026이며 유형별 운영기간은 해당 명단에 미표기. 학교 통계와 일치한 25개교만 학교 점 제공. 강원온라인학교는 원주시 집계·목록에 포함. 무릉초는 선정표의 동해와 학교 통계의 영월이 달라 지역 미확인 1건으로 보존하고 동해·영월 집계는 결측 처리. 지정 수는 교육 성과나 접근성을 뜻하지 않음.";

interface CareerRow { INST_NM: string; PARENT_INST_NM: string; OPR_INST_SEQ: number; ADDR1: string; ADDR2: string | null; TEL: string; FULL_AREA_NM: string; INST_TYPE: string; INST_STATUS: string }
export function parseCareerCenters(raw: string): IssueResource[] {
  const rows: CareerRow[] = JSON.parse(raw).result;
  if (!Array.isArray(rows) || rows.length !== 18) throw new Error("진로센터 명단 범위 변경: 재검토 필요");
  const codes = new Set<string>(), ids = new Set<number>();
  return rows.map(row => {
    const area = /^강원(.+)센터$/.exec(row.INST_NM)?.[1];
    const region = ACTIVE_PROFILE.regions.find(r => r.name.slice(0, -1) === area);
    const office = area === "속초" || area === "양양" ? "속초양양" : area;
    if (!region || codes.has(region.code) || ids.has(row.OPR_INST_SEQ) || !Number.isInteger(row.OPR_INST_SEQ) || row.PARENT_INST_NM !== `${office}교육지원청` || row.FULL_AREA_NM.trim() !== "강원도" || row.INST_TYPE !== "011005" || row.INST_STATUS !== "010001" || !row.ADDR1 || !row.TEL) throw new Error(`진로센터 지원지역·기관 근거 불일치: ${row.INST_NM}`);
    codes.add(region.code); ids.add(row.OPR_INST_SEQ);
    return {
      issue: "career", metric: "career-centers", name: row.INST_NM, regionCode: region.code,
      address: [row.ADDR1, row.ADDR2].filter(Boolean).join(" "), phone: row.TEL,
      schoolId: null, lat: null, lng: null,
      detail: `${row.PARENT_INST_NM} 소속 진로체험지원센터 · 지원 지역 기준. 등록 주소는 운영기관 소재지이며 체험 장소와 다를 수 있음.`,
      informationSource: { name: "꿈길 진로체험지원센터 공식 안내", url: `https://www.ggoomgil.go.kr/front/center/centerIntroPop.do?sno=${row.OPR_INST_SEQ}`, checkedAt: "2026-09-27" },
    };
  });
}

export function parseAiSchools(bytes: Uint8Array, schools: School[]): IssueResource[] {
  const book = XLSX.read(bytes, { type: "buffer" });
  const rows = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[book.SheetNames[0]], { header: 1, defval: null });
  if (rows[1]?.[0] !== "2026년 AI 중점학교 선정 현황" || rows[4]?.[4] !== "학교명" || rows[4]?.[5] !== "운영유형(1-3유형)") throw new Error("AI 선정 명단 형식·연도 변경");
  const selected = rows.filter(r => typeof r[0] === "number");
  if (selected.length !== 27 || [1, 2, 3].some((type, i) => selected.filter(r => r[5] === type).length !== [3, 13, 11][i])) throw new Error("AI 선정 명단 합계·유형 변경");
  const seen = new Set<string>();
  return selected.map((row, i) => {
    const name = String(row[4]);
    const level = ({ 초: "elem", 중: "mid", 고: "high" } as const)[row[1] as "초" | "중" | "고"];
    const regions = ACTIVE_PROFILE.regions.filter(r => row[2] === "속초양양" ? ["속초시", "양양군"].includes(r.name) : r.name.slice(0, -1) === row[2]);
    const matches = schools.filter(s => s.name === name && s.level === level && !s.branch && regions.some(r => r.code === s.regionCode));
    const outsidePopulation = name === "강원온라인학교" && row[2] === "원주" && level === "high";
    const regionConflict = name === "무릉초등학교" && row[2] === "동해" && level === "elem" && schools.some(s => s.name === name && s.level === level && s.regionCode === "51750");
    if (row[0] !== i + 1 || !level || seen.has(name) || (matches.length !== 1 && !(matches.length === 0 && (outsidePopulation || regionConflict)))) throw new Error(`AI 학교 유일 연결 실패: ${name}`);
    seen.add(name);
    const school = matches[0];
    return {
      issue: "ai-education", metric: "ai-focus-schools", name,
      regionCode: regionConflict ? null : school?.regionCode ?? regions[0].code, schoolId: school?.id ?? null,
      address: school?.address ?? null, phone: null, lat: null, lng: null,
      detail: `2026년 선정 · 운영유형 ${row[5]} · 운영기간은 선정 명단에 미표기${outsidePopulation && !school ? " · 학교 통계 모집단에 없어 위치 점 미제공" : ""}`,
      ...(school ? {} : { schoolMissingReason: regionConflict ? "선정 명단은 동해, KESS 동명 초등학교는 영월로 지역 불일치. 공식 정정 확인 전 지역·학교 연결을 보류합니다." : "공식 선정 명단의 원주시 강원온라인학교. 현재 KESS 초·중·고·특수학교 통계 모집단에 미수록." }),
      ...(regionConflict ? { regionCandidates: ["51170", "51750"] } : {}),
      referenceDate: "2026-03-09",
      informationSource: { name: "2026년 AI 중점학교 선정교 현황", url: AI_URL, referenceDate: "2026-03-09" },
    };
  });
}
