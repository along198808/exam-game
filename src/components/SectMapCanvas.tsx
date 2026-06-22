import { useRef, useEffect, useCallback } from "react";
import type { PlacedBuilding, Disciple } from "../data/types";
import { GRID_ROWS, GRID_COLS, getUnlockedGridRows } from "../data/types";

/* ── Sprite file mapping ── */
const SPRITE_MAP: Record<string, string> = {
  sectHall: "/textures/building_yishiting.png",
  spiritField: "/textures/building_lingtian.png",
  library: "/textures/building_cangjingge.png",
  alchemyRoom: "/textures/building_liandanfang.png",
  trainingGround: "/textures/building_yanwuchang.png",
  forge: "/textures/building_lianqishi.png",
  questHall: "/textures/building_cangjingge.png",  // reuse scripture library
  vault: "/textures/building_julingzhen.png",       // reuse spirit array
};

/* ── Config ── */
const CELL_W = 72;   // isometric cell width (2:1 → height = CELL_W/2)
const CELL_H = 36;
const SPRITE_W = 100; // target sprite display width on canvas
const SPRITE_H = 100; // target sprite display height
const CANVAS_PAD_X = 60;
const CANVAS_PAD_Y = 40;

// Minimal ground tile pattern (CSS grid overlay — no separate tile sheet needed)
const GROUND_COLOR = "#EAE6D9";
const GRID_LINE_COLOR = "rgba(176,168,152,0.25)";

/* ── Helpers ── */

/** Convert grid position to isometric canvas pixel (center of a cell) */
function gridToIso(col: number, row: number): { x: number; y: number } {
  const x = (col - row) * (CELL_W / 2);
  const y = (col + row) * (CELL_H / 2);
  return { x, y };
}

/** Convert grid position to isometric pixel for a building's top-left anchor
 *  (building occupies 2×2 cells → render from its isometric top corner) */
function buildingAnchor(col: number, row: number): { x: number; y: number } {
  // The building occupies 2×2 cells. We place the sprite so its bottom-center
  // aligns with the isometric center of the 2×2 block.
  const cx = (col + 1 - row - 1) * (CELL_W / 2);  // center of 2×2 block
  const cy = (col + 1 + row + 1) * (CELL_H / 2);
  return { x: cx - SPRITE_W / 2, y: cy - SPRITE_H + 10 };
}

/** Get sprite file path for a building type */
function getSpritePath(buildingType: string): string {
  return SPRITE_MAP[buildingType] || "/textures/building_shanmen.png";
}

/** Check if a grid cell is occupied by any building */
function isCellOccupied(col: number, row: number, buildings: PlacedBuilding[]): boolean {
  for (const b of buildings) {
    if (col >= b.gridX && col < b.gridX + b.width &&
        row >= b.gridY && row < b.gridY + b.height) return true;
  }
  return false;
}

/** Check if placing is valid at (col, row) for a 2×2 building */
function canPlaceBuilding(col: number, row: number, buildings: PlacedBuilding[], unlockedRows: number): boolean {
  if (row < 0 || col < 0 || row + 2 > unlockedRows || col + 2 > GRID_COLS) return false;
  for (const b of buildings) {
    if (row < b.gridY + b.height && row + 2 > b.gridY &&
        col < b.gridX + b.width && col + 2 > b.gridX) return false;
  }
  return true;
}

/* ── Props ── */
interface Props {
  sectLevel: number;
  placedBuildings: PlacedBuilding[];
  disciples: Disciple[];
  placing: string | null;                // building type being placed
  selectedBuilding: string | null;       // selected building instance id
  onSelectBuilding: (id: string | null) => void;
  onPlaceBuilding: (row: number, col: number) => void;
  onHoverCell?: (row: number, col: number) => void;
}

