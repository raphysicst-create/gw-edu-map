import { readFile, writeFile } from "node:fs/promises";
import contacts from "../../../data/manual/gangwon/basic-contacts.json";
import { CONTACT_SLUGS, attachBasicContacts } from "./basic-contacts";
import { assertSourceRegister, sha256, type SourceRegister } from "./source-register";
import type { EducationIssuesFile } from "../../../src/lib/issues/types";

const prior: SourceRegister = JSON.parse(await readFile("data/sources/gangwon/basic-learning-sources.json", "utf8"));
const base = prior.sources[0];
const manifest = JSON.parse(await readFile("public/data/manifest.json", "utf8"));
const data: EducationIssuesFile = JSON.parse(await readFile(`public/data/releases/${manifest.dataVersion}/education-issues.json`, "utf8"));
const pages = new Map(await Promise.all(CONTACT_SLUGS.map(async slug => [slug, await readFile(`data/raw/gangwon/basic-learning/${slug}-staff.html`, "utf8")] as const)));
const updated = attachBasicContacts(data.resources!.filter(r => r.issue === "basic-learning"), pages);
if (updated.filter(r => r.phone).length !== 18 || updated.filter(r => r.contactSource).length !== 12) throw new Error("담당 연락처 보충 건수 불일치");
const sources = await Promise.all(CONTACT_SLUGS.map(async slug => {
  const contact = contacts.find(r => r.sourceSlug === slug)!;
  const localPath = `data/raw/gangwon/basic-learning/${slug}-staff.html`;
  return { ...base, sourceId: `gwe-basic-contact-${slug}-20260927`, title: `${slug} 교육지원청 학습클리닉 담당 업무분장`, landingUrl: contact.url, downloadUrl: contact.url, officialEvidenceUrl: contact.url,
    localPath, sha256: sha256(await readFile(localPath)), referenceDate: "2026-09-27", retrievedAt: new Date().toISOString(), publishedAt: null,
    coveredRegions: [], fields: ["학습클리닉 담당 직무", "담당 업무 전화"], parserVersion: "gangwon-basic-contacts-v1",
    scope: "학습클리닉 전문가 직무와 전화가 함께 명시된 업무분장 행만 추출. 담당자 이름은 공개하지 않음. 안내 확인일 2026-09-27, 전화 연결 확인은 하지 않음.",
    publicationReview: { reviewer: "Codex", reviewedAt: "2026-09-27", evidence: "업무분장의 담당 업무·연락처 행을 대조. 기관 대표번호·푸터번호를 센터 연락처로 사용하지 않음. 지역번호 033을 보완. 개인 이름·원문 본문은 미재배포." },
    limitations: ["확인일 기준 공개 업무분장이며 실제 전화 연결은 미확인", "양양 소개 페이지의 종전 639-9232와 업무분장 670-9232가 달라 담당 업무분장의 번호를 안내"],
  };
}));
const register: SourceRegister = { schemaVersion: 1, profileId: "gangwon", sources };
assertSourceRegister(register);
await writeFile("data/sources/gangwon/basic-contact-sources.json", JSON.stringify(register, null, 2) + "\n");
console.log("학습클리닉 11지역 연락처 보충·양양 담당 번호 갱신, 총18지역 연락처 확보");
