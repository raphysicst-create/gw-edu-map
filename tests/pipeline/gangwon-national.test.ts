import { describe, expect, it } from "vitest";
import { matchNationalLocations } from "../../scripts/pipeline/gangwon/national";
import type { School } from "../../src/lib/schools/types";
import type { LocationRow } from "../../scripts/pipeline/lib/schools";

const school: School = { id: "kedi-test", name: "테스트초등학교", level: "elem", status: "기존", branch: false, regionCode: "51110", lat: null, lng: null, students: 10, classes: 2, teachers: 3, studentsPerClass: 5, small: true };
const location: LocationRow = { id: "loc-test", name: school.name, level: "elem", levelRaw: "초등학교", branch: false, status: "운영", address: "강원특별자치도 춘천시 테스트로 1", regionCode: "51110", lat: 37.88, lng: 127.73 };

describe("전국 학교 위치의 강원 매칭", () => {
  it("동일 시군·학교급·본분교의 유일 학교명만 매칭한다", () => {
    expect(matchNationalLocations([school], [location]).matches.get(school.id)).toEqual(location);
    for (const mismatch of [{ regionCode: "51130" }, { branch: true }, { level: "mid" as const }, { status: "폐교" }])
      expect(matchNationalLocations([school], [{ ...location, ...mismatch }]).matches.size).toBe(0);
  });
  it("중복 위치·중복 학교·잘못된 좌표는 임의 선택하지 않는다", () => {
    expect(matchNationalLocations([school], [location, { ...location, id: "another" }]).matches.size).toBe(0);
    expect(matchNationalLocations([school, { ...school, id: "other" }], [location]).matches.size).toBe(0);
    expect(matchNationalLocations([school], [{ ...location, lat: 0 }]).matches.size).toBe(0);
  });
  it("특수학교 좌표 부재를 학교 삭제나 가짜 위치로 대체하지 않는다", () => {
    const result = matchNationalLocations([{ ...school, level: "special" }], [location]);
    expect(result.matches.size).toBe(0);
    expect(result.unmatched[0].reason).toContain("특수학교 미수록");
  });
  it("수동 대응은 검증한 코드·이름·주소에만 적용하며 통계의 본교 상태를 바꾸지 않는다", () => {
    const s = { ...school, kediCode: "reviewed", address: location.address };
    const correction = { kediCode: "reviewed", schoolName: school.name, locationId: location.id, locationName: location.name, address: location.address, reason: "원문 주소 대조", evidenceUrl: "https://us.gwe.es.kr/main.do" };
    expect(matchNationalLocations([s], [{ ...location, branch: true }], [correction]).matches.size).toBe(1);
    expect(s.branch).toBe(false);
    expect(() => matchNationalLocations([s], [{ ...location, branch: true, address: "다른 주소" }], [correction])).toThrow("근거 불일치");
  });
});
