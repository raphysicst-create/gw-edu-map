/** Register the reviewed official library coordinate extract; no API keys. */
import { readFile, writeFile } from "node:fs/promises";
import { assertSourceRegister, sha256, type SourceRegister } from "./source-register";

const register: SourceRegister = JSON.parse(await readFile("data/sources/gangwon/supplement-sources.json", "utf8"));
const original = register.sources.find(s => s.sourceId === "gwe-libraries-20260926")!;
const localPath = "data/raw/gangwon/national/library-standard-data.json";
const source = {
  ...original,
  sourceId: "gwe-library-locations-20260518",
  title: "전국도서관표준데이터 중 강원교육청 22개관 위치",
  landingUrl: "https://www.data.go.kr/data/15013109/standard.do",
  downloadUrl: (await readFile("data/raw/gangwon/national/library-standard-url.txt", "utf8")).trim(),
  officialEvidenceUrl: "https://www.data.go.kr/data/15013109/standard.do",
  referenceDate: "2026-05-18", retrievedAt: new Date().toISOString(),
  localPath, sha256: sha256(await readFile(localPath)),
  fields: ["도서관명", "시군구명", "소재지도로명주소", "위도", "경도", "제공기관코드", "데이터기준일자"],
  scope: "공식 전국 표준파일 중 제공기관코드7801000, 기준일2026-05-18인 강원교육청 22개관. 기관명·시군·도로명주소 대조 후 21개관 위치 사용. 개축·임시 이전 중인 속초교육문화관의 과거 좌표 제외.",
  parserVersion: "gangwon-facilities-v1",
  providerReview: { status: "verified" as const, evidence: "공공데이터포털 원문 INSTT_CODE=7801000 및 INSTT_NM=강원특별자치도교육청인 22개 기관 확인" },
  publicationReview: { reviewer: "Codex", reviewedAt: "2026-09-26", evidence: "공식 공개 표준데이터의 위치 사실값만 추출. 지도 서비스 지오코딩 결과나 지도 이미지를 저장하지 않음. 이름·주소·시군 대조 및 시군 폴리곤 검증." },
};
const careUrl = "https://www.ncrc.or.kr/ncrc/cs/cnter/selectCnterList.do?mi=1122&cnterId=1001&areaNm=%EA%B0%95%EC%9B%90";
const careSources = await Promise.all(Array.from({ length: 6 }, async (_, i) => {
  const page = i + 1;
  const localPath = `data/raw/gangwon/national/care-gangwon${page === 1 ? "" : `-${page}`}.html`;
  return { ...original, sourceId: `ncrc-together-care-20260926-page-${page}`, providerName: "국가아동권리보장원", providerType: "public-institution" as const,
    title: "다함께돌봄센터 강원 등재 명단", landingUrl: careUrl, downloadUrl: `${careUrl}&currPage=${page}`,
    officialEvidenceUrl: "https://www.ncrc.or.kr/ncrc/cm/cntnts/cntntsView.do?mi=1129&cntntsId=1105",
    referenceDate: "2026-09-26", publishedAt: null, retrievedAt: new Date().toISOString(),
    localPath, sha256: sha256(await readFile(localPath)), parserVersion: "gangwon-facilities-v1",
    fields: ["기관명", "시군구", "주소", "기관 연락처"],
    scope: "공식 기관찾기 강원 필터 6페이지 전체 56건(확인 2026-09-26). 운영 기준일 미표기. 같은 주소의 별도 등재 항목 포함. 지역아동센터·학교 돌봄과 별도이며 명단 부재는 서비스 부재를 뜻하지 않음. 좌표 미제공.",
    providerReview: { status: "verified" as const, evidence: "공식 기관소개·인사말에서 아동복지법 근거 공공기관 및 2026년 국가아동권리보장원 명칭 확인. ncrc.or.kr 기관찾기 공식 명단." },
    publicationReview: { reviewer: "Codex", reviewedAt: "2026-09-26", evidence: "공개 기관명·주소·기관 연락처 사실값만 추출. 본문·이미지는 공개하지 않음. 6페이지 순번·총 56건·시도·시군·중복 검증." },
    limitations: ["확인일을 운영 기준일로 해석하지 않음", "같은 주소라도 별도 등재명은 임의 통합하지 않음", "공식 좌표 미제공으로 지도 점은 표시하지 않음"] };
}));
const output: SourceRegister = { schemaVersion: 1, profileId: "gangwon", sources: [source, ...careSources] };
assertSourceRegister(output);
await writeFile("data/sources/gangwon/facility-sources.json", JSON.stringify(output, null, 2) + "\n");
