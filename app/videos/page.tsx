import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { Library } from "@/components/Library";

export const dynamic = "force-dynamic";

export default async function VideosPage() {
  const user = await getSessionUser();
  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <h1 className="text-3xl font-black">Your video library</h1>
        <p className="mt-3 text-white/60">Log in to see your generated videos.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/login" className="btn btn-primary">Log in</Link>
          <Link href="/signup" className="btn btn-ghost">Sign up free</Link>
        </div>
      </div>
    );
  }
  return <Library />;
}
