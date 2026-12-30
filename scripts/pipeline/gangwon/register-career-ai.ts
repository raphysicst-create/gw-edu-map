import { readFile, writeFile } from "node:fs/promises";
import { AI_ID, AI_SCOPE, AI_URL, CAREER_ID, CAREER_SCOPE, CAREER_URL, parseAiSchools, parseCareerCenters } from "./career-ai";
import { assertSourceRegister, sha256, type SourceRecord, type SourceRegister } from "./source-register";
import type { SchoolsFile } from "../../../src/lib/schools/types";

const prior: SourceRegister = JSON.parse(await readFile("data/sources/gangwon/supplement-sources.json", "utf8"));
const base = prior.sources.find(s => s.sourceId === "gwe-libraries-20260926")!;
const manifest = JSON.parse(await readFile("public/data/manifest.json", "utf8"));
const schools: SchoolsFile = JSON.parse(await readFile(`public/data/releases/${manifest.dataVersion}/schools.json`, "utf8"));
const careerPath = "data/raw/gangwon/career-ai/career-centers.json", aiPath = "data/raw/gangwon/career-ai/gwe-ai-selected.xlsx";
const career = await readFile(careerPath), ai = await readFile(aiPath);
parseCareerCenters(career.toString("utf8"));
parseAiSchools(ai, schools.schools);
const shared = {
  ...base, retrievedAt: new Date().toISOString(), parserVersion: "gangwon-career-ai-v1",
  schoolLevels: [],
  publicationReview: { reviewer: "Codex", reviewedAt: "2026-09-27", evidence: "공식 원문의 기관명·학교명·지역·운영유형·기관 주소와 연락처 사실값만 추출. 원문 및 이메일 미재배포. 변경된 원문은 재검토 필요." },
};
const sources: SourceRecord[] = [
  { ...shared, sourceId: CAREER_ID, providerName: "교육부", providerType: "national-agency",
    title: "꿈길 강원 진로체험지원센터 등재 명단", landingUrl: CAREER_URL, officialEvidenceUrl: CAREER_URL,
    downloadUrl: "https://www.ggoomgil.go.kr/front/opr/oprInstIntroList.do", downloadMethod: "POST", downloadBody: { parent_area_seq: "11", area_seq: "", inst_nm: "" },
    requestHeaders: { Referer: CAREER_URL }, localPath: careerPath, sha256: sha256(career), referenceDate: "2026-09-27", publishedAt: null,
    scope: CAREER_SCOPE, fields: ["센터명", "소속 교육지원청", "지원 지역", "등록 운영기관 주소", "기관 연락처"],
    providerReview: { status: "verified", evidence: "교육부 꿈길 공식 ggoomgil.go.kr 사이트의 센터 소개 화면과 지역 선택 조회 응답 확인. 교육부 운영 서비스 표시 확인." },
    limitations: ["referenceDate는 조회 확인일이며 명단의 운영 기준일은 미표기", "물리적 위치가 아니라 지원 지역별 등재 건수", "등록 좌표와 운영기관 주소 불일치로 점 미제공", "전화 연결 확인은 하지 않음"],
  },
  { ...shared, sourceId: AI_ID, title: "2026년 AI 중점학교 선정교 현황", landingUrl: AI_URL, officialEvidenceUrl: AI_URL,
    downloadUrl: "https://www.gwe.go.kr/cmm/fileDown.do?encKey=MTE3NDIw&type=bbs", requiresSession: true, requestHeaders: { Referer: AI_URL },
    localPath: aiPath, sha256: sha256(ai), referenceDate: "2026-03-09", publishedAt: "2026-03-09", scope: AI_SCOPE,
    schoolLevels: ["초등학교", "중학교", "고등학교"], fields: ["학교급", "교육지원청 지역", "학교명", "운영유형"],
    providerReview: { status: "verified", evidence: "강원교육청 gwe.go.kr 게시물 50012의 첨부 엑셀. 원문 27개교·유형별 합계 확인." },
    limitations: ["선정 명단 기준이며 실제 운영·성과를 확인한 자료가 아님", "운영기간·유형 명칭은 명단에 없으므로 추정하지 않음", "강원온라인학교는 학교 통계 모집단에 없어 집계와 목록만 제공", "무릉초 지역 불일치: 원문 동해·KESS 영월. 동해·영월 집계 결측, 학교 점 미제공", "속초양양의 회룡초등학교는 동일 학교명·학교급의 KESS 행으로 양양군 연결"],
  },
];
const register: SourceRegister = { schemaVersion: 1, profileId: "gangwon", sources };
assertSourceRegister(register);
await writeFile("data/sources/gangwon/career-ai-sources.json", JSON.stringify(register, null, 2) + "\n");
console.log("진로센터 18곳·AI 선정학교 27개교 원문 등록 완료");
