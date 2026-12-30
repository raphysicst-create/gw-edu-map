import { describe, expect, it } from "vitest";
import reviewed from "../../data/manual/gangwon/basic-learning.json";
import { parseBasicLearning } from "../../scripts/pipeline/gangwon/basic-learning";

const pages = () => new Map(reviewed.map(row => [row.slug,
  `<${row.selector === ".board-text" ? 'article class="board-text"' : 'div id="all-scroll"'}>${row.evidence.join(" ")}${row.image ? `<img src="${row.image.path}">` : ""}</${row.selector === ".board-text" ? "article" : "div"}>`,
]));

describe("reviewed basic-learning source boundaries", () => {
  it("keeps separate Sokcho and Yangyang links without guessing coordinates", () => {
    const resources = parseBasicLearning(pages());
    expect(resources).toHaveLength(18);
    expect(new Set(resources.map(r => r.regionCode)).size).toBe(18);
    expect(resources.filter(r => r.phone)).toHaveLength(7);
    expect(resources.every(r => r.lat === null && r.informationSource?.checkedAt === "2026-09-26")).toBe(true);
    expect(resources.find(r => r.regionCode === "51210")?.informationSource?.url).toContain("m=050701");
    expect(resources.find(r => r.regionCode === "51830")?.informationSource?.url).toContain("m=080501");
  });
  it("rejects incomplete coverage and navigation-only evidence", () => {
    const missing = pages(); missing.delete("yangyang");
    expect(() => parseBasicLearning(missing)).toThrow();
    const navigation = pages(); navigation.set("sokcho", `<nav>${reviewed.find(r => r.slug === "sokcho")!.evidence.join(" ")}</nav><div id="all-scroll"></div>`);
    expect(() => parseBasicLearning(navigation)).toThrow(/본문 근거/);
  });
  it("rejects removed or replaced image evidence", () => {
    const changed = pages(); changed.set("wonju", '<div id="all-scroll"><img src="/different.jpg"></div>');
    expect(() => parseBasicLearning(changed)).toThrow(/이미지 근거/);
  });
});
