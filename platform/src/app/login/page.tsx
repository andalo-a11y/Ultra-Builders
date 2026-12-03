import LoginForm from "./LoginForm";
export const metadata = { title: "Sign in" };
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/home";
  return (
    <div className="auth">
      <div className="card stack">
        <div className="brand" style={{ padding: 0 }}><span className="brand-mark">UB</span> Ultra Builders</div>
        <LoginForm next={next} error={sp.error} invited={next.startsWith("/invite/")} />
      </div>
    </div>
  );
}
