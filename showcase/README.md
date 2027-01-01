# Showcase items

One folder per item, named by its slug (copy `_template/meta.json`).

    showcase/<slug>/
      meta.json            work_type: website | app_tool | graphic_case | ui_component | edited_video
      media/               images (5 MB) and MP4 (50 MB) listed in meta.assets
      html_css_js/         ui_component only: index.html (entry), other files, optional preview.html
      react_ts_tailwind/   optional second format of the same component

Run:

    node scripts/publish-showcase.mjs <slug> --dry-run   # validate, no network
    node scripts/publish-showcase.mjs <slug>             # upload as draft
    node scripts/publish-showcase.mjs <slug> --publish

Put `PORTFOLIO_MCP_TOKEN=bam_mcp_...` in `.env.local` (never commit it).
`--force-live` is required to change a published item; `--prune` deletes remote source files
that are no longer in the folder. Media removed from meta.json stays until deleted in the dashboard
or with `admin_delete_asset`. Without preview.html, an html_css_js preview is the entry file,
so that file must be self-contained.
