import { requireContext } from "@/lib/session";
import { allowedNav } from "@/lib/nav";
import { PageHeader } from "@/components/shell/page-header";
import { NavTiles } from "@/components/shell/nav";

export const metadata = { title: "More" };

export default async function MorePage() {
  const ctx = await requireContext();
  return (
    <>
      <PageHeader title="Menu" />
      <NavTiles allowed={allowedNav(ctx)} />
      {!ctx.isDevice && (
        <form action="/auth/signout" method="post" className="mt-8">
          <button className="h-12 rounded-full border border-line px-6 font-semibold hover:bg-ink/5">Sign out</button>
        </form>
      )}
    </>
  );
}
