import LoginForm from "./LoginForm";
import SocialButtons from "./SocialButtons";
import { LangSwitch } from "@/components/I18n";
import { getT } from "@/lib/i18n/server";
import { safeNextPath } from "@/lib/safe-next.mjs";
export async function generateMetadata() { return { title: (await getT())("login.title") }; }
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = safeNextPath(sp.next);   // only a path on this site (src/lib/safe-next.mjs)
  return (
    <div className="auth">
      <div className="card stack">
        <div className="brand" style={{ padding: 0 }}><span className="brand-mark">UB</span> Ultra Builders<span style={{ flex: 1 }} /><span className="auth-lang"><LangSwitch /></span></div>
        <SocialButtons next={next} />
        <LoginForm next={next} error={sp.error} invited={next.startsWith("/invite/")} />
      </div>
    </div>
  );
}
