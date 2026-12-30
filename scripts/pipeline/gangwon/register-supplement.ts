/** One-time registration of the reviewed public factual extracts. */
import { readFile, writeFile } from "node:fs/promises";
import { assertSourceRegister, sha256, type SourceRecord, type SourceRegister } from "./source-register";
import { REGION_NAMES } from "./parse";
const closedUrl = "https://www.gwe.go.kr/main/bbs/view.do?bbsSn=52538&key=bTIzMDcyMTA3MjUxMzQ%3D";
const inputs = [
  ["gwe-closed-20260601", "closed-20260601.xlsx", "폐교재산 관리현황", closedUrl, "https://www.gwe.go.kr/cmm/fileDown.do?encKey=MTIyNzg3&type=bbs", "2026-06-01"],
  ["gwe-unused-20260601", "unused-20260601.xlsx", "미활용 폐교재산 상세명단", closedUrl, "https://www.gwe.go.kr/cmm/fileDown.do?encKey=MTIyNzg4&type=bbs", "2026-06-01"],
  ["gwe-libraries-20260926", "libraries.html", "교육청 통합도서관 22개관 안내", "https://lib.gwe.go.kr/portal/main", "https://lib.gwe.go.kr/portal/main", "2026-09-26"],
  ["mois-designations-20260926", "designations.html", "인구감소지역 및 관심지역 지정 현황", "https://www.mois.go.kr/frt/sub/a06/b06/populationDecline/screen.do", "https://www.mois.go.kr/frt/sub/a06/b06/populationDecline/screen.do", "2026-09-26"],
];
const sources: SourceRecord[] = [];
for (const [sourceId, file, title, landingUrl, downloadUrl, referenceDate] of inputs) {
  const localPath = `data/raw/gangwon/national/${file}`;
  sources.push({ sourceId, profileId: "gangwon", providerName: sourceId.startsWith("mois") ? "행정안전부" : "강원특별자치도교육청", providerType: sourceId.startsWith("mois") ? "national-agency" : "education-office", title, landingUrl, downloadUrl, officialEvidenceUrl: landingUrl, referenceDate, publishedAt: sourceId.includes("20260601") ? "2026-06-02" : null, retrievedAt: new Date().toISOString(),
    scope: sourceId.includes("closed") ? "17개 교육지원청별 폐교재산 집계. 속초·양양 합산값을 두 시군에 복제하지 않음." : sourceId.includes("unused") ? "미활용 재산 49건 상세명단. 전체 재산 명단이 아님." : sourceId.includes("libraries") ? "교육문화관 5곳 및 교육도서관 17곳. 확인일 기준이며 시립도서관은 포함하지 않음." : "공식 지정 현황 중 강원 인구감소지역 12곳·관심지역 4곳. 확인일은 지정일이 아님.",
    coveredRegions: REGION_NAMES, schoolLevels: [], fields: sourceId.includes("closed") ? ["교육지원청", "처리종결", "자체활용", "대부", "미활용", "폐교연도별 수"] : sourceId.includes("unused") ? ["폐교명", "주소", "폐교일", "면적"] : sourceId.includes("libraries") ? ["기관명", "주소", "대표전화"] : ["지역명", "지정구분"],
    license: "공식 공개 자료의 숫자·기관명·주소 등 사실값만 추출하고 출처 표시. 원문 엑셀·페이지의 편집·이미지·본문을 재배포하지 않음.", redistribution: "allowed", storagePolicy: "allowed", sha256: sha256(await readFile(localPath)), localPath, parserVersion: "gangwon-supplement-v1", reviewStatus: "publishable",
    providerReview: { status: "verified", evidence: "공식 기관 도메인과 원문 제목·내용 확인" }, publicationReview: { reviewer: "Codex", reviewedAt: "2026-09-26", evidence: "공개 사실값 추출 범위를 검토. 합계·지역·중복 검사를 파서에서 수행하며 독립기관 검증을 의미하지 않음." }, limitations: ["수치와 기관 안내 사실값만 공개; 원문은 재배포하지 않음", "갱신 시 해시 변경 자료를 다시 검토해야 함"] });
}
const weePath = "data/raw/gangwon/national/wee-centers.html";
const weeUrl = "https://www.wee.go.kr/center?menuId=MENU002100100000000&cntrTypeCd=1&rowCnt=300&pageNum=1";
sources.push({ ...sources.find(s => s.sourceId === "gwe-libraries-20260926")!, sourceId: "nypi-wee-20260926", providerName: "한국청소년정책연구원", providerType: "public-institution", title: "공식 Wee 기관찾기 강원 Wee센터", landingUrl: weeUrl, downloadUrl: weeUrl, officialEvidenceUrl: "https://www.wee.go.kr/", localPath: weePath, sha256: sha256(await readFile(weePath)),
  scope: "공식 Wee기관찾기 중 강원 소재 일반 Wee센터17곳. 가정형·병원형·Wee스쿨 제외. 소재지 기준이며 양양의 0은 지원 대상 제외를 뜻하지 않음. 확인일2026-09-26.", providerReview: { status: "verified", evidence: "공식 wee.go.kr 홈페이지 하단 운영기관 한국청소년정책연구원 위(Wee)프로젝트 연구·지원센터 확인. 교육청2026주요업무계획109쪽의17센터와 대조." } });
const register: SourceRegister = { schemaVersion: 1, profileId: "gangwon", sources };
assertSourceRegister(register);
await writeFile("data/sources/gangwon/supplement-sources.json", JSON.stringify(register, null, 2) + "\n");
