# OpenDribbble OS Studio — Design Document & AI Assistant Guide

> Single source of truth for designing, building, and extending this repo in VS Code with an AI assistant (Claude, Copilot, Cursor, etc.).
> Read this file first, before touching any code. Keep it updated when architecture changes.

---

## 1. Project Overview

**OpenDribbble OS Studio** is an AI-driven design studio that works like a Dribbble-style feed, but every shot is generated, edited, versioned, and published by an AI operator (Claude via MCP) using open-source design engines.

Core loop:

```
Brief (human or Admin Direction)
  → Orchestrator picks category + provider
  → Engine creates v1 (Inkscape / GIMP / Krita / Scribus / ImageMagick / Canva / Figma / Higgsfield)
  → Auto-edit creates v2, v3… (each stored as a revision)
  → QA audit scores the shot
  → publish_shot saves to storage + index
  → Dashboard shows feed, detail, revision diff, brand kits, admin queue
```

### Goals

1. A dashboard that shows AI-made design work with full revision history.
2. An MCP server that exposes create / edit / publish tools to Claude.
3. Open-source engines wrapped behind clean CLI scripts so they are reproducible.
4. Brand consistency enforced by style presets and brand kits.
5. Every change recorded, so any shot can be explained and reproduced.

### Non-goals (for now)

- Multi-tenant auth and billing.
- Real-time collaboration.
- Training custom image models.

---

## 2. Repository Layout

```
opendribbble-os-studio/
├── .vscode/                    # Editor recommendations and workspace settings
├── apps/
│   ├── web/                    # Next.js dashboard (frontend)
│   │   └── src/
│   │       ├── app/
│   │       │   ├── page.tsx            # Feed + 7-category filter
│   │       │   ├── shots/[id]/         # Shot detail, revision history, download
│   │       │   ├── brand-kits/         # Palette, fonts, logo rules, pattern rules
│   │       │   └── admin-queue/        # Admin Direction queue + MCP execution log
│   │       ├── components/
│   │       │   ├── ShotCard.tsx
│   │       │   ├── CategoryFilter.tsx  # All, Logo, Vector, Lettering, Pattern, Character, Ads, Collage
│   │       │   ├── RevisionDiff.tsx    # Before/after comparison
│   │       │   └── AssetViewer.tsx     # SVG, PNG, pattern tile, poster, collage preview
│   │       └── lib/
│   └── mcp-server/             # MCP server: AI operator for Claude
│       └── src/
│           ├── index.ts                # Register tools, prompts, resources
│           ├── tools/
│           │   ├── create/             # logo, vector, lettering, pattern, character, ad, collage
│           │   ├── edit/               # auto-edit per category, layer/vector manipulation
│           │   └── dashboard/          # publish_shot, create_revision, list_shots, update_brand_kit
│           └── orchestrator/           # multi-step flows, revision history writer
├── packages/
│   ├── shared-types/           # Shot, Category, Revision, BrandKit, AdminDirection schemas
│   ├── os-engines/             # CLI wrappers around open-source tools
│   │   ├── inkscape/           # logo, vector, lettering, pattern scripts
│   │   ├── gimp/               # collage, raster and layer manipulation
│   │   ├── krita/              # character and mascot templates
│   │   ├── scribus/            # ad and poster layout
│   │   ├── imagemagick/        # seamless tile test, collage composition, ad resize
│   │   └── vectorize/          # VTracer / Potrace + SVGO
│   └── style-presets/          # Style presets, palettes, typography, composition rules
├── storage/                    # Output (gitignored, except .gitkeep)
│   ├── shots/<id>/v1/, v2/, assets/, meta.json
│   ├── patterns/
│   ├── brand-kits/
│   └── index.json              # Metadata index for the dashboard
├── scripts/
│   ├── check-os-tools.sh       # Verify Inkscape, GIMP, Krita, Scribus, ImageMagick, VTracer, SVGO
│   └── seed-demo-shots.ts      # Demo data for the dashboard
├── docs/
│   ├── mcp-tools-reference.md  # Parameters for every create/edit tool
│   └── admin-direction-guide.md# How to write directions for Claude
├── .env.example
├── .gitignore
├── package.json                # pnpm workspace root
└── README.md
```

### Ownership rules

| Folder | Owns | Must not |
|---|---|---|
| `apps/web` | UI, reading `storage/index.json` and shot files | Call engines directly, write shots |
| `apps/mcp-server` | Tool registration, orchestration, writing storage | Contain UI code, hard-code colors |
| `packages/shared-types` | All data contracts | Contain runtime logic |
| `packages/os-engines` | Shell/CLI wrappers, deterministic output | Know about MCP or the dashboard |
| `packages/style-presets` | Tokens and rules as data | Contain engine-specific code |
| `storage` | Generated artifacts | Be committed (except `.gitkeep`) |

