import { useState } from "react";
import { SHOP_ITEMS, canBuyShopItem, buyShopItem } from "../data/types";
import type { ShopItem } from "../data/types";
import { storage } from "../storage/LocalStorage";

interface Props {
  onClose: () => void;
}

export default function ShopModal({ onClose }: Props) {
  const [msg, setMsg] = useState("");
  const [refresh, setRefresh] = useState(0);

  const sect = storage.getSectState();
  const stones = sect.spiritStones;

  const handleBuy = (item: ShopItem) => {
    const result = buyShopItem(item, stones);
    setMsg(result.msg);
    if (result.success) {
      // 刷新灵石显示
      const s = storage.getSectState();
      s.spiritStones -= item.price;
      storage.saveSectState(s);
    }
    setRefresh((r) => r + 1);
    setTimeout(() => setMsg(""), 2500);
  };

  return (
    <div className="breakthrough-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 440, textAlign: "center", padding: "14px 16px", maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 24, marginBottom: 1 }}>🏪</div>
        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 2 }}>游商店铺</div>
        <div style={{ fontSize: 10, color: "var(--ink-tip-light)", marginBottom: 8 }}>
          💎 {stones} 灵石 · 每日限购商品每日刷新
        </div>

        <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4, marginBottom: 6 }}>
          {SHOP_ITEMS.map((item) => {
            const affordable = stones >= item.price;
            const inStock = canBuyShopItem(item);
            return (
              <div key={item.id} style={{
                display: "flex", alignItems: "center", gap: 6, padding: "6px 8px",
                borderRadius: 6, border: "1px solid var(--ink-border-thin)",
                background: "var(--paper-light)", fontSize: 11, opacity: inStock ? 1 : 0.5,
              }}>
                <span style={{ fontSize: 18 }}>{item.icon}</span>
                <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                  <div style={{ fontWeight: 600 }}>{item.name}</div>
                  <div style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>{item.description}</div>
                </div>
                <div style={{ textAlign: "right", minWidth: 60 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: affordable ? "var(--color-cinnabar)" : "var(--ink-tip-light)" }}>
                    💎{item.price}
                  </div>
                  {item.dailyLimit > 0 && (
                    <div style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>
                      限{item.dailyLimit}/日
                    </div>
                  )}
                </div>
                <button onClick={() => handleBuy(item)}
                  disabled={!affordable || !inStock}
                  style={{
                    padding: "4px 10px", borderRadius: 4, border: "none",
                    background: affordable && inStock ? "var(--color-azurite)" : "#ccc",
                    color: "#fff", fontSize: 10, cursor: affordable && inStock ? "pointer" : "not-allowed",
                    whiteSpace: "nowrap",
                  }}>
                  {inStock ? "购买" : "售罄"}
                </button>
              </div>
            );
          })}
        </div>

        {msg && <div style={{ fontSize: 10, color: msg.includes("✅") ? "var(--color-bamboo)" : "var(--color-cinnabar)", marginBottom: 4 }}>{msg}</div>}
        <button onClick={onClose}
          style={{ padding: "5px", borderRadius: 5, border: "1px solid var(--ink-border-thin)", background: "var(--paper-base)", color: "var(--ink-tip-light)", fontSize: 11, cursor: "pointer" }}>
          关闭
        </button>
      </div>
    </div>
  );
}
