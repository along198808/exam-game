import { useState, useMemo } from "react";
import type { NewsEvent, NewsScope, AIFaction } from "../data/types";
import {
  getNewsFeed, getEpicNews, saveNewsFeed, generateDailyNews, appendDailyNews, clearTodayNews,
} from "../data/types";

interface Props {
  factions: AIFaction[];
  onClose: () => void;
  gameDay: number;
  playerStats: { totalCorrect: number; sectPower: number; territoryCount: number };
}

type TimeTab = "today" | "yesterday" | "epic";
type ScopeFilter = "all" | "self" | "ai" | "world" | "epic";

const SCOPE_STYLES: Record<NewsScope, { color: string; bg: string; border: string }> = {
  self: { color: "#D4A017", bg: "linear-gradient(90deg, rgba(212,160,23,0.08), transparent)", border: "3px solid rgba(212,160,23,0.3)" },
  ai: { color: "#2D5075", bg: "rgba(45,80,117,0.06)", border: "3px solid transparent" },
  world: { color: "#888780", bg: "transparent", border: "3px solid transparent" },
  epic: { color: "#7F77DD", bg: "linear-gradient(90deg, rgba(127,119,221,0.08), transparent)", border: "3px solid rgba(127,119,221,0.3)" },
};

export default function NewsFeed({ factions, onClose, gameDay, playerStats }: Props) {
  const [allNews, setAllNews] = useState<NewsEvent[]>(() => {
    const existing = getNewsFeed();
    const hasToday = existing.some((n) => n.day === gameDay);
    if (!hasToday && factions.length > 0) {
      const fresh = generateDailyNews(gameDay, factions, playerStats);
      const merged = appendDailyNews(fresh, existing);
      saveNewsFeed(merged);
      return merged;
    }
    return existing;
  });
  const [epicNews] = useState<NewsEvent[]>(() => getEpicNews());

  const [timeTab, setTimeTab] = useState<TimeTab>("today");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("all");
  const [refreshMsg, setRefreshMsg] = useState("");

  const todayNews = useMemo(() => {
    let list = allNews.filter((n) => n.day === gameDay);
    if (scopeFilter !== "all") list = list.filter((n) => n.scope === scopeFilter);
    return list.sort((a, b) => b.day - a.day);
  }, [allNews, gameDay, scopeFilter]);

  const yesterdayNews = useMemo(() => {
    let list = allNews.filter((n) => n.day === gameDay - 1);
    if (scopeFilter !== "all") list = list.filter((n) => n.scope === scopeFilter);
    return list.sort((a, b) => b.day - a.day);
  }, [allNews, gameDay, scopeFilter]);

  const displayNews = timeTab === "today" ? todayNews : timeTab === "yesterday" ? yesterdayNews : epicNews;

  const handleRefresh = () => {
    if (factions.length === 0) return;
    const fresh = generateDailyNews(gameDay, factions, playerStats);
    const merged = appendDailyNews(fresh, allNews);
    setAllNews(merged);
    saveNewsFeed(merged);
    setRefreshMsg(`🔄 获取到 ${fresh.length} 条新消息`);
    setTimeout(() => setRefreshMsg(""), 2000);
  };

  const handleClearToday = () => {
    clearTodayNews(gameDay);
    setAllNews(getNewsFeed());
    setRefreshMsg("已清空今日快讯");
    setTimeout(() => setRefreshMsg(""), 2000);
  };

  const scopeCounts = useMemo(() => {
    const today = allNews.filter((n) => n.day === gameDay);
    return { self: today.filter((n) => n.scope === "self").length, ai: today.filter((n) => n.scope === "ai").length, world: today.filter((n) => n.scope === "world").length, epic: today.filter((n) => n.scope === "epic").length };
  }, [allNews, gameDay]);

  return (
    <div className="breakthrough-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 500, textAlign: "center", padding: "14px 16px", maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 22, marginBottom: 1 }}>📜</div>
        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 2 }}>修仙界传闻</div>
        <div style={{ fontSize: 10, color: "var(--ink-tip-light)", marginBottom: 4 }}>
          第 {gameDay} 天{refreshMsg && ` · ${refreshMsg}`}
        </div>

        {/* 时序分区 tab */}
        <div style={{ display: "flex", gap: 4, justifyContent: "center", marginBottom: 6 }}>
          {(["today", "yesterday", "epic"] as TimeTab[]).map((t) => (
            <button key={t} onClick={() => setTimeTab(t)}
              style={{
                padding: "3px 12px", borderRadius: 4, border: timeTab === t ? "2px solid var(--color-azurite)" : "1px solid var(--ink-border-thin)",
                background: timeTab === t ? "rgba(45,80,117,0.08)" : "var(--paper-base)",
                color: timeTab === t ? "var(--color-azurite)" : "var(--ink-light)",
                fontSize: 11, fontWeight: timeTab === t ? 700 : 400, cursor: "pointer",
              }}>
              {t === "today" ? `今日快讯(${todayNews.length})` : t === "yesterday" ? `昨日旧闻(${yesterdayNews.length})` : `史诗纪事(${epicNews.length})`}
            </button>
          ))}
        </div>

        {/* 阵营筛选 */}
        {timeTab !== "epic" && (
          <div style={{ display: "flex", gap: 3, justifyContent: "center", marginBottom: 6, flexWrap: "wrap" }}>
            <button onClick={() => setScopeFilter("all")}
              style={{ padding: "2px 8px", borderRadius: 3, border: scopeFilter === "all" ? "2px solid var(--color-azurite)" : "1px solid var(--ink-border-thin)", background: scopeFilter === "all" ? "rgba(45,80,117,0.08)" : "transparent", color: scopeFilter === "all" ? "var(--color-azurite)" : "var(--ink-light)", fontSize: 10, fontWeight: scopeFilter === "all" ? 700 : 400, cursor: "pointer" }}>
              全部
            </button>
            <button onClick={() => setScopeFilter("self")}
              style={{ padding: "2px 8px", borderRadius: 3, border: scopeFilter === "self" ? "2px solid #D4A017" : "1px solid var(--ink-border-thin)", background: scopeFilter === "self" ? "rgba(212,160,23,0.08)" : "transparent", color: "#D4A017", fontSize: 10, fontWeight: scopeFilter === "self" ? 700 : 400, cursor: "pointer" }}>
              本宗({scopeCounts.self})
            </button>
            <button onClick={() => setScopeFilter("ai")}
              style={{ padding: "2px 8px", borderRadius: 3, border: scopeFilter === "ai" ? "2px solid #2D5075" : "1px solid var(--ink-border-thin)", background: scopeFilter === "ai" ? "rgba(45,80,117,0.08)" : "transparent", color: "#2D5075", fontSize: 10, fontWeight: scopeFilter === "ai" ? 700 : 400, cursor: "pointer" }}>
              AI宗门({scopeCounts.ai})
            </button>
            <button onClick={() => setScopeFilter("world")}
              style={{ padding: "2px 8px", borderRadius: 3, border: scopeFilter === "world" ? "2px solid #888" : "1px solid var(--ink-border-thin)", background: scopeFilter === "world" ? "rgba(136,135,128,0.08)" : "transparent", color: "#888", fontSize: 10, fontWeight: scopeFilter === "world" ? 700 : 400, cursor: "pointer" }}>
              世间({scopeCounts.world})
            </button>
            {timeTab === "today" && (
              <button onClick={handleRefresh}
                style={{ padding: "2px 8px", borderRadius: 3, border: "1px solid var(--color-bamboo)", background: "rgba(79,112,65,0.08)", color: "var(--color-bamboo)", fontSize: 10, cursor: "pointer" }}>
                🔄 刷新
              </button>
            )}
          </div>
        )}

        {/* 新闻列表 */}
        <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 3, marginBottom: 4, paddingRight: 2 }}>
          {displayNews.map((n) => {
            const s = SCOPE_STYLES[n.scope];
            const catColor = n.scope === "self" ? "#D4A017" : n.scope === "ai" ? "#2D5075" : n.scope === "epic" ? "#7F77DD" : "#888780";
            return (
              <div key={n.id} style={{
                display: "flex", gap: 5, padding: "5px 8px",
                borderRadius: 5,
                background: s.bg,
                borderLeft: s.border,
                fontSize: 11, textAlign: "left",
                opacity: timeTab === "yesterday" ? 0.7 : 1,
              }}>
                <div style={{ fontSize: 13, minWidth: 18, paddingTop: 1 }}>
                  {n.factionIcon || (n.scope === "self" ? "🏛️" : n.scope === "epic" ? "🌟" : n.scope === "world" ? "💬" : "🏔️")}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: s.color, lineHeight: 1.4 }}>
                    <span style={{ fontSize: 9, fontWeight: 700, color: catColor, marginRight: 4 }}>
                      【{n.category}】
                    </span>
                    {n.text}
                  </div>
                  <div style={{ display: "flex", gap: 5, marginTop: 1, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 9, color: catColor, fontWeight: 600 }}>
                      {n.scope === "self" ? "🏛️ 本宗" : n.scope === "ai" ? "🏔️ 宗门" : n.scope === "epic" ? "🌟 史诗" : "💬 世间"}
                    </span>
                    <span style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>
                      第 {n.day} 天
                    </span>
                    {n.factionName && (
                      <span style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>
                        · {n.factionName}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {displayNews.length === 0 && (
            <div style={{ fontSize: 11, color: "var(--ink-tip-light)", padding: 20 }}>
              {timeTab === "epic" ? "暂无史诗纪事" : timeTab === "yesterday" ? "昨日旧闻为空" : "今日暂无传闻"}
            </div>
          )}
        </div>

        {/* 底部操作 */}
        <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
          {timeTab === "today" && (
            <button onClick={handleClearToday}
              style={{ padding: "5px 10px", borderRadius: 5, border: "1px solid var(--color-cinnabar)", background: "rgba(158,43,37,0.06)", color: "var(--color-cinnabar)", fontSize: 10, cursor: "pointer" }}>
              清空今日快讯
            </button>
          )}
          <button onClick={onClose}
            style={{ padding: "5px 14px", borderRadius: 5, border: "1px solid var(--ink-border-thin)", background: "var(--paper-base)", color: "var(--ink-tip-light)", fontSize: 11, cursor: "pointer" }}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
