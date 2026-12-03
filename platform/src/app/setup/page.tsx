export const metadata = { title: "Setup needed" };
export default function Setup() {
  return (
    <div className="auth">
      <div className="card stack">
        <h1>Almost ready</h1>
        <p className="muted">This site isn’t connected to its database yet. Add these settings to the hosting environment, then reload:</p>
        <pre className="card pad" style={{ fontSize: 13, overflowX: "auto" }}>NEXT_PUBLIC_SUPABASE_URL{"\n"}NEXT_PUBLIC_SUPABASE_ANON_KEY{"\n"}NEXT_PUBLIC_SITE_URL</pre>
        <p className="faint">See platform/README.md for the step-by-step.</p>
      </div>
    </div>
  );
}
