'use strict';
/*
 * KG-8 core: turn a folder of Markdown notes into a small, queryable graph.
 * Zero dependencies. Works in Node (require) and in the browser (window.KG8).
 */

function slugify(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function baseName(path) {
  const clean = String(path || '').replace(/\\/g, '/');
  const file = clean.split('/').pop() || '';
  return file.replace(/\.(md|markdown|mdx)$/i, '');
}

/* Minimal YAML-frontmatter subset: `key: value`, `key: [a, b]`, and
 * block lists (`key:` followed by `- item` lines). Anything else is kept
 * as a plain string. This is deliberately not a full YAML parser. */
function parseFrontmatter(content) {
  const text = String(content || '');
  if (!text.startsWith('---')) return { data: {}, body: text };
  const end = text.indexOf('\n---', 3);
  if (end === -1) return { data: {}, body: text };
  const block = text.slice(3, end).replace(/^\r?\n/, '');
  const body = text.slice(end + 4).replace(/^\r?\n/, '');
  const data = {};
  let listKey = null;
  for (const rawLine of block.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const item = line.match(/^\s*-\s+(.*)$/);
    if (item && listKey) {
      data[listKey].push(stripQuotes(item[1].trim()));
      continue;
    }
    const pair = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!pair) { listKey = null; continue; }
    const key = pair[1];
    const value = pair[2].trim();
    if (value === '') { data[key] = []; listKey = key; continue; }
    listKey = null;
    if (value.startsWith('[') && value.endsWith(']')) {
      data[key] = value.slice(1, -1).split(',')
        .map((v) => stripQuotes(v.trim())).filter(Boolean);
    } else {
      data[key] = stripQuotes(value);
    }
  }
  return { data, body };
}

function stripQuotes(value) {
  if ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}

