import { redirect } from "next/navigation";

// Clients, subs and architects now open the Project Hub itself (Portals, 0024): only the screens, items and details
// their portal allows. The old separate list pages (0018–0022) send them there.
export default async function Shared() {
  redirect("/hub");
}
