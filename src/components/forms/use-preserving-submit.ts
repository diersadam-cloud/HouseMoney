"use client";
import { startTransition } from "react";

/**
 * React 19 resets uncontrolled form fields after a form `action` completes,
 * which would wipe a visitor's input (or an editor's unsaved draft) whenever
 * the server returns a validation error. With JavaScript, we submit through
 * this handler instead, which dispatches the same action without the reset.
 * Without JavaScript, the form's `action` attribute still works.
 */
export function preservingSubmit(dispatch: (fd: FormData) => void, before?: (e: React.FormEvent<HTMLFormElement>) => boolean | void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (before && before(e) === false) return;
    const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => dispatch(fd));
  };
}
