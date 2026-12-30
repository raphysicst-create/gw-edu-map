/** Register an explicitly reviewed acquisition; normal refresh uses intake.ts. */
import { readFile, writeFile } from "node:fs/promises";
import { KESS_FILE_IDS, kessDownloadUrl } from "../sources";
import { sha256, assertSourceRegister, type SourceRecord, type SourceRegister } from "./source-register";
import { REGION_NAMES } from "./parse";

const sources: SourceRecord[] = [];
for (const year of [2022, 2023, 2024, 2025, 2026]) {
  const localPath = `data/raw/gangwon/national/kess-${year}.xlsx`;
  const bytes = await readFile(localPath);
  sources.push({ sourceId: `kess-school-level-${year}`, profileId: "gangwon", providerName: "한국교육개발원", providerType: "public-institution",
    title: `KESS ${year}년 학교별 주요통계`, landingUrl: "https://kess.kedi.re.kr/contents/dataset", downloadUrl: kessDownloadUrl(KESS_FILE_IDS[year]), officialEvidenceUrl: "https://kess.kedi.re.kr/contents/dataset",
    referenceDate: `${year}-04-01`, publishedAt: null, retrievedAt: new Date().toISOString(), scope: "전국 학교별 주요통계 중 강원 초·중·고·특수학교. 폐교 제외·휴교 포함, 본분교 구분.", coveredRegions: REGION_NAMES,
    schoolLevels: ["초등학교", "중학교", "고등학교", "특수학교"], fields: ["학교명", "시도", "행정구", "본분교", "상태", "학생수_총계_계", "편성학급수_계", "교원수_총계_계"],
    license: "KESS 공개 학교별 데이터셋의 통계 가공 이용; 출처 표기. 제공 페이지의 산출물 송부 안내는 보존하며 원본 XLSX는 재배포하지 않음.", redistribution: "allowed", storagePolicy: "allowed", sha256: sha256(bytes), localPath, parserVersion: "gangwon-national-v1", reviewStatus: "publishable",
    providerReview: { status: "verified", evidence: "2026-09-26 공식 KESS 데이터셋 페이지의 학교별(상반기) 연도별 직접 다운로드와 제공기관 확인. 사용자가 전북과 같은 출처 사용을 명시적으로 요청함." },
    publicationReview: { reviewer: "Codex", reviewedAt: "2026-09-26", evidence: "공개 학교별 통계에서 지역 집계와 학교 사실값만 사용. 원본 출처·기준일·해시 보존; 학교수 원문 열과 본분교/상태 대조. 독립 기관 검증을 뜻하지 않음." },
    limitations: ["정부 직접 제공기관 한정 정책은 사용자 요청에 따라 이 공공기관에 대해 확대", ...(year <= 2023 ? ["KEDI 학교코드 미수록; 학교별 다년 결합에 사용하지 않음"] : []), "원본 엑셀 재배포 제외; 정책 효과를 추정하지 않음"] });
}
const localPath = "data/raw/gangwon/national/locations-20260320.csv";
sources.push({ sourceId: "koies-school-locations-20260320", profileId: "gangwon", providerName: "한국교육시설안전원", providerType: "public-institution", title: "한국교육시설안전원 초중등학교위치 20260320",
  landingUrl: "https://www.data.go.kr/data/15159184/fileData.do", downloadUrl: "https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000003630534&fileDetailSn=1&insertDataPrcus=N", officialEvidenceUrl: "https://www.data.go.kr/data/15159184/fileData.do",
  referenceDate: "2026-03-20", publishedAt: "2026-04-22", retrievedAt: new Date().toISOString(), scope: "전국 초·중·고 위치 CSV 중 강원 학교. 특수학교 미수록.", coveredRegions: REGION_NAMES, schoolLevels: ["초등학교", "중학교", "고등학교"], fields: ["학교ID", "학교명", "학교급구분", "본교분교구분", "운영상태", "소재지도로명주소", "위도", "경도", "데이터기준일자"], license: "공공데이터포털 이용허락범위 제한 없음", redistribution: "allowed", storagePolicy: "allowed", sha256: sha256(await readFile(localPath)), localPath, parserVersion: "gangwon-national-v1", reviewStatus: "publishable",
  providerReview: { status: "verified", evidence: "공공데이터포털 제공기관 한국교육시설안전원 및 파일데이터 로그인 없이 다운로드 가능 안내 확인" }, publicationReview: { reviewer: "Codex", reviewedAt: "2026-09-26", evidence: "공식 CSV와 제공 페이지 이용허락범위 제한 없음 확인; 시군·학교급·본분교·학교명 유일 매칭만 사용" }, limitations: ["통계 기준일 2026-04-01과 위치 기준일 2026-03-20을 구별", "특수학교 및 매칭 불확실 학교는 좌표 결측 유지"] });
