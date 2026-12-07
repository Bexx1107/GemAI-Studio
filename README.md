<div align="center">

# gemAI studio

**A local-first, single-binary AI image generation studio for Gemini.**  
Built with a zero-dependency Go backend, React 19, and a tactile Ferrofluid Mercury interface in **Obsidian Dark** & **Silver Mercury Light**.

[![Go](https://img.shields.io/badge/Go-Single_Binary-111114?style=flat-square&logo=go&logoColor=white)](https://go.dev)
[![React](https://img.shields.io/badge/React-19-111114?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![MCP](https://img.shields.io/badge/MCP-Streamable_HTTP-111114?style=flat-square)](https://modelcontextprotocol.io)
[![Local-First](https://img.shields.io/badge/Local--First-No_Auth-111114?style=flat-square)](#quickstart)

<br />

<img src="docs/screenshots/hero-dark.png" alt="gemAI studio — Generate Workspace (Obsidian Dark)" width="100%" />

</div>

---

## Why gemAI studio

No Docker stacks, no cloud accounts, no subscriptions, no Electron bloat. Compile once to a single Go executable, run it, and your browser opens straight into a full creative workstation backed by local disk storage, IndexedDB workspace persistence, and an integrated MCP + REST API server.

- **7 Focused Studio Workspaces** — `Generate`, `Continue Scene`, `Restyle`, `Character Sheet`, `Stitcher`, `History`, and `Usage & Costs`.
- **Ferrofluid Mercury Interface** — Live SVG alpha-threshold metaball pools, magnetic hover bridging, animated dot-matrix emblem & loader, dynamic 3D point-cloud backdrop, and draggable/reorderable inspector cards.
- **Obsidian Dark & Silver Mercury Light** — Full dual-theme monochrome polish with zero neon clutter.
- **Full Persistence** — Active tab, prompts, references, generated results, and Stitcher layers persist seamlessly across tab switches and page refreshes.
- **Built-In MCP Server & REST API** — Connect local AI agents (Claude, Cursor, Antigravity, Codex) over Streamable HTTP (`/mcp`) or call `/api/v1/*` directly with Bearer auth and one-click `SKILL.md` export.

---

## Showcase

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/history-light.png" alt="History Gallery — Silver Mercury Light" width="100%" />
      <br />
      <sub><b>History & Local Gallery</b> — Silver Mercury Light · 20 GB auto-pruning storage</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/usage-dark.png" alt="Usage & Costs — Obsidian Dark" width="100%" />
      <br />
      <sub><b>Usage & Cost Telemetry</b> — Token spend, latency, and per-model breakdown</sub>
    </td>
  </tr>
</table>

---

## Workspaces

| Tab | What it does |
| --- | --- |
| **Generate** | Single or chained multi-image synthesis with `@mention` visual references (characters, assets, logos, locations), style guides, aspect ratios, resolution presets (`Auto / 512px / 1K / 2K / 4K`), and live cost estimation. |
| **Continue Scene** | Feed any generated frame forward to direct the next shot in a visual sequence while preserving characters and visual references. |
| **Restyle** | Transfer a source image into a target style or JSON style guide with adjustable creative freedom (`Locked`, `Balanced`, `Creative`). |
| **Character Sheet** | Generate multi-view identity turnaround sheets from a source character and optional style references. |
| **Stitcher** | Interactive layered regional inpainting with `1:1` / `16:9` region selection, paint/mask/eraser tools, edge feathering, layer compositing, and `.dmd` project save/export/import. |
| **History** | Local image archive & saved Stitcher projects with category filters, bulk select/download/delete, fullscreen Ferrofluid lightbox, and raw API payload inspector. |
| **Usage & Costs** | Local telemetry dashboard tracking calls, spend, latency, daily cost timeline, model share, and CSV export. |

---

## Quickstart

### Prerequisites
- [Go 1.22+](https://go.dev/dl/)
- [Node.js 20+](https://nodejs.org/) *(only needed if editing the frontend)*
- A [Gemini API key](https://aistudio.google.com/apikey) (`AIzaSy...`)

### Run Immediately

```bash
git clone https://github.com/Bexx1107/GemAI-Studio.git
cd GemAI-Studio
go run .
```

`gemAI studio` starts on **`http://localhost:3105`** and opens your default browser automatically. Paste your Gemini API key into the bottom-left sidebar field and start generating.

### Build Standalone Binary

```bash
npm install
npm run build
# Sync dist/ into webdist/ for embedding, then compile:
go build -o gemai-studio.exe .   # Windows
go build -o gemai-studio .       # macOS / Linux
```

### CLI Flags

| Flag | Default | Description |
| --- | --- | --- |
| `-port` | `3105` | Port to serve on `127.0.0.1` |
| `-data` | `./data` | Directory for local images, projects, config, and usage logs |
| `-no-open` | `false` | Start the server without auto-opening a browser tab |

### Frontend Development

```bash
npm install
npm run dev
```

Vite runs with hot reload and proxies `/api/*` and `/mcp` to the local Go server on port `3105`.

---

## Local MCP Server & REST API

Open the **MCP** or **API** modal from the bottom-left sidebar to copy your Bearer token, rotate keys, download the stdio MCP bridge (`mcp-proxy.mjs`), or export a ready-to-use `SKILL.md` for your AI agents.

### Endpoints

```text
POST /mcp                     Streamable HTTP JSON-RPC 2.0 MCP server
POST /api/v1/generate         Generate images programmatically
POST /api/v1/continue-scene   Continue a scene from a base64 source image
GET  /api/v1/gallery          List local gallery images
GET  /api/v1/gallery/:id      Fetch image metadata & file URL
GET  /api/rest-api-skill      Download agent-ready SKILL.md
```

---

## Architecture

```text
GemAI-Studio/
├── main.go          # Single-binary HTTP server, SPA embed (webdist/), CORS, auto-open
├── storage.go       # Local image gallery CRUD, bilinear JPEG thumbnailer, 20 GB pruning
├── projects.go      # Stitcher layered project persistence & .dmd import/export
├── usage.go         # Local token/cost/latency logging (data/usage.json)
├── mcp_rest.go      # Streamable HTTP /mcp JSON-RPC 2.0 & Bearer-auth /api/v1/*
├── src/             # React 19 + Tailwind v4 frontend (Ferrofluid Mercury UI)
├── ui/              # Pack 09 Ferrofluid Mercury physics & styles
└── webdist/         # Embedded production frontend bundle
```

All generated images, thumbnails, Stitcher projects, and usage logs stay strictly on your machine inside `./data` (gitignored).

---

## Credits

Repurposed and redesigned from [DMD-AI-Team/dmd-ai-studio](https://github.com/DMD-AI-Team/dmd-ai-studio) into an open-source, local-first single-binary studio.
