import { useNavigate } from "react-router-dom";
import { storage } from "../storage/LocalStorage";
import SectMapContent from "../components/SectMapContent";

export default function SectMapPage() {
  const navigate = useNavigate();
  const sect = storage.getSectState();

  return (
    <div className="sectmap-page">
      <div className="sectmap-header">
        <button className="btn-back" onClick={() => navigate("/sect")}>← 宗门</button>
        <h2>🗺 宗门地图</h2>
        <span className="sect-stones">💎 {sect.spiritStones}</span>
      </div>
      <SectMapContent />
    </div>
  );
}
