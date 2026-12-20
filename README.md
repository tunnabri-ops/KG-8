# KG-8

Turn a folder of Markdown notes into a small, queryable graph — search it,
audit it for broken links and orphans, and ask how any two notes connect.
Zero dependencies, no build step, works offline. Your notes stay plain
`.md` files; KG-8 only reads them.

Inspired by [Sudhendra/pretrain-index](https://github.com/Sudhendra/pretrain-index),
a Markdown-first knowledge base with a lite-graph. KG-8 is an original,
general-purpose version of that idea for any notes vault.

## Quick start

Requires Node.js 18 or newer. No install step:

```sh
git clone https://github.com/tunnabri-ops/KG-8.git
cd KG-8

node src/cli.js index examples/vault
node src/cli.js audit examples/vault
node src/cli.js search examples/vault graph
node src/cli.js path examples/vault index shortest-path
node src/cli.js serve examples/vault        # studio at http://127.0.0.1:4173
```

Point it at your own notes the same way: `node src/cli.js audit ~/notes`.

## What it understands

- **Links** — `[[wikilinks]]` (with optional `|alias` and `#heading`) and
  relative Markdown links like `[text](other-note.md)`. External URLs and
  in-page anchors are ignored. Targets resolve by file name, by note
  title, or by path, so `[[Graph Theory]]` and `[x](graph-theory.md)`
  reach the same note.
- **Frontmatter** — a small YAML subset: `key: value`, `key: [a, b]`, and
  block lists. `title:` and `tags:` are used when present.
- **Tags** — frontmatter tags plus inline `#hashtags` (code spans and
  fenced blocks are ignored).

## Commands

| Command | What it does |
|---|---|
| `index <dir>` | Note/edge counts and a one-line summary per note |
| `audit <dir>` | Broken links, orphans, notes with no backlinks, tag counts, hubs |
| `search <dir> <query...>` | Ranked full-text search (title/tag/heading hits weigh more) |
| `neighbors <dir> <note> [depth]` | Notes within N link hops |
| `path <dir> <from> <to>` | Shortest link path between two notes |
| `export <dir> [file]` | Graph as JSON (nodes, edges, broken links, audit) |
| `serve <dir> [port]` | Local studio plus `GET /api/graph` JSON |

## Studio

`node src/cli.js serve <dir>` serves a local page that draws the graph,
lets you click a note to see its links and backlinks, search, and read the
audit panel. You can also open `studio/index.html` through the server and
drop in `.md` files manually, or load the built-in sample vault.

## MCP server (for AI agents)

```sh
node src/mcp.js
```

A read-only stdio MCP server with five tools — `graph_stats`,
`search_notes`, `audit_graph`, `neighbors`, `shortest_path` — each taking
a vault `dir`. It never writes to your notes. See `SKILL.md` for agent
usage notes.

## Tests

```sh
npm test
```

## Honest limits

- Frontmatter support is a deliberate subset, not full YAML. Nested maps
  and multi-line strings are not parsed.
- Search is plain term frequency, not semantic/vector search.
- Two notes with the same file name in different folders share one graph
  id (the first one wins for link resolution). Rename one of them.
- The studio layout is a simple force simulation; very large vaults
  (thousands of notes) will be slow to draw. The CLI and MCP tools handle
  large vaults fine.
- KG-8 never edits your notes. Fixing broken links is up to you — the
  audit tells you exactly where they are.

## License

MIT — see [LICENSE](LICENSE).
