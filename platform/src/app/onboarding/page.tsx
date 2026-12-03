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
        {!ctx.companies.length && !sp.new && !ctx.guestOf.length ? (
          <>
            <h2>You’re signed in, but not on a team yet</h2>
            <p className="muted">Signed in as <b>{ctx.email}</b>. To see your company’s Project Hub, the owner has to add you first.</p>
            <ol className="muted" style={{ margin: "0 0 0 18px", lineHeight: 1.6 }}>
              <li>Ask the owner to open <b>Company → Team</b> and invite <b>{ctx.email}</b>.</li>
              <li>They’ll send you a personal invite link. Open it and sign in with this same email.</li>
              <li>You’ll land in your company. Any Hub link works from then on.</li>
            </ol>
            {process.env.NEXT_PUBLIC_GOOGLE_WORKSPACE_DOMAIN && (
              <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <span className="muted">Have a company Google account (<b>name@{process.env.NEXT_PUBLIC_GOOGLE_WORKSPACE_DOMAIN}</b>)? Sign out and choose <b>Continue with Google</b>. You’ll go straight in.</span>
                <form action="/auth/signout" method="post"><button className="btn sm">Sign out</button></form>
              </div>
            )}
            <p className="faint">Starting a brand-new company of your own instead? <a href="/onboarding?new=1" style={{ color: "var(--accent)" }}>Set one up</a>.</p>
          </>
        ) : (
          <>
            <h2>Set up your company</h2>
            <p className="muted">Your company is a private space. Only people you invite can see it — nobody from another company can.</p>
            <CreateCompanyForm />
          </>
        )}
        {ctx.guestOf.length > 0 && !ctx.companies.length && (
          <p className="faint">Just here to follow a project you were invited to? <a href="/home" style={{ color: "var(--accent)" }}>Go to your projects</a>. You don’t need a company.</p>
        )}
      </div>
    </div>
  );
}
