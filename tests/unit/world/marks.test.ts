import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { hasCoordinates } from "@/components/map/layers/schoolLayers";
import { marksFor, type WorldMarks } from "@/components/world/marks";
import { nightMetric } from "@/components/world/nightMetric";
import { loadBundle } from "@/lib/data/load";
import type { DataBundle } from "@/lib/data/types";
import { INDICATORS } from "@/lib/indicators/registry";
import { buildIssueModel } from "@/lib/issues/model";
import { issueById } from "@/lib/issues/registry";
import type { EducationIssuesFile } from "@/lib/issues/types";
import { buildMapMetric } from "@/lib/mapMetrics";
import { PROVINCE_CODE } from "@/lib/geo/regions";
import { readReleased } from "../releaseFixture";

let bundle: DataBundle, facts: EducationIssuesFile;
beforeAll(async () => {
  bundle = await loadBundle(async (url) => new Response(readFileSync(`public${url}`, "utf8")));
  facts = readReleased<EducationIssuesFile>("education-issues.json");
});

const metricOf = (indicator: string) => nightMetric(buildMapMetric(bundle, indicator, null, facts), indicator);
type Extra = Partial<Omit<Parameters<typeof marksFor>[0], "metric" | "schools">>;
const show = (indicator: string, extra: Extra = {}): WorldMarks => marksFor({
  metric: metricOf(indicator), schools: bundle.schools.schools.filter(hasCoordinates),
  selectedCode: null, compareCode: null, chosenId: null, ...extra,
});
const sum = (marks: WorldMarks) => marks.schools.reduce((all, school) => all + school.value, 0);
const province = (indicator: string) => bundle.indicators[indicator]!.rows.find((row) => row.regionCode === PROVINCE_CODE)!.value;

describe("marksFor", () => {
  it("shows people as lights, other school values as pillars, and 시군 values as plates", () => {
    const kinds = Object.fromEntries(INDICATORS.map(({ id }) => { const marks = show(id); return [id, marks.plates ? "plates" : marks.kind]; }));
    expect(kinds).toMatchObject({
      students_total: "lights", teachers_total: "lights", special_students: "lights",
      schools_total: "pillars", classes_total: "pillars", students_per_class: "pillars", students_per_teacher: "pillars",
      small_schools: "pillars", zero_entrant_schools: "pillars", special_classes: "pillars",
      students_change_5y: "plates", small_school_share: "plates", closed_schools: "plates",
    });
  });

  it("lights exactly as many lights as the province has pupils and teachers", () => {
    expect(sum(show("students_total"))).toBe(province("students_total"));
    expect(sum(show("teachers_total"))).toBe(province("teachers_total"));
    expect(sum(show("students_total"))).toBe(131_193);
  });

  it("measures every height against the largest school of the province", () => {
    expect(show("students_total")).toMatchObject({ peak: 1420, reach: 1 });
    expect(show("schools_total").reach).toBeLessThan(0.15);
    expect(show("students_per_class").reach).toBeLessThan(show("classes_total").reach);
  });

  it("leaves out schools without a value or with zero instead of raising them", () => {
    const marks = show("zero_entrant_schools"), metric = metricOf("zero_entrant_schools");
    expect(marks.schools).toHaveLength(bundle.schools.schools.filter((school) => metric.value(school) === 1).length);
    expect(marks.schools.every((school) => school.value > 0)).toBe(true);
  });

  it("steps back everywhere but in the chosen 시군 and the one it is compared with", () => {
    const marks = show("students_total", { selectedCode: "51110", compareCode: "51130" });
    const regionOf = (key: string) => bundle.schools.schools.find((s) => key.startsWith(`${s.id}@`))!.regionCode;
    expect([...new Set(marks.schools.filter((s) => !s.faint).map((s) => regionOf(s.key)))].sort()).toEqual(["51110", "51130"]);
    expect(show("students_total").schools.some((school) => school.faint)).toBe(false);
  });

  it("puts the small schools of 작은학교 low over the colours of the 시군", () => {
    const issue = buildIssueModel(bundle, facts, issueById("regional-sustainability")!, "decline-small");
    const metric = nightMetric(buildMapMetric(bundle, "students_total", issue, facts), "students_total", issue.metric);
    const marks = marksFor({ metric, schools: issue.schools.filter(hasCoordinates), selectedCode: null, compareCode: null, chosenId: null });
    expect(marks.kind).toBe("lights");
    expect(Object.keys(marks.plates!)).toHaveLength(18);
    expect(marks.reach).toBeLessThanOrEqual(0.25);
  });
});

describe("nightMetric", () => {
  it("says what one light stands for, and gives teachers another colour than pupils", () => {
    const light = (id: string) => metricOf(id).light;
    expect(light("students_total")?.person).toBe("학생");
    expect(light("teachers_total")?.person).toBe("교원");
    expect(light("special_students")?.person).toBe("특수학급·특수학교 학생");
    expect(light("teachers_total")?.color).not.toEqual(light("students_total")?.color);
    for (const id of ["classes_total", "students_per_class", "small_schools", "closed_schools"]) expect(light(id), id).toBeNull();
    expect(metricOf("students_total").legend[0].label).toBe("빛 하나 = 학생 1명");
    expect(metricOf("students_total").note).toContain("1,420명");
  });

  it("draws every school in a colour that its legend names", () => {
    for (const { id } of INDICATORS) {
      const metric = metricOf(id);
      if (metric.kind === "region") continue;
      const named = new Set(metric.legend.map((item) => item.color.join()));
      for (const school of bundle.schools.schools) expect(named.has(metric.color(school).join()), `${id}: ${school.name}`).toBe(true);
    }
  });

  it("leaves the colours of whole 시군 as the flat map has them", () => {
    const day = buildMapMetric(bundle, "small_school_share", null, facts), night = metricOf("small_school_share");
    expect(night.legend).toEqual(day.legend);
    expect(night.regionColor("51110")).toEqual(day.regionColor("51110"));
  });
});
