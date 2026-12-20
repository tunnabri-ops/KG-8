#!/usr/bin/env node
'use strict';
/*
 * KG-8 MCP server (stdio, newline-delimited JSON-RPC 2.0).
 * Lets an AI agent query a Markdown vault as a graph: search, audit,
 * neighbours and shortest paths. Read-only; it never writes to the vault.
 */
const readline = require('node:readline');
const graphLib = require('./graph');
const { readVault } = require('./load');

const TOOLS = [
  {
    name: 'graph_stats',
    description: 'Note/edge counts, hubs, tag counts and orphan count for a Markdown vault directory.',
    inputSchema: { type: 'object', properties: { dir: { type: 'string' } }, required: ['dir'] },
  },
  {
    name: 'search_notes',
    description: 'Ranked full-text search over note titles, tags, headings and bodies.',
    inputSchema: {
      type: 'object',
      properties: { dir: { type: 'string' }, query: { type: 'string' }, limit: { type: 'number' } },
      required: ['dir', 'query'],
    },
  },
  {
    name: 'audit_graph',
    description: 'Broken links, orphan notes, notes with no backlinks, and tag counts.',
    inputSchema: { type: 'object', properties: { dir: { type: 'string' } }, required: ['dir'] },
  },
  {
    name: 'neighbors',
    description: 'Notes within N link hops of a note (by file name, title or slug).',
    inputSchema: {
      type: 'object',
      properties: { dir: { type: 'string' }, note: { type: 'string' }, depth: { type: 'number' } },
      required: ['dir', 'note'],
    },
  },
  {
    name: 'shortest_path',
    description: 'Shortest link path between two notes, or null when disconnected.',
    inputSchema: {
      type: 'object',
      properties: { dir: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } },
      required: ['dir', 'from', 'to'],
    },
  },
];

function callTool(name, args) {
  const graph = graphLib.buildGraph(readVault(args.dir));
  switch (name) {
    case 'graph_stats': return graphLib.audit(graph);
    case 'search_notes': return graphLib.search(graph, args.query, args.limit);
    case 'audit_graph': return graphLib.audit(graph);
    case 'neighbors': return graphLib.neighbors(graph, args.note, args.depth);
    case 'shortest_path': return graphLib.shortestPath(graph, args.from, args.to);
    default: throw new Error(`Unknown tool: ${name}`);
  }
}

function handle(message) {
  const { id, method, params } = message;
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: (params && params.protocolVersion) || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'kg-8', version: '1.0.0' },
      },
    };
  }
  if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
  if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  if (method === 'tools/call') {
    try {
      const value = callTool(params.name, params.arguments || {});
      return {
        jsonrpc: '2.0', id,
        result: { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0', id,
        result: { content: [{ type: 'text', text: String(err.message || err) }], isError: true },
      };
    }
  }
  if (id === undefined) return null; // notification, e.g. notifications/initialized
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
}

if (require.main === module) {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let message;
    try { message = JSON.parse(line); } catch { return; }
    const response = handle(message);
    if (response) process.stdout.write(JSON.stringify(response) + '\n');
  });
}

module.exports = { handle, TOOLS };
