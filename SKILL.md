# KG-8 — agent skill

Use KG-8 when a user has a folder of Markdown notes and asks what is in
it, how notes connect, or whether links are broken.

## Routes

- CLI: `node src/cli.js audit <dir>` / `search <dir> <query>` /
  `path <dir> <from> <to>` / `neighbors <dir> <note> [depth]` /
  `export <dir> [file]`
- MCP: `node src/mcp.js` (stdio) — tools `graph_stats`, `search_notes`,
  `audit_graph`, `neighbors`, `shortest_path`; each takes a vault `dir`.

## Rules

- Read-only: KG-8 never modifies notes. Report broken links and orphans;
  let the user decide fixes.
- Note arguments accept file name, title, or slug.
- Search needs every query term to match; try fewer terms on no results.
- Frontmatter parsing is a YAML subset — do not promise full YAML support.
