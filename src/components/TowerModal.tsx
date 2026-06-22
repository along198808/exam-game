import { useState, useEffect, useMemo, useCallback } from "react";
import { storage } from "../storage/LocalStorage";
import type { Disciple } from "../data/types";
import {
  generateTowerFloors, type TowerFloor,
  getTowerProgress, saveTowerProgress,
  getDisciplePower, getDiscipleRealmName,
  calculateSectPower,
} from "../data/types";
import BattleTeamModal from "./BattleTeamModal";

interface Props {
  disciples: Disciple[];
  onClose: () => void;
}




export default function TowerModal({ disciples, onClose }: Props) {
  const floors = generateTowerFloors();
  const currentFloor = getTowerProgress();
  const [battleFloor, setBattleFloor] = useState<TowerFloor | null>(null);
  const [battling, setBattling] = useState(false);
  const [showBattle, setShowBattle] = useState(false); // → BattleTeamModal

  // ── 战斗动画状态 ──
  const [roundsLog, setRoundsLog] = useState<BattleRound[]>([]);
  const [currentRound, setCurrentRound] = useState(0);
  const [battleFinished, setBattleFinished] = useState(false);
  const [battleResult, setBattleResult] = useState<"win" | "lose" | null>(null);
  const [rewardClaimed, setRewardClaimed] = useState(false);
  const [msg, setMsg] = useState("");

  // ── 战力计算（与世界观统一标准） ──
  const idleDisciples = disciples.filter((d) => d.status === "idle");
  const sortedDisciples = useMemo(
    () => [...idleDisciples].sort((a, b) => getDisciplePower(b) - getDisciplePower(a)),
    [idleDisciples],
  );
  const selected = useMemo(() => sortedDisciples.slice(0, 3), [sortedDisciples]);
  const sect = useMemo(() => storage.getSectState(), []);
  const topPower = useMemo(
    () => calculateSectPower(sect.level, disciples),
    [sect.level, disciples],
  );

  // ── 发起挑战（进入战前态势） ──
  const handleBattle = (floor: TowerFloor) => {
    if (topPower < floor.requiredPower) {
      setMsg(`战力不足！需要 ${floor.requiredPower}，当前 ${Math.round(topPower)}`);
      setTimeout(() => setMsg(""), 2000);
      return;
    }
    setBattleFloor(floor);
    setShowBattle(false);
    setBattleResult(null);
    setBattleFinished(false);
    setRewardClaimed(false);
    setMsg("");
  };

  // ── 天妖塔战斗胜利 ──
  const handleTowerVictory = useCallback(() => {
  const handleTowerVictory = useCallback(() => {
    if (!battleFloor) return;
    const sect = storage.getSectState();
    const r = battleFloor.rewards;
    if (r.spiritStones) sect.spiritStones += r.spiritStones;
    if (r.ore) sect.materials.ore += r.ore;
    if (r.herb) sect.materials.herb += r.herb;
    if (r.ancientBooks) sect.ancientBooks += r.ancientBooks;
    storage.saveSectState(sect);
    saveTowerProgress(battleFloor.floor);
    setRewardClaimed(true);
    setBattleResult("win");
    setBattleFinished(true);
    setMsg(`🎉 通关${battleFloor.name}！获得 💎+${r.spiritStones || 0} ⛏+${r.ore || 0} 🌿+${r.herb || 0}${r.ancientBooks ? ` 📚+${r.ancientBooks}` : ""}`);
    setTimeout(() => setMsg(""), 3000);
  }, [battleFloor]);

  const handleTowerDefeat = useCallback(() => {
    setBattleResult("lose");
    setBattleFinished(true);
    setMsg("💔 挑战失败，重整旗鼓再来！");
    setTimeout(() => setMsg(""), 3000);
  }, []);

  // ── 返回塔层列表 ──
  const backToList = () => {
    setBattleFloor(null);
    setBattling(false);
    setRoundsLog([]);
    setCurrentRound(0);
    setBattleFinished(false);
    setBattleResult(null);
    setRewardClaimed(false);
    setMsg("");
  };

  const ratio = battleFloor ? topPower / battleFloor.requiredPower : 0;
  const showSelection = battleFloor && !showBattle && !battleFinished;

  return (
    <div className="breakthrough-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 480, textAlign: "center", padding: "20px", maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 28, marginBottom: 2 }}>🗼</div>
        <div style={{ fontSize: 16, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 2 }}>考功司秘境</div>
        <div style={{ fontSize: 11, color: "var(--ink-tip-light)", marginBottom: 8 }}>
          已通关 {currentFloor}/50 层 · 当前战力 {Math.round(topPower)}
        </div>

        {/* ── 塔层列表（默认状态） ── */}
        {!battleFloor && (
          <div style={{ flex: 1, overflowY: "auto", marginBottom: 8, display: "flex", flexDirection: "column", gap: 4 }}>
            {floors.map((f) => {
              const cleared = f.floor <= currentFloor;
              const locked = f.floor > currentFloor + 1;
              const canTry = !locked;
              const powerOk = topPower >= f.requiredPower;
              return (
                <button key={f.floor} onClick={() => canTry && handleBattle(f)}
                  disabled={locked}
                  style={{
                    display: "flex", alignItems: "center", gap: 6, padding: "8px 10px",
                    borderRadius: 6, cursor: locked ? "not-allowed" : "pointer", textAlign: "left",
                    border: cleared ? "1.5px solid var(--color-bamboo)" : canTry ? (powerOk ? "1.5px solid var(--color-azurite)" : "1.5px solid #d4a050") : "1.5px solid #eee",
                    background: cleared ? "rgba(79,112,65,0.1)" : canTry ? "var(--paper-light)" : "var(--paper-light)",
                    opacity: locked ? 0.4 : 1, fontSize: 12,
                  }}>
                  <span style={{ fontSize: 16, width: 28, textAlign: "center" }}>
                    {cleared ? "✅" : canTry ? (powerOk ? "⚔️" : "⚠️") : "🔒"}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: cleared ? "var(--color-bamboo)" : "#444" }}>
                      第{f.floor}层 · {f.name}
                      <span style={{ fontSize: 10, color: "var(--ink-light)", marginLeft: 4 }}>⚡{f.requiredPower}</span>
                    </div>
                    <div style={{ fontSize: 10, color: "var(--ink-light)" }}>守关: {f.boss}</div>
                  </div>
                  <div style={{ fontSize: 9, color: "var(--color-bamboo)", textAlign: "right" }}>
                    💎{f.rewards.spiritStones}
                    {f.rewards.ore ? ` ⛏${f.rewards.ore}` : ""}
                    {f.rewards.ancientBooks ? ` 📚${f.rewards.ancientBooks}` : ""}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* ── 战斗（通过 BattleTeamModal） ── */}
        {showBattle && battleFloor && (
          <BattleTeamModal
            disciples={disciples}
            enemyPower={battleFloor.requiredPower}
            enemyName={`${battleFloor.boss}·第${battleFloor.floor}层`}
            enemyCount={battleFloor.floor >= 40 ? 5 : battleFloor.floor >= 20 ? 4 : 3}
            onVictory={() => { setShowBattle(false); handleTowerVictory(); }}
            onDefeat={() => { setShowBattle(false); handleTowerDefeat(); }}
            onClose={() => setShowBattle(false)}
          />
        )}

        {/* ── 战前态势（点击楼层后、战斗前显示） ── */}
        {showSelection && (
          <div style={{ padding: "8px 0", textAlign: "left" }}>
            <div style={{
              background: "var(--paper-light)", borderRadius: 8, padding: "10px 12px", marginBottom: 10,
              fontSize: 12, display: "flex", justifyContent: "space-between", alignItems: "center",
            }}>
              <span>⚔️ 我方 {Math.round(topPower)}</span>
              <span>👹 {battleFloor.boss} ⚡{Math.round(battleFloor.requiredPower)}</span>
              <span style={{
                fontWeight: 600,
                color: ratio > 1.3 ? "var(--color-bamboo)" : ratio > 0.8 ? "#d4a050" : "var(--color-cinnabar)",
              }}>
                {ratio > 1.3 ? "✅ 优势" : ratio > 0.8 ? "⚖️ 均势" : "❌ 劣势"}
              </span>
            </div>
            {selected.length > 0 && (
              <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
                {selected.map((d) => (
                  <div key={d.id} style={{
                    flex: 1, padding: "6px 8px", background: "var(--paper-light)",
                    borderRadius: 6, textAlign: "center", fontSize: 11,
                    border: d.trait ? "1px solid var(--color-ochre)" : "none",
                  }}>
                    <div>
                      {d.avatar && d.avatar.startsWith("/")
                        ? <img src={d.avatar} alt={d.name} style={{ width: 16, height: 16, borderRadius: "50%", objectFit: "cover", verticalAlign: "middle" }} />
                        : <span style={{ fontSize: 16 }}>{d.avatar}</span>}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 12 }}>
                      {d.name}
                      {d.trait && <span style={{ color: "var(--color-cinnabar)", marginLeft: 2 }}>✦</span>}
                    </div>
                    <div style={{ color: "var(--ink-tip-light)" }}>{getDiscipleRealmName(d.level)}</div>
                    <div style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>⚔{getDisciplePower(d)}</div>
                  </div>
                ))}
              </div>
            )}
            <button onClick={() => setShowBattle(true)}
              style={{
                display: "block", width: "100%", padding: "10px", borderRadius: 8, border: "none",
                background: "linear-gradient(135deg, var(--color-azurite), #5B8DB8)", color: "#fff",
                fontSize: 14, fontWeight: 600, cursor: "pointer",
              }}>
              发起挑战
            </button>
            <button onClick={backToList}
              style={{
                marginTop: 6, display: "block", width: "100%", padding: "8px", borderRadius: 6,
                border: "1px solid #ddd", background: "var(--paper-base)", color: "var(--ink-tip-light)",
                fontSize: 12, cursor: "pointer",
              }}>
              取消
            </button>
          </div>
        )}

        {/* ── 战斗结果 ── */}
        {battleFloor && battleFinished && (
          <div style={{ padding: "8px 0" }}>
            <div style={{
              textAlign: "center", padding: "12px", borderRadius: 8,
              background: battleResult === "win" ? "rgba(79,112,65,0.1)" : "rgba(158,43,37,0.08)",
              color: battleResult === "win" ? "var(--color-bamboo)" : "var(--color-cinnabar)",
              fontSize: 16, fontWeight: 700, marginBottom: 10,
            }}>
              {battleResult === "win" ? "🏆 挑战成功！" : "💔 挑战失败"}
            </div>

            {battleResult === "win" && (
              <>
                <div style={{ fontSize: 12, color: "var(--ink-tip-light)", textAlign: "center", marginBottom: 8 }}>
                  💎 +{battleFloor.rewards.spiritStones || 0}
                  {battleFloor.rewards.ore ? `  ⛏ +${battleFloor.rewards.ore}` : ""}
                  {battleFloor.rewards.herb ? `  🌿 +${battleFloor.rewards.herb}` : ""}
                  {battleFloor.rewards.ancientBooks ? `  📚 +${battleFloor.rewards.ancientBooks}` : ""}
                </div>
                <button onClick={claimReward} disabled={rewardClaimed}
                  style={{
                    display: "block", width: "100%", padding: "12px", borderRadius: 8, border: "none",
                    background: rewardClaimed ? "#ccc" : "var(--color-azurite) linear-gradient(135deg, var(--color-bamboo), #5DCAA5)",
                    color: "#fff", fontSize: 14, fontWeight: 600, cursor: rewardClaimed ? "not-allowed" : "pointer",
                  }}>
                  {rewardClaimed ? "✅ 已领取" : "领取奖励"}
                </button>
              </>
            )}

            {battleResult === "lose" && (
              <button onClick={backToList}
                style={{
                  display: "block", width: "100%", padding: "12px", borderRadius: 8,
                  border: "1px solid #ddd", background: "var(--paper-base)",
                  color: "var(--ink-tip-light)", fontSize: 14, cursor: "pointer",
                }}>
                返回塔层
              </button>
            )}

            {/* 胜利后已领取 → 返回塔层按钮 */}
            {battleResult === "win" && rewardClaimed && (
              <button onClick={backToList}
                style={{
                  marginTop: 6, display: "block", width: "100%", padding: "8px", borderRadius: 6,
                  border: "1px solid #ddd", background: "var(--paper-base)",
                  color: "var(--ink-tip-light)", fontSize: 12, cursor: "pointer",
                }}>
                继续攀登
              </button>
            )}
          </div>
        )}

        {msg && <div style={{ fontSize: 12, color: "var(--color-bamboo)", marginTop: 4 }}>{msg}</div>}

        {/* 仅在塔层列表和初始状态显示关闭按钮 */}
        {!battleFloor && (
          <button onClick={onClose}
            style={{
              marginTop: 8, padding: "8px", borderRadius: 6, border: "1px solid #ddd",
              background: "var(--paper-base)", color: "var(--ink-tip-light)", fontSize: 12, cursor: "pointer",
            }}>
            关闭
          </button>
        )}
      </div>
    </div>
  );
}
