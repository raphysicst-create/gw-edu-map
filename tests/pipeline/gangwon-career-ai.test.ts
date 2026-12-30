import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { ACTIVE_PROFILE } from "../../src/lib/profiles";
import type { School } from "../../src/lib/schools/types";
import { parseAiSchools, parseCareerCenters } from "../../scripts/pipeline/gangwon/career-ai";

const career = () => ACTIVE_PROFILE.regions.map((region, i) => {
  const name = region.name.slice(0, -1);
  return { INST_NM: `강원${name}센터`, PARENT_INST_NM: `${["속초", "양양"].includes(name) ? "속초양양" : name}교육지원청`, OPR_INST_SEQ: i + 1, ADDR1: "강원특별자치도 원주시 운영기관 주소", ADDR2: null, TEL: "033-000-0000", FULL_AREA_NM: "강원도 ", INST_TYPE: "011005", INST_STATUS: "010001", CORDNTS_X: "128", CORDNTS_Y: "38", EMAIL: "private@example.test" };
});
function aiFixture() {
  const rows: unknown[][] = [[""], ["2026년 AI 중점학교 선정 현황"], [], [], ["연번", "학교급", "지역", "설립", "학교명", "운영유형(1-3유형)"]];
  const schools: School[] = [];
  for (let i = 0; i < 27; i++) {
    const name = i === 0 ? "강원온라인학교" : i === 1 ? "무릉초등학교" : `검증학교${i}`;
    rows.push([i + 1, i === 0 ? "고" : "초", i === 1 ? "동해" : "원주", "공립", name, i < 3 ? 1 : i < 16 ? 2 : 3]);
    if (i) schools.push({ id: `school-${i}`, name, level: "elem", regionCode: i === 1 ? "51750" : "51130", branch: false } as School);
  }
  const bytes = () => { const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "선정교"); return XLSX.write(book, { type: "buffer", bookType: "xlsx" }); };
  return { rows, schools, bytes };
}
describe("career and AI official source boundaries", () => {
  it("counts support regions without using shared operator addresses or stale coordinates", () => {
    const rows = parseCareerCenters(JSON.stringify({ result: career() }));
    expect(rows).toHaveLength(18);
    expect(new Set(rows.map(r => r.regionCode)).size).toBe(18);
    expect(rows.every(r => r.lat === null && r.lng === null && r.address?.includes("원주"))).toBe(true);
    expect(JSON.stringify(rows)).not.toContain("private@example.test");
  });
  it("rejects missing centers, repeated source identities and conflicting parent offices", () => {
    expect(() => parseCareerCenters(JSON.stringify({ result: career().slice(1) }))).toThrow();
    const rows = career(); rows[1].OPR_INST_SEQ = rows[0].OPR_INST_SEQ;
    expect(() => parseCareerCenters(JSON.stringify({ result: rows }))).toThrow();
    rows[1].OPR_INST_SEQ = 999; rows[1].PARENT_INST_NM = "잘못된교육지원청";
    expect(() => parseCareerCenters(JSON.stringify({ result: rows }))).toThrow();
  });
  it("preserves a school outside the statistical population and quarantines a regional conflict", () => {
    const f = aiFixture(); const rows = parseAiSchools(f.bytes(), f.schools);
    expect(rows).toHaveLength(27);
    expect(rows.filter(r => r.schoolId)).toHaveLength(25);
    expect(rows[0]).toMatchObject({ regionCode: "51130", schoolId: null });
    expect(rows[1]).toMatchObject({ regionCode: null, schoolId: null, regionCandidates: ["51170", "51750"] });
    f.schools.push({ ...f.schools[1], id: "duplicate" });
    expect(() => parseAiSchools(f.bytes(), f.schools)).toThrow(/유일 연결/);
  });
  it("refuses unreviewed changes in school names and operating types", () => {
    const f = aiFixture(); f.rows[7][4] = "미확인학교";
    expect(() => parseAiSchools(f.bytes(), f.schools)).toThrow();
    f.rows[7][5] = 9;
    expect(() => parseAiSchools(f.bytes(), f.schools)).toThrow(/유형 변경/);
  });
});
