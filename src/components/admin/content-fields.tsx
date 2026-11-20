import { Field, Input, Select, Textarea } from "@/components/ui/field";

export type ContentDefaults = {
  title?: string; summary?: string; body_markdown?: string; topic?: string; author_name?: string; related_tool?: string | null;
  related_slugs?: string[]; youtube_id?: string | null; chapters?: string; transcript?: string | null; sponsorship_disclosure?: string | null;
  sources?: string; review_items?: string | null;
};

/** Shared editorial fields (server component; used inside an ActionForm). */
export function ContentFields({ kind, topics, d = {}, isRevision }: { kind: "article" | "video"; topics: { slug: string; name: string }[]; d?: ContentDefaults; isRevision?: boolean }) {
  return (
    <div className="space-y-5">
      <Field id="title" label="Title">{(a) => <Input {...a} name="title" defaultValue={d.title} maxLength={200} required />}</Field>
      <Field id="summary" label="Summary" hint="One or two sentences. Used in cards, search results, and search-engine descriptions.">{(a) => <Textarea {...a} name="summary" defaultValue={d.summary} rows={2} maxLength={600} required />}</Field>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field id="topic" label="Topic">{(a) => (
          <Select {...a} name="topic" defaultValue={d.topic ?? topics[0]?.slug}>
            {topics.map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}
          </Select>
        )}</Field>
        <Field id="author_name" label="Author (byline)">{(a) => <Input {...a} name="author_name" defaultValue={d.author_name} maxLength={120} required />}</Field>
        <Field id="related_tool" label="Related tool">{(a) => (
          <Select {...a} name="related_tool" defaultValue={d.related_tool ?? ""}>
            <option value="">None</option>
            <option value="mortgage-payment">Mortgage payment</option>
            <option value="affordability">Affordability</option>
            <option value="cash-to-close">Cash to close</option>
          </Select>
        )}</Field>
      </div>
      {kind === "video" && (
        <>
          <Field id="youtube_id" label="YouTube video ID or URL" hint="Validated as an 11-character YouTube ID.">{(a) => <Input {...a} name="youtube_id" defaultValue={d.youtube_id ?? ""} required className="font-mono" />}</Field>
          <Field id="chapters" label="Chapters" hint='One per line, e.g. "0:00 Intro" or "1:02:30 Wrap-up".'>{(a) => <Textarea {...a} name="chapters" defaultValue={d.chapters} rows={5} className="font-mono text-sm" />}</Field>
          <Field id="sponsorship_disclosure" label="Sponsorship disclosure" optional hint="Required wording if the episode includes a paid segment. Shown prominently on the episode page.">{(a) => <Textarea {...a} name="sponsorship_disclosure" defaultValue={d.sponsorship_disclosure ?? ""} rows={2} maxLength={600} />}</Field>
          <Field id="transcript" label="Transcript" hint="Accessible full transcript (plain text).">{(a) => <Textarea {...a} name="transcript" defaultValue={d.transcript ?? ""} rows={10} />}</Field>
        </>
      )}
      <Field id="body_markdown" label={kind === "video" ? "Episode notes (Markdown)" : "Body (Markdown)"} hint="Use ## for section headings. HTML is not allowed; links must be https or site-relative.">{(a) => <Textarea {...a} name="body_markdown" defaultValue={d.body_markdown} rows={kind === "video" ? 8 : 24} className="font-mono text-sm leading-relaxed" />}</Field>
      <Field id="sources" label="Sources" hint="One per line: Title | Publisher | https://link | YYYY-MM-DD (accessed). Primary sources preferred.">{(a) => <Textarea {...a} name="sources" defaultValue={d.sources} rows={5} className="font-mono text-sm" />}</Field>
      <Field id="related_slugs" label="Related guide slugs" optional hint="Comma-separated, e.g. down-payment-vs-closing-costs">{(a) => <Input {...a} name="related_slugs" defaultValue={(d.related_slugs ?? []).join(", ")} />}</Field>
      <Field id="review_items" label="Open review items" optional hint="Claims that still need verification. Visible to staff only.">{(a) => <Textarea {...a} name="review_items" defaultValue={d.review_items ?? ""} rows={3} />}</Field>
      {isRevision && (
        <fieldset className="space-y-3 rounded-xl border border-line p-4">
          <legend className="px-1 text-sm font-semibold text-navy">About this revision</legend>
          <Field id="change_note" label="Change note (internal)" optional>{(a) => <Input {...a} name="change_note" maxLength={500} />}</Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_correction" className="size-4 accent-teal" /> This revision corrects an error in the published version</label>
          <Field id="correction_note" label="Public correction note" optional hint="Shown with the date on the public page when this revision is published.">{(a) => <Input {...a} name="correction_note" maxLength={600} />}</Field>
        </fieldset>
      )}
    </div>
  );
}
