import type { EducationIssue } from "../../issues/types";

export const POLICY_SOURCE = {
  name: "2026 강원교육 주요업무계획",
  url: "https://www.gwe.go.kr/main/content.do?key=bTIzMDcyMTEyMTA5NTQ%3D",
  referenceDate: "2026년 계획",
};

const topics = [
  ["school-size", "학교 규모 차이", "학교급별 학생 분포와 작은학교는 어떻게 다른가?", ["school-size"], "학교별 학생수·본분교·운영상태와 강원 정책 근거"],
  ["regional-sustainability", "지역소멸과 작은학교", "학생이 줄어드는 지역의 학교는 어떤 상황인가?", ["decline-small", "designation", "student-change", "small-share", "zero-entrants"], "행정안전부 지정 근거와 비교 가능한 학교 시계열"],
  ["special-education", "특수교육 현황", "일반학교 특수학급과 특수학교는 어디에 분포하는가?", ["special-classes", "special-students", "special-schools"], "일반학교 특수학급과 특수학교의 구분된 공식 통계"],
  ["closed-assets", "폐교 활용 현황", "등재 폐교재산은 어떻게 활용되고 있는가?", ["unused-count", "unused-share"], "전체 폐교재산 명단·현재 활용상태·가공 및 재배포 조건"],
  ["basic-learning", "기초학력 지원", "지역별 기초학력 지원 자원은 어디에 있는가?", ["basic-centers"], "교육청 소속 지원센터의 공식 명단과 지원 범위"],
  ["reading", "독서 교육환경", "교육청 도서관과 학교 사서교사는 어떻게 배치되어 있는가?", ["libraries", "librarian-schools"], "교육청 도서관 명단과 학교별 사서교사 통계"],
  ["care", "돌봄 환경", "지역의 다함께돌봄센터는 어디에 있는가?", ["together-care-centers"], "국가아동권리보장원 다함께돌봄센터 명단. 학교 돌봄·지역아동센터는 별도 자료 필요"],
  ["wellbeing", "마음건강 지원", "Wee센터와 학교 상담교사는 어떻게 배치되어 있는가?", ["wee-centers", "counselor-schools"], "Wee센터 공식 명단과 학교별 상담교사 배치 통계"],
  ["career", "진로교육 지원", "지역의 진로체험을 지원하는 센터는 어디인가?", ["career-centers"], "교육부 꿈길 진로체험지원센터 등재 명단과 지원 지역"],
  ["ai-education", "AI 교육환경", "AI 교육 지정학교와 교육자원은 어디에 있는가?", ["ai-focus-schools"], "적용연도별 공식 지정학교 명단·사업명·대상·기간"],
] as const;

const policies: Record<string, { policy: string; policyPage: number | null; policyTask: string }> = {
  "school-size": { policy: "강원 농어촌유학", policyPage: 51, policyTask: "중점추진 11" },
  "regional-sustainability": { policy: "강원 농어촌유학", policyPage: 51, policyTask: "중점추진 11" },
  "special-education": { policy: "특수교육 종합지원체계 구축", policyPage: 113, policyTask: "4-2-5" },
  "basic-learning": { policy: "기초학력 다중 안전망 강화", policyPage: 55, policyTask: "1-1-2" },
  reading: { policy: "독서·인문교육", policyPage: 101, policyTask: "3-3-2" },
  care: { policy: "늘봄·방과후학교 지원 강화", policyPage: 108, policyTask: "4-2-1" },
  wellbeing: { policy: "학생성장통합지원", policyPage: 109, policyTask: "4-2-2" },
  career: { policy: "현장 중심 진로교육과정 강화", policyPage: 80, policyTask: "2-1-1" },
  "ai-education": { policy: "정보교육강화", policyPage: 87, policyTask: "2-3-2" },
  "closed-assets": { policy: "폐교재산 관리현황", policyPage: null, policyTask: "2026-09-01 재산 현황" },
};
const published = new Set(["school-size", "regional-sustainability", "special-education", "closed-assets", "reading", "wellbeing", "care", "basic-learning", "career", "ai-education"]);
/** Policy references describe the plan, never evidence of policy effectiveness. */
export const EDUCATION_ISSUES: EducationIssue[] = topics.map(([id, title, question, metrics, dataNeeded]) => ({
  id, title, question, description: question, metrics: [...metrics], dataNeeded,
  ...policies[id], status: published.has(id) ? "published" : "planned",
  ...(id === "closed-assets" ? { policySource: { name: "교육청 폐교재산 관리 현황", url: "https://www.gwe.go.kr/main/bbs/view.do?bbsSn=55934&key=bTIzMDcyMTA3MjUxMzQ%3D", referenceDate: "2026-09-01" } } : {}),
}));
