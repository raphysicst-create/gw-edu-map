"use client";

import { useState } from "react";
import type { DataBundle } from "@/lib/data/types";
import type { EducationIssuesFile, IssueMapModel } from "@/lib/issues/types";
import { PROVINCE_CODE, regionName, type RegionCode } from "@/lib/geo/regions";
import { formatIssueValue, isResourceMetric, issueValue } from "@/lib/issues/model";
import { METRIC_LABELS } from "@/lib/issues/registry";

const number = (n: number | null) => n === null ? "자료 없음" : n.toLocaleString("ko-KR");

export function IssueComparison({ bundle, data, model, region, compare, onCompare }: {
  bundle: DataBundle; data: EducationIssuesFile; model: IssueMapModel;
  region: RegionCode | null; compare: RegionCode | null; onCompare: (code: RegionCode | null) => void;
}) {
  if (!region) return <p className="text-[13px] leading-relaxed text-ink-muted">시군을 선택하면 다른 지역과 나란히 비교할 수 있습니다.</p>;
  return <section aria-label="두 지역 비교" className="space-y-4 rounded-xl border border-line p-4">
    <label className="block text-[13px] font-semibold">비교할 지역
      <select aria-label="비교할 지역" className="mt-2 min-h-11 w-full rounded-md border border-line bg-paper px-3 text-sm" value={compare ?? ""} onChange={e => onCompare((e.target.value || null) as RegionCode | null)}>
        <option value="">비교 지역 선택</option>
        {model.regions.filter(r => r.code !== region).map(r => <option key={r.code} value={r.code}>{regionName(r.code)}</option>)}
      </select>
    </label>
    {compare && <table className="w-full table-fixed text-xs leading-relaxed" aria-label="선택 지역 수치 비교">
      <thead><tr><th className="w-2/5 py-2 text-left">지표</th><th>{regionName(region)}</th><th>{regionName(compare)}</th></tr></thead>
      <tbody>{model.issue.metrics.map(metric => <tr key={metric} className="border-t border-line">
        <th className="py-2 text-left font-normal">{METRIC_LABELS[metric]}</th>
        {[region, compare].map(code => <td key={code} className="text-center tabular-nums">{formatIssueValue(metric, issueValue(bundle, data, metric, code, model.level))}</td>)}
      </tr>)}</tbody>
    </table>}
  </section>;
}

