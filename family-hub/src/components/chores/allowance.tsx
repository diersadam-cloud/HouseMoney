"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/badge";
import { MemberAvatar } from "@/components/ui/avatar";
import { Input, Select } from "@/components/ui/field";
import { adjustPoints, convertPoints, recordAllowance, saveAllowanceRates } from "@/modules/chores/actions";
import type { ChoreBoard } from "@/lib/chores/data";
import { formatMoney } from "@/lib/format";


/** Points, money and screen-time balances per person; managers also get bonus/penalty, conversion, payouts and rates. */
export function AllowancePanel({ board, canManage }: { board: ChoreBoard; canManage: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState<string>();
  const [msg, setMsg] = useState<string>();
  const [pending, start] = useTransition();
  const people = board.people;
  const a = board.allowance;
  const [who, setWho] = useState(people[0]?.id ?? "");
  const [action, setAction] = useState<"bonus" | "penalty" | "money" | "screen_time" | "pay" | "use">("bonus");
  const [num, setNum] = useState("");
  const [note, setNote] = useState("");
  const [money, setMoney] = useState(a.moneyPerPoint?.toString() ?? "");
  const [minutes, setMinutes] = useState(a.minutesPerPoint?.toString() ?? "");
  const run = (fn: () => Promise<{ error?: string; amount?: number }>, done: string | ((r: { amount?: number }) => string)) => start(async () => {
    const r = await fn();
    if (r.error) { setErr(r.error); setMsg(undefined); return; }
    setErr(undefined); setMsg(typeof done === "string" ? done : done(r)); setNum(""); setNote(""); router.refresh();
  });
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? "Someone";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(num);
    if (!who || !num || !Number.isFinite(n) || n <= 0) { setErr("Enter a positive number."); return; }
    if (action === "bonus" || action === "penalty") {
      if (!Number.isInteger(n)) { setErr("Points must be whole numbers."); return; }
      run(() => adjustPoints(who, action === "bonus" ? n : -n, note), `${action === "bonus" ? "Added" : "Took away"} ${n} points for ${name(who)}.`);
    } else if (action === "money" || action === "screen_time") {
      if (!Number.isInteger(n)) { setErr("Points must be whole numbers."); return; }
      run(() => convertPoints(who, n, action), (r) => `${name(who)} turned ${n} points into ${action === "money" ? formatMoney(r.amount ?? 0, a.currency) : `${r.amount} minutes of screen time`}.`);
    } else {
      run(() => recordAllowance(who, action === "pay" ? "money" : "screen_time", -n, note), action === "pay" ? `Recorded ${formatMoney(n, a.currency)} paid to ${name(who)}.` : `Recorded ${n} minutes used by ${name(who)}.`);
    }
  };
  const unit = action === "pay" ? a.currency : action === "use" ? "minutes" : "points";

  return (
    <div className="space-y-4" data-testid="allowance">
      {err && <Alert tone="danger">{err}</Alert>}
      {msg && <Alert tone="ok">{msg}</Alert>}
      <ul className="space-y-2">
        {people.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3" data-testid={`allowance-${p.name}`}>
            <MemberAvatar name={p.name} color={p.color} emoji={p.emoji} size="sm" />
            <span className="flex-1 font-semibold">{p.name}</span>
            <span className="text-sm">⭐ {p.balance}</span>
            <span className="text-sm">💰 {formatMoney(p.money, a.currency)}</span>
            <span className="text-sm">📺 {p.minutes} min</span>
          </li>
        ))}
      </ul>
      {canManage && people.length > 0 && (
        <form onSubmit={submit} className="space-y-2 rounded-2xl border border-line p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm font-semibold">Person
              <Select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Person">{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
            </label>
            <label className="text-sm font-semibold">What
              <Select value={action} onChange={(e) => setAction(e.target.value as typeof action)} aria-label="What">
                <option value="bonus">Bonus points</option>
                <option value="penalty">Take away points</option>
                <option value="money" disabled={a.moneyPerPoint == null}>Turn points into money</option>
                <option value="screen_time" disabled={a.minutesPerPoint == null}>Turn points into screen time</option>
                <option value="pay">Record money paid out</option>
                <option value="use">Record screen time used</option>
              </Select>
            </label>
            <label className="text-sm font-semibold">Amount ({unit})
              <Input type="number" inputMode="decimal" min="0" step={action === "pay" ? "0.01" : "1"} value={num} onChange={(e) => setNum(e.target.value)} aria-label="Amount" required />
            </label>
            {action !== "money" && action !== "screen_time" && (
              <label className="text-sm font-semibold">{action === "bonus" || action === "penalty" ? "Reason" : "Note (optional)"}
                <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} aria-label="Reason" required={action === "bonus" || action === "penalty"} />
              </label>
            )}
          </div>
          <Button type="submit" size="sm" disabled={pending}>Save</Button>
        </form>
      )}
      {canManage && (
        <form className="flex flex-wrap items-end gap-2 text-sm" onSubmit={(e) => { e.preventDefault(); run(() => saveAllowanceRates({ moneyPerPoint: money, minutesPerPoint: minutes }), "Rates saved."); }}>
          <label className="font-semibold">{a.currency} per point<Input className="w-28" type="number" min="0" step="0.01" value={money} onChange={(e) => setMoney(e.target.value)} aria-label="Money per point" placeholder="off" /></label>
          <label className="font-semibold">Minutes per point<Input className="w-28" type="number" min="0" step="1" value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-label="Minutes per point" placeholder="off" /></label>
          <Button type="submit" size="sm" variant="secondary" disabled={pending}>Save rates</Button>
        </form>
      )}
      {board.history.length > 0 && (
        <details className="text-sm"><summary className="cursor-pointer font-semibold">History</summary>
          <ul className="mt-2 space-y-1">{board.history.map((h) => (
            <li key={h.id}><span className="font-semibold">{name(h.memberId)}</span>: {h.text} <span className="text-muted">· {new Date(h.at).toLocaleDateString()}</span></li>
          ))}</ul>
        </details>
      )}
    </div>
  );
}
