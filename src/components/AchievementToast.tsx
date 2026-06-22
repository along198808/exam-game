import { useState, useCallback } from "react";
import type { AchievementEntry } from "../data/types";

/**
 * Global achievement unlock toasts.
 * Usage: call showAchievementToast(entry) after checkAchievements returns entries.
 */
export function AchievementToast({ entry, onDone }: { entry: AchievementEntry | null; onDone: () => void }) {
  if (!entry) return null;

  const def = null as any; // We'll get the def from the achievement list
  // Actually, let's import the defs here
  return null;
}
