"use client";
import { useId } from "react";

/** Money text for initial input state, e.g. 350000 -> "350,000". */
export const money = (n: number) => formatInput(n, "money");
import { Slider } from "radix-ui";
import { Field, inputClass } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { FieldError } from "@/modules/calculators/engine";

/** Parse user text into a number. Empty/garbage => NaN (the engine reports it). */
export function parseNumber(text: string): number {
  const cleaned = text.replace(/[$,%\s]/g, "");
  if (cleaned === "" || cleaned === "-" || cleaned === ".") return Number.NaN;
  if (!/^-?\d*\.?\d*$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}

export function formatInput(n: number, kind: "money" | "percent" | "plain") {
  if (!Number.isFinite(n)) return "";
  if (kind === "money") return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return String(n);
}

export function errorFor(errors: Pick<FieldError, "field" | "message">[] | undefined, field: string) {
  return errors?.find((e) => e.field === field)?.message;
}

type NumberInputProps = {
  label: React.ReactNode;
  value: string;
  onChange: (text: string) => void;
  kind?: "money" | "percent" | "plain";
  suffix?: string;
  hint?: React.ReactNode;
  error?: string;
  slider?: { min: number; max: number; step: number };
  optional?: boolean;
  className?: string;
  name?: string;
};

export function NumberInput({ label, value, onChange, kind = "money", suffix, hint, error, slider, optional, className, name }: NumberInputProps) {
  const id = useId();
  const numeric = parseNumber(value);
  const sliderValue = Number.isFinite(numeric) && slider ? Math.min(Math.max(numeric, slider.min), slider.max) : slider?.min ?? 0;
  return (
    <Field id={id} label={label} hint={hint} error={error} optional={optional} className={className}>
      {(a) => (
        <div className="space-y-2">
          <div className="relative">
            {kind === "money" && (
              <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
                $
              </span>
            )}
            <input
              {...a}
              name={name}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              data-calc-input
              value={value}
              onBlur={() => {
                // Normalize money formatting after editing (e.g. "300000" -> "300,000").
                if (kind === "money" && Number.isFinite(numeric)) {
                  const f = formatInput(numeric, "money");
                  if (f !== value) onChange(f);
                }
              }}
              onChange={(e) => onChange(e.target.value)}
              className={cn(inputClass, "num", kind === "money" && "pl-7", (kind === "percent" || suffix) && "pr-14")}
            />
            {(kind === "percent" || suffix) && (
              <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">
                {suffix ?? "%"}
              </span>
            )}
          </div>
          {slider && (
            <Slider.Root
              className="relative flex h-6 w-full touch-none select-none items-center"
              min={slider.min}
              max={slider.max}
              step={slider.step}
              value={[sliderValue]}
              onValueChange={([v]) => onChange(String(v))}
            >
              <Slider.Track className="relative h-1.5 grow rounded-full bg-paper-200">
                <Slider.Range className="absolute h-full rounded-full bg-teal" />
              </Slider.Track>
              <Slider.Thumb aria-label={typeof label === "string" ? `${label} slider` : "Adjust value"} className="block size-5 rounded-full border-2 border-teal bg-white shadow focus-visible:outline-3 focus-visible:outline-teal" />
            </Slider.Root>
          )}
        </div>
      )}
    </Field>
  );
}

export function SegmentedChoice<T extends string>({
  legend,
  value,
  options,
  onChange,
  hint,
}: {
  legend: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  hint?: string;
}) {
  const name = useId();
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-semibold text-navy">{legend}</legend>
      <div className="inline-flex flex-wrap rounded-lg border border-line bg-white p-1">
        {options.map((o) => (
          <label
            key={o.value}
            className={cn(
              "cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-teal",
              value === o.value ? "bg-navy text-paper" : "text-navy hover:bg-paper",
            )}
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
      {hint && <p className="text-[0.82rem] text-muted">{hint}</p>}
    </fieldset>
  );
}

export function TermSelect({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const id = useId();
  return (
    <Field id={id} label="Loan term" error={error} hint="Fixed-rate, fully amortizing.">
      {(a) => (
        <select {...a} value={value} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, "num")} data-calc-input>
          {[10, 15, 20, 25, 30, 40].map((y) => (
            <option key={y} value={String(y * 12)}>
              {y} years ({y * 12} payments)
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
