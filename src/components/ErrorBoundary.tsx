import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  errorStack: string;
}

/**
 * 全局错误边界 — 防止子组件崩溃导致整个 React 树被卸载（白屏）。
 * 使用时包裹可能出错的组件即可。
 */
export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: "", errorStack: "" };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message || "未知错误", errorStack: error.stack || "" };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[ErrorBoundary]", error, info.componentStack);
    // 把错误信息写入 localStorage 方便前端读取
    try {
      localStorage.setItem("game_last_error", JSON.stringify({ message: error.message, stack: error.stack?.slice(0, 500) }));
    } catch {}
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div
          style={{
            padding: 24,
            background: "rgba(164,110,59,0.06)",
            border: "1px solid var(--ink-border-thin)",
            borderRadius: 8,
            textAlign: "center",
            color: "var(--color-ochre)",
            fontSize: 13,
          }}>
          <div style={{ fontSize: 28, marginBottom: 8 }}>⚠️</div>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>页面组件出错</div>
          <div style={{ fontSize: 11, color: "#aaa", marginBottom: 8, maxWidth: 400, margin: "0 auto 12px" }}>
            {this.state.errorMessage}
          </div>
          <pre style={{ fontSize: 9, color: "#888", textAlign: "left", maxWidth: 500, margin: "0 auto 12px", maxHeight: 120, overflow: "auto", lineHeight: 1.4 }}>
            {this.state.errorStack.slice(0, 300)}
          </pre>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 8 }}>
            <button
              onClick={() => this.setState({ hasError: false, errorMessage: "" })}
              style={{
                padding: "6px 16px", borderRadius: 6, border: "none",
                background: "var(--color-azurite)", color: "#fff", cursor: "pointer", fontSize: 12,
              }}>
              重试
            </button>
            <button
              onClick={() => {
                // 一键导出所有 localStorage 数据供备份
                const allData: Record<string, string> = {};
                for (let i = 0; i < localStorage.length; i++) {
                  const key = localStorage.key(i);
                  if (key) allData[key] = localStorage.getItem(key) || "";
                }
                navigator.clipboard.writeText(JSON.stringify(allData, null, 2)).catch(() => {
                  // fallback: 用 textarea 复制
                  const ta = document.createElement("textarea");
                  ta.value = JSON.stringify(allData, null, 2);
                  document.body.appendChild(ta);
                  ta.select();
                  document.execCommand("copy");
                  document.body.removeChild(ta);
                });
              }}
              style={{
                padding: "6px 16px", borderRadius: 6, border: "1px solid var(--color-ochre)",
                background: "transparent", color: "var(--color-ochre)", cursor: "pointer", fontSize: 12,
              }}>
              📋 复制存档备份
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
