import { useCallback, useEffect, useRef, useState } from "react";
import { storage } from "../storage/LocalStorage";
import { ACHIEVEMENTS } from "../data/types";
import type { AchievementCheckState, AchievementEntry } from "../data/types";

interface AchievementToastData {
  entry: AchievementEntry;
  def: typeof ACHIEVEMENTS[number];
}

/**
 * Hook: checks achievements against current state and returns newly unlocked ones.
 * Show the returned toasts in the UI.
 */
export function useAchievementCheck() {
  const [toasts, setToasts] = useState<AchievementToastData[]>([]);
  const checkedRef = useRef(false);

  const check = useCallback((state: AchievementCheckState) => {
    const unlocked = storage.checkAchievements(state);
    if (unlocked.length > 0) {
      const newToasts = unlocked
        .map((entry) => {
          const def = ACHIEVEMENTS.find((a) => a.id === entry.id);
          return def ? { entry, def } : null;
        })
        .filter(Boolean) as AchievementToastData[];
      setToasts((prev) => [...prev, ...newToasts]);
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.entry.id !== id));
  }, []);

  return { toasts, check, dismissToast, checkedRef };
}
