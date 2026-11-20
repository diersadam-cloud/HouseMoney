import { businessConfig } from "@/config/business";
import { formatDate } from "@/lib/utils";

/** Shown on legal notices until counsel approval is recorded in configuration. */
export function LegalStatus() {
  const { config } = businessConfig();
  if (config.legalNoticesApproved) {
    return config.legalNoticesEffectiveDate ? <p className="text-sm text-muted">Effective {formatDate(config.legalNoticesEffectiveDate)}</p> : null;
  }
  return (
    <div role="note" className="rounded-xl border-2 border-amber bg-amber-100 p-4 text-sm text-ink">
      <p className="font-bold text-navy">Review draft — not yet approved</p>
      <p className="mt-1">
        This notice was prepared to match how the site is built and is awaiting review by the operator and qualified counsel. It is not final and will
        change before public launch.
      </p>
    </div>
  );
}

export function Operator() {
  const { config } = businessConfig();
  return <>{config.legalName ?? "[Operator legal name — to be configured]"}</>;
}

export function ContactLine() {
  const { config } = businessConfig();
  return (
    <>
      {config.contactEmail ? <a href={`mailto:${config.contactEmail}`} className="text-teal-dark underline">{config.contactEmail}</a> : "[contact email — to be configured]"}
      {" · "}
      {config.mailingAddress ?? "[mailing address — to be configured]"}
    </>
  );
}

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-16 pt-10 sm:px-6">
      <h1 className="text-4xl font-semibold sm:text-5xl">{title}</h1>
      <div className="mt-6"><LegalStatus /></div>
      <div className="prose-hm mt-8">{children}</div>
    </div>
  );
}
