# Basmagi → Portfolio showcase (context file, 2027-01-01)
Lives at docs/showcase-context.md. Start each new chat with it.

## Goal
Show Basmagi-Quiz work on belal-amr.vercel.app. One chat = one item or one phase.

## Facts checked in code
- Admin MCP (v1.2) handles all work types and media; 3 components published so far.
- DB work types: website, app_tool, graphic_case, ui_component, edited_video.
- Component limits: 20 files, 200,000 chars per file; deps: react, react-dom, tailwindcss, typescript.
- Preview CSP: connect-src 'none' (demos need mock data).
- Every MCP file write sends the full source through model output (expensive on free plan).

## Items (proposed type, effort)
| Item | Type | Effort | Note |
|---|---|---|---|
| 3D bulbs | UI component + stills as graphics | S | bulb3d.js has no imports |
| Item dropdown menu | UI component | S/M | replace content-folder logic with mock |
| Header badge | UI component | S | CSS lives in feature stylesheets |
| Cards (course, item, folder) | UI component, one per card family | M | |
| Rich inputs (2) | 2 UI components | M/L | Tiptap must be bundled |
| YouTube windows | UI component | M/L | |
| Markdown renderer | UI component (html_css_js) | L | markdown.js ~122k chars |
| Sidebar | UI component | L | ~160k chars, coupled to auth/profile |
| AI agent window | UI demo with scripted replies + case study (app_tool) | XL | UI only, no backend |
| /about page | website entry + only the agent showcase section as component | M | |
| Logos, mascot art | graphic_case "Basmagi identity" | S | |
| Platform itself | app_tool case study | M | |
| Notebook runtimes (Python, C++, MATLAB, Rust) | app_tool | M | check each is live first |
| Lesson videos | edited_video / YouTube section | S | |

## Workflow
- Component code lives only in Supabase, never in this repo.
- New component: admin dashboard > UI Components > Upload ZIP (arrives as a draft).
- ZIP: source files (loose, or html_css_js/ and react_ts_tailwind/ folders), optional meta.json (title, slug, summary, category, project_url, github_url, entry, dependencies), optional cover.png|jpg|webp, React demo.tsx.
- Edits and small components: admin MCP. Previews are built by the server (api/preview-build.js).

## Decisions (2027-01-01)
- No publish script: ZIP upload in the dashboard plus MCP.
- Components stay HTML/CSS/JS. A second React format is a second folder on the same item (variants already supported).

## Next
- Deploy, rebuild the 3d-lightbulb preview (`admin_generate_component_preview`), check it.
- Then the next item from the table.
