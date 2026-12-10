"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { createUserClient } from "@/lib/supabase/server";

export type FormState = { error?: string; fieldErrors?: Record<string, string>; message?: string; ok?: boolean } | null;

const creds = z.object({
  email: z.email("Enter a valid email address").max(254),
  password: z.string().min(10, "Use at least 10 characters").max(200),
});

function safeNext(next: unknown) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const parsed = creds.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Enter your email and password." };
  const supabase = await createUserClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "That email and password don't match an account." };
  redirect(safeNext(form.get("next")));
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const parsed = creds.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) {
    return { fieldErrors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
  }
  const supabase = await createUserClient();
  const next = safeNext(form.get("next"));
  // No mail server on the home network: accounts are confirmed when created (GOTRUE_MAILER_AUTOCONFIRM).
  const { data, error } = await supabase.auth.signUp(parsed.data);
  if (error) return { error: error.message.includes("registered") ? "An account with this email already exists. Sign in instead." : "We couldn't create the account. Try again." };
  if (!data.session) return { error: "The account was created but couldn't be signed in. Ask the household admin to check the server's sign-up settings." };
  redirect(next === "/" ? "/onboarding" : next);
}