function extractLinks(body) {
  const links = [];
  const wiki = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
  let m;
  while ((m = wiki.exec(body)) !== null) {
    links.push({ target: m[1].trim(), kind: 'wikilink' });
  }
  const md = /(?<!!)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  while ((m = md.exec(body)) !== null) {
    const href = decodeURIComponent(m[2].trim());
    if (/^(https?:|mailto:|#)/i.test(href)) continue;
    links.push({ target: href.replace(/#.*$/, ''), kind: 'markdown' });
  }
  return links;
}

function extractTags(body, frontmatter) {
  const tags = new Set();
  const fm = frontmatter && frontmatter.tags;
  if (Array.isArray(fm)) fm.forEach((t) => tags.add(String(t).replace(/^#/, '')));
  else if (typeof fm === 'string') {
    fm.split(/[,\s]+/).filter(Boolean).forEach((t) => tags.add(t.replace(/^#/, '')));
  }
  const withoutCode = body.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
  const re = /(?:^|\s)#([A-Za-z][A-Za-z0-9_/-]*)/g;
  let m;
  while ((m = re.exec(withoutCode)) !== null) tags.add(m[1]);
  return [...tags].sort();
}

function parseNote(file) {
  const path = String(file.path || file.name || 'untitled.md').replace(/\\/g, '/');
  const { data, body } = parseFrontmatter(file.content || '');
  const heading = body.match(/^#\s+(.+)$/m);
  const title = (typeof data.title === 'string' && data.title) ||
    (heading ? heading[1].trim() : baseName(path));
  const words = body.split(/\s+/).filter(Boolean).length;
  return {
    id: slugify(baseName(path)) || slugify(title),
    path,
    title,
    tags: extractTags(body, data),
    frontmatter: data,
    links: extractLinks(body),
    headings: [...body.matchAll(/^#{1,6}\s+(.+)$/gm)].map((h) => h[1].trim()),
    words,
    body,
  };
}

/*
 * Build the graph. Link targets resolve by file slug, by title slug, or by
 * path slug, so [[My Note]], [x](my-note.md) and [x](notes/my-note.md)
 * can all point at the same note. Unresolved targets are reported as
 * broken links instead of being silently dropped.
 */
function buildGraph(files) {
  const notes = (files || []).map(parseNote);
  const byKey = new Map();
  for (const note of notes) {
    for (const key of [note.id, slugify(note.title), slugify(note.path.replace(/\.(md|markdown|mdx)$/i, ''))]) {
      if (key && !byKey.has(key)) byKey.set(key, note.id);
    }
  }
  const edges = [];
  const broken = [];
  const seen = new Set();
  for (const note of notes) {
    for (const link of note.links) {
      const key = slugify(baseName(link.target)) || slugify(link.target);
      const to = byKey.get(key) || byKey.get(slugify(link.target));
      if (!to) {
        broken.push({ from: note.id, target: link.target, kind: link.kind });
        continue;
      }
      if (to === note.id) continue;
      const edgeKey = note.id + '->' + to;
      if (seen.has(edgeKey)) continue;
      seen.add(edgeKey);
      edges.push({ from: note.id, to, kind: link.kind });
    }
  }
  const out = new Map(notes.map((n) => [n.id, []]));
  const back = new Map(notes.map((n) => [n.id, []]));
  for (const e of edges) { out.get(e.from).push(e.to); back.get(e.to).push(e.from); }
  const nodes = notes.map((n) => ({
    id: n.id, path: n.path, title: n.title, tags: n.tags,
    headings: n.headings, words: n.words,
    outLinks: out.get(n.id).slice().sort(),
    backlinks: back.get(n.id).slice().sort(),
  }));
  return { notes, nodes, edges, broken, byKey };
}

function audit(graph) {
  const orphans = graph.nodes
    .filter((n) => n.outLinks.length === 0 && n.backlinks.length === 0)
    .map((n) => n.id);
  const noBacklinks = graph.nodes
    .filter((n) => n.backlinks.length === 0 && n.outLinks.length > 0)
    .map((n) => n.id);
  const tagCounts = {};
  for (const n of graph.nodes) for (const t of n.tags) tagCounts[t] = (tagCounts[t] || 0) + 1;
  const hubs = graph.nodes
    .map((n) => ({ id: n.id, degree: n.outLinks.length + n.backlinks.length }))
    .sort((a, b) => b.degree - a.degree || a.id.localeCompare(b.id))
    .slice(0, 10);
  return {
    notes: graph.nodes.length,
    edges: graph.edges.length,
    brokenLinks: graph.broken,
    orphans,
    noBacklinks,
    tagCounts,
    hubs,
    totalWords: graph.nodes.reduce((sum, n) => sum + n.words, 0),
  };
}

function resolveId(graph, query) {
  if (!query) return null;
  const key = slugify(query);
  if (graph.nodes.some((n) => n.id === key)) return key;
  return graph.byKey.get(key) || null;
}

function neighbors(graph, query, depth) {
  const start = resolveId(graph, query);
  if (!start) return null;
  const maxDepth = Math.max(1, Math.min(5, depth || 1));
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const seen = new Map([[start, 0]]);
  let frontier = [start];
  for (let d = 1; d <= maxDepth; d += 1) {
    const next = [];
    for (const id of frontier) {
      const node = nodeById.get(id);
      for (const other of [...node.outLinks, ...node.backlinks]) {
        if (!seen.has(other)) { seen.set(other, d); next.push(other); }
      }
    }
    frontier = next;
  }
  return [...seen.entries()]
    .map(([id, d]) => ({ id, title: nodeById.get(id).title, depth: d }))
    .sort((a, b) => a.depth - b.depth || a.id.localeCompare(b.id));
}

function shortestPath(graph, fromQuery, toQuery) {
  const from = resolveId(graph, fromQuery);
  const to = resolveId(graph, toQuery);
  if (!from || !to) return null;
  if (from === to) return [from];
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const prev = new Map([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const id = queue.shift();
    const node = nodeById.get(id);
    for (const other of [...node.outLinks, ...node.backlinks]) {
      if (prev.has(other)) continue;
      prev.set(other, id);
      if (other === to) {
        const path = [to];
        let cur = id;
        while (cur) { path.unshift(cur); cur = prev.get(cur); }
        return path;
      }
      queue.push(other);
    }
  }
  return null;
}

/* Plain term-frequency search over title, tags, headings and body.
 * Title and tag hits weigh more; every query term must appear somewhere. */
function search(graph, query, limit) {
  const terms = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const results = [];
  for (const note of graph.notes) {
    const title = note.title.toLowerCase();
    const tags = note.tags.join(' ').toLowerCase();
    const headings = note.headings.join(' ').toLowerCase();
    const body = note.body.toLowerCase();
    let score = 0;
    let matched = true;
    for (const term of terms) {
      let termScore = 0;
      if (title.includes(term)) termScore += 8;
      if (tags.includes(term)) termScore += 5;
      if (headings.includes(term)) termScore += 3;
      termScore += Math.min(10, body.split(term).length - 1);
      if (termScore === 0) { matched = false; break; }
      score += termScore;
    }
    if (matched) results.push({ id: note.id, title: note.title, path: note.path, score });
  }
  return results
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, limit || 20);
}

function toJSON(graph) {
  return {
    generatedBy: 'KG-8',
    nodes: graph.nodes,
    edges: graph.edges,
    brokenLinks: graph.broken,
    audit: audit(graph),
  };
}

const api = {
  slugify, baseName, parseFrontmatter, extractLinks, extractTags,
  parseNote, buildGraph, audit, resolveId, neighbors, shortestPath,
  search, toJSON,
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.KG8 = api;
