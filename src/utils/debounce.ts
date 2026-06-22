/** 
 * 按钮防抖 hook —— 防止连续点击重复扣资源
 * 用法: const safeClick = useDebounceClick(handler, 300);
 */
import { useRef, useCallback } from "react";

export function useDebounceClick(fn: (...args: any[]) => void, delay = 300) {
  const timer = useRef<ReturnType<typeof setTimeout>>();
  return useCallback((...args: any[]) => {
    if (timer.current) return;
    timer.current = setTimeout(() => {
      fn(...args);
      timer.current = undefined;
    }, delay);
  }, [fn, delay]);
}
