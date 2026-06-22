import { useState } from "react";
import { storage } from "../storage/LocalStorage";
import type { Disciple, Territory } from "../data/types";

interface Props {
  disciple: Disciple;
  onClose: () => void;
  onAssigned: (msg: string) => void;
}

interface BuildingOption {
  id: string;
  name: string;
  icon: string;
  desc: string;
}

const BUILDING_TYPES: BuildingOption[] = [
  { id: "library", name: "藏经阁", icon: "📖", desc: "古籍产出 · 推演功法" },
  { id: "alchemyRoom", name: "炼丹房", icon: "🧪", desc: "丹药产出" },
  { id: "trainingGround", name: "演武场", icon: "🗡️", desc: "修炼效率+5%" },
  { id: "questHall", name: "题库楼", icon: "📚", desc: "古籍产出" },
  { id: "vault", name: "宗门宝库", icon: "🏦", desc: "灵石产出" },
  { id: "sectHall", name: "议事厅", icon: "🏛️", desc: "灵石产出 · 管理加成" },
  { id: "spiritField", name: "灵田", icon: "🌾", desc: "灵草产出" },
  { id: "forge", name: "炼器阁", icon: "🔨", desc: "精铁产出" },
];

export default function GarrisonModal({ disciple, onClose, onAssigned }: Props) {
  const [refresh, setRefresh] = useState(0);
  const [tab, setTab] = useState<"building" | "territory">("building");
  const sect = storage.getSectState();
  const allDisciples = storage.getDisciples();
  const placed = sect.placedBuildings || [];

  // 找出此弟子当前驻守的具体建筑
  const myBuilding = placed.find((b) => b.garrisonDiscipleId === disciple.id);
  const myType = myBuilding ? BUILDING_TYPES.find((t) => t.id === myBuilding.buildingType) : null;
  // 建筑编号（同一类型的第几个）
  const myIndex = myBuilding
    ? placed.filter((b) => b.buildingType === myBuilding.buildingType).indexOf(myBuilding) + 1
    : 0;

  const rerender = () => { setRefresh((n) => n + 1); };

  // 找某建筑驻守的弟子名
  const getGarrisonName = (bId: string): string => {
    const b = placed.find((p) => p.id === bId);
    if (!b?.garrisonDiscipleId) return "";
    const d = allDisciples.find((x: Disciple) => x.id === b.garrisonDiscipleId);
    return d ? d.name : "";
  };

  // 每种建筑类型，展示具体实例
  const renderedTypes = new Set<string>();
  const buildingRows: { type: BuildingOption; instances: typeof placed }[] = [];

  for (const bType of BUILDING_TYPES) {
    const instances = placed.filter((p) => p.buildingType === bType.id);
    if (instances.length === 0) continue;
    renderedTypes.add(bType.id);
    buildingRows.push({ type: bType, instances });
  }
  // 没有建筑的
  for (const bType of BUILDING_TYPES) {
    if (!renderedTypes.has(bType.id)) {
      buildingRows.push({ type: bType, instances: [] });
    }
  }

  return (
    <div className="breakthrough-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 460, textAlign: "center", padding: "24px" }}>
        <div style={{ fontSize: 28, marginBottom: 4 }}>🏛️</div>
        <div style={{ fontSize: 18, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 4 }}>
          {disciple.name} · 驻守岗位
        </div>
        {myBuilding && myType && (
          <div style={{ fontSize: 12, color: "var(--cinnabar)", marginBottom: 12, fontWeight: 600 }}>
            当前驻守：{myType.icon} {myType.name} #{myIndex}
            <span style={{ color: "var(--ink-light)", fontWeight: 400, marginLeft: 4 }}>（{getGarrisonName(myBuilding.id)}）</span>
          </div>
        )}
        {!myBuilding && !myTerritory && (
          <div style={{ fontSize: 12, color: "var(--ink-light)", marginBottom: 12 }}>
            当前未派驻 · 选择一个建筑或据点驻守
          </div>
        )}

        {/* 页签切换 */}
        <div style={{ display: "flex", gap: 0, marginBottom: 10, borderBottom: "2px solid #eee" }}>
          <button onClick={() => setTab("building")}
            style={{
              flex: 1, padding: "8px", border: "none", cursor: "pointer", fontSize: 12, fontWeight: 600,
              background: tab === "building" ? "var(--paper-light)" : "transparent",
              color: tab === "building" ? "var(--color-azurite)" : "var(--ink-tip-light)",
              borderBottom: tab === "building" ? "2px solid var(--color-azurite)" : "2px solid transparent",
              marginBottom: -2,
            }}>
            🏛️ 宗门建筑
          </button>
          <button onClick={() => setTab("territory")}
            style={{
              flex: 1, padding: "8px", border: "none", cursor: "pointer", fontSize: 12, fontWeight: 600,
              background: tab === "territory" ? "var(--paper-light)" : "transparent",
              color: tab === "territory" ? "var(--color-azurite)" : "var(--ink-tip-light)",
              borderBottom: tab === "territory" ? "2px solid var(--color-azurite)" : "2px solid transparent",
              marginBottom: -2,
            }}>
            🏕️ 野外据点
          </button>
        </div>

        {tab === "building" && (<>
        <div style={{ maxHeight: 380, overflowY: "auto", marginBottom: 12 }}>
          {buildingRows.map(({ type, instances }) => {
            // 该建筑类型总实例数（有驻守+无驻守）
            const allInstanceIds = placed.filter((p) => p.buildingType === type.id);
            const totalInstances = Math.max(1, allInstanceIds.length);
            const isMyType = myBuilding?.buildingType === type.id;

            return (
              <div key={type.id} style={{ marginBottom: 6 }}>
                {/* 建筑类型头 */}
                <div style={{
                  display: "flex", alignItems: "center", gap: 4, padding: "4px 0",
                  fontSize: 12, fontWeight: 600, color: "var(--ink-tip-light)", borderBottom: "1px solid #eee",
                  marginBottom: 4,
                }}>
                  <span>{type.icon}</span> {type.name}
                  <span style={{ fontSize: 10, color: "var(--ink-light)", fontWeight: 400, marginLeft: "auto" }}>
                    {type.desc}
                  </span>
                </div>

                {/* 具体建筑实例 */}
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  {Array.from({ length: totalInstances }).map((_, idx) => {
                    const building = allInstanceIds[idx];
                    const isFull = building && !!building.garrisonDiscipleId;
                    const gName = building ? getGarrisonName(building.id) : "";
                    const isMine = building?.garrisonDiscipleId === disciple.id;
                    const emptySlots = 4 - allInstanceIds.filter((b) => b.garrisonDiscipleId).length;
                    // 没有具体建筑实例时（理论上不会发生，因为至少有一个）
                    if (!building) {
                      return (
                        <div key={idx} style={{
                          fontSize: 11, color: "#ccc", padding: "4px 8px",
                          textAlign: "left", fontStyle: "italic",
                        }}>
                          ⚠️ 未建造，请先在宗门地图建造{type.name}
                        </div>
                      );
                    }

                    return (
                      <button key={building.id}
                        onClick={() => {
                          if (isMine) {
                            // 点击自己的建筑 → 解除
                            const s = storage.getSectState();
                            s.placedBuildings = (s.placedBuildings || []).map((b) =>
                              b.id === building.id ? { ...b, garrisonDiscipleId: undefined } : b
                            );
                            const ds = storage.getDisciples().map((d: Disciple) =>
                              d.id === disciple.id ? { ...d, garrisonBuilding: undefined } : d
                            );
                            storage.saveSectState(s);
                            storage.saveDisciples(ds);
                            rerender();
                            onAssigned(`🚪 ${disciple.name} 已解除${type.name}驻守`);
                            return;
                          }
                          if (isFull) return; // 有人驻守，不可点击
                          // 空建筑 → 派驻
                          const s = storage.getSectState();
                          // 如果弟子之前在其他建筑，先解除
                          s.placedBuildings = (s.placedBuildings || []).map((b) =>
                            b.garrisonDiscipleId === disciple.id
                              ? { ...b, garrisonDiscipleId: undefined } : b
                          );
                          // 派驻到新建筑
                          s.placedBuildings = (s.placedBuildings || []).map((b) =>
                            b.id === building.id ? { ...b, garrisonDiscipleId: disciple.id } : b
                          );
                          const ds = storage.getDisciples().map((d: Disciple) =>
                            d.id === disciple.id ? { ...d, garrisonBuilding: type.id } : d
                          );
                          storage.saveSectState(s);
                          storage.saveDisciples(ds);
                          rerender();
                          onAssigned(`🏛️ ${disciple.name} 已派驻至 ${type.icon} ${type.name} #${idx + 1}`);
                        }}
                        title={
                          isMine ? "点击解除驻守" :
                          isFull ? `已有 ${gName} 驻守` :
                          `派驻到${type.name} #${idx + 1}`
                        }
                        style={{
                          display: "flex", alignItems: "center", gap: 6, padding: "6px 8px",
                          borderRadius: 6, textAlign: "left", cursor: isFull && !isMine ? "not-allowed" : "pointer",
                          border: isMine ? "2px solid var(--color-azurite)" : "1.5px solid #eee",
                          background: isMine ? "var(--paper-light)" : isFull ? "var(--paper-light)" : "#fff",
                          opacity: isFull && !isMine ? 0.5 : 1,
                          fontSize: 12, width: "100%",
                        }}>
                        <span style={{ fontSize: 14, width: 20, textAlign: "center" }}>
                          {isMine ? "📍" : isFull ? "👤" : "▢"}
                        </span>
                        <span style={{ flex: 1, fontSize: 11, color: "#555" }}>
                          {type.name} #{idx + 1}
                          {isFull && <span style={{ color: "var(--ink-light)", marginLeft: 4 }}>— {gName}</span>}
                        </span>
                        {isMine && <span style={{ fontSize: 10, color: "var(--color-azurite)" }}>驻守中 ✔</span>}
                        {!isFull && !isMine && <span style={{ fontSize: 10, color: "var(--color-bamboo)" }}>空位</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {!myBuilding && (
          <div style={{ fontSize: 10, color: "#aaa", marginBottom: 8 }}>
            每座建筑最多驻守 4 人 · 点击空位派驻
          </div>
        )}
        </>)} {/* end building tab */}

        {tab === "territory" && (<>
          <div style={{ maxHeight: 380, overflowY: "auto", marginBottom: 12 }}>
            {(() => {
              const territories = storage.getTerritories();
              const conquered = territories.filter((t: any) => t.conquered);
              if (conquered.length === 0) {
                return <div style={{ fontSize: 12, color: "var(--ink-light)", padding: 12, textAlign: "center" }}>暂无已占领据点</div>;
              }
              return conquered.map((t: any) => {
                const isMine = t.garrisonDiscipleId === disciple.id;
                const isFull = !isMine && !!t.garrisonDiscipleId;
                const gName = t.garrisonDiscipleId
                  ? allDisciples.find((d: Disciple) => d.id === t.garrisonDiscipleId)?.name || ""
                  : "";
                const yieldStr = [
                  t.hourlyYield.spiritStones ? `💎${t.hourlyYield.spiritStones}/h` : "",
                  t.hourlyYield.ore ? `⛏${t.hourlyYield.ore}/h` : "",
                  t.hourlyYield.herb ? `🌿${t.hourlyYield.herb}/h` : "",
                ].filter(Boolean).join(" ");
                return (
                  <button key={t.id}
                    onClick={() => {
                      if (isMine) {
                        const ts = storage.getTerritories();
                        storage.saveTerritories(ts.map((x: any) =>
                          x.id === t.id ? { ...x, garrisonDiscipleId: undefined } : x
                        ));
                        const ds = storage.getDisciples();
                        storage.saveDisciples(ds.map((d: Disciple) =>
                          d.id === disciple.id ? { ...d, garrisonBuilding: undefined } : d
                        ));
                        rerender();
                        onAssigned(`🚪 ${disciple.name} 已从${t.name}撤离`);
                        return;
                      }
                      if (isFull) return;
                      const oldT = conquered.find((x: any) => x.garrisonDiscipleId === disciple.id);
                      const ts = storage.getTerritories();
                      let mapped = ts.map((x: any) => {
                        if (x.id === t.id) return { ...x, garrisonDiscipleId: disciple.id };
                        if (oldT && x.id === oldT.id) return { ...x, garrisonDiscipleId: undefined };
                        return x;
                      });
                      storage.saveTerritories(mapped);
                      const ds = storage.getDisciples();
                      storage.saveDisciples(ds.map((d: Disciple) =>
                        d.id === disciple.id ? { ...d, garrisonBuilding: "territory_" + t.id } : d
                      ));
                      rerender();
                      onAssigned(`🏕️ ${disciple.name} 已派驻至 ${t.icon} ${t.name}`);
                    }}
                    disabled={isFull}
                    title={isFull ? `${gName}已驻守` : isMine ? "点击解除" : `派驻到${t.name}`}
                    style={{
                      display: "flex", alignItems: "center", gap: 6, padding: "8px 10px",
                      borderRadius: 6, textAlign: "left", cursor: isFull ? "not-allowed" : "pointer",
                      border: isMine ? "2px solid var(--color-azurite)" : "1.5px solid #eee",
                      background: isMine ? "var(--paper-light)" : isFull ? "var(--paper-light)" : "#fff",
                      opacity: isFull ? 0.5 : 1,
                      fontSize: 12, width: "100%", marginBottom: 4,
                    }}>
                    <span>{t.icon || "🏘️"}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: "#444" }}>{t.name}</div>
                      <div style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>{yieldStr}</div>
                    </div>
                    {isMine && <span style={{ fontSize: 10, color: "var(--color-azurite)" }}>驻守中✔</span>}
                    {isFull && <span style={{ fontSize: 10, color: "var(--ink-light)" }}>{gName}</span>}
                    {!isFull && !isMine && <span style={{ fontSize: 10, color: "var(--color-bamboo)" }}>空位</span>}
                  </button>
                );
              });
            })()}
          </div>
        </>)} {/* end territory tab */}

        <button onClick={onClose}
          style={{
            padding: "10px 24px", borderRadius: 8, border: "1px solid #ddd",
            background: "var(--paper-base)", color: "var(--ink-tip-light)", fontSize: 13, cursor: "pointer",
          }}>
          关闭
        </button>
      </div>
    </div>
  );
}
