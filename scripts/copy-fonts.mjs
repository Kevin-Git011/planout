// Copies Excalidraw's fonts into public/ so the app works offline (runs on npm install).
import { cpSync } from "node:fs";
cpSync("node_modules/@excalidraw/excalidraw/dist/prod/fonts", "public/fonts", { recursive: true });
