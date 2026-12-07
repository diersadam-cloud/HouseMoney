"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { requeueJob } from "@/modules/admin/actions";

export function RequeueButton({ id }: { id: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => { const r = await requeueJob(id); if (r.error) alert(r.error); router.refresh(); })}>Retry</Button>;
}
