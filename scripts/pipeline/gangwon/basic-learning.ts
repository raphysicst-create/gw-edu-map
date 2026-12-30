import { createRequire } from "node:module";
import { ACTIVE_PROFILE } from "../../../src/lib/profiles";
import type { IssueResource } from "../../../src/lib/issues/types";
import reviewed from "../../../data/manual/gangwon/basic-learning.json";

const { JSDOM } = createRequire(import.meta.url)("jsdom");
export const BASIC_CHECKED_AT = "2026-09-26";
export const BASIC_SCOPE = "18개 시군 교육지원청·양양교육지원센터의 공식 학습클리닉 안내 18건(2026-09-26 확인). 도 단위 센터·학교 내 지원조직은 제외. 운영 기준일은 미표기이며 기관 수는 학력 수준·지원 충분도·이용 실적을 뜻하지 않음. 속초·양양은 별도 안내로 구분. 좌표 미확인으로 시군 집계와 목록만 제공.";
export const BASIC_SOURCE_IDS = reviewed.flatMap(row => [
  `gwe-basic-${row.slug}-${BASIC_CHECKED_AT.replaceAll("-", "")}`,
  ...(row.image ? [`gwe-basic-${row.slug}-image-20260926`] : []),
]);

/** Reviewed facts are tied to hashed official pages and, where needed, images. */
export function parseBasicLearning(pages: ReadonlyMap<string, string>): IssueResource[] {
  const codes = new Set<string>();
  const rows = reviewed.map(row => {
    const region = ACTIVE_PROFILE.regions.find(r => r.name === row.region);
    if (!region || codes.has(region.code)) throw new Error(`기초학력 지역 중복·불일치: ${row.region}`);
    codes.add(region.code);
    const html = pages.get(row.slug);
    if (!html) throw new Error(`기초학력 원문 누락: ${row.slug}`);
    const document = new JSDOM(html).window.document;
    const body = document.querySelector(row.selector);
    body?.querySelectorAll("script,style").forEach((element: Element) => element.remove());
    const text = body?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    if (!body || row.evidence.some(fragment => !text.includes(fragment))) throw new Error(`기초학력 본문 근거 불일치: ${row.slug}`);
    if (row.image && ![...body.querySelectorAll("img")].some((image: Element) => image.getAttribute("src") === row.image.path)) throw new Error(`기초학력 이미지 근거 불일치: ${row.slug}`);
    return {
      issue: "basic-learning", metric: "basic-centers", name: row.name,
      regionCode: region.code, address: row.address, phone: row.phone,
      schoolId: null, detail: row.detail, lat: null, lng: null,
      informationSource: { name: `${row.region} 학습클리닉 공식 안내`, url: row.url, checkedAt: BASIC_CHECKED_AT },
    };
  });
  if (codes.size !== ACTIVE_PROFILE.regions.length || pages.size !== rows.length) throw new Error("기초학력 지역 안내 범위 불일치");
  return rows;
}