export function IssueDetails({ bundle, data, model, region }: {
  bundle: DataBundle; data: EducationIssuesFile; model: IssueMapModel; region: RegionCode | null;
}) {
  const [allAssets, setAllAssets] = useState(false);
  if (isResourceMetric(model.metric)) {
    const rows = (data.resources ?? []).filter((resource) =>
      resource.issue === model.issue.id &&
      (resource.metric ?? (resource.issue === "care" ? "care-pilots" : model.metric)) === model.metric &&
      (!region || resource.regionCode === region || resource.regionCandidates?.includes(region)));
    return <section aria-label="교육 자원 목록" className="space-y-3 border-t border-line pt-4">
      <h3 className="text-sm font-semibold">공식 명단에서 확인한 자원</h3>
      <p className="text-xs leading-relaxed text-ink-muted">{model.note}</p>
      {!rows.length && <p className="text-sm">수록된 자원이 없습니다. 해당 지역에 자원이 전혀 없다는 뜻은 아닙니다.</p>}
      <ul className="space-y-3">{rows.map((resource, index) => <li key={`${resource.issue}:${resource.metric}:${resource.regionCode}:${resource.name}:${index}`} className="rounded-lg border border-line bg-surface p-3 text-[13px] leading-relaxed">
        <p className="mb-1 text-sm font-semibold">{resource.name}</p>
        <p className="text-ink-muted">{resource.regionCode ? regionName(resource.regionCode) : "지역 미확인"}{resource.detail ? ` · ${resource.detail}` : ""}</p>
        {resource.address && <p>{resource.metric === "career-centers" ? "등록 운영기관 주소: " : ""}{resource.address}</p>}
        {resource.schoolMissingReason && <p className="text-xs text-ink-muted">{resource.schoolMissingReason}</p>}
        {resource.phone && <p>연락처 {resource.phone}</p>}
        {resource.contactSource && <p className="text-xs text-ink-muted">연락처 확인 {resource.contactSource.checkedAt} · <a href={resource.contactSource.url} target="_blank" rel="noreferrer" className="underline">담당 업무·전화 출처</a></p>}
        {resource.informationSource && <p className="text-xs text-ink-muted">안내 확인 {resource.informationSource.checkedAt ?? resource.informationSource.referenceDate} · <a href={resource.informationSource.url} target="_blank" rel="noreferrer" className="underline" aria-label={`${resource.name} 공식 안내`}>공식 안내 보기</a></p>}
        {resource.capacity !== undefined && <p>정원 {resource.capacity ?? "자료 없음"}명 · 현원 {resource.enrolled ?? "자료 없음"}명</p>}
        {resource.referenceDate && <p className="text-ink-muted">기관 자료 기준 {resource.referenceDate}</p>}
        {resource.locationSource && <p className="text-xs text-ink-muted">지도 위치 기준 {resource.locationSource.referenceDate ?? resource.locationSource.checkedAt} · <a href={resource.locationSource.url} target="_blank" rel="noreferrer" className="underline">공식 위치 출처</a></p>}
      </li>)}</ul>
    </section>;
  }
  if (model.issue.id === "school-size") {
    const schools = model.schools.filter(s => !region || s.regionCode === region);
    const groups = [
      ["60명 이하", schools.filter(s => s.students !== null && s.students <= 60).length],
      ["61~999명", schools.filter(s => s.students !== null && s.students > 60 && s.students < 1000).length],
      ["1,000명 이상", schools.filter(s => s.students !== null && s.students >= 1000).length],
      ["자료 없음", schools.filter(s => s.students === null).length],
    ] as const;
    return <section aria-label="학교 규모 구간" className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <h3 className="text-sm font-semibold">학교 규모별 분포 · 본교</h3>
      {groups.map(([label, count]) => <div key={label} className="flex justify-between text-sm"><span className="text-ink-muted">{label}</span><strong className="font-semibold tabular-nums">{count}개교</strong></div>)}
      <p className="border-t border-line pt-3 text-xs leading-relaxed text-ink-muted">학생 {schools.some(s => s.students === null) ? "자료 없음" : number(schools.reduce((n,s) => n + s.students!, 0))}명 · 규모 구간은 과밀·부실 판정이 아닙니다.</p>
    </section>;
  }
  if (model.issue.id === "closed-assets") {
    if (!bundle.closedSchools) return <p className="text-sm">폐교 자료를 제공하지 않습니다.</p>;
    const rows = bundle.closedSchools.rows.filter(r => !region || r.regionCode === region);
    const unused = rows.filter(r => r.usage === "미활용");
    return <section aria-label="폐교재산 목록" className="space-y-3">
      <p className="text-sm font-semibold">{bundle.closedSchools.detailScope === "unused-only" ? `미활용 상세목록 ${unused.length}건 · 보유재산 전체 명단이 아닙니다` : `수록 ${rows.length}건 · 미활용 ${unused.length}건 · ${rows.length ? `${(unused.length / rows.length * 100).toFixed(1)}%` : "비율 해당 없음"}`}</p>
      {bundle.closedSchools.detailScope !== "unused-only" && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={allAssets} onChange={e => setAllAssets(e.target.checked)} />활용 중인 재산도 함께 보기</label>}
      <p className="text-xs text-ink-muted">자료 기준 {bundle.closedSchools.referenceDate} · 게시 {bundle.closedSchools.publishedAt}. 주소만 제공하며 개별 위치는 지도에 표시하지 않습니다.</p>
      {(allAssets ? rows : unused).length === 0 && <p className="text-sm">해당 조건의 폐교재산이 없습니다.</p>}
      <ul className="space-y-2">{(allAssets ? rows : unused).map((row, index) => <li key={`${row.regionCode}-${row.name}-${index}`} className="rounded-lg border border-line p-3 text-xs leading-relaxed">
        <h4 className="text-sm font-semibold">{row.name} · {row.usage}</h4>
        <p>{row.address}</p><p>폐교 {row.year}년 · {regionName(row.regionCode as RegionCode)}</p>
        <p>건물 연면적 {number(row.buildingArea)}㎡ · 대지 {number(row.siteArea)}㎡</p>
      </li>)}</ul>
    </section>;
  }
  if (model.issue.id !== "special-education") return null;
  const trends = data.specialTrends?.filter(r => r.regionCode === (region ?? PROVINCE_CODE)).sort((a,b) => a.year - b.year);
  if (!trends?.length) return <p className="text-xs text-ink-muted">연도별 분리 자료가 없어 최신 현황만 표시합니다.</p>;
  return <section aria-label="특수교육 분리 추이" className="space-y-2">
    <h3 className="text-sm font-semibold">특수교육 학생·학급 수 변화</h3>
    <table className="w-full table-fixed text-xs"><thead><tr><th className="w-12 py-2">연도</th><th>일반학교<br />학생 / 학급</th><th>특수학교<br />학생 / 학급</th></tr></thead>
      <tbody>{trends.map(r => <tr key={r.year} className="border-t border-line text-center"><th className="py-2 font-normal">{r.year}</th><td>{number(r.regularStudents)}명 / {number(r.regularClasses)}</td><td>{number(r.specialStudents)}명 / {number(r.specialClasses)}</td></tr>)}</tbody>
    </table>
    <p className="text-xs text-ink-muted">각 연도 교육통계의 학교 모집단 기준. 학생 증가만으로 지원 부족이나 정책 효과를 판단하지 않습니다.</p>
  </section>;
}
