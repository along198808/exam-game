interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  icon?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmModal({
  open,
  title,
  message,
  confirmText = "确认",
  cancelText = "取消",
  icon = "⚠️",
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  return (
    <div className="breakthrough-overlay" onClick={onCancel} style={{ zIndex: 10000 }}>
      <div
        className="recruit-modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 380,
          textAlign: "center",
          padding: "28px 24px 20px",
        }}
      >
        <div style={{ fontSize: 36, marginBottom: 8 }}>{icon}</div>
        <div
          style={{
            fontSize: 16,
            fontWeight: 700,
            color: "var(--color-azurite)",
            marginBottom: 8,
          }}
        >
          {title}
        </div>
        <div
          style={{
            fontSize: 13,
            color: "var(--ink-tip-light)",
            lineHeight: 1.6,
            marginBottom: 20,
            whiteSpace: "pre-line",
          }}
        >
          {message}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={onConfirm}
            style={{
              flex: 1,
              padding: "10px 0",
              borderRadius: 8,
              border: "none",
              background: "linear-gradient(135deg, var(--gold), var(--cinnabar))",
              color: "#fff",
              fontSize: 14,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {confirmText}
          </button>
          <button
            onClick={onCancel}
            style={{
              flex: 1,
              padding: "10px 0",
              borderRadius: 8,
              border: "1px solid #ddd",
              background: "var(--paper-base)",
              color: "var(--ink-tip-light)",
              fontSize: 14,
              cursor: "pointer",
            }}
          >
            {cancelText}
          </button>
        </div>
      </div>
    </div>
  );
}
