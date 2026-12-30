import { describe, expect, it } from "vitest";
import {
  declutterLabels,
  type LabelCandidate,
} from "@/components/map/declutterLabels";
const candidates: LabelCandidate<string>[] = [
  {
    value: "ordinary",
    position: [50, 50],
    text: "학교 이름",
    size: 11,
    priority: 10,
  },
  {
    value: "selected",
    position: [52, 50],
    text: "선택 학교",
    size: 11,
    priority: 1000,
  },
  {
    value: "far",
    position: [150, 50],
    text: "다른 학교",
    size: 11,
    priority: 10,
  },
  {
    value: "outside",
    position: [250, 50],
    text: "화면 밖",
    size: 11,
    priority: 10,
  },
];
const measure = (text: string, size: number) => text.length * size;
describe("screen-space school labels", () => {
  it("keeps nearby plain region names when their actual glyphs do not overlap", () => {
    const regions: LabelCandidate<string>[] = [
      { value: "화천", position: [100, 60], text: "화천군", size: 14, priority: 800, padding: 2 },
      { value: "춘천", position: [100, 85], text: "춘천시", size: 14, priority: 800, padding: 2 },
    ];
    expect(declutterLabels(regions, { width: 300, height: 200, project: p => p }, measure)).toEqual(["화천", "춘천"]);
  });
  it("keeps the selected label, hides overlaps and excludes off-screen anchors", () => {
    expect(
      declutterLabels(
        candidates,
        { width: 200, height: 100, project: (p) => p },
        measure,
      ),
    ).toEqual(["selected", "far"]);
  });
  it("shows additional labels when zoom spreads nearby positions apart", () => {
    const close = candidates.slice(0, 2);
    const values = declutterLabels(
      close,
      { width: 300, height: 100, project: ([x, y]) => [(x - 49) * 90, y] },
      measure,
    );
    expect(values).toEqual(["selected", "ordinary"]);
  });
});
