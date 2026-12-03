export const metadata = { title: "Not found" };
// Shown for a link that doesn't exist (or a project you don't have access to).
export default function NotFound() {
  return (
    <div className="auth">
      <div className="h-panel" style={{ textAlign: "center", padding: "40px 24px", maxWidth: 460 }}>
        <h2 style={{ marginBottom: 6 }}>Page not found</h2>
        <p className="muted">This link doesn’t exist, or it’s for something you don’t have access to.</p>
        <p style={{ marginTop: 18 }}><a className="btn primary" href="/home">Go Home</a></p>
      </div>
    </div>
  );
}
