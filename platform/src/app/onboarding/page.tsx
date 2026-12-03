import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import CreateCompanyForm from "./CreateCompanyForm";
export const metadata = { title: "Set up your company" };

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const ctx = await getCtx();
  const sp = await searchParams;
  if (ctx.companies.length && !sp.new) redirect("/home");
  return (
    <div className="auth">
      <div className="card stack">
        <div className="brand" style={{ padding: 0 }}><span className="brand-mark">UB</span> Welcome</div>
        <h2>Set up your company</h2>
        <p className="muted">Your company is a private space. Only people you invite can see it — nobody from another company can.</p>
        <CreateCompanyForm />
        {ctx.guestOf.length > 0 && !ctx.companies.length && (
          <p className="faint">Just here to follow a project you were invited to? <a href="/home" style={{ color: "var(--accent)" }}>Go to your projects</a>. You don’t need a company.</p>
        )}
      </div>
    </div>
  );
}
