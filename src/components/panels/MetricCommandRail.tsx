"use client";

import { useMapQuery } from "@/lib/state/urlState";

const TOPICS = [
  { label: "학생 분포", indicator: "students_total", ids: ["students_total", "schools_total", "classes_total"] },
  { label: "교육여건", indicator: "students_per_class", ids: ["students_per_class", "teachers_total", "students_per_teacher", "site_area_per_student", "classrooms_per_school"] },
  { label: "작은학교", indicator: "small_schools", ids: ["small_schools", "small_school_share", "zero_entrant_schools", "rural_school_share"] },
  { label: "특수교육", indicator: "special_students", ids: ["special_students", "special_classes"] },
  { label: "지역 변화", indicator: "students_change_5y", ids: ["students_change_5y", "closed_schools", "closed_schools_unused", "closed_schools_recent"] },
];

/** Every indicator stays available, organized by the registry's groups. */
export default function MetricCommandRail() {
  const query = useMapQuery();

  return (
    <nav aria-label="전체 지도 지표" className="cyber-metric-rail atlas-metric-groups">
      <h2>교육 지표</h2>
      {TOPICS.map((topic) => (
        <button key={topic.label} type="button" className="atlas-metric-button"
          aria-pressed={!query.issueId && topic.ids.includes(query.indicatorId)}
          onClick={() => query.setIndicator(topic.indicator)}>
          {topic.label}
        </button>
      ))}
    </nav>
  );
}
