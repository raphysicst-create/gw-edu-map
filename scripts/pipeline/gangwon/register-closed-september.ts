import { readFile, writeFile } from "node:fs/promises";
import { assertSourceRegister, sha256, type SourceRegister } from "./source-register";
import { completeClosedInventory, parseClosedInventory } from "./supplement";

const base: SourceRegister = JSON.parse(await readFile("data/sources/gangwon/supplement-sources.json", "utf8"));
const landing = "https://www.gwe.go.kr/main/bbs/view.do?key=m2307210725134&bbsSn=55934";
const directory = "https://www.data.go.kr/data/15107729/standard.do";
const prefix = "data/raw/gangwon/national/";
const summary = await readFile(`${prefix}closed-20260901.xlsx`), unused = await readFile(`${prefix}unused-20260901.xlsx`), detail = await readFile(`${prefix}closed-standard-data.json`);
const result = completeClosedInventory(JSON.parse(detail.toString("utf8")), parseClosedInventory(summary, unused, "2026-09-01"));
const inputs = [
  { id: "gwe-closed-20260901", file: "closed-20260901.xlsx", title: "2026-09-01 폐교재산 관리현황", url: landing, download: "https://www.gwe.go.kr/cmm/fileDown.do?encKey=MTI4Njgy&type=bbs", bytes: summary },
  { id: "gwe-unused-20260901", file: "unused-20260901.xlsx", title: "2026-09-01 미활용 폐교재산 50건", url: landing, download: "https://www.gwe.go.kr/cmm/fileDown.do?encKey=MTI4Njgz&type=bbs", bytes: unused },
  { id: "gwe-closed-directory-20260901", file: "closed-standard-data.json", title: "전국폐교재산표준데이터 중 강원교육청 보유재산 200건", url: directory, download: (await readFile(`${prefix}closed-standard-url.txt`, "utf8")).trim(), bytes: detail },
];
const sources = inputs.map(input => ({ ...base.sources[0], sourceId: input.id, title: input.title, landingUrl: input.url, downloadUrl: input.download, officialEvidenceUrl: input.url,
  localPath: prefix + input.file, sha256: sha256(input.bytes), referenceDate: "2026-09-01", publishedAt: input.url === landing ? "2026-09-15" : null,
  retrievedAt: new Date().toISOString(), ...(input.url === landing ? { requiresSession: true, requestHeaders: { Referer: landing } } : {}),
  parserVersion: "gangwon-closed-september-v1", fields: ["폐교명", "학교급", "시군", "주소", "폐교연도", "활용상태", "면적", "교육지원청별 합계"],
  scope: "2026-09-01 보유재산 200건(자체활용29·대부121·미활용50). 누적폐지491·처리종결291. 직접 게시 집계와 전체명단 17교육지원청·활용구분별 대조. 속초0·양양6 분리. 초계초 시군은 원문 주소 및 교육청 합계로 고성 보정. 미활용 면적은 교육청 직접 게시 엑셀 우선. 위치 좌표 없음.",
  providerReview: { status: "verified" as const, evidence: "강원교육청 직접 게시물 55934 첨부2건과 공공데이터포털 제공기관7801000·강원교육청·동일기준일 전체200건 확인" },
  publicationReview: { reviewer: "Codex", reviewedAt: "2026-09-27", evidence: "3개 공식 원문의 전체·지역·활용구분 합계 및 미활용50건 학교명·폐교연도 연결 검사. 이름표기 대응2건, 지역보정1건과 면적 차이는 가공 보고서 기록. 사실값만 추출." },
  limitations: ["기준일 시점 보유재산이며 누적 폐지학교 전체 명단은 아님", "원문 시군·면적 충돌은 출처 우선순위와 대조 근거를 가공 보고서에 남김", "공식 좌표 미수록으로 폐교 위치 점 미제공", "최근10년 폐지44건은 처분된 재산 포함 도 전체 집계; 지역별 추정 금지"],
}));
const register: SourceRegister = { schemaVersion: 1, profileId: "gangwon", sources };
assertSourceRegister(register);
await writeFile("data/sources/gangwon/closed-september-sources.json", JSON.stringify(register, null, 2) + "\n");
console.log(`폐교 ${result.rows.length}건·미활용${result.unused}건, 지역·면적 차이 ${result.corrections.length}개 기록`);
