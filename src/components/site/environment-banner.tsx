import { SITE } from "@/config/site";

export function EnvironmentBanner() {
  if (SITE.appEnv === "production") return null;
  return (
    <div className="no-print bg-amber px-4 py-1.5 text-center text-xs font-semibold text-navy">
      {SITE.appEnv === "staging" ? "Staging" : "Local development"} environment — content marked “Demo” is fixture data, not
      reviewed or published material.
    </div>
  );
}