---

## 3. Data Model (`packages/shared-types`)

Define these first. Every other package imports from here.

```ts
export type Category = "Logo" | "Vector" | "Lettering" | "Pattern" | "Character" | "Ad" | "Collage";

export type Provider = "inkscape" | "gimp" | "krita" | "scribus" | "imagemagick" | "vectorize"
  | "canva" | "figma" | "higgsfield" | "vidiq";

export interface Revision {
  version: number;            // 1, 2, 3...
  createdAt: string;          // ISO 8601
  createdBy: "claude" | "human" | "admin-direction";
  note: string;               // what changed
  assets: string[];           // relative paths under storage/shots/<id>/vN/
  qa?: QaReport;
}

export interface Shot {
  id: string;                 // "s-" + nanoid
  title: string;
  category: Category;
  provider: Provider;
  brief: string;
  palette: string[];          // hex values
  brandKitId?: string;
  status: "draft" | "published";
  revisions: Revision[];
  createdAt: string;
  updatedAt: string;
}

export interface QaReport {
  overall: number;            // 0–100
  criteria: { name: string; score: number }[]; // hierarchy, contrast, consistency, spacing, legibility
}

export interface BrandKit {
  id: string;
  name: string;
  palette: { name: string; hex: string }[];
  fonts: string[];
  logoRules: string[];
  patternRules: string[];
  source?: "local" | "canva" | "figma";
}

export interface AdminDirection {
  id: string;
  target: Category;
  text: string;
  status: "queued" | "running" | "done" | "failed";
  shotId?: string;
}

export interface ExecutionLog {
  time: string;
  tool: string;
  args: Record<string, unknown>;
  status: "ok" | "error";
}
```

Rules:
- Changing a type = update `shared-types`, then fix all consumers. Never duplicate a type locally.
- Add fields as optional first. Breaking changes need a migration note in this file.

---

## 4. Storage Contract

`storage/index.json` is the only thing the dashboard reads for the feed. Shot details come from `storage/shots/<id>/meta.json`.

```
storage/
├── index.json                  # Array of { id, title, category, status, latestVersion, updatedAt }
├── shots/
│   └── s-abc123/
│       ├── meta.json           # Full Shot object
│       ├── v1/                 # Engine output v1 (svg, png, sla, xcf, json)
│       ├── v2/                 # Auto-edit output
│       └── assets/             # Shared assets (palette swatch, preview.png)
├── patterns/<name>/tile.svg    # Master tile + preview
└── brand-kits/<id>.json
```

Rules:
- Writes are append-only per version. Never overwrite `vN/`; create `v(N+1)/`.
- `index.json` is rebuilt from `meta.json` files by `publish_shot`. Do not hand-edit it.
- Keep binary files out of git. Track `meta.json` only if you want history in git.

---

## 5. MCP Server Design (`apps/mcp-server`)

### Tool groups

| Group | Tools | Purpose |
|---|---|---|
| create | `create_logo`, `create_vector`, `create_lettering`, `create_pattern`, `create_character`, `create_ad`, `create_collage` | Make v1 for a category |
| edit | `auto_edit`, `edit_layers`, `vectorize_raster`, `optimize_svg`, `resize_ad` | Make v2+ |
| dashboard | `publish_shot`, `create_revision`, `list_shots`, `update_brand_kit`, `get_execution_log` | Persist and read |
| admin | `read_direction`, `mark_direction` | Work the Admin Queue |

### Conventions

- Every tool has a Zod schema for input and output.
- Every tool returns `{ shotId, version, assets, qa? }` or a typed error.
- Every call appends an `ExecutionLog` entry (`orchestrator/log.ts`).
- Tools never call each other directly. Multi-step flows live in `orchestrator/`.
- Long engine jobs run through `orchestrator/jobs.ts` and report progress steps.

### Provider routing (default)

| Category | Primary | Fallback |
|---|---|---|
| Logo | Canva `generate-image` | Figma `generate_image`, then Inkscape |
| Vector | Figma `use_figma` | Inkscape + VTracer |
| Lettering | Canva `generate-image` | Inkscape |
| Pattern | Figma `use_figma` | ImageMagick (seamless test) + Inkscape |
| Character | Higgsfield `generate_image` | Canva, then Krita |
| Ad | Canva `create-design` (brand kit) | vidIQ `image_generate`, then Scribus |
| Collage | Canva `create-design` | GIMP |

Routing lives in one file: `apps/mcp-server/src/orchestrator/routing.ts`. Do not scatter provider choices across tools.

### Paid providers

