import { useEffect, useRef, useState } from "react";
import { CaptureUpdateAction, convertToExcalidrawElements, Excalidraw, exportToBlob, FONT_FAMILY, mutateElement, restoreElements, serializeAsJSON } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ask, open } from "@tauri-apps/plugin-dialog";
import { buildPrompt, needsSnapshot, type El } from "./prompt";
import { placeShape, SHAPES } from "./shapes";
import { applyTheme, keyCombo, loadSettings, resolveTheme, type Settings } from "./settings";
import { SettingsPanel } from "./SettingsPanel";
import "./App.css";

const SCENE_KEYS = ["type", "version", "source", "elements", "appState", "files"];
const time = () => new Date().toLocaleTimeString();

/** Board file = Excalidraw scene + meta. Unknown top-level keys are kept, so other tools can add their own data. */
function toFileJson(name: string, api: ExcalidrawImperativeAPI, extras: Record<string, any>) {
  const scene = JSON.parse(serializeAsJSON(api.getSceneElements(), api.getAppState(), api.getFiles(), "local"));
  scene.source = "planout";
  return JSON.stringify({ ...scene, ...extras, meta: { ...extras.meta, board: name, version: 1 } }, null, 2);
}

export default function App() {
  const [project, setProject] = useState<string | null>(null);
  const [boards, setBoards] = useState<string[]>([]);
  const [board, setBoard] = useState<string | null>(null);
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const [status, setStatus] = useState("");
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<{ from: string; to: string } | null>(null);
  const [promptIds, setPromptIds] = useState<string[] | null>(null);
  const [instruction, setInstruction] = useState("");
  const [shapesOpen, setShapesOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const theme = resolveTheme(settings);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const settingsOpenRef = useRef(false);
  settingsOpenRef.current = settingsOpen;

  // Refs so debounced/event callbacks always see the current values.
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const projectRef = useRef<string | null>(null);
  const boardRef = useRef<string | null>(null);
  const extrasRef = useRef<Record<string, any>>({});
  const lastSaved = useRef("");
  const timer = useRef<number | undefined>(undefined);
  const pendingBoard = useRef<string | null>(null);

  async function saveNow() {
    clearTimeout(timer.current);
    timer.current = undefined;
    const a = apiRef.current, p = projectRef.current, b = boardRef.current;
    if (!a || !p || !b) return;
    const json = toFileJson(b, a, extrasRef.current);
    if (json === lastSaved.current) return; // only pans/zooms/selection changed
    try {
      await invoke("write_board", { project: p, name: b, json });
      lastSaved.current = json;
      setStatus(`Saved ${time()}`);
    } catch (e) {
      setStatus(`Save failed: ${e}`);
    }
  }

  // Excalidraw 0.18 bug: picking another tool mid-line (line tool adds points until Esc) leaves the line
  // "in progress", so the eraser only fades things and drags add points. Finish the line like Esc does.
  function finishDanglingLine(appState: any) {
    // The tool switch clears multiElement but leaves the half-drawn line in newElement.
    const a = apiRef.current, m = appState.multiElement ?? appState.newElement;
    if (!a || !m || !["line", "arrow"].includes(m.type) || ["line", "arrow"].includes(appState.activeTool.type)) return;
    if (m.points.length > 1 && m.lastCommittedPoint !== m.points[m.points.length - 1]) {
      mutateElement(m, { points: m.points.slice(0, -1) }); // drop the point that follows the cursor
    }
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().filter((e: any) => e.id !== m.id || e.points.length > 1),
      appState: { multiElement: null, newElement: null },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  }

  async function loadBoard(name: string, keepView: boolean) {
    const a = apiRef.current, p = projectRef.current;
    if (!a || !p) return;
    let data: any;
    try {
      data = JSON.parse(await invoke<string>("read_board", { project: p, name }));
      if (!Array.isArray(data.elements)) throw new Error("no \"elements\" array");
    } catch (e) {
      setStatus(`boards/${name}.board.json has errors, not loaded: ${e}`);
      return;
    }
    // Text is re-measured below; at startup the board's fonts must be loaded first or widths come out wrong.
    const fonts = new Set<number>(data.elements.map((e: any) => e.fontFamily).filter(Boolean));
    const names = Object.entries(FONT_FAMILY).filter(([, id]) => fonts.has(id)).map(([n]) => n);
    await Promise.all(names.map((n) => document.fonts.load(`20px "${n}"`).catch(() => {})));
    clearTimeout(timer.current); // the file on disk wins over unsaved strokes
    timer.current = undefined;
    boardRef.current = name;
    extrasRef.current = Object.fromEntries(Object.entries(data).filter(([k]) => !SCENE_KEYS.includes(k)));
    const files = Object.values(data.files ?? {}) as any[];
    if (files.length) a.addFiles(files);
    // Only the board's look is applied; scroll/zoom are left alone so a reload keeps your view.
    const look = {
      viewBackgroundColor: data.appState?.viewBackgroundColor ?? "#ffffff",
      gridModeEnabled: !!data.appState?.gridModeEnabled,
    };
    a.updateScene({
      // refreshDimensions re-measures text that was edited by hand without fixing its width.
      elements: restoreElements(data.elements, null, { repairBindings: true, refreshDimensions: true }),
      appState: { ...look, selectedElementIds: keepView ? a.getAppState().selectedElementIds : {} },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    if (!keepView) {
      a.history.clear();
      a.updateScene({ appState: { zoom: { value: 1 as any }, scrollX: 0, scrollY: 0 } });
      if (a.getSceneElements().length) a.scrollToContent();
    }
    lastSaved.current = toFileJson(name, a, extrasRef.current);
    setBoard(name);
    localStorage.setItem("board", name);
    if (keepView) setStatus(`Reloaded from disk ${time()}`);
  }

  async function switchBoard(name: string) {
    await saveNow();
    await loadBoard(name, false);
  }

  async function refreshList() {
    const list = await invoke<string[]>("list_boards", { project: projectRef.current });
    setBoards(list);
    return list;
  }

  async function openProject(p: string) {
    await saveNow();
    try {
      projectRef.current = p;
      const list = await refreshList();
      await invoke("watch_project", { project: p });
      boardRef.current = null;
      setBoard(null);
      setProject(p);
      localStorage.setItem("project", p);
      const last = localStorage.getItem("board");
      pendingBoard.current = last && list.includes(last) ? last : (list[0] ?? null);
      if (apiRef.current && pendingBoard.current) loadBoard(pendingBoard.current, false);
    } catch (e) {
      projectRef.current = null;
      setProject(null);
      setStatus(`Can't open ${p}: ${e}`);
    }
  }

  async function pickProject() {
    const p = await open({ directory: true, title: "Open project folder (your Rojo project root)" });
    if (typeof p === "string") openProject(p);
  }

  async function createBoard() {
    const name = newName.trim();
    if (!name) return;
    try {
      await invoke("create_board", { project: projectRef.current, name });
      setNewName("");
      await refreshList();
      await switchBoard(name);
    } catch (e) {
      setStatus(String(e));
    }
  }

  async function renameBoard() {
    if (!renaming) return;
    const { from, to } = renaming;
    setRenaming(null);
    if (!to.trim() || to.trim() === from) return;
    try {
      await saveNow();
      await invoke("rename_board", { project: projectRef.current, from, to });
      await refreshList();
      if (boardRef.current === from) await loadBoard(to.trim(), true);
    } catch (e) {
      setStatus(String(e));
    }
  }

  async function deleteBoard(name: string) {
    if (!(await ask(`Delete board "${name}"? This removes boards/${name}.board.json.`, { kind: "warning" }))) return;
    try {
      if (boardRef.current === name) {
        clearTimeout(timer.current);
        boardRef.current = null;
        setBoard(null);
      }
      await invoke("delete_board", { project: projectRef.current, name });
      const list = await refreshList();
      if (!boardRef.current && list[0]) await loadBoard(list[0], false);
    } catch (e) {
      setStatus(String(e));
    }
  }

  // Drops a shape from the Shapes menu in the middle of the view, in the current colours, selected.
  function addShape(shape: (typeof SHAPES)[number]) {
    const a = apiRef.current;
    setShapesOpen(false);
    if (!a) return;
    const st = a.getAppState(), size = 160, z = st.zoom.value;
    const { x, y, points } = placeShape(shape.pts, st.width / 2 / z - st.scrollX - size / 2, st.height / 2 / z - st.scrollY - size / 2, size);
    const [el] = convertToExcalidrawElements([
      {
        type: "line", x, y, points, roundness: null,
        strokeColor: st.currentItemStrokeColor, backgroundColor: st.currentItemBackgroundColor,
        fillStyle: st.currentItemFillStyle, strokeWidth: st.currentItemStrokeWidth,
        roughness: st.currentItemRoughness, opacity: st.currentItemOpacity,
        customData: { shape: shape.name }, // so Select → Prompt says "Hexagon", not "line"
      } as any,
    ]);
    a.updateScene({
      elements: [...a.getSceneElementsIncludingDeleted(), el],
      appState: { selectedElementIds: { [el.id]: true } },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    a.setActiveTool({ type: "selection" });
  }

  function openPrompt() {
    const a = apiRef.current;
    if (!a || !boardRef.current) return;
    const ids = Object.keys(a.getAppState().selectedElementIds).filter((id) => a.getAppState().selectedElementIds[id]);
    if (!ids.length) return a.setToast({ message: "Select something first", duration: 2000 });
    setPromptIds(ids);
  }

  async function copyPrompt() {
    const a = apiRef.current!, p = projectRef.current!, b = boardRef.current!, ids = promptIds!;
    try {
      const all = a.getSceneElements();
      // Labels go into the PNG with their shapes.
      const sel = all.filter((e) => ids.includes(e.id) || ("containerId" in e && e.containerId && ids.includes(e.containerId)));
      let sketch: string | undefined;
      if (sel.some(needsSnapshot)) {
        const blob = await exportToBlob({
          elements: sel,
          appState: { ...a.getAppState(), exportBackground: true },
          files: a.getFiles(),
          mimeType: "image/png",
          exportPadding: 16,
        });
        const file = new Date().toISOString().replace(/[:.]/g, "-");
        const png = Array.from(new Uint8Array(await blob.arrayBuffer()));
        sketch = await invoke<string>("save_snapshot", { project: p, name: b, file, png });
      }
      const text = buildPrompt({ board: b, elements: all as unknown as El[], selectedIds: ids, instruction, sketch });
      await navigator.clipboard.writeText(text);
      setPromptIds(null);
      setInstruction("");
      a.setToast({ message: "Prompt copied", duration: 2000 });
    } catch (e) {
      a.setToast({ message: `Copy failed: ${e}`, duration: 5000 });
    }
  }

  // Startup: reopen the last project.
  useEffect(() => {
    const p = localStorage.getItem("project");
    if (p) openProject(p);
  }, []);

  // Canvas ready: load the board picked by openProject.
  useEffect(() => {
    if (api && pendingBoard.current) loadBoard(pendingBoard.current, false);
    pendingBoard.current = null;
  }, [api]);

  // Board files changed on disk by something else (Claude Code, a text editor...).
  useEffect(() => {
    const un = listen<string>("board-changed", async (e) => {
      if (!projectRef.current) return;
      await refreshList();
      if (e.payload === boardRef.current) loadBoard(e.payload, true);
    });
    return () => void un.then((f) => f());
  }, []);

  // Save pending changes before the window closes.
  useEffect(() => {
    const un = getCurrentWindow().onCloseRequested(() => saveNow());
    return () => void un.then((f) => f());
  }, []);

  useEffect(() => {
    applyTheme(theme.mode, theme.accent);
    localStorage.setItem("settings", JSON.stringify(settings));
  }, [settings]);

  // Prompt shortcut (Ctrl+Shift+C by default, set in Settings). Capture phase so the canvas never sees it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (settingsOpenRef.current) return; // the panel may be recording a new shortcut
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA)$/.test(e.target.tagName));
      if (typing && !e.ctrlKey && !e.altKey && !e.metaKey) return; // a plain-letter shortcut must not fire while typing
      if (keyCombo(e) === settingsRef.current.promptKey) {
        e.preventDefault();
        e.stopPropagation();
        openPrompt();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  if (!project) {
    return (
      <div className="welcome">
        <img src="/logo.svg" alt="" width={96} height={96} />
        <h1>PlanOut</h1>
        {settingsOpen && <SettingsPanel settings={settings} onChange={setSettings} onClose={() => setSettingsOpen(false)} />}
        <button onClick={pickProject}>Open project folder</button>
        <p>Pick your Rojo project root. Boards are saved in its boards/ folder.</p>
        <button className="link" onClick={() => setSettingsOpen(true)}>Settings</button>
        {status && <p className="error">{status}</p>}
      </div>
    );
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="project" title={project}>
          <span>{project.split(/[\\/]/).pop()}</span>
          <button onClick={pickProject} title="Open another project folder">Change</button>
          <button className="gear" onClick={() => setSettingsOpen(true)} title="Settings" aria-label="Settings">⚙</button>
        </div>
        <ul className="boards">
          {boards.map((n) =>
            renaming?.from === n ? (
              <li key={n}>
                <input
                  autoFocus
                  value={renaming.to}
                  onChange={(e) => setRenaming({ from: n, to: e.target.value })}
                  onBlur={renameBoard}
                  onKeyDown={(e) => (e.key === "Enter" ? renameBoard() : e.key === "Escape" && setRenaming(null))}
                />
              </li>
            ) : (
              <li key={n} className={n === board ? "active" : ""}>
                <button className="name" onClick={() => n !== board && switchBoard(n)} onDoubleClick={() => setRenaming({ from: n, to: n })} title="Double-click to rename">
                  {n}
                </button>
                <button className="del" onClick={() => deleteBoard(n)} title="Delete board" aria-label={`Delete ${n}`}>
                  ×
                </button>
              </li>
            ),
          )}
        </ul>
        <form className="new" onSubmit={(e) => (e.preventDefault(), createBoard())}>
          <input placeholder="New board name" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button type="submit">+</button>
        </form>
        <div className="status">{status}</div>
      </aside>
      <main className="canvas">
        <Excalidraw
          theme={theme.mode}
          excalidrawAPI={(a) => {
            apiRef.current = a;
            setApi(a);
          }}
          onChange={(_, appState) => {
            finishDanglingLine(appState);
            clearTimeout(timer.current);
            timer.current = window.setTimeout(saveNow, 1000);
          }}
          renderTopRightUI={() => (
            <div className="top-right">
              <div className="shapes">
                <button className="shapes-btn" onClick={() => setShapesOpen((o) => !o)} title="More shapes" aria-expanded={shapesOpen}>
                  Shapes ▾
                </button>
                {shapesOpen && (
                  <div className="shapes-menu" role="menu">
                    {SHAPES.map((s) => (
                      <button key={s.name} role="menuitem" title={s.name} aria-label={s.name} onClick={() => addShape(s)}>
                        <svg viewBox="-2 -2 28 28" width="28" height="28" aria-hidden="true">
                          <polygon points={s.pts.map(([u, v]) => `${u * 24},${v * 24}`).join(" ")} />
                        </svg>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button className="prompt-btn" onClick={openPrompt} title={`Select → Prompt (${settings.promptKey})`}>
                Prompt
              </button>
            </div>
          )}
        />
        {!board && <div className="overlay">Create a board in the sidebar to start.</div>}
        {settingsOpen && <SettingsPanel settings={settings} onChange={setSettings} onClose={() => setSettingsOpen(false)} />}
        {promptIds && (
          <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setPromptIds(null)}>
            <form className="prompt-box" onSubmit={(e) => (e.preventDefault(), copyPrompt())}>
              <label htmlFor="instr">What should change? ({promptIds.length} selected)</label>
              <textarea
                id="instr"
                autoFocus
                rows={3}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) (e.preventDefault(), copyPrompt());
                  if (e.key === "Escape") setPromptIds(null);
                }}
              />
              <div className="row">
                <button type="button" onClick={() => setPromptIds(null)}>Cancel</button>
                <button type="submit" disabled={!instruction.trim()}>Copy prompt</button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
