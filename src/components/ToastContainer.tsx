import { useAchievementCheck } from "../hooks/useAchievements";
import type { AchievementDef } from "../data/types";

export function ToastContainer({ 
  toasts, 
  dismiss 
}: { 
  toasts: { entry: { id: string; unlockedAt: string }; def: AchievementDef }[];
  dismiss: (id: string) => void 
}) {
  if (toasts.length === 0) return null;
  
  return (
    <>
      {toasts.map((t) => (
        <div key={t.entry.id} className="achieve-toast" onClick={() => dismiss(t.entry.id)}>
          <span className="achieve-toast-icon">{t.def.icon}</span>
          <div className="achieve-toast-title">🏆 成就解锁</div>
          <div className="achieve-toast-name">{t.def.name}</div>
        </div>
      ))}
    </>
  );
}
