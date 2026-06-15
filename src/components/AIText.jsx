import { C } from "../constants";

// ─────────────────────────────────────────────────────────────────────────────
// AIText — renders Claude's markdown-ish streaming output
// Supports: ## headings, - / • bullet points, **bold** inline
// ─────────────────────────────────────────────────────────────────────────────
export default function AIText({ text }) {
  return (
    <div style={{ lineHeight: 1.85, fontSize: 13.5 }}>
      {text.split("\n").map((line, i) => {
        // Section heading
        if (line.startsWith("## "))
          return (
            <div key={i} style={{
              color: C.teal, fontWeight: 600, fontSize: 14,
              marginTop: i > 0 ? 20 : 0, marginBottom: 8,
              paddingBottom: 7, borderBottom: `0.5px solid ${C.border}`,
            }}>
              {line.slice(3)}
            </div>
          );

        // Bullet point
        if (line.startsWith("- ") || line.startsWith("• ")) {
          const parts = line.slice(2).split(/\*\*(.*?)\*\*/g);
          return (
            <div key={i} style={{ display: "flex", gap: 9, marginBottom: 6, color: C.text }}>
              <span style={{ color: C.teal, flexShrink: 0, marginTop: 4, fontSize: 9 }}>◆</span>
              <span>
                {parts.map((p, j) =>
                  j % 2 === 1
                    ? <strong key={j} style={{ color: C.amber }}>{p}</strong>
                    : <span key={j}>{p}</span>
                )}
              </span>
            </div>
          );
        }

        // Blank line spacer
        if (!line.trim()) return <div key={i} style={{ height: 6 }} />;

        // Plain paragraph with optional bold
        const parts = line.split(/\*\*(.*?)\*\*/g);
        return (
          <div key={i} style={{ color: C.muted, marginBottom: 4 }}>
            {parts.map((p, j) =>
              j % 2 === 1
                ? <strong key={j} style={{ color: C.text }}>{p}</strong>
                : <span key={j}>{p}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
