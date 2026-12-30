import { createRequire } from "node:module";
import reviewed from "../../../data/manual/gangwon/basic-learning.json";
import contacts from "../../../data/manual/gangwon/basic-contacts.json";
import type { IssueResource } from "../../../src/lib/issues/types";

const { JSDOM } = createRequire(import.meta.url)("jsdom");
export const CONTACT_SLUGS = [...new Set(contacts.map(r => r.sourceSlug))];
export const CONTACT_SOURCE_IDS = CONTACT_SLUGS.map(slug => `gwe-basic-contact-${slug}-20260927`);
export function attachBasicContacts(resources: IssueResource[], pages: ReadonlyMap<string, string>): IssueResource[] {
  if (pages.size !== CONTACT_SLUGS.length) throw new Error("학습클리닉 업무분장 원문 범위 불일치");
  return resources.map(resource => {
    const original = reviewed.find(r => r.name === resource.name);
    const contact = contacts.find(r => r.slug === original?.slug);
    if (!contact) return resource;
    const html = pages.get(contact.sourceSlug);
    if (!html) throw new Error(`학습클리닉 업무분장 누락: ${contact.slug}`);
    const doc = new JSDOM(html).window.document;
    const rows = [...doc.querySelectorAll("tr")].map((row: Element) => row.textContent?.replace(/\s+/g, " ") ?? "");
    if (contact.numbers.some(number => !rows.some(row => row.includes(number) && row.includes(contact.evidence) && /학습클리닉\s*전문가/.test(row)))) throw new Error(`학습클리닉 담당 업무·전화 연결 불일치: ${contact.slug}`);
    return { ...resource, phone: contact.phone, contactSource: { name: "교육지원청 학습클리닉 담당 업무분장", url: contact.url, checkedAt: "2026-09-27", scope: contact.note } };
  });
}
