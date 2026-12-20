'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const g = require('../src/graph');
const { readVault } = require('../src/load');
const mcp = require('../src/mcp');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('ok -', name);
}

const vaultDir = path.join(__dirname, '..', 'examples', 'vault');
const graph = g.buildGraph(readVault(vaultDir));

test('slugify normalises titles', () => {
  assert.strictEqual(g.slugify('Graph Theory!'), 'graph-theory');
  assert.strictEqual(g.slugify('Café Note'), 'cafe-note');
});

test('frontmatter inline list tags are read', () => {
  const note = graph.notes.find((n) => n.id === 'index');
  assert.deepStrictEqual(note.tags, ['meta', 'start']);
  assert.strictEqual(note.title, 'Index');
});

test('frontmatter block list tags are read', () => {
  const note = graph.notes.find((n) => n.id === 'graph-theory');
  assert.ok(note.tags.includes('math'));
});

test('inline hashtags are read, code spans ignored', () => {
  const note = g.parseNote({ path: 'a.md', content: '# A\nReal #tag and `#notatag`' });
  assert.deepStrictEqual(note.tags, ['tag']);
});

test('wikilinks and markdown links both become edges', () => {
  const gt = graph.nodes.find((n) => n.id === 'graph-theory');
  assert.ok(gt.outLinks.includes('shortest-path'));
  assert.ok(gt.outLinks.includes('note-taking'));
});

test('backlinks are computed', () => {
  const gt = graph.nodes.find((n) => n.id === 'graph-theory');
  assert.ok(gt.backlinks.includes('index'));
  assert.ok(gt.backlinks.includes('note-taking'));
});

test('broken links are reported, not dropped', () => {
  assert.strictEqual(graph.broken.length, 1);
  assert.strictEqual(graph.broken[0].target, 'Missing Note');
  assert.strictEqual(graph.broken[0].from, 'note-taking');
});

test('orphans are detected', () => {
  assert.deepStrictEqual(g.audit(graph).orphans, ['lonely']);
});

test('external and anchor links are ignored', () => {
  const links = g.extractLinks('[web](https://example.com) [top](#top) [[Real]]');
  assert.deepStrictEqual(links.map((l) => l.target), ['Real']);
});

test('duplicate and self links collapse to one edge', () => {
  const gr = g.buildGraph([
    { path: 'a.md', content: '# A\n[[B]] [[B]] [[A]]' },
    { path: 'b.md', content: '# B' },
  ]);
  assert.strictEqual(gr.edges.length, 1);
});

test('links resolve by title and by nested path', () => {
  const gr = g.buildGraph([
    { path: 'notes/deep-note.md', content: '---\ntitle: Deep Thought\n---\n# Deep Thought' },
    { path: 'a.md', content: '# A\n[[Deep Thought]] [x](notes/deep-note.md)' },
  ]);
  assert.strictEqual(gr.broken.length, 0);
  assert.strictEqual(gr.edges.length, 1);
});

test('search ranks title hits first and requires every term', () => {
  const results = g.search(graph, 'graph');
  assert.strictEqual(results[0].id, 'graph-theory');
  assert.strictEqual(g.search(graph, 'graph zzznotfound').length, 0);
});

test('neighbours respect depth', () => {
  const one = g.neighbors(graph, 'index', 1).map((n) => n.id);
  assert.ok(one.includes('graph-theory'));
  assert.ok(!one.includes('shortest-path'));
  const two = g.neighbors(graph, 'index', 2).map((n) => n.id);
  assert.ok(two.includes('shortest-path'));
});

test('shortest path finds a route and reports disconnected notes', () => {
  assert.deepStrictEqual(
    g.shortestPath(graph, 'index', 'shortest-path'),
    ['index', 'graph-theory', 'shortest-path']);
  assert.strictEqual(g.shortestPath(graph, 'index', 'lonely'), null);
  assert.strictEqual(g.shortestPath(graph, 'index', 'nope'), null);
});

test('audit counts tags and hubs', () => {
  const a = g.audit(graph);
  assert.strictEqual(a.notes, 5);
  assert.strictEqual(a.tagCounts.workflow, 2);
  assert.strictEqual(a.hubs[0].id, 'graph-theory');
});

test('JSON export is serialisable and complete', () => {
  const json = JSON.parse(JSON.stringify(g.toJSON(graph)));
  assert.strictEqual(json.nodes.length, 5);
  assert.strictEqual(json.brokenLinks.length, 1);
});

test('MCP tools/list and tools/call work', () => {
  const list = mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.strictEqual(list.result.tools.length, 5);
  const call = mcp.handle({
    jsonrpc: '2.0', id: 2, method: 'tools/call',
    params: { name: 'search_notes', arguments: { dir: vaultDir, query: 'graph' } },
  });
  const value = JSON.parse(call.result.content[0].text);
  assert.strictEqual(value[0].id, 'graph-theory');
});

test('MCP unknown method returns a JSON-RPC error', () => {
  const res = mcp.handle({ jsonrpc: '2.0', id: 3, method: 'nope' });
  assert.strictEqual(res.error.code, -32601);
});

test('studio and docs files exist', () => {
  for (const f of ['studio/index.html', 'README.md', 'LICENSE', 'SKILL.md', 'package.json']) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', f)), f);
  }
});

console.log(`\n${passed} tests passed`);
