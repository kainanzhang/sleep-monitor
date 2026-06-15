import { useRef } from "react";
import { C } from "../constants";
import { sColor, ahiSev } from "../utils";
import AIText from "../components/AIText";

// ─────────────────────────────────────────────────────────────────────────────
// AITab — streaming AI analysis panel
//
// BUG FIX: The original stats chips array had a stray `{` after the 呼吸 entry:
//   {l:"呼吸",...,c:C.teal},{     ← stray open-brace caused a parse error
//   {l:"14日均",...},
// Fixed by removing the extra `{`.
// ─────────────────────────────────────────────────────────────────────────────
export default function AITab({ today, version, a30s, aiText, aiLoad, aiDone, runAI }) {
  const aiRef = useRef(null);

  const statChips = [
    { l: "评分",   v: `${today.score}/100`,                                                c: sColor(today.score)                                           },
    { l: "AHI",    v: `${today.ahi}（${ahiSev(parseFloat(today.ahi || "0")).label}）`,     c: ahiSev(parseFloat(today.ahi || "0")).color                    },
    { l: "效率",   v: `${today.sleepEfficiency}%`,                                         c: today.sleepEfficiency >= 85 ? C.green : C.amber               },
    { l: "跌倒",   v: `${today.fallScore}/35`,                                             c: today.fallScore > 28 ? C.red : today.fallScore > 20 ? C.amber : C.green },
    { l: "呼吸",   v: `${today.breathRateVo?.avg || "--"}次/分`,                           c: C.teal                                                        },
    // ↑ BUG FIX: stray `{` removed between this entry and the next
    { l: "14日均", v: `${a30s}分`,                                                         c: C.muted                                                       },
    ...(version === "2.1" && today.eyeMovementVo
      ? [{ l: "眼动周期", v: `${today.eyeMovementVo.cycleCount}次`, c: C.blue }]
      : []),
  ];

  return (
    <div style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 14, padding: "20px 22px" }}>
      {/* Header row */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>AI 深度睡眠分析</div>
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 10 }}>
            融合全部 getSleepReport v{version} 字段 + 14天历史，安诊儿医疗大模型 实时流式生成
            {version === "2.1" && <span style={{ marginLeft: 6, color: C.blue }}>+ 眼动周期详情</span>}
          </div>
          {/* Stat chips */}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {statChips.map(({ l, v, c }) => (
              <div key={l} style={{ background: C.surface, border: `0.5px solid ${C.border}`, borderRadius: 7, padding: "4px 11px", fontSize: 11 }}>
                <span style={{ color: C.muted }}>{l} </span>
                <strong style={{ color: c }}>{v}</strong>
              </div>
            ))}
          </div>
        </div>

        {/* Trigger button */}
        <button onClick={runAI} disabled={aiLoad} style={{
          background: aiLoad ? C.hint : C.teal,
          color: aiLoad ? C.muted : C.bg,
          border: "none", borderRadius: 9, padding: "10px 20px",
          fontSize: 13, fontWeight: 700, cursor: aiLoad ? "not-allowed" : "pointer",
          flexShrink: 0, transition: "all .15s",
          boxShadow: aiLoad ? "none" : `0 0 16px ${C.tealG}`,
        }}>
          {aiLoad ? "分析中…" : aiDone ? "重新分析" : "AI 深度分析 →"}
        </button>
      </div>

      {/* Empty state */}
      {!aiText && !aiLoad && (
        <div style={{ border: `1px dashed ${C.border}`, borderRadius: 12, padding: "50px 20px", textAlign: "center", color: C.muted }}>
          <div style={{ fontSize: 30, marginBottom: 14, opacity: .4 }}>◎</div>
          <div style={{ fontSize: 14, marginBottom: 6, color: C.text }}>点击"AI 深度分析"</div>
          <div style={{ fontSize: 12 }}>
            安诊儿分析：睡眠结构 · AHI · 整晚呼吸心率 · 系统评估 · 日间活动 · 14天历史{version === "2.1" ? " · 眼动周期" : ""}
          </div>
        </div>
      )}

      {/* Streaming output */}
      {(aiText || aiLoad) && (
        <div ref={aiRef} style={{ maxHeight: 560, overflowY: "auto", paddingRight: 6 }}>
          <AIText text={aiText} />
          {aiLoad && (
            <span style={{ display: "inline-block", width: 8, height: 16, background: C.teal, borderRadius: 2, marginLeft: 2, animation: "blink .9s infinite" }} />
          )}
        </div>
      )}
    </div>
  );
}
