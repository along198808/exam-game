import { useState } from "react";
import type { Disciple, EquipmentSlot } from "../data/types";
import { EQUIPMENT_DEFS, getEquipBonus } from "../data/types";

interface Props {
  disciple: Disciple;
  allDisciples: Disciple[];
  initialSlot?: EquipmentSlot | null;
  onClose: () => void;
  onEquip: (updated: Disciple) => void;
}

const SLOT_INFO: Record<EquipmentSlot, { icon: string; label: string }> = {
  weapon: { icon: "🗡️", label: "武器" },
  armor: { icon: "🛡️", label: "防具" },
  accessory: { icon: "💍", label: "饰品" },
};

export default function EquipmentModal({ disciple, allDisciples, initialSlot, onClose, onEquip }: Props) {
  const [selectedSlot, setSelectedSlot] = useState<EquipmentSlot | null>(initialSlot || null);
  const [msg, setMsg] = useState("");

  // 读取仓库
  const raw = localStorage.getItem("game_equip_inventory");
  const inventory: string[] = raw ? JSON.parse(raw) : [];

  const handleEquip = (equipId: string, slot: EquipmentSlot) => {
    const oldEquip = disciple.equipment?.[slot];
    let inv = [...inventory];

    // 如果有旧装备，先还回仓库
    if (oldEquip) inv.push(oldEquip);
    // 移除新装备
    inv = inv.filter((id) => id !== equipId);
    localStorage.setItem("game_equip_inventory", JSON.stringify(inv));

    // 更新弟子的装备
    const updated = { ...allDisciples.find((d) => d.id === disciple.id)! };
    if (!updated.equipment) updated.equipment = {};
    updated.equipment = { ...updated.equipment, [slot]: equipId };
    onEquip(updated);
    setSelectedSlot(null);
    setMsg(`✅ 已装备 ${EQUIPMENT_DEFS.find((e) => e.id === equipId)?.icon} ${EQUIPMENT_DEFS.find((e) => e.id === equipId)?.name}`);
    setTimeout(() => setMsg(""), 2000);
  };

  const handleUnequip = (slot: EquipmentSlot) => {
    const oldEquip = disciple.equipment?.[slot];
    if (!oldEquip) return;
    let inv = [...inventory];
    inv.push(oldEquip);
    localStorage.setItem("game_equip_inventory", JSON.stringify(inv));

    const updated = { ...allDisciples.find((d) => d.id === disciple.id)! };
    if (!updated.equipment) updated.equipment = {};
    updated.equipment = { ...updated.equipment, [slot]: undefined };
    onEquip(updated);
    setMsg(`🔙 已卸下装备`);
    setTimeout(() => setMsg(""), 2000);
  };

  const slotEquips = selectedSlot
    ? inventory.map((id) => EQUIPMENT_DEFS.find((e) => e.id === id)).filter((e) => e && e.slot === selectedSlot)
    : [];

  const bonus = getEquipBonus(disciple);

  return (
    <div className="breakthrough-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 440, textAlign: "center", padding: "16px", maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 22, marginBottom: 1 }}>⚒️</div>
        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 2 }}>
          {disciple.avatar && disciple.avatar.startsWith("/")
            ? <img src={disciple.avatar} alt={disciple.name} style={{ width: 18, height: 18, borderRadius: "50%", objectFit: "cover", verticalAlign: "middle" }} />
            : disciple.avatar} {disciple.name} · 装备
        </div>
        <div style={{ fontSize: 10, color: "var(--ink-tip-light)", marginBottom: 8 }}>
          仓库 {inventory.length} 件 · 总加成 战力+{bonus.power}
        </div>

        {/* 三槽位展示 */}
        <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
          {(["weapon", "armor", "accessory"] as EquipmentSlot[]).map((slot) => {
            const si = SLOT_INFO[slot];
            const equipId = disciple.equipment?.[slot];
            const def = equipId ? EQUIPMENT_DEFS.find((e) => e.id === equipId) : null;
            const isSelected = selectedSlot === slot;
            return (
              <div key={slot} onClick={() => setSelectedSlot(isSelected ? null : slot)}
                style={{
                  flex: 1, padding: "8px 4px", borderRadius: 6, cursor: "pointer",
                  background: isSelected ? "rgba(45,80,117,0.08)" : "var(--paper-light)",
                  border: isSelected ? "2px solid var(--color-azurite)" : def ? "1.5px solid var(--color-azurite)" : "1.5px dashed var(--ink-border-thin)",
                  fontSize: 11,
                }}>
                <div style={{ fontSize: 16 }}>{def?.icon || si.icon}</div>
                <div style={{ fontWeight: 600, marginTop: 2 }}>{def?.name || si.label}</div>
                {def && <div style={{ fontSize: 9, color: "var(--color-cinnabar)" }}>⚡{def.power}</div>}
                {!def && <div style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>空</div>}
              </div>
            );
          })}
        </div>

        {/* 装备列表 */}
        {selectedSlot && (
          <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 3, marginBottom: 6, paddingRight: 2 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--color-azurite)", marginBottom: 2 }}>
              {SLOT_INFO[selectedSlot].label} · 可选装备 ({slotEquips.length})
            </div>
            {slotEquips.length === 0 && (
              <div style={{ fontSize: 11, color: "var(--ink-tip-light)", padding: 10, textAlign: "center" }}>
                仓库无此槽位装备，可通过炼器锻造获得
              </div>
            )}
            {slotEquips.map((e) => e && (
              <div key={e.id} onClick={() => handleEquip(e.id, selectedSlot)}
                style={{
                  display: "flex", alignItems: "center", gap: 6, padding: "5px 8px",
                  borderRadius: 5, cursor: "pointer", fontSize: 11,
                  background: "var(--paper-light)", border: "1px solid var(--ink-border-thin)",
                }}>
                <span style={{ fontSize: 16 }}>{e.icon}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{e.name}</div>
                  <div style={{ fontSize: 9, color: "var(--ink-tip-light)", display: "flex", gap: 3 }}>
                    <span>⚡{e.power}</span>
                    {e.stoneBonus > 0 && <span>💎+{e.stoneBonus}</span>}
                    {e.expBonus > 0 && <span>📖+{e.expBonus}</span>}
                    {e.warBonus > 0 && <span>⚔️+{e.warBonus}</span>}
                    <span>· {e.set === "farming" ? "种田" : e.set === "study" ? "刷题" : "攻城"}</span>
                  </div>
                </div>
                <button style={{ padding: "2px 8px", borderRadius: 3, border: "none", background: "var(--color-azurite)", color: "#fff", fontSize: 10, cursor: "pointer" }}>
                  装备
                </button>
              </div>
            ))}
          </div>
        )}

        {/* 卸下按钮 */}
        {selectedSlot && disciple.equipment?.[selectedSlot] && (
          <button onClick={() => handleUnequip(selectedSlot)}
            style={{ padding: "4px 10px", borderRadius: 4, border: "1px solid var(--color-cinnabar)", background: "transparent", color: "var(--color-cinnabar)", fontSize: 10, cursor: "pointer", marginBottom: 4 }}>
            卸下{SLOT_INFO[selectedSlot].label}
          </button>
        )}

        {msg && <div style={{ fontSize: 10, color: "var(--color-bamboo)", marginBottom: 4 }}>{msg}</div>}
        <button onClick={onClose}
          style={{ padding: "5px", borderRadius: 5, border: "1px solid var(--ink-border-thin)", background: "var(--paper-base)", color: "var(--ink-tip-light)", fontSize: 11, cursor: "pointer" }}>
          关闭
        </button>
      </div>
    </div>
  );
}
