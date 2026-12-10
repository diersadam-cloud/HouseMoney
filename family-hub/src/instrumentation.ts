/** Next.js hook: unhandled server errors (pages, route handlers, server actions) go to the admin dashboard's error log. */
export async function onRequestError(err: unknown, request: { path: string; method: string }, context: { routerKind: string; routeType: string; routePath?: string }) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { recordError } = await import("@/lib/system/errors");
  const e = err as { message?: string; stack?: string; digest?: string };
  await recordError("server", { message: e?.message ?? String(err), stack: e?.stack, digest: e?.digest }, { path: request.path.split("?")[0], detail: { method: request.method, route: context.routePath ?? null, routeType: context.routeType } });
}
