import { useEffect, useState } from "react";
import { DEFAULTS, keyCombo, type Settings } from "./settings";

const SWATCHES = ["#facc15", "#f97316", "#ef4444", "#ec4899", "#8b5cf6", "#3b82f6", "#14b8a6", "#22c55e"];

type Props = { settings: Settings; onChange: (s: Settings) => void; onClose: () => void };

export function SettingsPanel({ settings: s, onChange, onClose }: Props) {
  const [recording, setRecording] = useState(false);
  const set = (patch: Partial<Settings>) => onChange({ ...s, ...patch });

  // Esc closes the panel wherever focus is (but cancels recording first).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !recording && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [recording, onClose]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="settings" role="dialog" aria-label="Settings">
        <div className="settings-head">
          <h2>Settings</h2>
          <button onClick={onClose} aria-label="Close settings">×</button>
        </div>

        <h3>Theme</h3>
        <div className="themes" role="radiogroup">
          {([
            ["light", "Light", "#ffffff", "#facc15"],
            ["dark", "Dark", "#121212", "#facc15"],
            ["custom", "Custom", s.customMode === "dark" ? "#121212" : "#ffffff", s.customAccent],
          ] as const).map(([id, label, bg, accent]) => (
            <button key={id} role="radio" aria-checked={s.theme === id} className={`theme ${s.theme === id ? "on" : ""}`} onClick={() => set({ theme: id })}>
              <span className="preview" style={{ background: bg }}>
                <span style={{ background: accent }} />
              </span>
              {label}
            </button>
          ))}
        </div>

        {s.theme === "custom" && (
          <>
            <h3>Background</h3>
            <div className="row">
              {(["light", "dark"] as const).map((m) => (
                <button key={m} className={`chip ${s.customMode === m ? "on" : ""}`} aria-pressed={s.customMode === m} onClick={() => set({ customMode: m })}>
                  {m === "light" ? "White" : "Black"}
                </button>
              ))}
            </div>
            <h3>Accent colour</h3>
            <div className="row">
              {SWATCHES.map((c) => (
                <button key={c} className={`swatch ${s.customAccent === c ? "on" : ""}`} style={{ background: c }} aria-label={`Accent ${c}`} onClick={() => set({ customAccent: c })} />
              ))}
              <label className="swatch picker" title="Any colour">
                <input type="color" value={s.customAccent} onChange={(e) => set({ customAccent: e.target.value })} aria-label="Pick any accent colour" />
              </label>
            </div>
          </>
        )}

        <h3>Shortcuts</h3>
        <div className="row shortcut">
          <span>Select → Prompt</span>
          <button
            className={`chip ${recording ? "on" : ""}`}
            onClick={() => setRecording(true)}
            onBlur={() => setRecording(false)}
            onKeyDown={(e) => {
              if (!recording) return;
              e.preventDefault();
              e.stopPropagation();
              if (e.key === "Escape") return setRecording(false);
              const combo = keyCombo(e);
              if (combo) (set({ promptKey: combo }), setRecording(false));
            }}
          >
            {recording ? "Press keys…" : s.promptKey}
          </button>
          {s.promptKey !== DEFAULTS.promptKey && (
            <button className="link" onClick={() => set({ promptKey: DEFAULTS.promptKey })}>Reset</button>
          )}
        </div>
        <p className="hint">Drawing shortcuts (R, O, P, E…) come from Excalidraw and can't be changed yet.</p>
      </div>
    </div>
  );
}
