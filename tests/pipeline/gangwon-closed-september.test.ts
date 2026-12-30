import { expect, it } from "vitest";
import { ACTIVE_PROFILE } from "../../src/lib/profiles";
import { completeClosedInventory, type parseClosedInventory } from "../../scripts/pipeline/gangwon/supplement";

function fixture() {
  const common = { INSTT_CODE: "7801000", CRTR_YMD: "2026-09-01", CTPV_ED_NM: "강원특별자치도교육청", SCHL_RK_SE_NM: "초등학교", CLS_CO_YR: "2000", SITE: "100", BLDG_TOTAREA: "0", RDNMADR: "" };
  const raw = [
    { ...common, CLS_CO_NM: "가초등학교", SGG_NM: "춘천시", ED_NM: "춘천교육지원청", LNMADR: "강원특별자치도 춘천시 검증로 1", PRCUSE_STUS_SE_NM: "자체활용" },
    { ...common, CLS_CO_NM: "나초등학교", SGG_NM: "원주시", ED_NM: "원주교육지원청", LNMADR: "강원특별자치도 원주시 검증로 2", PRCUSE_STUS_SE_NM: "미활용" },
  ];
  const summary: ReturnType<typeof parseClosedInventory> = {
    rows: [{ name: "나초등학교", regionCode: "51130", year: 2000, level: "elem", usage: "미활용", siteArea: 100, buildingArea: null, address: "원주시 검증로 2" }],
    retained: Object.fromEntries(ACTIVE_PROFILE.regions.map(r => [r.code, ["51110", "51130"].includes(r.code) ? 1 : 0])), cumulative: 3, disposed: 1, inUse: 1, unused: 1, recent: 0,
    officeUsage: new Map([["춘천", { selfUse: 1, leased: 0 }], ["원주", { selfUse: 0, leased: 0 }]]),
  };
  return { raw, summary };
}
it("keeps the complete denominator and uses direct-workbook missing area values", () => {
  const f = fixture(); const result = completeClosedInventory(f.raw, f.summary);
  expect(result.rows).toHaveLength(2);
  expect(result.rows[1].buildingArea).toBeNull();
  expect(result.corrections).toContainEqual(expect.objectContaining({ field: "buildingArea", original: 0, corrected: null }));
});
it("rejects date drift, uncertain regions and mismatched use-type subtotals", () => {
  const f = fixture(); f.raw[0].CRTR_YMD = "2026-06-01";
  expect(() => completeClosedInventory(f.raw, f.summary)).toThrow();
  f.raw[0].CRTR_YMD = "2026-09-01"; f.raw[0].LNMADR = "강원특별자치도 인제군 다른 주소";
  expect(() => completeClosedInventory(f.raw, f.summary)).toThrow(/주소 지역/);
  f.raw[0].LNMADR = "강원특별자치도 춘천시 검증로 1"; f.raw[0].PRCUSE_STUS_SE_NM = "대부";
  expect(() => completeClosedInventory(f.raw, f.summary)).toThrow(/활용구분/);
});
