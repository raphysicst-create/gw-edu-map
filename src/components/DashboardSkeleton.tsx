import { ACTIVE_PROFILE } from "@/lib/profiles";

/** A hook-free fallback keeps URL state inside Dashboard's Suspense boundary. */
export default function DashboardSkeleton() {
  return (
    <div className="cyber-shell bg-paper text-ink" aria-busy="true">
      <header className="cyber-header"><span className="cyber-brand">{ACTIVE_PROFILE.province.name} 교육지도</span><a className="atlas-header-context" href="https://blog.naver.com/raphysicst" target="_blank" rel="noopener noreferrer">https://blog.naver.com/raphysicst</a></header>
      <aside className="atlas-sidebar" aria-hidden="true"><div className="space-y-3">{[0, 1, 2].map(key => <div key={key} className="h-11 rounded-md bg-surface" />)}</div></aside>
      <section className="atlas-overview" aria-hidden="true"><div className="mb-6 h-8 w-52 rounded bg-surface" /><div className="h-24 rounded-xl border border-line bg-surface" /></section>
      <div className="atlas-empty-state flex items-center justify-center text-sm text-ink-muted" role="status">지도 준비 중</div>
    </div>
  );
}
