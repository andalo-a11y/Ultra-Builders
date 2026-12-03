"use client";
// A friendly screen if a page fails to load, with a way to retry.
export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="h-panel" style={{ textAlign: "center", padding: "44px 20px" }}>
      <h2 style={{ marginBottom: 6 }}>That page didn’t load</h2>
      <p className="muted">Usually a weak connection. Try again; if it keeps happening, let the office know.</p>
      <p style={{ marginTop: 18, display: "flex", gap: 10, justifyContent: "center" }}>
        <button type="button" className="btn primary" onClick={reset}>Try again</button>
        <a className="btn" href="/home">Go Home</a>
      </p>
    </div>
  );
}
