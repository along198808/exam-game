import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { storage } from "../storage/LocalStorage";
import {
  SECT_LEVELS, BUILDING_DEFS, createDefaultSect,
  getLibraryExpMultiplier, getAlchemyDailyYield, getMaxComboReward, getSwordDomainTrainingBonus, getMaxComboRewardWithDomain,
  getSectLevelDef, getTideState,
  processHerbToCinnabar, craftCinnabarToPill,
  processOreToIron, craftIronToEquip,
  MATERIAL_SELL_PRICES, EQUIPMENT_DEFS, REPUTATION_SHOP,
  getProcessingSkillBonus, hasSkillAmongDisciples,
  generateNpcOrders, getNpcOrders, saveNpcOrders,
  ARRAY_ROUTE_LABELS, ARRAY_ROUTE_ICONS, ARRAY_ROUTE_DESCS,
  ARRAY_UPGRADE_COST, getArrayEffect, getArrayBonus, type ArrayRoute,
} from "../data/types";
import type { SectState, BuildingId, Disciple, NpcBuyOrder } from "../data/types";
import { getDiscipleRealmName, getOfficerBonus } from "../data/types";
import { useAchievementCheck } from "../hooks/useAchievements";
import { ToastContainer } from "../components/ToastContainer";
import SectMapContent from "../components/SectMapContent";

