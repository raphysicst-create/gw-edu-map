import { expect, it } from "vitest";
import contacts from "../../data/manual/gangwon/basic-contacts.json";
import reviewed from "../../data/manual/gangwon/basic-learning.json";
import { attachBasicContacts, CONTACT_SLUGS } from "../../scripts/pipeline/gangwon/basic-contacts";
import type { IssueResource } from "../../src/lib/issues/types";

const resources = reviewed.map(r => ({ issue: "basic-learning", name: r.name, phone: r.phone } as IssueResource));
const pages = () => new Map(CONTACT_SLUGS.map(slug => [slug, `<table>${contacts.filter(r => r.sourceSlug === slug).flatMap(r => r.numbers.map(number => `<tr><td>학습클리닉 전문가 ${r.evidence}</td><td>${number}</td></tr>`)).join("")}</table>`]));
it("adds 11 missing contacts and updates Yangyang from a directly associated job row", () => {
  const rows = attachBasicContacts(resources, pages());
  expect(rows.filter(r => r.phone)).toHaveLength(18);
  expect(rows.filter(r => r.contactSource)).toHaveLength(12);
  expect(rows.find(r => r.name.includes("양양"))?.phone).toBe("033-670-9232");
});
it("rejects footer-only phone numbers and unrelated staff rows", () => {
  const changed = pages();
  changed.set("gangneung", "<table><tr><td>다른 업무</td><td>640-1264 640-1263</td></tr></table><footer>학습클리닉 전문가 640-1264 640-1263</footer>");
  expect(() => attachBasicContacts(resources, changed)).toThrow(/담당 업무/);
  changed.delete("gangneung");
  expect(() => attachBasicContacts(resources, changed)).toThrow(/범위/);
});
