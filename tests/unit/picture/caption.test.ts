import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

import { nightMetric } from "@/components/world/nightMetric";
import { fetchReleaseFile, loadBundle } from "@/lib/data/load";
import type { DataBundle } from "@/lib/data/types";
import type { SchoolHistoryFile } from "@/lib/history/types";
import { changeText } from "@/lib/history/change";
import { bundleForYear } from "@/lib/history/year";
import { INDICATORS } from "@/lib/indicators/registry";
import { buildIssueModel } from "@/lib/issues/model";
import { PUBLISHED_ISSUES } from "@/lib/issues/registry";
import type { EducationIssuesFile } from "@/lib/issues/types";
import { buildMapMetric } from "@/lib/mapMetrics";
import { pictureCaption, pictureName, type Drawn, type PictureOf } from "@/lib/picture/caption";

const serve = async (url: string) => new Response(readFileSync(`public${url}`));
let bundle: DataBundle, facts: EducationIssuesFile, history: SchoolHistoryFile;
beforeAll(async () => {
  bundle = await loadBundle(serve as never);
  facts = await fetchReleaseFile<EducationIssuesFile>(bundle.manifest, "education-issues.json", serve as never);
  history = JSON.parse(readFileSync("public/history/school-history.json", "utf8"));
});

type Asked = Partial<Omit<PictureOf, "drawn">> & Partial<Pick<Drawn, "density" | "world">>;
const caption = ({ bundle: from = bundle, indicatorId = "students_total", density = false, world = false, ...rest }: Asked = {}) => {
  const metric = buildMapMetric(from, indicatorId, rest.issue ?? null, facts);
  return pictureCaption({ bundle: from, indicatorId, drawn: { metric: world ? nightMetric(metric, indicatorId) : metric, density, world }, ...rest });
};
const school = (name: string) => bundle.schools.schools.find((one) => one.name === name)!;

describe("what a saved picture says about itself", () => {
  it("names the metric, its value, the day of the survey and where everything comes from", () => {
    expect(caption({ world: true })).toMatchObject({
      title: "학생수",
      place: "강원",
      headline: "강원 전체 131,193명",
      year: 2026,
      change: [],
      details: ["2026-04-01 기준"],
      legend: { key: null, items: [{ label: "빛 하나 = 학생 1명" }, { label: "0명" }] },
      note: expect.stringContaining("거주지나 통학권을 뜻하지 않습니다."),
      source: "자료: KESS 2026년 학교별 주요통계 · 학교 위치: 한국교육시설안전원 초중등학교위치 20260320 · 경계: 국가데이터처 SGIS · 지형 음영: Mapzen(USGS·NOAA) 가공",
    });
  });

  it("speaks of the 시군, the other 시군 and the school that are chosen", () => {
    expect(caption({ region: "51130" })).toMatchObject({ headline: "원주시 36,891명", place: "원주시" });
    expect(caption({ region: "51130", compare: "51110" }).details).toEqual(["2026-04-01 기준", "비교: 춘천시 27,511명"]);
    const one = school("강원대학교사범대학부설고등학교");
    expect(caption({ region: "51110", school: one, change: ["2022년보다 1명 많음"] })).toMatchObject({ headline: "강원대학교사범대학부설고등학교 731명", change: [] });
    // A metric of whole 시군 has nothing to say about one school.
    expect(caption({ indicatorId: "closed_schools", region: "51110", school: one }).headline).toMatch(/^춘천시 [\d.]+교$/);
  });

  it("tells which schools are left out", () => {
    expect(caption({ level: "elem" }).details).toContain("지도에 표시: 초등학교");
    expect(caption({ level: "special", name: " 원주 " }).details).toContain("지도에 표시: 특수학교, 이름에 ‘원주’");
    expect(caption({ name: "", level: "all" }).details).toEqual(["2026-04-01 기준"]);
  });

  it("speaks of the survey on screen", () => {
    expect(caption({ bundle: bundleForYear(bundle, history, 2022) })).toMatchObject({ headline: "강원 전체 147,101명", year: 2022, details: ["2022-04-01 기준"], source: expect.stringContaining("KESS 2022년") });
    // Counted once, so it cannot play through the years.
    expect(caption({ indicatorId: "closed_schools" })).toMatchObject({ year: null, details: ["2026-09-01 기준"] });
  });

  it("explains the colours that are on the map", () => {
    expect(caption({ density: true }).legend).toMatchObject({ key: "학교 주변 상대 집중도", items: [{ label: "낮음" }, {}, {}, {}, { label: "높음" }] });
    const share = caption({ indicatorId: "closed_schools" });
    expect(share.legend.key).toBe("시군 단위");
    expect(share.legend.items.at(-1)).toMatchObject({ label: "학교 위치" });
    expect(share.source).toContain("학교 위치: ");
    expect(caption().source).not.toContain("지형");
  });

  it("has words for every metric and every education question", () => {
    const pictures = [
      ...INDICATORS.map(({ id }) => caption({ indicatorId: id, region: "51150" })),
      ...PUBLISHED_ISSUES.filter(({ id }) => bundle.manifest.issues[id]?.status === "available").flatMap((issue) => {
        const model = buildIssueModel(bundle, facts, issue, null, "elem");
        return [caption({ issue: model }), caption({ issue: model, region: "51150" })];
      }),
    ];
    expect(pictures.length).toBeGreaterThan(INDICATORS.length);
    for (const picture of pictures) {
      expect(picture.title).not.toBe("");
      expect(picture.headline).toMatch(/^(강원|강릉시|자료)/);
      expect(picture.legend.items.length).toBeGreaterThan(0);
      expect(picture.source).toMatch(/^자료: .+ · 경계: /);
      expect(JSON.stringify(picture)).not.toMatch(/undefined|NaN|null null/);
    }
    expect(pictures.slice(INDICATORS.length).every((picture) => picture.year === null)).toBe(true);
  });

  it("gives the file a name that says what is in it", () => {
    expect(pictureName(caption(), "png")).toBe("강원교육지도_학생수_강원_2026.png");
    expect(pictureName(caption({ region: "51130" }), "mp4", [2022, 2026])).toBe("강원교육지도_학생수_원주시_2022-2026.mp4");
    for (const { id } of INDICATORS) expect(pictureName(caption({ indicatorId: id }), "png")).not.toMatch(/[\\/:*?"<>|]/);
  });
});

describe("what became of the value", () => {
  it("is counted from the first survey", () => {
    const years = [2022, 2023, 2024, 2025, 2026];
    expect(changeText(bundle, "students_total", null, years, 2022)).toBe("2022년부터 비교합니다");
    expect(changeText(bundle, "students_total", null, years, 2026)).toBe("2022년보다 15,908명 적음");
    expect(changeText(bundle, "students_total", "51130", years, 2026)).toBe("2022년보다 2,540명 적음");
    expect(changeText(bundle, "nothing_like_it", null, years, 2026)).toBeNull();
  });
});
