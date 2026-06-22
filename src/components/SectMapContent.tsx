import { useState } from "react";
import { storage } from "../storage/LocalStorage";
import { GRID_ROWS, GRID_COLS, getActiveBonuses, getGarrisonBonus, getUnlockedGridRows, getTrait } from "../data/types";
import type { PlacedBuilding, BuildingId, Disciple } from "../data/types";
import DiscipleDots from "./DiscipleDots";

const BUILDING_MENU: { id: BuildingId | "sectHall" | "spiritField" | "forge"; name: string; icon: string; cost: number; desc: string; effect: string; unique: boolean }[] = [
  { id: "sectHall", name: "议事厅", icon: "🏛️", cost: 0, unique: true, desc: "宗门管理核心，所有弟子听令于此", effect: "宗门等级所需；相邻藏经阁→免费刷新+1/天" },
  { id: "spiritField", name: "灵田", icon: "🌾", cost: 0, unique: false, desc: "种植灵草，是丹药炼制的基础原料来源", effect: "每级每日产出灵草×3；相邻炼丹房→炼丹耗材-10%" },
  { id: "library", name: "藏经阁", icon: "📖", cost: 50, unique: false, desc: "典藏经书，加速修行感悟", effect: "每级答题修为+10%·体力恢复+3/天；相邻演武场→挂机修为+15%" },
  { id: "alchemyRoom", name: "炼丹房", icon: "🧪", cost: 30, unique: false, desc: "炼制灵丹，每日产出灵石", effect: "每级每日灵石+5；相邻炼器阁→配方解锁+10%" },
  { id: "trainingGround", name: "演武场", icon: "🗡️", cost: 40, unique: false, desc: "切磋修炼，突破连击极限", effect: "每级连击奖励上限+1" },
  { id: "forge", name: "炼器阁", icon: "🔨", cost: 60, unique: false, desc: "打造装备，强化弟子战力", effect: "每级装备强化+2%；相邻炼丹房→炼丹消耗修为-15%" },
  { id: "questHall", name: "题库楼", icon: "📚", cost: 50, unique: false, desc: "典藏各科真题，每日产出古籍", effect: "每级每日古籍+1" },
  { id: "vault", name: "宗门宝库", icon: "🏦", cost: 80, unique: false, desc: "储藏灵石与珍稀资源", effect: "每级灵石存储上限+500，每日灵石+5" },
];

// Path A: 轻量化图标替换 — 有PNG/SVG素材的建筑映射到图片
const BUILDING_TEXTURES: Partial<Record<string, string>> = {
  // 用户提供的PNG素材
  sectHall: "/textures/building_yishiting_new.png",
  alchemyRoom: "/textures/building_liandanfang_new.png",
  forge: "/textures/building_lianqishi_new.png",
  trainingGround: "/textures/building_yanwuchang_new.png",
  vault: "/textures/building_vault_new.png",
  // 设计师手绘SVG素材
  spiritField: "/textures/building_lingtian_new.svg",
  library: "/textures/building_cangjingge_new.svg",
};

const LEVEL_NAMES = ["", "凡阶", "黄阶", "玄阶", "地阶", "天阶"];
const LEVEL_COLORS = ["", "var(--ink-light)", "var(--color-bamboo)", "var(--color-cinnabar)", "var(--color-purple-muted)", "var(--color-gold-light)"];
const LEVEL_BG = ["", "#f5f0eb", "#f0f5eb", "#fef5ee", "#f3eeff", "#fef8e8"];
const LEVEL_ICON = ["", "🪨", "🧱", "🏛️", "🏯", "✨"];

function isOccupied(row: number, col: number, buildings: PlacedBuilding[]): boolean {
  for (const b of buildings) {
    if (row >= b.gridY && row < b.gridY + b.height && col >= b.gridX && col < b.gridX + b.width) return true;
  }
  return false;
}

function canPlaceAt(row: number, col: number, buildings: PlacedBuilding[], unlockedRows: number): boolean {
  if (row < 0 || col < 0 || row + 2 > unlockedRows || col + 2 > GRID_COLS) return false;
  for (const b of buildings) {
    if (row < b.gridY + b.height && row + 2 > b.gridY && col < b.gridX + b.width && col + 2 > b.gridX) return false;
  }
  return true;
}