export default function SectPage() {
  const navigate = useNavigate();
  const [sect, setSect] = useState<SectState>(() => storage.getSectState());
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [assigningOfficer, setAssigningOfficer] = useState<string | null>(null);
  const [sectTab, setSectTab] = useState<"daily" | "crafting" | "shop" | "manage" | "map">("daily");
  // ── NPC求购订单（每日刷新，替换原游商店铺）──
  const [npcOrders, setNpcOrders] = useState<NpcBuyOrder[]>(() => {
    const existing = getNpcOrders();
    if (existing.length > 0) {
      const gameDay = storage.getGameDay();
      // 每天刷新
      if (existing[0].gameDay !== gameDay) {
        const fresh = generateNpcOrders([], gameDay, 3);
        saveNpcOrders(fresh);
        return fresh;
      }
      return existing;
    }
    const fresh = generateNpcOrders([], storage.getGameDay(), 3);
    saveNpcOrders(fresh);
    return fresh;
  });
  const { toasts, check: checkAchievements, dismissToast } = useAchievementCheck();

  const showMsg = (text: string, type: "success" | "error") => {
    setMessage({ text, type });
    setTimeout(() => setMessage(null), 2500);
  };

  const saveAndUpdate = (updated: SectState) => {
    setSect(updated);
    storage.saveSectState(updated);
  };

  // ── 炼丹房每日采集 ──
  const canCollectAlchemy = () => {
    const today = new Date().toISOString().slice(0, 10);
    return sect.lastDailyCollect !== today && sect.buildings.alchemyRoom > 0;
  };

  const handleCollectAlchemy = () => {
    if (!canCollectAlchemy()) return;
    const today = new Date().toISOString().slice(0, 10);
    const yield_ = getAlchemyDailyYield(sect.buildings.alchemyRoom);
    const updated = { ...sect, spiritStones: sect.spiritStones + yield_, lastDailyCollect: today };
    saveAndUpdate(updated);
    showMsg(`炼丹房产出 ${yield_} 灵石已领取！`, "success");
  };

  // ── 宗门升级 ──
  const handleUpgradeSect = () => {
    const nextLvl = sect.level + 1;
    if (nextLvl > SECT_LEVELS.length) {
      showMsg("宗门已达最高等级！", "error");
      return;
    }
    const cost = getSectLevelDef(nextLvl).upgradeCost;
    if (sect.spiritStones < cost) {
      showMsg(`灵石不足！需要 ${cost} 灵石`, "error");
      return;
    }
    const updated = { ...sect, level: nextLvl, spiritStones: sect.spiritStones - cost };
    saveAndUpdate(updated);
    showMsg(`🏛 宗门晋升至 ${getSectLevelDef(nextLvl).name}！`, "success");
    checkAchievements(storage.getCumulativeStats());
  };

  // ── 建筑升级 ──
  const handleUpgradeBuilding = (bid: BuildingId) => {
    const def = BUILDING_DEFS.find((b) => b.id === bid);
    if (!def) return;

    const currentLvl = sect.buildings[bid];
    if (currentLvl >= def.maxLevel) {
      showMsg(`${def.name} 已达最高等级！`, "error");
      return;
    }
    if (sect.level < def.unlockSectLevel) {
      showMsg(`${def.name} 需宗门 ${def.unlockSectLevel} 级解锁`, "error");
      return;
    }

    const cost = def.upgradeCost(currentLvl);
    if (sect.spiritStones < cost) {
      showMsg(`灵石不足！${def.name}升级需要 ${cost} 灵石`, "error");
      return;
    }

    const updated: SectState = {
      ...sect,
      spiritStones: sect.spiritStones - cost,
      buildings: { ...sect.buildings, [bid]: currentLvl + 1 },
    };
    saveAndUpdate(updated);
    showMsg(`${def.icon} ${def.name} 升至 Lv.${currentLvl + 1}！`, "success");
    const cum = storage.getCumulativeStats();
    cum.libraryLevel = updated.buildings.library;
    cum.alchemyLevel = updated.buildings.alchemyRoom;
    cum.trainingLevel = updated.buildings.trainingGround;
    cum.sectLevel = updated.level;
    storage.saveCumulativeStats(cum);
    checkAchievements(cum);
  };

  // ── 三级资源链加工（灵衰期+25% + 技能加成）──
  const tideMult = getTideState(storage.getGameDay()).phase === "ebb" ? 1.25 : 1;
  const disciples4Skills = storage.getDisciples();
  const hasAlc_b2 = hasSkillAmongDisciples(disciples4Skills, "alc_b2"); // 化砂: 耗材-10%
  const hasAlc_b3 = hasSkillAmongDisciples(disciples4Skills, "alc_b3"); // 温炉: 灵石-15%
  const hasAlc_a2 = hasSkillAmongDisciples(disciples4Skills, "alc_a2"); // 量产: 产出+1
  const hasAlc_u1 = hasSkillAmongDisciples(disciples4Skills, "alc_u1"); // 九转: 20%双倍
  const hasFrg_b2 = hasSkillAmongDisciples(disciples4Skills, "frg_b2"); // 融铁: 耗材-12%

  const handleProcessHerb = () => {
    const herbCost = hasAlc_b2 ? 3 : 3;
    const result = processHerbToCinnabar(sect.materials, tideMult);
    if (!result) { showMsg(`灵草不足！需要 ${herbCost} 株灵草才能炼制丹砂`, "error"); return; }
    const extra = tideMult > 1 ? " (灵衰期+1)" : hasAlc_b2 ? " (化砂折扣-10%)" : "";
    const updated = { ...sect, materials: result };
    saveAndUpdate(updated);
    showMsg(`🌿 灵草×3 → 丹砂×1 炼制完成${extra}！`, "success");
  };

  const handleCraftPill = () => {
    const stoneCost = hasAlc_b3 ? 9 : 10; // 温炉: 灵石-15%
    const result = craftCinnabarToPill(sect.materials, sect.spiritStones, tideMult);
    if (!result) {
      if (sect.materials.cinnabar < 2) showMsg("丹砂不足！需要 2 份丹砂才能炼制丹药", "error");
      else showMsg(`灵石不足！炼丹需要额外 ${stoneCost} 灵石`, "error");
      return;
    }
    // 量产+九转丹经: 额外产出
    let pillBonus = 0;
    if (hasAlc_a2) pillBonus += 1; // 每次+1
    if (hasAlc_u1 && Math.random() < 0.2) pillBonus += 1; // 20%双倍
    let skillMsg = "";
    if (pillBonus > 0) {
      result.materials.pill += pillBonus;
      skillMsg = ` (技能加成+${pillBonus})`;
    }
    const updated = { ...sect, materials: result.materials, spiritStones: result.stones };
    saveAndUpdate(updated);
    showMsg(`💊 丹砂 ×2 + ${stoneCost}💎 → 丹药 ×1 炼制完成${skillMsg}！`, "success");
  };

  const handleProcessOre = () => {
    const oreCost = hasFrg_b2 ? 4 : 4;
    const result = processOreToIron(sect.materials, tideMult);
    if (!result) { showMsg(`矿石不足！需要 ${oreCost} 块灵矿石才能熔炼精铁`, "error"); return; }
    const extra = tideMult > 1 ? " (灵衰期+1)" : hasFrg_b2 ? " (融铁折扣-12%)" : "";
    const updated = { ...sect, materials: result };
    saveAndUpdate(updated);
    showMsg(`⛏ 矿石×4 → 精铁×1 熔炼完成${extra}！`, "success");
  };

  const handleCraftEquip = () => {
    const result = craftIronToEquip(sect.materials, sect.spiritStones, tideMult);
    if (!result) {
      if (sect.materials.iron < 3) showMsg("精铁不足！需要 3 块精铁才能锻造装备", "error");
      else showMsg("灵石不足！锻造需要额外 20 灵石", "error");
      return;
    }
    const updated = { ...sect, materials: result.materials, spiritStones: result.stones };
    saveAndUpdate(updated);
    showMsg("⚔️ 精铁 ×3 + 20💎 → 装备 ×1 锻造完成！", "success");
  };

  // ── 材料售卖 ──
  const handleSellMaterial = (type: string) => {
    const price = MATERIAL_SELL_PRICES[type];
    const key = type as keyof typeof sect.materials;
    const qty = sect.materials[key];
    if (qty <= 0) { showMsg(`没有可卖的材料`, "error"); return; }
    const updated = {
      ...sect,
      materials: { ...sect.materials, [key]: 0 },
      spiritStones: sect.spiritStones + qty * price,
    };
    saveAndUpdate(updated);
    const label = { herb: "灵草", cinnabar: "丹砂", pill: "丹药", ore: "矿石", iron: "精铁", equip: "装备" }[type] || type;
    showMsg(`💰 售出 ${label} ×${qty} 获得 ${qty * price} 灵石`, "success");
  };

  // ── NPC求购订单：弟子售出材料给NPC ──
  const handleFulfillOrder = (order: NpcBuyOrder) => {
    const key = order.materialType as keyof typeof sect.materials;
    const qty = sect.materials[key];
    if (qty < order.quantity) {
      showMsg(`${order.materialLabel}不足！当前 ${qty}，NPC需要 ${order.quantity}`, "error");
      return;
    }
    const revenue = order.quantity * order.pricePerUnit;
    const updated = {
      ...sect,
      materials: { ...sect.materials, [key]: qty - order.quantity },
      spiritStones: sect.spiritStones + revenue,
    };
    saveAndUpdate(updated);
    const remaining = npcOrders.filter((o) => o.id !== order.id);
    setNpcOrders(remaining);
    saveNpcOrders(remaining);
    showMsg(`🧳 ${order.npcIcon} ${order.npcName} 求购 ${order.materialLabel}×${order.quantity}，获得 ${revenue}💎（单价 ${order.pricePerUnit}💎）`, "success");
  };

  // ── 护山大阵升级 ──
  const handleUpgradeArray = (route: ArrayRoute) => {
    const currentLevel = sect.array?.[route] || 0;
    if (currentLevel >= 5) { showMsg("已达最高等级", "error"); return; }
    const cost = ARRAY_UPGRADE_COST[currentLevel + 1];
    if (sect.spiritStones < cost) { showMsg(`灵石不足！需要 ${cost}💎`, "error"); return; }
    const updated = { ...sect };
    updated.array = { ...(updated.array || { defense: 0, study: 0, resource: 0 }) };
    updated.array[route]++;
    updated.spiritStones -= cost;
    saveAndUpdate(updated);
    showMsg(`🐉 ${ARRAY_ROUTE_ICONS[route]} ${ARRAY_ROUTE_LABELS[route]} 升级至 Lv.${updated.array[route]}！消耗 ${cost}💎`, "success");
  };

  // ── 声望商店 ──
  const handleBuyReputation = (itemId: string) => {
    const item = REPUTATION_SHOP.find((i) => i.id === itemId);
    if (!item) return;
    const progress = storage.getProgress();
    if (!progress || (progress.reputation || 0) < item.cost) { showMsg(`声望不足！需要 ${item.cost} 声望`, "error"); return; }
    // 检查是否已购买
    const bought = JSON.parse(localStorage.getItem("game_reputation_bought") || "[]") as string[];
    if (bought.includes(itemId)) { showMsg("已购买过此物品", "error"); return; }
    progress.reputation = (progress.reputation || 0) - item.cost;
    storage.saveProgress(progress);
    bought.push(itemId);
    localStorage.setItem("game_reputation_bought", JSON.stringify(bought));
    showMsg(`🏅 兑换 ${item.icon} ${item.name} 成功！${item.effect}`, "success");
  };
  const repBought: string[] = JSON.parse(localStorage.getItem("game_reputation_bought") || "[]");
  const reputation = (storage.getProgress() || { reputation: 0 }).reputation || 0;

  // ── 装备锻造 ──
  const handleCraftEquipItem = (equipId: string) => {
    const def = EQUIPMENT_DEFS.find((e) => e.id === equipId);
    if (!def) return;
    const cost = def.craftCost;
    if (cost.iron && sect.materials.iron < cost.iron) { showMsg(`精铁不足！需要 ${cost.iron} 块`, "error"); return; }
    if (cost.equip && sect.materials.equip < cost.equip) { showMsg(`装备不足！需要 ${cost.equip} 件`, "error"); return; }
    if (cost.spiritStones && sect.spiritStones < cost.spiritStones) { showMsg(`灵石不足！需要 ${cost.spiritStones} 灵石`, "error"); return; }
    const updated = { ...sect };
    if (cost.iron) updated.materials.iron -= cost.iron;
    if (cost.equip) updated.materials.equip -= cost.equip;
    if (cost.spiritStones) updated.spiritStones -= cost.spiritStones;
    // 锻造出的装备存入宗门装备库
    const raw = localStorage.getItem("game_equip_inventory");
    const inventory: string[] = raw ? JSON.parse(raw) : [];
    inventory.push(equipId);
    localStorage.setItem("game_equip_inventory", JSON.stringify(inventory));
    saveAndUpdate(updated);
    showMsg(`⚔️ 锻造完成：${def.icon} ${def.name}！`, "success");
  };

  // 读取装备库存
  const equipInventory: string[] = JSON.parse(localStorage.getItem("game_equip_inventory") || "[]");

  const sectDef = getSectLevelDef(sect.level);
  const nextSectDef = sect.level < SECT_LEVELS.length ? getSectLevelDef(sect.level + 1) : null;

  return (
    <div className="sect-page">
      <ToastContainer toasts={toasts} dismiss={dismissToast} />
      <div className="sect-header">
        <button className="btn-back" onClick={() => navigate("/")}>← 返回首页</button>
        <h2>⛩ 宗门</h2>
      </div>

      {message && (
        <div className={`sect-toast ${message.type}`}>{message.text}</div>
      )}

      {/* ── Tab 导航 ── */}
      <div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
        {[
          { id: "daily" as const, label: "日常", icon: "📋" },
          { id: "crafting" as const, label: "加工", icon: "🏭" },
          { id: "shop" as const, label: "商店", icon: "🏪" },
          { id: "manage" as const, label: "管理", icon: "⚙️" },
          { id: "map" as const, label: "地图", icon: "🗺️" },
        ].map((t) => (
          <button key={t.id} onClick={() => setSectTab(t.id)} style={{
            padding: "5px 14px", borderRadius: 5, fontSize: 12, cursor: "pointer", fontWeight: sectTab === t.id ? 700 : 400,
            border: sectTab === t.id ? "2px solid var(--color-azurite)" : "1px solid var(--border-soft)",
            background: sectTab === t.id ? "rgba(45,80,117,0.08)" : "var(--paper-light)",
            color: sectTab === t.id ? "var(--color-azurite)" : "var(--ink-light)",
          }}>{t.icon} {t.label}</button>
        ))}
      </div>

      {/* ── 宗门大厅 ── */}
      <section className="sect-hall">
        <div className="sect-hall-header">
          <span className="sect-level-badge">Lv.{sect.level}</span>
          <span className="sect-level-name">{sectDef.name}</span>
          <span className="sect-stones">💎 {sect.spiritStones} 灵石</span>
        </div>
        <div className="sect-hall-progress">
          <div className="sect-hall-bar">
            <div className="sect-hall-fill" style={{ width: `${Math.min((sect.level / SECT_LEVELS.length) * 100, 100)}%` }} />
          </div>
          <span className="sect-hall-label">
            {nextSectDef ? `下一级：${nextSectDef.name}（${nextSectDef.upgradeCost} 💎）` : "已至巅峰"}
          </span>
        </div>
        {nextSectDef && (
          <button className="btn-upgrade" onClick={handleUpgradeSect} disabled={sect.spiritStones < nextSectDef.upgradeCost}>
            升级宗门（{nextSectDef.upgradeCost} 💎）
          </button>
        )}
      </section>

      {/* ── 日常 ── */}
      {sectTab === "daily" && (<>

      {/* ── 建筑面板 ── */}
      <section className="sect-buildings">
        <h3>🏗️ 宗门建筑</h3>
        <div className="sect-buildings-grid">
          {BUILDING_DEFS.map((def) => {
            const lvl = sect.buildings[def.id];
            const isLocked = sect.level < def.unlockSectLevel;
            const isMaxed = lvl >= def.maxLevel;
            const nextCost = isMaxed ? 0 : def.upgradeCost(lvl);
            const canAfford = sect.spiritStones >= nextCost;
            const effectVal =
              def.id === "library" ? `${Math.round((getLibraryExpMultiplier(lvl) - 1) * 100)}%`
              : def.id === "alchemyRoom" ? `${getAlchemyDailyYield(lvl)}/日`
              : `+${getMaxComboReward(lvl) - 5}`;

            return (
              <div key={def.id} className={`sect-building ${isLocked ? "locked" : ""}`}>
                <div className="building-header">
                  <span className="building-icon ink-icon">{def.icon}</span>
                  <div className="building-info">
                    <span className="building-name">{def.name}</span>
                    <span className="building-level">Lv.{lvl}/{def.maxLevel}</span>
                  </div>
                </div>
                <p className="building-desc">{def.description}</p>
                <div className="building-effect">当前效果：{effectVal}</div>
                {isLocked ? (
                  <div className="building-locked">🔒 宗门 {def.unlockSectLevel} 级解锁</div>
                ) : isMaxed ? (
                  <div className="building-maxed">已满级</div>
                ) : (
                  <button className="btn-upgrade" disabled={!canAfford} onClick={() => handleUpgradeBuilding(def.id)}>
                    升级（{nextCost} 💎）→ Lv.{lvl + 1}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* ── 炼丹房采集 ── */}
      {sect.buildings.alchemyRoom > 0 && (
        <section className="sect-alchemy">
          <button className="btn-collect" onClick={handleCollectAlchemy} disabled={!canCollectAlchemy()}>
            {canCollectAlchemy() ? `🧪 领取炼丹房灵石（${getAlchemyDailyYield(sect.buildings.alchemyRoom)} 💎）` : "✅ 今日已领取"}
          </button>
        </section>
      )}

      </>)}
      {/* end daily */}

      {/* ── 加工 ── */}
      {sectTab === "crafting" && (<>

      {/* ── 三级资源链加工 ── */}
      <section className="sect-processing">
        <h3>🏭 资源加工</h3>
        {/* 资源链流程可视化 */}
        <div style={{ display: "flex", gap: 8, marginBottom: 10, fontSize: 10, color: "var(--ink-text-normal)", justifyContent: "center", flexWrap: "wrap" }}>
          <div style={{ textAlign: "center", padding: "4px 8px", borderRadius: 4, background: "rgba(79,112,65,0.1)" }}>
            <div>🌿 灵草</div>
            <div style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>采集/购买</div>
          </div>
          <div style={{ alignSelf: "center", color: "var(--ink-tip-light)" }}>→</div>
          <div style={{ textAlign: "center", padding: "4px 8px", borderRadius: 4, background: "rgba(164,110,59,0.1)" }}>
            <div>🧪 丹砂</div>
            <div style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>灵草×3加工</div>
          </div>
          <div style={{ alignSelf: "center", color: "var(--ink-tip-light)" }}>→</div>
          <div style={{ textAlign: "center", padding: "4px 8px", borderRadius: 4, background: "rgba(212,160,23,0.1)" }}>
            <div>💊 丹药</div>
            <div style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>丹砂×2+💎</div>
          </div>
          <div style={{ width: 1, background: "var(--ink-border-thin)", margin: "0 4px" }} />
          <div style={{ textAlign: "center", padding: "4px 8px", borderRadius: 4, background: "rgba(45,80,117,0.1)" }}>
            <div>⛏️ 矿石</div>
            <div style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>采集/购买</div>
          </div>
          <div style={{ alignSelf: "center", color: "var(--ink-tip-light)" }}>→</div>
          <div style={{ textAlign: "center", padding: "4px 8px", borderRadius: 4, background: "rgba(158,43,37,0.1)" }}>
            <div>⚙️ 铁锭</div>
            <div style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>矿石×2加工</div>
          </div>
          <div style={{ alignSelf: "center", color: "var(--ink-tip-light)" }}>→</div>
          <div style={{ textAlign: "center", padding: "4px 8px", borderRadius: 4, background: "rgba(127,119,221,0.1)" }}>
            <div>🗡️ 装备</div>
            <div style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>铁锭+💎锻造</div>
          </div>
        </div>
        <div className="processing-grid">
          {/* 丹药链 */}
          <div className="processing-item">
            <div className="processing-header">🌿 丹药链</div>
            <div className="materials-display">
              <span>灵草: {sect.materials.herb}</span>
              <span>丹砂: {sect.materials.cinnabar}</span>
              <span>丹药: {sect.materials.pill}</span>
            </div>
            <div className="processing-btns">
              <button className="btn-small" onClick={handleProcessHerb} disabled={sect.materials.herb < 3}>
                灵草×3→丹砂
              </button>
              <button className="btn-small" onClick={handleCraftPill} disabled={sect.materials.cinnabar < 2 || sect.spiritStones < 10}>
                丹砂×2+10💎→丹药
              </button>
            </div>
          </div>
          {/* 装备链 */}
          <div className="processing-item">
            <div className="processing-header">⚒️ 装备链</div>
            <div className="materials-display">
              <span>矿石: {sect.materials.ore}</span>
              <span>精铁: {sect.materials.iron}</span>
              <span>装备: {sect.materials.equip}</span>
            </div>
            <div className="processing-btns">
              <button className="btn-small" onClick={handleProcessOre} disabled={sect.materials.ore < 4}>
                矿石×4→精铁
              </button>
              <button className="btn-small" onClick={handleCraftEquip} disabled={sect.materials.iron < 3 || sect.spiritStones < 20}>
                精铁×3+20💎→装备
              </button>
            </div>
          </div>
        </div>
      </section>
      </>)}
      {/* end crafting — start shop */}

      {/* ── 材料售卖 ── */}
      {sectTab === "shop" && (<>
      <section className="sect-selling">
        <h3>💰 材料售卖</h3>
        <div className="selling-grid">
          {Object.entries(MATERIAL_SELL_PRICES).map(([key, price]) => {
            const qty = sect.materials[key as keyof typeof sect.materials];
            const label: Record<string, string> = { herb: "灵草", cinnabar: "丹砂", pill: "丹药", ore: "矿石", iron: "精铁", equip: "装备" };
            return (
              <button key={key} className="sell-btn" onClick={() => handleSellMaterial(key)} disabled={qty <= 0}>
                <span className="sell-icon">
                  {key === "herb" ? "🌿" : key === "cinnabar" ? "🔴" : key === "pill" ? "💊" : key === "ore" ? "⛏" : key === "iron" ? "⚙️" : "⚔️"}
                </span>
                <span className="sell-info">
                  <span className="sell-name">{label[key] || key}</span>
                  <span className="sell-price">×{qty} · {price}💎/个</span>
                </span>
                <span className="sell-action">出售</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* ── 坊市求购（NPC随机订单，替换原固定游商店铺）── */}
      <section className="sect-selling">
        <h3>🧳 坊市求购</h3>
        <div style={{ fontSize: 10, color: "var(--ink-tip-light)", marginBottom: 6, textAlign: "center" }}>
          云游商人每日来访，随机求购各类材料（溢价1.5~3.5倍）
        </div>
        {npcOrders.length === 0 ? (
          <div style={{ fontSize: 12, color: "var(--ink-light)", padding: 12, textAlign: "center" }}>
            今日暂无商人求购，明日再来
          </div>
        ) : (
          <div className="selling-grid">
            {npcOrders.map((order) => {
              const qty = sect.materials[order.materialType as keyof typeof sect.materials] || 0;
              const canSell = qty >= order.quantity;
              return (
                <button key={order.id} className="sell-btn"
                  onClick={() => handleFulfillOrder(order)}
                  disabled={!canSell}
                  style={{ borderLeft: "3px solid var(--color-cinnabar)", background: canSell ? "var(--paper-light)" : "var(--paper-light)" }}>
                  <span className="sell-icon">{order.npcIcon}</span>
                  <span className="sell-info">
                    <span className="sell-name" style={{ color: "var(--color-cinnabar)", fontWeight: 700 }}>
                      {order.npcName}
                    </span>
                    <span style={{ fontSize: 10, color: "var(--ink-tip-light)", display: "block", marginTop: 2 }}>
                      "{order.dialog}"
                    </span>
                    <span style={{ fontSize: 11, color: "var(--color-azurite)", display: "block", marginTop: 2 }}>
                      求购 {order.materialLabel}×{order.quantity} · 单价 {order.pricePerUnit}💎
                    </span>
                    <span style={{ fontSize: 10, color: canSell ? "var(--color-bamboo)" : "var(--color-cinnabar)", display: "block", marginTop: 1 }}>
                      {canSell ? `库存充足 · 可收入 ${order.quantity * order.pricePerUnit}💎` : `库存不足（${qty}/${order.quantity}）`}
                    </span>
                  </span>
                  <span className="sell-action" style={{ color: "var(--color-cinnabar)" }}>
                    {canSell ? "📦 交易" : "❌ 缺货"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
      </>)}

      {/* ── 商店 ── */}
      {sectTab === "shop" && (<>

      {/* ── 声望商店 ── */}
      <section className="sect-selling">
        <h3>🏅 声望商店</h3>
        <div style={{ fontSize: 11, color: "var(--color-azurite)", marginBottom: 8, textAlign: "center" }}>当前声望：{reputation}</div>
        <div className="selling-grid">
          {REPUTATION_SHOP.map((item) => {
            const bought = repBought.includes(item.id);
            return (
              <div key={item.id} className="sell-btn" style={{ cursor: bought ? "default" : "pointer", opacity: bought ? 0.6 : 1 }}
                onClick={() => !bought && handleBuyReputation(item.id)}>
                <span className="sell-icon">{item.icon}</span>
                <span className="sell-info">
                  <span className="sell-name">{item.name}</span>
                  <span className="sell-price">{item.description}</span>
                  <span style={{ fontSize: 9, color: "var(--color-azurite)" }}>{item.effect}</span>
                </span>
                <span className="sell-action" style={{ color: bought ? "var(--ink-tip-light)" : "var(--color-cinnabar)" }}>
                  {bought ? "已拥有" : `${item.cost}声望`}
                </span>
              </div>
            );
          })}
        </div>
      </section>
      </>)}

      {/* ── 管理 ── */}
      {sectTab === "manage" && (<>

      {/* ── 护山大阵 ── */}
      <section className="sect-selling">
        <h3>🐉 护山大阵</h3>
        <div style={{ fontSize: 11, color: "var(--ink-tip-light)", marginBottom: 8, textAlign: "center" }}>
          驻守弟子平均战力影响阵效 · 每级效果随驻守战力提升
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(["defense", "study", "resource"] as ArrayRoute[]).map((route) => {
            const level = sect.array?.[route] || 0;
            const maxLv = 5;
            const nextCost = level < maxLv ? ARRAY_UPGRADE_COST[level + 1] : 0;
            const pct = getArrayEffect(level);
            return (
              <div key={route} style={{
                flex: "1 0 140px", padding: 8, borderRadius: 8, minWidth: 140,
                border: level > 0 ? "1.5px solid var(--color-azurite)" : "1.5px dashed #ccc",
                background: level > 0 ? "var(--paper-light)" : "var(--paper-light)",
              }}>
                <div style={{ fontSize: 18, textAlign: "center" }}>{ARRAY_ROUTE_ICONS[route]}</div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--color-azurite)", textAlign: "center", margin: "2px 0" }}>
                  {ARRAY_ROUTE_LABELS[route]}
                </div>
                <div style={{ fontSize: 10, color: "var(--ink-tip-light)", textAlign: "center", marginBottom: 4 }}>
                  {ARRAY_ROUTE_DESCS[route]}
                </div>
                <div style={{ fontSize: 11, textAlign: "center", color: level > 0 ? "var(--color-azurite)" : "var(--ink-light)", marginBottom: 4 }}>
                  Lv.{level}/5
                  {level > 0 && <span> ({(pct * 100).toFixed(0)}%)</span>}
                </div>
                {level < maxLv ? (
                  <button onClick={() => handleUpgradeArray(route)}
                    disabled={sect.spiritStones < nextCost}
                    style={{
                      width: "100%", padding: "4px 0", borderRadius: 4, border: "1px solid var(--color-azurite)",
                      background: sect.spiritStones >= nextCost ? "var(--paper-light)" : "var(--paper-light)",
                      color: sect.spiritStones >= nextCost ? "var(--color-azurite)" : "var(--ink-light)",
                      fontSize: 10, cursor: sect.spiritStones >= nextCost ? "pointer" : "not-allowed",
                    }}>
                    {sect.spiritStones >= nextCost ? `升级 ${nextCost}💎` : `灵石不足 ${nextCost}💎`}
                  </button>
                ) : (
                  <div style={{ textAlign: "center", fontSize: 10, color: "var(--color-bamboo)", fontWeight: 600 }}>已满级</div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      </>)}

      {/* ── 加工（续） ── */}
      {sectTab === "crafting" && (<>

      {/* ── 装备锻造 ── */}
      <section className="sect-processing">
        <h3>⚔️ 装备锻造</h3>
        <div className="processing-grid">
          {(["farming", "study", "war"] as const).map((set) => {
            const setLabel = { farming: "🌾 种田流", study: "📖 刷题流", war: "⚔️ 攻城流" }[set];
            const items = EQUIPMENT_DEFS.filter((e) => e.set === set);
            return (
              <div key={set} className="processing-item">
                <div className="processing-header">{setLabel}</div>
                {items.map((eq) => {
                  const owned = equipInventory.filter((id) => id === eq.id).length;
                  const canCraft = (!eq.craftCost.iron || sect.materials.iron >= (eq.craftCost.iron || 0)) &&
                    (!eq.craftCost.equip || sect.materials.equip >= (eq.craftCost.equip || 0)) &&
                    (!eq.craftCost.spiritStones || sect.spiritStones >= (eq.craftCost.spiritStones || 0));
                  const costStr = [
                    eq.craftCost.iron ? `⛏${eq.craftCost.iron}` : "",
                    eq.craftCost.equip ? `⚔️${eq.craftCost.equip}` : "",
                    eq.craftCost.spiritStones ? `💎${eq.craftCost.spiritStones}` : "",
                  ].filter(Boolean).join(" ");
                  return (
                    <div key={eq.id} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <span>{eq.icon}</span>
                      <div style={{ flex: 1, fontSize: 12 }}>
                        <div style={{ fontWeight: 600 }}>{eq.name}</div>
                        <div style={{ color: "var(--ink-tip-light)", fontSize: 10 }}>{costStr}</div>
                      </div>
                      <span style={{ fontSize: 10, color: "var(--ink-light)" }}>×{owned}</span>
                      <button className="btn-small" onClick={() => handleCraftEquipItem(eq.id)}
                        disabled={!canCraft} style={{ fontSize: 10 }}>锻造</button>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </section>
      </>)}

      {/* ── 管理（续） ── */}
      {sectTab === "manage" && (<>

      {/* ── 宗门官职委任 ── */}
      <section className="sect-processing">
        <h3>👑 宗门官职</h3>
        <p style={{ fontSize: 11, color: "var(--ink-tip-light)", marginBottom: 8 }}>委任高阶弟子担任官职，获得全局加成。任期7日，更换需消耗古籍×10</p>
        <div className="processing-grid" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
          {[
            { key: "master" as const, label: "掌门", icon: "👑", desc: "全宗门答题修为+15%、修炼灵石-10%", minLv: 9 },
            { key: "recruit" as const, label: "接引长老", icon: "🤝", desc: "每日免费刷新+2、高资质概率提升", minLv: 6 },
            { key: "pill" as const, label: "丹堂长老", icon: "💊", desc: "全宗门丹药产出+20%、炼丹耗材减免", minLv: 6 },
            { key: "deduce" as const, label: "推演长老", icon: "📖", desc: "静心研习掌握度全局+12%、日清加成叠+5%", minLv: 6 },
          ].map((pos) => {
            const currentId = sect.officers?.[pos.key];
            const allD = storage.getDisciples();
            const currentD = currentId ? allD.find((d) => d.id === currentId) : null;
            const eligible = allD.filter((d) => d.level >= pos.minLv && d.status === "idle" && !Object.values(sect.officers || {}).includes(d.id));
            return (
              <div key={pos.key} className="processing-item">
                <div className="processing-header">{pos.icon} {pos.label}</div>
                <div style={{ fontSize: 10, color: "var(--ink-tip-light)", marginBottom: 6 }}>{pos.desc}</div>
                {currentD ? (
                  <div style={{ fontSize: 12, padding: "4px 8px", background: "var(--paper-light)", borderRadius: 6, marginBottom: 6 }}>
                    👤 {currentD.name} ({getDiscipleRealmName(currentD.level)})
                    <button onClick={() => {
                      const updated = { ...sect, officers: { ...sect.officers, [pos.key]: undefined } };
                      saveAndUpdate(updated);
                    }}
                      style={{ marginLeft: 8, fontSize: 10, color: "var(--color-cinnabar)", background: "none", border: "none", cursor: "pointer" }}>
                      卸任
                    </button>
                  </div>
                ) : (
                  <div style={{ fontSize: 11, color: "#bbb", marginBottom: 6 }}>空缺</div>
                )}
                <div style={{ fontSize: 10, color: "var(--ink-light)" }}>
                  {eligible.slice(0, 3).map((d) => (
                    <span key={d.id} onClick={() => {
                      const updated = { ...sect, officers: { ...sect.officers, [pos.key]: d.id } };
                      saveAndUpdate(updated);
                    }}
                      style={{ display: "inline-block", padding: "2px 6px", margin: 2, borderRadius: 4, border: "1px solid #ddd", cursor: "pointer", fontSize: 10 }}>
                      {d.name}({getDiscipleRealmName(d.level)})
                    </span>
                  ))}
                  {eligible.length === 0 && <span style={{ color: "#bbb" }}>无空闲内门以上弟子</span>}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      </>)}

      {/* ── 地图 ── */}
      {sectTab === "map" && (<>
        <section className="sect-map-tab">
          <SectMapContent />
        </section>
      </>)}
    </div>
  );
}
