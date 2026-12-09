"use client";
import { useEffect } from "react";
import { Cake } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MemberAvatar } from "@/components/ui/avatar";
import { Confetti, useOncePerDay } from "./confetti";

export interface BirthdayToday { id: string; name: string; color: string; emoji: string | null; turning: number | null; pet: boolean }

/** Full-screen birthday greeting, shown once per day on this display, then a header banner. */
export function BirthdayTakeover({ people, today }: { people: BirthdayToday[]; today: string }) {
  const [open, close] = useOncePerDay(`birthday:${people.map((p) => p.id).join(",")}`, people.length > 0, today);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(close, 60_000);
    return () => clearTimeout(t);
  }, [open, close]);
  if (!open) return null;
  const names = people.map((p) => p.name);
  const title = `Happy birthday, ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]}!`;
  return (
    <div role="dialog" aria-modal="true" aria-label="Birthday" className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-8 bg-[#1d1a16]/95 p-8 text-center text-[#f6f1e7]">
      <Confetti pieces={140} />
      <div className="flex gap-4">{people.map((p) => <MemberAvatar key={p.id} name={p.name} color={p.color} emoji={p.emoji} size="xl" ring />)}</div>
      <Cake aria-hidden className="h-16 w-16 text-[#f3b562]" />
      <h2 className="font-display text-6xl leading-tight sm:text-7xl">{title}</h2>
      {people.some((p) => p.turning && !p.pet) && (
        <p className="text-3xl">{people.filter((p) => p.turning && !p.pet).map((p) => `${p.name} is ${p.turning} today`).join(" · ")}</p>
      )}
      <Button size="lg" variant="secondary" onClick={close}>Close</Button>
    </div>
  );
}

export function BirthdayBanner({ people }: { people: BirthdayToday[] }) {
  if (!people.length) return null;
  return (
    <span role="status" className="inline-flex items-center gap-2 rounded-full bg-warning-soft px-4 py-1.5 font-semibold">
      <Cake className="h-4 w-4 text-warm" />Happy birthday, {people.map((p) => p.name).join(" & ")}!
    </span>
  );
}
