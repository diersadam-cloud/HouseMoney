import { vi } from "vitest";
// `server-only` throws outside the Next.js server runtime; it's a no-op in unit tests.
vi.mock("server-only", () => ({}));
