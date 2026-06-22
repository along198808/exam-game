import { SPECIAL_TYPE_LABELS } from "../data/types";

interface Props {
  specialType: string;
  size?: number;
}

export default function SpecialBadge({ specialType, size = 18 }: Props) {
  const info = SPECIAL_TYPE_LABELS[specialType];
  if (!info || !info.icon) return null;

  return (
    <span
      title={
        specialType === "tianjiao" ? "⭐ 轮回天骄：掌握专属天骄词条，激活后获得独特技能和战力加成" :
        specialType === "qicai" ? "🔮 职场奇才：天生双特长 + 联动词条，入职即具备过人才能" :
        specialType === "transmigrator" ? "🌀 转世者：携带前世记忆重生，拥有隐藏天赋" :
        info.label
      }
      style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        width: size, height: size, borderRadius: "50%",
        background: info.color + "22",
        border: `1px solid ${info.color}`,
        fontSize: size - 4, lineHeight: 1,
        cursor: "help",
        flexShrink: 0,
      }}
    >
      {info.icon}
    </span>
  );
}
