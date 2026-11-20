"use client";

export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en-US">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "4rem 1rem", textAlign: "center", background: "#F8F5EF", color: "#1B2430" }}>
        <h1>House Money is having trouble</h1>
        <p>Please try again in a moment.</p>
        <button type="button" onClick={reset} style={{ padding: "0.75rem 1.25rem", background: "#087F8C", color: "#fff", border: 0, borderRadius: 8 }}>Try again</button>
      </body>
    </html>
  );
}
