import { describe, expect, it } from "vitest";

import { APP_NAME, APP_NOTICE, type PictureCaption } from "@/lib/picture/caption";
import { layOutPicture, type Measure } from "@/lib/picture/layout";

/** About as wide as Pretendard. */
const measure: Measure = (text, size) => [...text].reduce((sum, letter) => sum + (letter > "ᄀ" ? 0.88 : letter === " " ? 0.25 : 0.58), 0) * size;
const LONG: PictureCaption = {
  title: "특수학급·특수학교 학생수 · 특수학교 포함",
  place: "강원대학교사범대학부설고등학교",
  headline: "강원대학교사범대학부설고등학교 1,234명/학급",
  year: 2026,
  change: ["2022년보다 15,908명 적음", "꺼진 빛 21,639 · 켜진 빛 5,731"],
  details: ["2026-04-01 기준", "비교: 춘천시 27,511명", "지도에 표시: 초등학교, 이름에 ‘원주’"],
  legend: { key: "시군 단위", items: ["1~60명", "61~999명", "1,000명 이상", "0명 (60명 이하에 포함)", "자료 없음", "읍·면 소재 학교"].map((label) => ({ label, color: [43, 185, 155, 255] })) },
  note: "빛 하나가 학생 한 명입니다. 높이는 값에 정비례합니다(가장 높은 학교 1,420명). 학교 위치를 기준으로 한 분포입니다. 거주지나 통학권을 뜻하지 않습니다.",
  source: "자료: KESS 2026년 학교별 주요통계 · 학교 위치: 한국교육시설안전원 초중등학교위치 20260320 · 경계: 국가데이터처 SGIS · 지형 음영: Mapzen(USGS·NOAA) 가공",
};
const SHORT: PictureCaption = { ...LONG, title: "학생수", headline: "강원 전체 131,193명", change: [], details: ["2026-04-01 기준"], legend: { key: null, items: LONG.legend.items.slice(0, 2) } };
const RAMP: PictureCaption = { ...SHORT, legend: { key: "학교 주변 상대 집중도", items: ["낮음", "", "", "", "높음"].map((label) => ({ label, color: [23, 75, 85, 255] })) } };
const YEARS = [2022, 2023, 2024, 2025, 2026];
const SIZES = [[864, 393], [600, 420], [599, 420], [354, 377], [330, 377], [288, 377], [1500, 500], [740, 260]] as const;
const boxes = (layout: ReturnType<typeof layOutPicture>) => layout.texts.map(({ text, x, y, size }) => ({ text, left: x, right: x + measure(text, size, 400), top: y - size * 0.86, bottom: y + size * 0.2 }));

describe.each(SIZES)("a picture with a map of %i × %i", (width, height) => {
  describe.each([["short", SHORT], ["long", LONG], ["ramp", RAMP]] as const)("with a %s caption", (_, caption) => {
    it.each([["still", undefined], ["film", YEARS]] as const)("keeps all words of a %s on the paper, off the map and apart from each other", (_kind, years) => {
      const layout = layOutPicture({ width, height }, caption, measure, years);
      const all = boxes(layout), foot = layout.mapTop + height;
      for (const box of all) {
        expect(box.left, box.text).toBeGreaterThanOrEqual(8);
        expect(box.right, box.text).toBeLessThanOrEqual(width - 8);
        expect(box.top, box.text).toBeGreaterThanOrEqual(4);
        expect(box.bottom, box.text).toBeLessThanOrEqual(layout.height - 4);
        expect(box.bottom <= layout.mapTop || box.top >= foot, box.text).toBe(true);
      }
      for (const mark of layout.marks) expect(mark.y > foot && mark.x + mark.width <= width - 8).toBe(true);
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
        const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        expect(apart, `"${a.text}" and "${b.text}"`).toBe(true);
      }));
      // Nothing of it is lost in the wrapping.
      const words = all.map((box) => box.text).join(" ").replace(/\s/g, "");
      for (const text of [caption.title, caption.headline, ...caption.details, ...(years ? caption.change : []), caption.legend.key ?? "", ...caption.legend.items.map((item) => item.label), caption.note, ...caption.source.split(" · "), APP_NAME, APP_NOTICE])
        expect(words).toContain(text.replace(/\s/g, ""));
    });
  });
});

describe("the parts of a picture", () => {
  const MAP = { width: 864, height: 393 };

  it("does not tear a source apart as long as a line has room for it", () => {
    const { texts } = layOutPicture({ width: 354, height: 377 }, SHORT, measure);
    const sources = SHORT.source.split(" · ");
    const lines = texts.map((one) => one.text).filter((text) => sources.some((source) => source.startsWith(text.slice(0, 5))));
    expect(lines.length).toBeGreaterThan(1);
    // Put together again they are the sources, and no line starts or ends with a loose dot.
    expect(lines.flatMap((line) => line.split(" · "))).toEqual(sources);
  });

  it("puts a mark in the right colour before every label", () => {
    const { texts, marks } = layOutPicture(MAP, SHORT, measure);
    for (const item of SHORT.legend.items) {
      const label = texts.find((one) => one.text === item.label)!;
      const mark = marks.find((one) => Math.abs(one.y + one.height / 2 - (label.y - label.size * 0.36)) < 2 && one.x < label.x)!;
      expect(mark.color).toBe("rgb(43,185,155)");
      expect(label.x - (mark.x + mark.width)).toBeGreaterThan(4);
    }
  });

  it.each([864, 354])("shows how far a film has come, and nothing jumps while it plays on a map %i wide", (width) => {
    const map = { ...MAP, width };
    const first = layOutPicture(map, { ...LONG, year: 2022, change: ["2022년부터 비교합니다", ""] }, measure, YEARS);
    const at = (year: number) => layOutPicture(map, { ...LONG, year }, measure, YEARS, first);
    const film = at(2024);
    expect(film.texts.filter((one) => one.text === "2024년")).toHaveLength(1);
    expect(film.dots.map((dot) => dot.passed)).toEqual([true, true, true, false, false]);
    expect(film.dots.map((dot) => dot.current)).toEqual([false, false, true, false, false]);
    for (const year of YEARS) {
      const { mapTop, height, dots, texts } = at(year);
      expect([mapTop, height]).toEqual([first.mapTop, first.height]);
      expect(dots.map(({ x, y }) => [x, y])).toEqual(first.dots.map(({ x, y }) => [x, y]));
      expect(texts.find((one) => one.text.includes("2026-04-01"))!.y).toBe(first.texts.find((one) => one.text.includes("2026-04-01"))!.y);
    }
    expect(layOutPicture(map, SHORT, measure).dots).toEqual([]);
  });
});
