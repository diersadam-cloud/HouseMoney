export const SITE = {
  name: "House Money",
  tagline: "Clear answers, useful calculators, and a little less mortgage nonsense.",
  description:
    "Independent, plain-English mortgage education for first-time homebuyers: guides, videos, and free calculators that run in your browser.",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, ""),
  appEnv: (process.env.APP_ENV ?? "local") as "local" | "staging" | "production",
};

export const isIndexable = () => SITE.appEnv === "production";
