import { useState, useEffect } from "react";

const STEPS = [
  { icon: "📖", title: "第一步：刷题修行", desc: "从首页选择科目开始答题，答对获得修为和灵石。连击越高奖励越多！" },
  { icon: "🏛️", title: "第二步：经营宗门", desc: "在宗门页面升级建筑、加工资源、驻守弟子，宗门越强收益越高。" },
  { icon: "🧑‍🎓", title: "第三步：招募弟子", desc: "在弟子页面招募门下，派遣修炼、寻访、驻守。奇才弟子战力远超常人。" },
  { icon: "🌍", title: "第四步：征战世界", desc: "在世界地图占领据点、挑战AI宗门、参与世界事件。抢占三榜榜首！" },
];

export default function OnboardingGuide() {
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState(0);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    const done = localStorage.getItem("game_onboarding_done");
    if (!done) {
      setVisible(true);
      setDismissed(false);
    }
  }, []);

  if (dismissed) return null;

  const handleFinish = () => {
    localStorage.setItem("game_onboarding_done", "true");
    setDismissed(true);
  };

  const s = STEPS[step];

  return (
    <div className="breakthrough-overlay" onClick={handleFinish} style={{ zIndex: 99999 }}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 360, textAlign: "center", padding: "24px" }}>
        <div style={{ fontSize: 40, marginBottom: 8 }}>{s.icon}</div>
        <div style={{ fontSize: 16, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 6 }}>{s.title}</div>
        <div style={{ fontSize: 12, color: "var(--ink-text-normal)", lineHeight: 1.6, marginBottom: 16 }}>{s.desc}</div>
        <div style={{ display: "flex", gap: 6, justifyContent: "center", marginBottom: 12 }}>
          {STEPS.map((_, i) => (
            <div key={i} style={{
              width: 8, height: 8, borderRadius: "50%",
              background: i === step ? "var(--color-azurite)" : "#ddd",
              transition: "all 0.2s",
            }} />
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
          {step < STEPS.length - 1 ? (
            <>
              <button onClick={() => setStep((s) => Math.min(s + 1, STEPS.length - 1))}
                style={{ padding: "6px 16px", borderRadius: 5, border: "none", background: "var(--color-azurite)", color: "#fff", fontSize: 12, cursor: "pointer" }}>
                下一步 →
              </button>
              <button onClick={handleFinish}
                style={{ padding: "6px 12px", borderRadius: 5, border: "1px solid var(--ink-border-thin)", background: "transparent", color: "var(--ink-tip-light)", fontSize: 11, cursor: "pointer" }}>
                跳过
              </button>
            </>
          ) : (
            <button onClick={handleFinish}
              style={{ padding: "6px 20px", borderRadius: 5, border: "none", background: "var(--color-bamboo)", color: "#fff", fontSize: 12, cursor: "pointer" }}>
              🎉 开始修仙！
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