Higgsfield, vidIQ, and Figma `generate_image` consume credits. Any tool that calls them must:
1. Read the cost from the provider's quote tool first when one exists.
2. Require an explicit `allowPaid: true` flag in input.
3. Log the cost in `ExecutionLog.args`.

### Connectors available in this account

| Connector | Used for |
|---|---|
| Canva | generate-image, create-design, remove-background, search-designs, brand kits |
| Figma | use_figma (vectors, patterns, variables), generate_diagram (architecture) |
| Higgsfield | generate_image, remove_background, upscale_image |
| vidIQ | image_generate, generate_thumbnail, score_thumbnail, youtube_preview |
| Mobbin | search_screens, search_sections, search_flows (reference for Feed) |
| Miro | Admin Queue board, architecture boards |
| Notion | Direction log, brand documentation |
| Gamma | Performance and summary decks |
| Supabase | Persistent storage option for shots, revisions, directions |
| Picsart Media Studio | Alternative cutout and motion |
| Claude Docs | Briefs and reports |
| Context7 | Library docs while coding |

---

## 6. Engine Layer (`packages/os-engines`)

Each engine is a small, deterministic CLI wrapper.

Conventions:
- Input: JSON on stdin or a flags file. Output: JSON on stdout plus files in the target folder.
- No network calls inside engines. Network belongs to the MCP server.
- Exit code 0 on success, non-zero with a JSON error on stderr.
- Pin tool versions in `scripts/check-os-tools.sh`.

| Engine | Script examples | Output |
|---|---|---|
| inkscape | `logo.sh`, `vector.sh`, `lettering.sh`, `pattern.sh` | `.svg`, `.png` |
| gimp | `collage.sh`, `layers.sh` | `.xcf`, `.png` |
| krita | `character.sh` | `.kra`, `.png` |
| scribus | `ad.sh` | `.sla`, `.pdf` |
| imagemagick | `tile-test.sh`, `compose.sh`, `resize.sh` | `.png` |
| vectorize | `trace.sh` (VTracer/Potrace), `optimize.sh` (SVGO) | `.svg` |

Run `scripts/check-os-tools.sh` after any engine change.

---

## 7. Style Presets (`packages/style-presets`)

Presets are data, not code.

```
style-presets/
├── palettes/        # *.json  { name, colors[] }
├── typography/      # *.json  { display, body, lettering }
├── composition/     # *.json  grid, margins, safe areas per category
└── styles/          # *.json  named looks: "warm-minimal", "tropical-dark", etc.
```

A style preset is applied by the orchestrator before any create tool runs. A shot stores the preset name it used.

---

## 8. Dashboard Design (`apps/web`)

### Pages

| Route | Purpose | Data source |
|---|---|---|
| `/` | Feed, category filter (7 categories + All) | `storage/index.json` |
| `/shots/[id]` | Versions, RevisionDiff, QA scores, download | `storage/shots/<id>/meta.json` |
| `/brand-kits` | Palette, fonts, logo rules, pattern rules | `storage/brand-kits/*.json` |
| `/admin-queue` | Directions and MCP execution log | `storage/index.json`, `ExecutionLog` |

### UI rules

- Visual style: calm, neutral surface, one accent color taken from the active brand kit.
- Use Tailwind tokens only. No raw hex values in components.
- Every page works in light and dark mode (`prefers-color-scheme`).
- Empty states are required for every list.
- The feed never loads full assets. Use thumbnails (`v2/preview.png`).

### Components

- `ShotCard`: thumbnail, title, category tag, provider tag, version count.
- `CategoryFilter`: single-select chips, keyboard accessible.
- `RevisionDiff`: side-by-side v(N-1) and vN with a slider.
- `AssetViewer`: renders SVG inline (sanitized), PNG, tile preview with seamless check.

### Accessibility

- Contrast at least WCAG AA for all text.
- Every image has `alt` from `shot.title` and `shot.category`.
- Keyboard navigation for filter, cards, and revision slider.

---

## 9. Dev Setup

### Requirements

- Node.js 20+ and pnpm 9+
- Python 3.11+ (for scripts if needed)
- Inkscape, GIMP, Krita, Scribus, ImageMagick, VTracer, SVGO (run `scripts/check-os-tools.sh`)

### First run

```bash
pnpm install
cp .env.example .env          # fill provider keys only if using paid providers
pnpm -w build:types           # build packages/shared-types
pnpm --filter mcp-server dev  # start MCP server
pnpm --filter web dev         # start dashboard on http://localhost:3000
pnpm seed                     # runs scripts/seed-demo-shots.ts
```

### Scripts to keep working

| Command | Does |
|---|---|
| `pnpm lint` | ESLint + Prettier check |
| `pnpm typecheck` | `tsc --noEmit` across workspace |
| `pnpm test` | Vitest unit tests (types, routing, storage writer) |
| `pnpm test:engines` | Smoke test each engine script on fixtures |
| `pnpm seed` | Create demo shots |