/* ── Component ── */
export default function SectMapCanvas({
  sectLevel, placedBuildings, disciples, placing, selectedBuilding,
  onSelectBuilding, onPlaceBuilding, onHoverCell,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spritesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const hoverRef = useRef<{ row: number; col: number } | null>(null);

  const unlockedRows = getUnlockedGridRows(sectLevel);

  // Preload sprites
  useEffect(() => {
    const types = new Set(placedBuildings.map((b) => b.buildingType));
    if (placing) types.add(placing);
    // Also load sprites for all possible building types
    Object.keys(SPRITE_MAP).forEach((t) => types.add(t));

    types.forEach((t) => {
      const path = getSpritePath(t);
      if (spritesRef.current.has(path)) return;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = path;
      spritesRef.current.set(path, img);
    });
  }, [placedBuildings, placing]);

  // Render
  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;

    // ── Background ──
    ctx.fillStyle = GROUND_COLOR;
    ctx.fillRect(0, 0, W, H);

    // ── Isometric grid ──
    ctx.save();
    ctx.translate(W / 2 + CANVAS_PAD_X, CANVAS_PAD_Y);

    // Draw ground tiles (diamond grid)
    ctx.strokeStyle = GRID_LINE_COLOR;
    ctx.lineWidth = 0.5;

    for (let row = 0; row < unlockedRows; row += 2) {
      for (let col = 0; col < GRID_COLS; col += 2) {
        const { x, y } = buildingAnchor(col, row);
        const bx = x + SPRITE_W / 2;
        const by = y + SPRITE_H - 10;

        // Draw diamond representing the 2×2 building footprint
        ctx.beginPath();
        ctx.moveTo(bx, by - CELL_H);
        ctx.lineTo(bx + CELL_W, by);
        ctx.lineTo(bx, by + CELL_H);
        ctx.lineTo(bx - CELL_W, by);
        ctx.closePath();
        ctx.fillStyle = "rgba(200,196,184,0.3)";
        ctx.fill();
        ctx.stroke();
      }
    }

    // ── Render placed buildings ──
    for (const b of placedBuildings) {
      const path = getSpritePath(b.buildingType);
      const img = spritesRef.current.get(path);
      if (!img || !img.complete) continue;

      const { x: sx, y: sy } = buildingAnchor(b.gridX, b.gridY);

      // Level glow
      if (b.level >= 2) {
        const glowAlpha = (b.level - 1) * 0.2;
        ctx.save();
        ctx.shadowColor = "rgba(243,194,122,0.6)";
        ctx.shadowBlur = 8 + b.level * 4;
        ctx.globalAlpha = glowAlpha;
        ctx.drawImage(img, sx - 4, sy - 4, SPRITE_W + 8, SPRITE_H + 8);
        ctx.restore();
      }

      ctx.drawImage(img, sx, sy, SPRITE_W, SPRITE_H);

      // Level badge
      const badgeColors = ["", "#A89070", "#6A8A5A", "#D4A050", "#5A7A90", "#C08050"];
      ctx.fillStyle = badgeColors[b.level] || "#A89070";
      ctx.beginPath();
      ctx.arc(sx + SPRITE_W - 10, sy + 12, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FFF";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${b.level}`, sx + SPRITE_W - 10, sy + 12);

      // Building name
      ctx.fillStyle = "#4A3D30";
      ctx.font = "11px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(b.name, sx + SPRITE_W / 2, sy - 4);

      // Garrison badge
      const garrison = disciples.find((d) => d.id === b.garrisonDiscipleId);
      if (garrison) {
        ctx.fillStyle = "rgba(90,138,90,0.85)";
        ctx.beginPath();
        ctx.arc(sx + 14, sy + 14, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#FFF";
        ctx.font = "10px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("🛡", sx + 14, sy + 15);
      }

      // Selection highlight
      if (selectedBuilding === b.id) {
        ctx.save();
        ctx.strokeStyle = "#C08050";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(sx - 4, sy - 4, SPRITE_W + 8, SPRITE_H + 8);
        ctx.restore();
      }
    }

    // ── Place preview ──
    if (placing && hoverRef.current) {
      const { row, col } = hoverRef.current;
      const valid = canPlaceBuilding(col, row, placedBuildings, unlockedRows);
      const { x: sx, y: sy } = buildingAnchor(col, row);

      ctx.save();
      ctx.globalAlpha = 0.5;
      const previewPath = getSpritePath(placing);
      const previewImg = spritesRef.current.get(previewPath);
      if (previewImg?.complete) {
        ctx.drawImage(previewImg, sx, sy, SPRITE_W, SPRITE_H);
      } else {
        ctx.fillStyle = valid ? "rgba(79,112,65,0.3)" : "rgba(158,43,37,0.3)";
        ctx.fillRect(sx, sy, SPRITE_W, SPRITE_H);
      }

      ctx.strokeStyle = valid ? "#4F7041" : "#9E2B25";
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, sy, SPRITE_W, SPRITE_H);
      ctx.restore();
    }

    // ── Locked area overlay ──
    if (unlockedRows < GRID_ROWS) {
      ctx.save();
      for (let row = unlockedRows; row < GRID_ROWS; row += 2) {
        for (let col = 0; col < GRID_COLS; col += 2) {
          const { x: sx, y: sy } = buildingAnchor(col, row);
          ctx.fillStyle = "rgba(200,190,170,0.6)";
          ctx.fillRect(sx, sy, SPRITE_W, SPRITE_H);
          ctx.fillStyle = "#AAA";
          ctx.font = "11px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          if (row === unlockedRows && col === 0) {
            ctx.fillText("🔒 议事厅Lv.2解锁", sx + SPRITE_W / 2, sy + SPRITE_H / 2);
          }
        }
      }
      ctx.restore();
    }

    ctx.restore(); // restore translate
  }, [sectLevel, placedBuildings, disciples, placing, selectedBuilding, unlockedRows]);

  useEffect(() => {
    render();
  }, [render]);

  // Resize handling
  useEffect(() => {
    const handleResize = () => render();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [render]);

  // Mouse interaction
  const getGridFromMouse = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    // Convert to isometric space
    const isoX = mx - (rect.width / 2 + CANVAS_PAD_X);
    const isoY = my - CANVAS_PAD_Y;

    // Convert isometric to grid (approximate)
    // isoX = (col - row) * (CELL_W/2)
    // isoY = (col + row) * (CELL_H/2)
    const col = (isoX / (CELL_W / 2) + isoY / (CELL_H / 2)) / 2;
    const row = (isoY / (CELL_H / 2) - isoX / (CELL_W / 2)) / 2;

    // Round to nearest 2 (since buildings are 2×2)
    const snapCol = Math.round(col / 2) * 2;
    const snapRow = Math.round(row / 2) * 2;

    if (snapCol < 0 || snapCol >= GRID_COLS || snapRow < 0 || snapRow >= GRID_ROWS) return null;
    return { row: snapRow, col: snapCol };
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const grid = getGridFromMouse(e);
    hoverRef.current = grid;
    if (onHoverCell && grid) {
      onHoverCell(grid.row, grid.col);
    }
    render();
  }, [getGridFromMouse, onHoverCell, render]);

  const handleClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const grid = getGridFromMouse(e);
    if (!grid) return;

    // If in placing mode, try to place
    if (placing) {
      onPlaceBuilding(grid.row, grid.col);
      return;
    }

    // Otherwise, select building at this position
    const clicked = placedBuildings.find((b) =>
      grid.col >= b.gridX && grid.col < b.gridX + b.width &&
      grid.row >= b.gridY && grid.row < b.gridY + b.height
    );
    onSelectBuilding(clicked?.id || null);
  }, [placing, placedBuildings, onPlaceBuilding, onSelectBuilding, getGridFromMouse]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: "100%",
        height: 600,
        display: "block",
        cursor: placing ? "crosshair" : "pointer",
        borderRadius: 4,
        border: "1px solid var(--ink-border-thin)",
      }}
      onMouseMove={handleMouseMove}
      onClick={handleClick}
      onMouseLeave={() => {
        hoverRef.current = null;
        render();
      }}
    />
  );
}
