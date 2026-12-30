import { readFile, writeFile } from "node:fs/promises";
import reviewed from "../../../data/manual/gangwon/basic-learning.json";
import { BASIC_CHECKED_AT, BASIC_SCOPE, parseBasicLearning } from "./basic-learning";
import { assertSourceRegister, sha256, type SourceRegister } from "./source-register";

const prior: SourceRegister = JSON.parse(await readFile("data/sources/gangwon/supplement-sources.json", "utf8"));
const original = prior.sources.find(s => s.sourceId === "gwe-libraries-20260926")!;
const pages = new Map(await Promise.all(reviewed.map(async row => [row.slug, await readFile(`data/raw/gangwon/basic-learning/${row.slug}.html`, "utf8")] as const)));
parseBasicLearning(pages);
const sources = [];
for (const row of reviewed) {
  for (const image of [false, ...(row.image ? [true] : [])]) {
    const localPath = `data/raw/gangwon/basic-learning/${image ? row.image!.file : `${row.slug}.html`}`;
    sources.push({ ...original,
      sourceId: `gwe-basic-${row.slug}${image ? "-image" : ""}-20260926`,
      title: `${row.name} ${image ? "공식 안내 이미지" : "공식 안내"}`,
      landingUrl: row.url, downloadUrl: image ? new URL(row.image!.path, row.url).href : row.url,
      officialEvidenceUrl: row.url, localPath, sha256: sha256(await readFile(localPath)),
      referenceDate: BASIC_CHECKED_AT, publishedAt: row.slug === "yanggu" ? "2026-02-10" : null,
      retrievedAt: new Date().toISOString(), scope: BASIC_SCOPE, coveredRegions: [row.region],
      fields: ["기관명", "지역", "지원 안내", "명시된 장소", "명시된 기관 연락처"],
      parserVersion: "gangwon-basic-learning-v1",
      providerReview: { status: "verified" as const, evidence: "강원교육청 소속 지역 교육지원청 공식 gwe.go.kr 도메인. 센터 본문·안내 이미지·운영 계획 게시물 확인." },
      publicationReview: { reviewer: "Codex", reviewedAt: BASIC_CHECKED_AT, evidence: "공식 안내 사실값만 요약. 18개 지역 안내 각각 대조, 이미지 3건 직접 판독. 원문·이미지 미재배포. 기준일은 확인일이며 운영 현황 실사는 아님." },
      limitations: ["페이지 갱신일·운영 기준일 미표기; referenceDate는 수집 확인일", "지역 센터 안내 18건 범위; 도 단위 센터와 학교 내 조직 제외", "연락처는 게시 안내 값이며 유효성 전화 확인은 하지 않음", "공식 좌표 미확인으로 지도 점 없음", "원문 변경 시 해시·본문 및 이미지 재검토 필요"],
    });
  }
}
const register: SourceRegister = { schemaVersion: 1, profileId: "gangwon", sources };
assertSourceRegister(register);
await writeFile("data/sources/gangwon/basic-learning-sources.json", JSON.stringify(register, null, 2) + "\n");
console.log(`기초학력: 18개 지역 안내, ${sources.length}개 원문 등록`);