const specialMaps = [
  ["420061800", "강원명진학교", "https://mj.gwe.sc.kr/openMap/view.do?m=0210&s=mj"],
  ["420062400", "춘천계성학교", "https://kds76.gwe.sc.kr/openMap/view.do?m=0108&s=kds"],
  ["420063015", "봉대가온학교", "https://gaon.gwe.sc.kr/openMap/view.do?m=0103&s=gaon"],
  ["420063020", "태백라온학교", "https://tbraon.gwe.sc.kr/openMap/view.do?m=1387434&s=tbmirae"],
  ["420063200", "강릉오성학교", "https://knose.gwe.sc.kr/openMap/view.do?m=0107&s=knose"],
  ["420063300", "원주청원학교", "https://chongwon.gwe.sc.kr/openMap/view.do?m=0107&s=chongwon"],
  ["420063314", "동해해솔학교", "https://haesol.gwe.sc.kr/openMap/view.do?m=0106&s=haesol"],
  ["420063500", "춘천동원학교", "https://dongwon.gwe.sc.kr/openMap/view.do?m=0107&s=dongwon"],
  ["420063600", "속초청해학교", "https://cheonghae.gwe.sc.kr/openMap/view.do?m=0108&s=cheonghae"],
];
for (const [code, name, url] of specialMaps) {
  const localPath = `data/raw/gangwon/national/special-${code}-map.html`;
  sources.push({ sourceId: `gwe-school-map-${code}`, profileId: "gangwon", providerName: name, providerType: "school", title: `${name} 공식 찾아오시는 길`, landingUrl: url, downloadUrl: url, officialEvidenceUrl: url,
    referenceDate: "2026-09-26", publishedAt: null, retrievedAt: new Date().toISOString(), scope: "학교가 공식 찾아오시는 길에 게시한 위치 사실값. 기준일은 확인일이며 과거 학교 위치를 뜻하지 않음.", coveredRegions: [], schoolLevels: ["특수학교"], fields: ["latitude", "longitude"],
    license: "학교 공식 안내의 공개 위치 사실값만 사용·출처표시. 지도 타일·이미지·웹페이지는 재배포하지 않음.", redistribution: "allowed", storagePolicy: "allowed", sha256: sha256(await readFile(localPath)), localPath, parserVersion: "gangwon-national-v1", reviewStatus: "publishable",
    providerReview: { status: "verified", evidence: "KESS 학교별 원문의 학교 홈페이지에서 실제 메인 메뉴의 찾아오시는 길로 이동하여 학교명과 게시 좌표 확인" }, publicationReview: { reviewer: "Codex", reviewedAt: "2026-09-26", evidence: "전북과 같은 학교 공식 안내 보완 방식. 공식 페이지에 게시된 좌표만 사용하며 지도 제공업체의 API·지오코더·타일은 호출/저장하지 않음" }, limitations: ["학교가 게시한 좌표의 확인일 기준", "통계와 위치의 기준일이 다름"] });
}
const register: SourceRegister = { schemaVersion: 1, profileId: "gangwon", sources };
assertSourceRegister(register);
await writeFile("data/sources/gangwon/national-sources.json", JSON.stringify(register, null, 2) + "\n");
console.log(`Registered ${sources.length} national sources`);