---

## 10. VS Code Setup

`.vscode/extensions.json` recommends: TypeScript, ESLint, Prettier, Tailwind CSS IntelliSense, SVG Preview, Python, Docker.

`.vscode/settings.json` should set:
- Format on save with Prettier.
- ESLint auto-fix on save.
- Tailwind class regex for `className` and `clsx(...)`.
- `files.exclude` for `storage/**` (keep it out of search noise).
- `search.exclude` for `storage/**` and `node_modules`.

### Working with an AI assistant in VS Code

1. Open the repo root so the assistant sees this file and `README.md`.
2. Start every task with a scoped prompt, for example:
   > Read `OPENDRIBBBLE_OS_STUDIO_DESIGN.md` section 5. Add a `create_pattern` tool that follows the Zod schema pattern in `create/create_logo.ts`. Do not change other tools.
3. Keep one task per session. Finish with `pnpm typecheck && pnpm test`.
4. Ask the assistant to update this document when it changes a contract (types, storage, tool signature).

---

## 11. AI Assistant Rules (for this repo)

Paste these into your assistant's project instructions (`CLAUDE.md`, `.github/copilot-instructions.md`, `.cursor/rules`, etc.).

1. Read this design document before any structural change.
2. Never duplicate types. Import from `packages/shared-types`.
3. Never write to `storage/index.json` by hand. Use `publish_shot`.
4. Never call paid providers without `allowPaid: true` and a logged cost.
5. Never hard-code colors or fonts in components. Use the brand kit or Tailwind tokens.
6. Engine scripts must be deterministic and free of network calls.
7. Every new tool needs: Zod input/output schema, a unit test, an `ExecutionLog` entry, and a row in `docs/mcp-tools-reference.md`.
8. Every new page needs an empty state and light/dark support.
9. Keep diffs small. One concern per commit.
10. If a rule here conflicts with a request, stop and ask before proceeding.

---

## 12. Commit & Branch Conventions

- Branches: `feat/<area>-<short-name>`, `fix/<area>-<short-name>`, `docs/<name>`.
- Commits: Conventional Commits, for example `feat(mcp): add create_pattern tool`.
- PR description must list: changed contracts, new env vars, new engine dependencies, and paid providers used.

---

## 13. Roadmap

### Phase 1 — Foundation
- [ ] `shared-types` with all schemas and Zod validators
- [ ] `storage` writer and `index.json` builder with tests
- [ ] `publish_shot`, `list_shots` MCP tools
- [ ] Feed page reading real `index.json`
- [ ] `check-os-tools.sh` passing on a clean machine

### Phase 2 — Creation
- [ ] Inkscape scripts: logo, vector, lettering, pattern
- [ ] `create_logo`, `create_vector`, `create_lettering`, `create_pattern` tools
- [ ] Auto-edit (`auto_edit`) producing v2 for each category
- [ ] QA scoring (criteria in section 3) stored on each revision

### Phase 3 — Remaining categories
- [ ] GIMP collage and Krita character scripts
- [ ] Scribus ad layout and `resize_ad`
- [ ] Canva and Figma provider adapters (routing in section 5)
- [ ] Higgsfield adapter behind `allowPaid`

### Phase 4 — Dashboard completeness
- [ ] Shot detail page with RevisionDiff
- [ ] Brand Kits page with editing
- [ ] Admin Queue reading directions, marking status, showing execution log
- [ ] Mobbin reference panel in Feed creation flow

### Phase 5 — Operations
- [ ] Supabase storage adapter (optional, switch via env)
- [ ] Miro and Notion sync for Admin Queue
- [ ] Gamma export for performance reports
- [ ] Seed script and demo deployment

---

## 14. Known Gaps

- Current prototype (`opendribbble-dashboard-v2.html`) is a browser simulation. Engines and MCP calls are not wired to real output.
- Connector authentication state (Supabase, Notion, Gamma) has not been verified.
- No automated tests exist yet.
- `storage/` path must be configurable through `STORAGE_DIR` for deployment.

When you close a gap, remove it from this list in the same PR.

---

## 15. Glossary

- **Shot**: one design work item with versions.
- **Revision**: one version of a shot (v1, v2, …).
- **Provider**: the tool that produces assets (engine, Canva, Figma, etc.).
- **Admin Direction**: a human-written brief queued for the AI operator.
- **Brand Kit**: palette, fonts, and rules applied to all outputs.
- **Orchestrator**: code that runs multi-step flows in `apps/mcp-server/src/orchestrator/`.
- **QA report**: scores produced by audit criteria for each revision.
