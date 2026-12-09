# PlanOut

Desktop whiteboard (Tauri 2 + React + Excalidraw) for planning Roblox games with Claude.

## Run

```powershell
cd D:\kevin\kev-board
npm run tauri dev
```

Tests: `npm test` (prompt builder) and `cd src-tauri; cargo test` (file I/O).

## Board files

`<project>/boards/<name>.board.json` is a normal Excalidraw scene plus `meta`:

```json
{ "type": "excalidraw", "version": 2, "source": "planout",
  "elements": [...], "appState": {...}, "files": {...},
  "meta": { "board": "<name>", "version": 1 } }
```

- Sticky note = `rectangle` with a bound `text` element (`containerId` → rectangle, rectangle `boundElements` → text).
- Arrows link items via `startBinding.elementId` / `endBinding.elementId`.
- Element `id`s are never regenerated; any string works (e.g. `chest-01`).
- Extra top-level keys (and element `customData`) are kept on save, so other tools can add data.
- To change a note's text by hand, edit both `text` and `originalText`. The open board reloads live.

Select → Prompt (toolbar button or Ctrl+Shift+C) copies a prompt listing the selected ids, text and arrow neighbours.
Pen sketches and images are saved as PNGs to `boards/<name>/snapshots/`.
