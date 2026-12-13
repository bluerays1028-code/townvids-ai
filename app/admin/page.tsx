import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AdminClient } from "@/components/AdminClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/admin");
  if (user.role !== "OWNER") {
    return (
      <div className="mx-auto max-w-md px-5 py-24 text-center">
        <h1 className="text-2xl font-black">Owner access only</h1>
        <p className="mt-2 text-sm text-white/50">This dashboard belongs to the site owner.</p>
      </div>
    );
  }
  return <AdminClient email={user.email} />;
}
