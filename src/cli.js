#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const graphLib = require('./graph');
const { readVault } = require('./load');

const HELP = `KG-8 — Markdown notes as a queryable graph

Usage:
  kg8 index <dir>              Print graph summary (notes, edges, hubs)
  kg8 audit <dir>              Broken links, orphans, tag counts
  kg8 search <dir> <query...>  Full-text search, ranked
  kg8 neighbors <dir> <note> [depth]
  kg8 path <dir> <from> <to>   Shortest link path between two notes
  kg8 export <dir> [file]      Write graph JSON (stdout if no file)
  kg8 serve <dir> [port]       Local studio + /api/graph (default 4173)

Notes are plain .md files. Links may be [[wikilinks]] or [text](note.md).
`;

function load(dir) {
  if (!dir || !fs.existsSync(dir)) {
    console.error(`No such directory: ${dir || '(missing)'}`);
    process.exit(2);
  }
  return graphLib.buildGraph(readVault(dir));
}

function printAudit(graph) {
  const a = graphLib.audit(graph);
  console.log(`Notes: ${a.notes}  Edges: ${a.edges}  Words: ${a.totalWords}`);
  console.log(`\nBroken links (${a.brokenLinks.length}):`);
  for (const b of a.brokenLinks) console.log(`  ${b.from} -> ${b.target} (${b.kind})`);
  console.log(`\nOrphans — no links in or out (${a.orphans.length}):`);
  for (const id of a.orphans) console.log(`  ${id}`);
  console.log(`\nLinked out but nothing links back (${a.noBacklinks.length}):`);
  for (const id of a.noBacklinks) console.log(`  ${id}`);
  const tags = Object.entries(a.tagCounts).sort((x, y) => y[1] - x[1]);
  console.log(`\nTags (${tags.length}):`);
  for (const [tag, count] of tags) console.log(`  #${tag}  ${count}`);
  console.log('\nHubs (most connected):');
  for (const h of a.hubs) console.log(`  ${h.id}  degree ${h.degree}`);
}

function serve(dir, port) {
  const studioDir = path.join(__dirname, '..', 'studio');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/graph') {
      const graph = load(dir);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(graphLib.toJSON(graph)));
      return;
    }
    if (url.pathname === '/graph.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end(fs.readFileSync(path.join(__dirname, 'graph.js')));
      return;
    }
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const file = path.join(studioDir, path.basename(name));
    if (!fs.existsSync(file)) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'text/plain' });
    res.end(fs.readFileSync(file));
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`KG-8 studio: http://127.0.0.1:${port}  (vault: ${path.resolve(dir)})`);
  });
}

function main(argv) {
  const [command, dir, ...rest] = argv;
  switch (command) {
    case 'index': {
      const graph = load(dir);
      const a = graphLib.audit(graph);
      console.log(`Notes: ${a.notes}  Edges: ${a.edges}  Broken: ${a.brokenLinks.length}  Orphans: ${a.orphans.length}`);
      for (const n of graph.nodes) {
        console.log(`  ${n.id} — ${n.title} [${n.tags.map((t) => '#' + t).join(' ')}] out:${n.outLinks.length} in:${n.backlinks.length}`);
      }
      break;
    }
    case 'audit':
      printAudit(load(dir));
      break;
    case 'search': {
      const query = rest.join(' ');
      if (!query) { console.error('Give a search query.'); process.exit(2); }
      const results = graphLib.search(load(dir), query);
      if (!results.length) console.log('No matches.');
      for (const r of results) console.log(`${r.score}\t${r.id}\t${r.title} (${r.path})`);
      break;
    }
    case 'neighbors': {
      const result = graphLib.neighbors(load(dir), rest[0], Number(rest[1]) || 1);
      if (!result) { console.error(`Note not found: ${rest[0]}`); process.exit(1); }
      for (const n of result) console.log(`${'  '.repeat(n.depth)}${n.id} — ${n.title}`);
      break;
    }
    case 'path': {
      const result = graphLib.shortestPath(load(dir), rest[0], rest[1]);
      if (!result) { console.log('No path found.'); process.exit(1); }
      console.log(result.join(' -> '));
      break;
    }
    case 'export': {
      const json = JSON.stringify(graphLib.toJSON(load(dir)), null, 2);
      if (rest[0]) { fs.writeFileSync(rest[0], json + '\n'); console.log(`Wrote ${rest[0]}`); }
      else console.log(json);
      break;
    }
    case 'serve':
      load(dir); // fail early on a bad path
      serve(dir, Number(rest[0]) || 4173);
      break;
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      console.log(HELP);
      break;
    default:
      console.error(`Unknown command: ${command}\n\n${HELP}`);
      process.exit(2);
  }
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { main };