export default function SectMapContent() {
  const [sect, setSect] = useState(() => storage.getSectState());
  const [disciples, setDisciples] = useState<Disciple[]>(() => storage.getDisciples());
  const [placing, setPlacing] = useState<BuildingId | "sectHall" | "spiritField" | "forge" | null>(null);
  const [selectedBuilding, setSelectedBuilding] = useState<string | null>(null);
  const [showPicker, setShowPicker] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [hoverCell, setHoverCell] = useState<{ row: number; col: number } | null>(null);
  const [selectedDisciple, setSelectedDisciple] = useState<Disciple | null>(null);

  const save = (s: typeof sect) => { setSect(s); storage.saveSectState(s); };

  const getAvailableForGarrison = () => {
    const allDisciples = storage.getDisciples();
    const alreadyStationed = new Set(sect.placedBuildings.map((b) => b.garrisonDiscipleId).filter(Boolean) as string[]);
    return allDisciples.filter((d) => d.status === "idle" && !alreadyStationed.has(d.id));
  };

  const getGarrisonDisciple = (buildingId: string): Disciple | undefined => {
    const allDisciples = storage.getDisciples();
    const b = sect.placedBuildings.find((pb) => pb.id === buildingId);
    if (!b?.garrisonDiscipleId) return undefined;
    return allDisciples.find((d) => d.id === b.garrisonDiscipleId);
  };

  const handleAssignGarrison = (buildingId: string, discipleId: string) => {
    const s = { ...sect, placedBuildings: sect.placedBuildings.map((b) => b.id === buildingId ? { ...b, garrisonDiscipleId: discipleId } : b) };
    save(s);
    const ds = storage.getDisciples();
    const updated = ds.map((d: any) => d.id === discipleId ? { ...d, garrisonBuilding: s.placedBuildings.find((b) => b.id === buildingId)?.buildingType } : d);
    storage.saveDisciples(updated);
    setMessage(`✅ ${ds.find((x: any) => x.id === discipleId)?.name} 已派驻`);
    setTimeout(() => setMessage(""), 2000);
  };

  const handleRemoveGarrison = (buildingId: string) => {
    const b = sect.placedBuildings.find((pb) => pb.id === buildingId);
    const discipleId = b?.garrisonDiscipleId;
    const s = { ...sect, placedBuildings: sect.placedBuildings.map((b) => b.id === buildingId ? { ...b, garrisonDiscipleId: undefined } : b) };
    save(s);
    if (discipleId) {
      const ds = storage.getDisciples();
      storage.saveDisciples(ds.map((d: any) => d.id === discipleId ? { ...d, garrisonBuilding: undefined } : d));
    }
    setMessage("🔄 弟子已撤离");
    setTimeout(() => setMessage(""), 2000);
  };

  const tryPlace = (row: number, col: number) => {
    if (!placing) return;
    const def = BUILDING_MENU.find((b) => b.id === placing);
    if (!def) return;
    if (def.cost > sect.spiritStones) { setMessage("灵石不足！"); return; }
    if (!canPlaceAt(row, col, sect.placedBuildings, getUnlockedGridRows(sect.level))) { setMessage("位置无效或已被占用！"); return; }
    if (def.unique && sect.placedBuildings.some((b) => b.buildingType === placing)) { setMessage(`${def.name} 只能建造一座！`); setTimeout(() => setMessage(""), 2000); return; }
    const newB: PlacedBuilding = {
      id: `bld_${Date.now()}`, buildingType: placing as any, name: def.name, icon: def.icon,
      gridX: col, gridY: row, width: 2, height: 2, level: 1, appearance: 1,
    };
    save({ ...sect, spiritStones: sect.spiritStones - def.cost, placedBuildings: [...sect.placedBuildings, newB] });
    setPlacing(null);
    setMessage(`${def.name} 建造完成！`);
    setTimeout(() => setMessage(""), 2000);
  };

  const tryUpgrade = (id: string) => {
    save({ ...sect, placedBuildings: sect.placedBuildings.map((b) => {
      if (b.id !== id || b.level >= 5) return b;
      const cost = b.level * 40;
      if (sect.spiritStones < cost) { setMessage("灵石不足！"); return b; }
      setMessage(`${b.name} 升至 ${LEVEL_NAMES[b.level + 1]}！`);
      setTimeout(() => setMessage(""), 2000);
      return { ...b, level: b.level + 1, appearance: b.level + 1 };
    }) });
  };

  const tryRemove = (id: string) => {
    save({ ...sect, placedBuildings: sect.placedBuildings.filter((b) => b.id !== id) });
  };

  const cellOccupant: (PlacedBuilding | null)[] = Array.from({ length: GRID_ROWS * GRID_COLS }, (_, idx) => {
    const row = Math.floor(idx / GRID_COLS);
    const col = idx % GRID_COLS;
    for (const b of sect.placedBuildings) {
      if (b.gridX === col && b.gridY === row && b.width === 2 && b.height === 2) return b;
    }
    return null;
  });

  const builtTypes = new Set(sect.placedBuildings.map((b) => b.buildingType));

  return (
    <>
      {message && <div className="sect-toast success">{message}</div>}

      {/* 弟子活动信息 */}
      {(() => {
        const allD = storage.getDisciples();
        const outer = allD.filter((d) => d.rank === "outer");
        const inner = allD.filter((d) => d.rank === "inner" && d.status === "idle" && !sect.placedBuildings.some((b) => b.garrisonDiscipleId === d.id));
        const core = allD.filter((d) => d.rank === "core");
        const elders = allD.filter((d) => d.rank === "elder");
        const stationed = sect.placedBuildings.filter((b) => b.garrisonDiscipleId).length;
        const handleAutoAssign = () => {
          if (inner.length === 0) { setMessage("无空闲内门弟子"); setTimeout(() => setMessage(""), 2000); return; }
          const unstaffed = sect.placedBuildings.filter((b) => !b.garrisonDiscipleId);
          if (unstaffed.length === 0) { setMessage("所有建筑已有弟子驻守"); setTimeout(() => setMessage(""), 2000); return; }
          let s = { ...sect };
          let assigned = 0;
          for (let i = 0; i < unstaffed.length && i < inner.length; i++) {
            s.placedBuildings = s.placedBuildings.map((b) => b.id === unstaffed[i].id ? { ...b, garrisonDiscipleId: inner[i].id } : b);
            assigned++;
          }
          save(s);
          setMessage(`✅ 已指派 ${assigned} 名内门弟子驻守`);
          setTimeout(() => setMessage(""), 2000);
        };
        return (
          <div style={{ display: "flex", gap: 12, padding: "6px 10px", background: "var(--paper-light)", borderRadius: 8, marginBottom: 10, fontSize: 11, color: "var(--ink-tip-light)", flexWrap: "wrap", alignItems: "center" }}>
            {outer.length > 0 && <span>🌾 外门{outer.length}人在灵田劳作</span>}
            {inner.length > 0 && <span>📋 内门{inner.length}人待指派</span>}
            {inner.length > 0 && <button className="btn-small" onClick={handleAutoAssign} style={{ fontSize: 10, padding: "2px 8px" }}>一键指派</button>}
            {core.length > 0 && <span>🏛️ 核心{core.length}人</span>}
            {elders.length > 0 && <span>👑 长老{elders.length}人</span>}
            {stationed > 0 && <span>🛡️ 已驻守{stationed}座建筑</span>}
            {allD.length === 0 && <span>暂无弟子，快去招募</span>}
          </div>
        );
      })()}

      {/* Building palette */}
      <div className="sectmap-palette">
        {BUILDING_MENU.map((def) => {
          const canBuild = def.cost <= sect.spiritStones && (!def.unique || !builtTypes.has(def.id as any));
          return (
            <button key={def.id} className={`palette-btn ${placing === def.id ? "active" : ""}`}
              onClick={() => setPlacing(def.id === placing ? null : def.id)} disabled={!canBuild} title={def.effect}>
              {def.icon} {def.name}{def.cost > 0 ? ` ${def.cost}💎` : ""}
              {def.unique && (builtTypes.has(def.id as any) ? " ✅" : "")}
            </button>
          );
        })}
      </div>

      {/* Effect tooltip */}
      {placing && (() => {
        const def = BUILDING_MENU.find((b) => b.id === placing);
        if (!def) return null;
        return (
          <div className="sectmap-tip">
            <strong>{def.icon} {def.name}</strong>
            <span style={{ fontSize: 11, color: "var(--ink-tip-light)", display: "block", marginTop: 2 }}>{def.desc}</span>
            <span style={{ fontSize: 11, color: "var(--color-azurite)", display: "block", marginTop: 2 }}>效果：{def.effect}</span>
            <span style={{ fontSize: 11, color: "#639922", marginTop: 4, display: "block" }}>
              {def.unique ? "仅限1座" : "可建造多座"} · 2×2 占地
            </span>
          </div>
        );
      })()}

      {/* Grid with roaming dots */}
      <div style={{ position: "relative" }}>
        <div className="sectmap-grid" style={{ gridTemplateColumns: `repeat(${GRID_COLS}, 1fr)` }}>
          {Array.from({ length: GRID_ROWS * GRID_COLS }).map((_, idx) => {
            const row = Math.floor(idx / GRID_COLS);
            const col = idx % GRID_COLS;
            const unlockedRows = getUnlockedGridRows(sect.level);
            const isLocked = row >= unlockedRows;

            if (isLocked) {
              const isFirstLocked = row === unlockedRows && col === 0;
              return (
                <div key={idx} className="grid-cell locked"
                  style={{ gridColumn: `${col + 1} / span 1`, gridRow: `${row + 1} / span 1`, background: "#f5f0eb", border: "1px dashed #ddd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, color: "#ccc" }}>
                  {isFirstLocked && <span style={{ writingMode: "vertical-lr", fontSize: 11, color: "#aaa" }}>🔒议事厅Lv.2解锁</span>}
                </div>
              );
            }

            const building = cellOccupant[idx];
            if (!building && isOccupied(row, col, sect.placedBuildings)) return null;

            if (building) {
              const lvlColor = LEVEL_COLORS[building.level] || "#ccc";
              const lvlBg = LEVEL_BG[building.level] || "#fff";
              const lvlIcon = LEVEL_ICON[building.level] || "🏚️";
              const bldDef = BUILDING_MENU.find((b) => b.id === building.buildingType);
              const garrison = getGarrisonDisciple(building.id);
              const available = getAvailableForGarrison();
              return (
                <div key={idx} className={`grid-cell building ${selectedBuilding === building.id ? "selected" : ""} ${garrison ? "garrisoned" : ""}`}
                  style={{ gridColumn: `${col + 1} / span ${building.width}`, gridRow: `${row + 1} / span ${building.height}`, borderColor: lvlColor, background: lvlBg, boxShadow: building.level >= 3 ? `0 0 8px ${lvlColor}44` : "none" }}
                  onClick={() => setSelectedBuilding(building.id === selectedBuilding ? null : building.id)}>
                  {(() => {
                    const tex = BUILDING_TEXTURES[building.buildingType];
                    if (tex) return <img className="bld-img" src={tex} alt={building.name} />;
                    return <span className="bld-icon">{building.icon}</span>;
                  })()}
                  <span className="bld-name">{building.name}</span>
                  <span className="bld-level" style={{ color: lvlColor }}>{lvlIcon} {LEVEL_NAMES[building.level]}</span>
                  {garrison && (
                    <span className="bld-garrison-badge" title={`${garrison.name}驻守中`}>
                      {garrison.avatar}
                      <span style={{ fontSize: 9, marginLeft: 2, opacity: 0.8 }}>{garrison.name}</span>
                    </span>
                  )}
                  {selectedBuilding === building.id && (
                    <div className="bld-actions">
                      {building.level < 5 && <button className="btn-small" onClick={(e) => { e.stopPropagation(); tryUpgrade(building.id); }}>升级 ({building.level * 40}💎)</button>}
                      {garrison ? (
                        <button className="btn-small btn-danger" disabled style={{ opacity: 0.4, cursor: "not-allowed" }} title="有弟子驻守中，请先撤离再拆除">无法拆除</button>
                      ) : (
                        <button className="btn-small btn-danger" onClick={(e) => { e.stopPropagation(); tryRemove(building.id); }}>拆除</button>
                      )}
                      {garrison ? (
                        <>
                          <button className="btn-small" onClick={(e) => { e.stopPropagation(); if (confirm(`确定将 ${garrison.name} 从${building.name}撤离？`)) handleRemoveGarrison(building.id); }}
                            style={{ borderColor: "var(--color-cinnabar)", color: "var(--color-cinnabar)" }}>🚫 撤离{garrison.name}</button>
                          {(() => { const bonus = getGarrisonBonus(building, storage.getDisciples()); if (bonus.multiplier > 1) return <div className="bld-adjacency"><span style={{ fontSize: 10, color: "#5a8a3a" }}>⚡ {bonus.reason}</span></div>; return null; })()}
                        </>
                      ) : (
                        <>
                          <button className="btn-small" onClick={(e) => { e.stopPropagation(); setShowPicker(showPicker === building.id ? null : building.id); }}
                            style={{ borderColor: "var(--color-azurite)", color: "var(--color-azurite)" }}>🛡️ 派驻弟子</button>
                          {showPicker === building.id && available.length > 0 && (
                            <div className="bld-picker" style={{ display: "flex", flexWrap: "wrap", gap: 3, marginTop: 4, padding: 6, background: "var(--paper-light)", borderRadius: 6 }}>
                              {available.map((d) => (
                                <button key={d.id} className="btn-small" onClick={(e) => { e.stopPropagation(); handleAssignGarrison(building.id, d.id); setShowPicker(null); }}
                                  title={`资质${d.talent} Lv.${d.level} · ${d.specialties?.join("/") || "无特长"}`}
                                  style={{ borderColor: "var(--color-azurite)", color: "var(--color-azurite)", fontSize: 10, padding: "3px 6px", textAlign: "left" }}>
                                  {d.avatar} {d.name}
                                  <span style={{ display: "block", fontSize: 8, color: "var(--ink-tip-light)", marginTop: 1 }}>⭐{d.talent} Lv.{d.level} {d.specialties?.join("/") || ""} {d.trait ? `✨${d.trait}` : ""}</span>
                                </button>
                              ))}
                            </div>
                          )}
                          {showPicker === building.id && available.length === 0 && <div style={{ fontSize: 10, color: "var(--ink-light)", marginTop: 4 }}>暂无可用空闲弟子</div>}
                        </>
                      )}
                      {bldDef && <span className="bld-effect-desc">{bldDef.effect}</span>}
                      <span style={{ display: "block", fontSize: 9, color: "var(--ink-light)", marginTop: 2 }}>🏛️ 单座驻守1人 · 重复建造可扩充</span>
                      {(() => { const bonuses = getActiveBonuses(building, sect.placedBuildings); if (bonuses.length === 0) return null; return (
                        <div className="bld-adjacency"><span style={{ fontSize: 10, color: "var(--color-azurite)", fontWeight: 600 }}>🔗 相邻加成:</span>{bonuses.map((b, i) => <span key={i} style={{ fontSize: 10, color: b.startsWith("⚠️") ? "var(--color-cinnabar)" : "#5a8a3a" }}>{b}</span>)}</div>
                      ); })()}
                    </div>
                  )}
                </div>
              );
            }

            const isValid = placing ? canPlaceAt(row, col, sect.placedBuildings, unlockedRows) : false;
            const isHovered = hoverCell?.row === row && hoverCell?.col === col;
            let cellClass = "grid-cell empty";
            if (placing) cellClass += " placable";
            if (isHovered && isValid) cellClass += " preview-valid";
            if (isHovered && !isValid) cellClass += " preview-invalid";
            return (
              <div key={idx} className={cellClass}
                onClick={() => { if (placing && isValid) tryPlace(row, col); }}
                onMouseEnter={() => setHoverCell({ row, col })}
                onMouseLeave={() => setHoverCell(null)}>
                {placing && isValid && isHovered && (
                  <span className="place-preview" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(90,138,58,0.15)", border: "2px solid #5a8a3a", borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <span style={{ fontSize: 24, opacity: 0.5 }}>⊞</span>
                  </span>
                )}
                {placing && !isValid && isHovered && <span style={{ fontSize: 10, color: "#c62828", textAlign: "center" }}>⛔</span>}
                {!placing && <span style={{ fontSize: 10, color: "#ccc" }}>{row},{col}</span>}
              </div>
            );
          })}
        </div>
        <DiscipleDots disciples={[...disciples].sort((a,b)=>{const o={tianjiao:0,qicai:1,normal:2};return(o[a.specialType]??2)-(o[b.specialType]??2);})} onDiscipleClick={setSelectedDisciple} />
      </div>

      {/* ── 弟子信息弹窗 ── */}
      {selectedDisciple && (() => {
        const d = selectedDisciple;
        const rankLabel: Record<string, string> = { outer: "外门", inner: "内门", core: "核心", elder: "长老" };
        return (
          <div className="card-base" style={{ marginTop: 12, padding: 12, display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ fontSize: 28 }}>
              {d.avatar && d.avatar.startsWith("/") ? <img src={d.avatar} alt={d.name} style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover" }} /> : d.avatar}
            </span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ink-title-heavy)" }}>
                {d.name}
                <span style={{ marginLeft: 6, fontSize: 11, color: "var(--ink-tip-light)" }}>{rankLabel[d.rank] || d.rank} · 资质 {d.talent} · Lv.{d.level}</span>
              </div>
              <div style={{ fontSize: 11, color: "var(--ink-text-normal)", marginTop: 2 }}>
                {d.specialties?.length ? `特长: ${d.specialties.join("/")}` : "无特长"}
                {d.trait ? ` · ✨${getTrait(d.trait)?.name ?? d.trait}` : ""}
                {d.aptitudeElement ? ` · 灵根: ${d.aptitudeElement}` : ""}
              </div>
              <div style={{ fontSize: 10, color: "var(--ink-tip-light)", marginTop: 1 }}>
                {d.insight ? `悟性 ${d.insight}` : ""}{d.luck ? ` · 机缘 ${d.luck}` : ""}
              </div>
            </div>
            <button className="btn-small" onClick={() => setSelectedDisciple(null)} style={{ flexShrink: 0 }}>✕</button>
          </div>
        );
      })()}
    </>
  );
}
