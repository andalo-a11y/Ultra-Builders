// Shown instantly while a page loads, in the same shape as the dashboard.
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="sk" style={{ height: 84, marginBottom: 16 }} />
      <div className="h-kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="sk" style={{ height: 92, borderRadius: 22 }} />)}</div>
      <div className="h-grid2"><div className="sk" style={{ height: 320 }} /><div className="sk" style={{ height: 320 }} /></div>
    </div>
  );
}
