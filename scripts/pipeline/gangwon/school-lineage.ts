/**
 * What became of the schools of Gangwon between the KESS surveys of 2022 and
 * 2026, reviewed by hand. The surveys carry no school code before 2024, so a
 * school is only followed where its 시군, 학교급 and name are the same, or where
 * an entry here says what happened. lib/history.ts checks each entry against
 * the surveys: a rename needs the same road address on both sides, a closure
 * needs the next survey to say 폐교. A school that nothing explains stops the
 * build; it is never guessed.
 */
import type { SchoolLevel } from "../../../src/lib/indicators/types";
import type { Lineage } from "../lib/history";

const rename = (regionCode: string, level: SchoolLevel, from: string, to: string, since: number) => ({ regionCode, level, from, to, since });

export const renames: Lineage["renames"] = [
  rename("51110", "high", "소양고등학교", "강원생명과학고등학교", 2023),
  rename("51230", "high", "삼척마이스터고등학교", "한국에너지마이스터고등학교", 2023),
  rename("51130", "high", "원주공업고등학교", "미래고등학교", 2023),
  rename("51820", "high", "거진정보공업고등학교", "거진고등학교", 2023),
  rename("51150", "elem", "임곡초등학교", "숲실초등학교", 2024),
  rename("51190", "high", "태백기계공업고등학교", "한국항공고등학교", 2024),
  { ...rename("51790", "elem", "오음초등학교", "유촌초등학교오음분교장", 2024), toBranch: true },
  { ...rename("51790", "elem", "봉오초등학교", "상승초등학교봉오분교장", 2024), toBranch: true },
  // The KEDI code is the same in 2025 and 2026.
  rename("51780", "high", "김화공업고등학교", "한국국방과학고등학교", 2026),
  rename("51130", "high", "원주의료고등학교", "한국의료마이스터고등학교", 2026),
];

/**
 * Closed schools, each with the last survey that lists it as open. The surveys
 * have addresses but no positions: without a `site` the school stands in the
 * middle of the 읍·면 of its address, and the app says so.
 */
export const closed: readonly { regionCode: string; level: SchoolLevel; name: string; lastYear: number; site?: { lat: number; lng: number } }[] = [
  { regionCode: "51750", level: "elem", name: "영월초등학교연하분교장", lastYear: 2022 },
  { regionCode: "51810", level: "elem", name: "서화초등학교서성분교장", lastYear: 2022 },
  { regionCode: "51810", level: "elem", name: "기린초등학교방동분교장", lastYear: 2022 },
  { regionCode: "51230", level: "elem", name: "근덕초등학교궁촌분교장", lastYear: 2022 },
  { regionCode: "51230", level: "elem", name: "도계초등학교소달분교장", lastYear: 2022 },
  // 도계중학교 has stood at its address, 도계느티로 36, since 2023: the position is that of the published release.
  { regionCode: "51230", level: "mid", name: "도계여자중학교", lastYear: 2022, site: { lat: 37.23098701, lng: 129.0487331973 } },
  { regionCode: "51790", level: "elem", name: "화천초등학교논미분교장", lastYear: 2023 },
  { regionCode: "51820", level: "elem", name: "광산초등학교흘리분교장", lastYear: 2023 },
  { regionCode: "51810", level: "elem", name: "원통초등학교신덕분교장", lastYear: 2023 },
  { regionCode: "51150", level: "elem", name: "주문진초등학교삼덕분교장", lastYear: 2024 },
  { regionCode: "51830", level: "elem", name: "상평초등학교현서분교장", lastYear: 2024 },
  { regionCode: "51770", level: "elem", name: "남선초등학교남창분교장", lastYear: 2024 },
  { regionCode: "51790", level: "elem", name: "유촌초등학교오음분교장", lastYear: 2024 },
  { regionCode: "51790", level: "elem", name: "상승초등학교봉오분교장", lastYear: 2024 },
  { regionCode: "51820", level: "elem", name: "대진초등학교명파분교장", lastYear: 2024 },
  { regionCode: "51720", level: "elem", name: "화계초등학교대룡분교장", lastYear: 2024 },
  { regionCode: "51110", level: "elem", name: "남산초등학교서천분교장", lastYear: 2025 },
  { regionCode: "51770", level: "elem", name: "예미초등학교운치분교장", lastYear: 2025 },
];

/** Where schools that moved stood before. `district`: only the 행정동 is known, so the point is its middle. */
export const formerSites: readonly { schoolId: string; from: number; to: number; site: { lat: number; lng: number; near: string } | { district: string } }[] = [
  // 도계중학교, 도계느티로 15 → 36 (the building of 도계여자중학교). House numbers count ten metres along the
  // road, so the point is where the line from no. 36 to no. 24 (도계전산정보고등학교) reaches no. 15.
  { schoolId: "kedi-422331252", from: 2022, to: 2022, site: { lat: 37.23193, lng: 129.04741, near: "도계느티로 15 부근" } },
  // 신동초등학교, 영서로 3116 (신동) → 우두로 100 (우두동).
  { schoolId: "kedi-421121419", from: 2022, to: 2024, site: { district: "신사우동" } },
];

/** Schools that are new, with the first survey that lists them. */
export const opened: Lineage["opened"] = [
  { schoolId: "kedi-420041200", year: 2025 }, // 섬강고등학교, 신설
];

/** The address changed in the surveys, but not the site. */
export const sameSite: Lineage["sameSite"] = [
  // The 태백교육지원청 Wee센터, at the old address (하장성1길 10), has the position of the school at the new one (장성로 265).
  "kedi-421931348", // 태백중학교
  // 북원로 1800 → 남원로 111. 육민관고등학교 is still at 북원로 1800, and both have one position.
  "kedi-421331864", // 육민관중학교
  // 북원로 1996 → 1998 and 2000: two schools on one campus, each with a number of its own now.
  "kedi-421331820", // 원주삼육중학교
  "kedi-420041875", // 원주삼육고등학교
  // Slips of the survey: 가곡천로 1427 as "14271427", 사제로 101 as "101865-3" (with the 지번), 둔내로47번길 6 as "둔내로 47강원…47번길 6".
  "kedi-420041107", // 가곡고등학교
  "kedi-422331138", // 가곡중학교
  "kedi-421321550", // 흥업초등학교
  "kedi-427321268", // 둔내초등학교
];

export const newCodes: Lineage["newCodes"] = [];
