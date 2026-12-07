import { redirect } from "next/navigation";

// The share builder (0018–0022) is replaced by Portals (0024): one portal per client, sub or architect across their
// projects. Old links land on Portals, filtered to this project.
export default async function Share({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/portals?project=${encodeURIComponent(id)}`);
}
