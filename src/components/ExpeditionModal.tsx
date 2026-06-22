import { useState } from "react";
import type { Disciple, DiscipleRank, ExpeditionTaskType } from "../data/types";
import {
  EXPEDITION_DURATIONS, type ExpeditionDuration,
  calcExpeditionReward, getActualDuration, hasSkillAmongDisciples,
  LONG_MISSION_MIN_RANK, calcTaskBonus, TASK_SPECIALTY_BONUS,
  recordDaoXinAction, getTrait,
} from "../data/types";
import { storage } from "../storage/LocalStorage";

interface Props {
  disciple: Disciple;
  allDisciples: Disciple[];
  onClose: () => void;
  onDispatch: (updated: Disciple, duration: number) => void;
}

const TASK_ICONS: Record<ExpeditionTaskType, string> = {
  "典籍寻访": "📜",
  "矿脉探索": "⛏",
  "灵草采集": "🌿",
  "秘境剿匪": "⚔",
};

const TASK_LABELS: Record<ExpeditionTaskType, string> = {
  "典籍寻访": "典籍寻访",
  "矿脉探索": "矿脉探索",
  "灵草采集": "灵草采集",
  "秘境剿匪": "秘境剿匪",
};

const TASK_DESCS: Record<ExpeditionTaskType, string> = {
  "典籍寻访": "搜寻失传古籍，适合悟道型弟子",
  "矿脉探索": "深入矿洞开采，适合炼器型弟子",
  "灵草采集": "采撷天材地宝，适合丹道型弟子",
  "秘境剿匪": "讨伐秘境妖兽，需战力≥200",
};

const TASK_TYPES: ExpeditionTaskType[] = ["典籍寻访", "矿脉探索", "灵草采集", "秘境剿匪"];

