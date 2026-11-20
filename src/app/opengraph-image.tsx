import { ImageResponse } from "next/og";

export const alt = "House Money — Buying a home is complicated. Understanding it shouldn't be.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#142638", padding: 72, color: "#F8F5EF" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg width="72" height="72" viewBox="0 0 40 40">
            <path d="M20 4 4 17.2V36h32V17.2L20 4Z" fill="#F8F5EF" />
            <path d="M20 9.3 8.5 18.9V32h23V18.9L20 9.3Z" fill="#087F8C" />
            <rect x="13.5" y="22" width="4.5" height="10" rx="1" fill="#F8F5EF" />
            <rect x="22" y="17.5" width="4.5" height="14.5" rx="1" fill="#F3B54A" />
          </svg>
          <div style={{ fontSize: 44, fontWeight: 700 }}>House Money</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.05 }}>Buying a home is complicated.</div>
          <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.05, color: "#F3B54A" }}>Understanding it shouldn&apos;t be.</div>
        </div>
        <div style={{ fontSize: 28, color: "#d9d3c7" }}>Clear answers, useful calculators, and a little less mortgage nonsense.</div>
      </div>
    ),
    size,
  );
}
