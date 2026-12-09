// Builds the Select → Prompt text. Pure function so it can be tested without the UI.

export type El = {
  id: string;
  type: string;
  text?: string;
  originalText?: string;
  containerId?: string | null;
  boundElements?: readonly { id: string; type: string }[] | null;
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
  isDeleted?: boolean;
  customData?: Record<string, any> | null; // { shape: "Hexagon" } for Shapes-menu items
};

export type PromptInput = {
  board: string;
  elements: readonly El[];
  selectedIds: readonly string[];
  instruction: string;
  sketch?: string; // project-relative PNG path
};

/** Selected element types that need a PNG because their text says nothing. */
export const needsSnapshot = (el: El) => el.type === "freedraw" || el.type === "image";

export function buildPrompt({ board, elements, selectedIds, instruction, sketch }: PromptInput): string {
  const byId = new Map(elements.filter((e) => !e.isDeleted).map((e) => [e.id, e]));
  const selected = new Set(selectedIds.filter((id) => byId.has(id)));

  const textOf = (el: El | undefined): string | undefined => {
    if (!el) return undefined;
    if (el.type === "text") return el.originalText ?? el.text;
    const label = el.boundElements?.find((b) => b.type === "text");
    return label ? textOf(byId.get(label.id)) : undefined;
  };
  const q = (t: string | undefined) => (t ? " " + JSON.stringify(t) : "");
  const ends = (a: El) => [a.startBinding?.elementId, a.endBinding?.elementId];

  const lines = [`[Board: ${board}] file: boards/${board}.board.json`, "Selected:"];
  for (const id of selected) {
    const el = byId.get(id)!;
    // A label inside a selected shape is shown with its shape.
    if (el.type === "text" && el.containerId && selected.has(el.containerId)) continue;
    let line = `- #${el.id} (${el.customData?.shape ?? el.type}):${q(textOf(el))}`;
    if (el.type === "arrow") {
      const [s, e] = ends(el);
      if (s || e) line += ` #${s ?? "?"} → #${e ?? "?"}`;
    }
    lines.push(line);
  }

  // Arrows one step out: those touching a selected item, plus selected arrows themselves.
  const arrows = new Map<string, El>();
  for (const id of selected) {
    const el = byId.get(id)!;
    if (el.type === "arrow") arrows.set(el.id, el);
    for (const b of el.boundElements ?? []) {
      const a = byId.get(b.id);
      if (b.type === "arrow" && a) arrows.set(a.id, a);
    }
  }
  const connected: string[] = [];
  for (const a of arrows.values()) {
    const [s, e] = ends(a);
    if (!s || !e) continue;
    const side = (id: string) => `#${id}${selected.has(id) ? "" : q(textOf(byId.get(id)))}`;
    const label = textOf(a);
    connected.push(`- ${side(s)} → ${side(e)} (arrow #${a.id}${label ? `: ${JSON.stringify(label)}` : ""})`);
  }
  if (connected.length) lines.push("Connected:", ...connected);

  if (sketch) lines.push(`Sketch: ${sketch}`);
  lines.push(`Request: ${instruction.trim()}`, "Only read/edit the items above unless you need more context.");
  return lines.join("\n");
}
