import "server-only";
import { Marked } from "marked";
import sanitizeHtml from "sanitize-html";

/**
 * Markdown -> sanitized HTML for editorial content.
 * - Raw HTML in Markdown is escaped by the renderer, then the output is passed
 *   through an allowlist sanitizer (defense in depth).
 * - Links: https, http, mailto, or site-relative only. External links get
 *   rel="noopener noreferrer". javascript:, data:, and other schemes are removed.
 * - Images are not allowed in body Markdown in V1 (no remote image loading).
 */
const marked = new Marked({ gfm: true, breaks: false });
marked.use({
  renderer: {
    html({ text }) {
      return escapeHtml(text);
    },
  },
});

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function slugifyHeading(text: string) {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z]+;/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
}

export type Heading = { id: string; text: string };

export function renderMarkdown(md: string): { html: string; headings: Heading[] } {
  const raw = marked.parse(md ?? "", { async: false }) as string;
  const headings: Heading[] = [];
  const used = new Set<string>();
  const clean = sanitizeHtml(raw, {
    allowedTags: ["h2", "h3", "h4", "p", "ul", "ol", "li", "strong", "em", "a", "blockquote", "table", "thead", "tbody", "tr", "th", "td", "code", "pre", "hr", "br", "div"],
    allowedAttributes: { a: ["href", "rel"], th: ["scope", "align"], td: ["align"], h2: ["id"], h3: ["id"], div: ["class"] },
    allowedSchemes: ["https", "http", "mailto"],
    allowedSchemesAppliedToAttributes: ["href"],
    allowProtocolRelative: false,
    allowedClasses: { div: ["table-wrap"] },
    transformTags: {
      h1: "h2",
      a: (tagName, attribs) => {
        const href = attribs.href ?? "";
        const external = /^https?:\/\//i.test(href);
        const ok = external || href.startsWith("/") || href.startsWith("#") || href.startsWith("mailto:");
        return { tagName, attribs: ok ? { href, ...(external ? { rel: "noopener noreferrer" } : {}) } : {} };
      },
      h2: (tagName, attribs) => ({ tagName, attribs }),
    },
    exclusiveFilter: () => false,
  });
  // Add stable ids to h2/h3 for the table of contents, and wrap tables for horizontal scroll.
  const withIds = clean.replace(/<(h2|h3)>([\s\S]*?)<\/\1>/g, (_m, tag: string, inner: string) => {
    let id = slugifyHeading(inner) || "section";
    let n = 2;
    while (used.has(id)) id = `${slugifyHeading(inner)}-${n++}`;
    used.add(id);
    if (tag === "h2") headings.push({ id, text: inner.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"') });
    return `<${tag} id="${id}">${inner}</${tag}>`;
  });
  const html = withIds.replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, "</table></div>");
  return { html, headings };
}

/** Plain-text excerpt for metadata. */
export function plainText(md: string, max = 300) {
  return (md ?? "").replace(/[#>*_`|[\]()-]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