export default function ExpeditionModal({ disciple, allDisciples, onClose, onDispatch }: Props) {
  const [taskType, setTaskType] = useState<ExpeditionTaskType>("典籍寻访");
  const [duration, setDuration] = useState<ExpeditionDuration>(60);
  const hasFld_b1 = hasSkillAmongDisciples(allDisciples, "fld_b1");
  const hasFld_b2 = hasSkillAmongDisciples(allDisciples, "fld_b2");
  const hasFld_b3 = hasSkillAmongDisciples(allDisciples, "fld_b3");
  const hasFld_u1 = hasSkillAmongDisciples(allDisciples, "fld_u1");

  const actualDuration = getActualDuration(duration, hasFld_b3, hasFld_u1);
  const reward = calcExpeditionReward(duration, disciple.luck, hasFld_b1, hasFld_b2, hasFld_u1, taskType, disciple.specialties);
  const taskBonus = calcTaskBonus(taskType, disciple.specialties);

  // 秘境剿匪战力门槛
  const disciplePower = disciple.level * (disciple.talent || 1) * (disciple.rank === "elder" ? 3 : disciple.rank === "core" ? 2 : disciple.rank === "inner" ? 1.5 : 1) + (disciple.permanentPower || 0);
  const powerGate = taskType === "秘境剿匪" && disciplePower < 200;

  // 外门弟子不可选长线
  const rankOrder: Record<DiscipleRank, number> = { outer: 0, inner: 1, core: 2, elder: 3 };

  return (
    <div className="breakthrough-overlay" onClick={onClose}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 460, textAlign: "center", padding: "24px" }}>
        
        <div style={{ fontSize: 32, marginBottom: 4 }}>🌍</div>
        <div style={{ fontSize: 18, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 4 }}>
          {disciple.name} · 外出寻访
        </div>
        <div style={{ fontSize: 12, color: "var(--ink-tip-light)", marginBottom: 12 }}>
          选择任务类型和时长，派遣弟子外出历练
        </div>

        {/* Disciple info */}
        <div style={{
          background: "var(--paper-light)", borderRadius: 8, padding: "10px 14px",
          fontSize: 12, color: "var(--ink-tip-light)", textAlign: "left", marginBottom: 12,
          display: "flex", alignItems: "center", gap: 8,
        }}>
          <span style={{ fontSize: 20 }}>
            {disciple.avatar && disciple.avatar.startsWith("/")
              ? <img src={disciple.avatar} alt={disciple.name} style={{ width: 20, height: 20, borderRadius: "50%", objectFit: "cover", verticalAlign: "middle" }} />
              : disciple.avatar}
          </span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600, color: "var(--color-azurite)" }}>{disciple.name} · {disciple.rank === "outer" ? "外门" : disciple.rank === "inner" ? "内门" : disciple.rank === "core" ? "核心" : "长老"}</div>
            <div>机缘 {disciple.luck}/100 · 战力 ≈{disciplePower}</div>
            <div style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>特长: {disciple.specialties?.join("、") || "无"}{disciple.trait ? ` ✨${getTrait(disciple.trait)?.name ?? disciple.trait}` : ""}</div>
          </div>
        </div>

        {/* Task type selector */}
        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink-tip-light)", marginBottom: 6, textAlign: "left" }}>
          选择任务类型
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 10 }}>
          {TASK_TYPES.map((t) => {
            const isActive = taskType === t;
            const gated = t === "秘境剿匪" && powerGate;
            return (
              <button key={t} onClick={() => !gated && setTaskType(t)}
                disabled={gated}
                title={gated ? "战力不足200，无法接取剿匪任务" : TASK_DESCS[t]}
                style={{
                  flex: "1 0 calc(50% - 3px)", padding: "8px 6px", borderRadius: 8,
                  border: isActive ? "2px solid var(--color-azurite)" : gated ? "1.5px solid #eee" : "1.5px solid #ddd",
                  background: isActive ? "var(--paper-light)" : gated ? "var(--paper-light)" : "#fff",
                  cursor: gated ? "not-allowed" : "pointer", textAlign: "left", fontSize: 11,
                  opacity: gated ? 0.5 : 1,
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <span>{TASK_ICONS[t]}</span>
                    <span style={{ fontWeight: 600 }}>{TASK_LABELS[t]}</span>
                  </div>
                  <div style={{ fontSize: 9, color: "var(--ink-light)", marginTop: 2 }}>{TASK_DESCS[t]}</div>
                  {gated && <div style={{ fontSize: 9, color: "var(--color-cinnabar)" }}>❌ 战力不足200</div>}
                </button>
              );
            })}
        </div>

        {/* Duration selector */}
        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink-tip-light)", marginBottom: 6, textAlign: "left" }}>
          选择时长
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
          {EXPEDITION_DURATIONS.map((d) => {
            const actual = getActualDuration(d, hasFld_b3, hasFld_u1);
            const isActive = duration === d;
            const minRank: DiscipleRank | undefined = LONG_MISSION_MIN_RANK[d];
            const rankLocked = minRank ? (rankOrder[disciple.rank] ?? 0) < rankOrder[minRank] : false;
            return (
              <button key={d} onClick={() => !rankLocked && setDuration(d)}
                disabled={rankLocked}
                style={{
                  flex: d >= 600 ? "1 0 calc(50% - 4px)" : "1 0 auto", padding: "8px 4px", borderRadius: 8,
                  border: isActive ? "2px solid var(--color-azurite)" : rankLocked ? "1.5px solid #eee" : "1.5px solid #ddd",
                  background: isActive ? "var(--paper-light)" : rankLocked ? "var(--paper-light)" : "#fff",
                  cursor: rankLocked ? "not-allowed" : "pointer", textAlign: "center", fontSize: 11,
                  opacity: rankLocked ? 0.5 : 1,
                }}>
                <div>{d === 30 ? "🚶" : d === 60 ? "🏃" : d === 120 ? "🏔️" : d === 600 ? "🌙" : "🌟"}</div>
                <div style={{ fontWeight: 600 }}>
                  {d === 30 ? "短途" : d === 60 ? "中程" : d === 120 ? "深度" : d === 600 ? "长途" : "远征"}
                </div>
                <div style={{ color: "var(--ink-tip-light)", fontSize: 10 }}>
                  {actual >= 600 ? `${Math.round(actual / 60)}h` : `${actual} 分钟`}
                  {actual < d && <span style={{ color: "var(--color-cinnabar)" }}> (缩减)</span>}
                </div>
                {rankLocked && <div style={{ fontSize: 9, color: "var(--color-cinnabar)", marginTop: 2 }}>需{minRank}以上</div>}
              </button>
            );
          })}
        </div>

        {/* Expected rewards */}
        <div style={{
          background: "rgba(79,112,65,0.03)", borderRadius: 8, padding: "10px 14px",
          border: "1px solid rgba(79,112,65,0.1)", fontSize: 12, color: "var(--ink-tip-light)",
          textAlign: "left", marginBottom: 16,
        }}>
          <div style={{ fontWeight: 600, color: "var(--color-bamboo)", marginBottom: 4 }}>预计收益</div>
          <div>💎 +{reward.spiritStones} · ⛏️ +{reward.ore} · 🌿 +{reward.herb} · 📚 +{reward.ancientBooks}</div>
          {taskBonus.reason && <div style={{ color: "var(--color-azurite)", marginTop: 2 }}>{taskBonus.reason}</div>}
          {disciple.luck > 70 && <div style={{ color: "var(--cinnabar)" }}>✨ 高机缘，可能有意外收获</div>}
          {hasFld_b1 && <div style={{ color: "var(--color-azurite)" }}>📦 寻幽: 材料+20%</div>}
          {hasFld_u1 && <div style={{ color: "var(--color-cinnabar)" }}>🌟 云游天下: 时长减半</div>}
        </div>

        {/* Buttons */}
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => {
            // 据点警告：如弟子已派驻据点，弹出确认
            if (disciple.garrisonBuilding?.startsWith("territory_")) {
              if (!confirm(`派遣寻访将撤出当前据点派驻，确认后弟子外出，据点派驻状态中断，是否继续？`)) return;
            }
            const updated: Disciple = {
              ...disciple,
              status: "mission",
              missionEndTime: Date.now() + actualDuration * 60 * 1000,
              missionDuration: duration,
              missionType: taskType,
              // 清除驻守状态
              garrisonBuilding: undefined,
            };
            // 如有据点驻守，同步清除
            if (disciple.garrisonBuilding?.startsWith("territory_")) {
              const tid = disciple.garrisonBuilding.replace("territory_", "");
              const ts = storage.getTerritories();
              storage.saveTerritories(ts.map((t: any) =>
                t.id === tid ? { ...t, garrisonDiscipleId: undefined } : t
              ));
            }
            // 如有建筑驻守，同步清除
            if (disciple.garrisonBuilding && !disciple.garrisonBuilding.startsWith("territory_")) {
              const s = storage.getSectState();
              s.placedBuildings = (s.placedBuildings || []).map((b: any) =>
                b.garrisonDiscipleId === disciple.id ? { ...b, garrisonDiscipleId: undefined } : b
              );
              storage.saveSectState(s);
            }
            recordDaoXinAction();
            onDispatch(updated, actualDuration);
          }}
            style={{
              flex: 1, padding: "10px", borderRadius: 8, border: "none",
              background: "linear-gradient(135deg, var(--color-azurite), var(--color-azurite))", color: "#fff",
              fontSize: 14, cursor: "pointer", minHeight: 44,
            }}>
            🚀 出发寻访
          </button>
          <button onClick={onClose}
            style={{
              padding: "10px 16px", borderRadius: 8, border: "1px solid #ddd",
              background: "var(--paper-base)", color: "var(--ink-tip-light)", fontSize: 14, cursor: "pointer",
            }}>
            取消
          </button>
        </div>
      </div>
    </div>
  );
}
