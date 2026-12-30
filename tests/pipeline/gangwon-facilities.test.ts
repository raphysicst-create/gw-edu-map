import { describe, expect, it } from "vitest";
import { attachLibraryLocations, parseTogetherCareCenters, parseWeeCenters } from "../../scripts/pipeline/gangwon/supplement";
import type { IssueResource } from "../../src/lib/issues/types";

const carePages = () => Array.from({ length: 6 }, (_, page) => `<strong class="pc_blue">56</strong><table><tbody>${Array.from({ length: Math.min(10, 56 - page * 10) }, (_, i) => {
  const n = page * 10 + i + 1;
  return `<tr><td>${n}</td><td>강원특별자치도</td><td>춘천시</td><td class="bbs_tit">센터${n}</td><td>강원특별자치도 춘천시 시험로 ${n}</td><td>033-000-0000</td></tr>`;
}).join("")}</tbody></table>`);

describe("official facility ingestion", () => {
  it("rejects missing, repeated, changed-count and wrong-region care pages", () => {
    expect(parseTogetherCareCenters(carePages())).toHaveLength(56);
    expect(() => parseTogetherCareCenters(carePages().slice(0, 5))).toThrow();
    const repeated = carePages(); repeated[1] = repeated[0];
    expect(() => parseTogetherCareCenters(repeated)).toThrow();
    const changed = carePages(); changed[0] = changed[0].replace(">56<", ">57<");
    expect(() => parseTogetherCareCenters(changed)).toThrow();
    const wrong = carePages(); wrong[0] = wrong[0].replace("춘천시 시험로", "원주시 시험로");
    expect(() => parseTogetherCareCenters(wrong)).toThrow();
  });

  it("does not join a stale library location or a similarly named municipal provider", () => {
    const rows = Array.from({ length: 22 }, (_, i) => ({ INSTT_CODE: "7801000", REFERENCE_DATE: "2026-05-18", LBRRY_NM: `도서관${i}`, SIGNGU_NM: "춘천시", RDNMADR: `강원도 춘천시 시험로 ${i}`, LATITUDE: "37.8", LONGITUDE: "127.7" }));
    const resource: IssueResource = { issue: "reading", name: "도서관0", regionCode: "51110", address: "강원특별자치도 춘천시 시험로 0", phone: null, schoolId: null, detail: null };
    const source = { name: "공식 표준자료", url: "https://www.data.go.kr/data/15013109/standard.do", referenceDate: "2026-05-18" };
    expect(attachLibraryLocations([resource], rows, source)[0].lat).toBe(37.8);
    expect(() => attachLibraryLocations([{ ...resource, address: "강원도 춘천시 이전로 1" }], rows, source)).toThrow();
    expect(() => attachLibraryLocations([resource], [{ ...rows[0], INSTT_CODE: "municipal" }, ...rows.slice(1)], source)).toThrow();
    expect(attachLibraryLocations([{ ...resource, name: "속초교육문화관", address: "속초시 번영로 82(개축 공사 부지) / 고성군 임시 사무실" }], rows, source)[0].lat).toBeUndefined();
  });

  it("reads official Wee map links and excludes a Gyeongnam Goseong address", () => {
    const row = (n: number, address: string) => `<tr><td>${n}</td><td>센터${n}</td><td>위(Wee) 센터</td><td>${address}</td><td>033-000-0000</td><td><a class="map-link" href="https://map.kakao.com/link/map/센터,38.1,128.4">위치</a></td></tr>`;
    const html = `<span id="cnt">18</span><table><tbody>${Array.from({ length: 17 }, (_, i) => row(i, "강원특별자치도 고성군 간성읍 시험로 1")).join("")}${row(17, "경상남도 고성군 고성읍 시험로 1")}</tbody></table>`;
    const resources = parseWeeCenters(html);
    expect(resources).toHaveLength(17);
    expect(resources.every(r => r.regionCode === "51820" && r.lat === 38.1 && r.locationSource)).toBe(true);
    expect(() => parseWeeCenters(html.replace("map-link", "missing"))).toThrow();
  });
});
