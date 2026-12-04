/**
 * Print stored MCP calls (the `mcp_calls` table) as Markdown, one section per session: calls from
 * one account and client with no gap over 10 minutes.
 *
 *   pnpm service:calls [--since 2026-11-28] [--account <id>] [--local]
 *
 * Reads the deployed D1 unless `--local` is given (the database `pnpm service:dev` uses). Flags
 * after `--` go to `wrangler d1 execute`, such as `--env proof --persist-to <dir>`.
 */
import { execFileSync } from 'node:child_process';

const all = process.argv.slice(2),
  cut = all.indexOf('--'),
  argv = cut < 0 ? all : all.slice(0, cut),
  extra = cut < 0 ? [] : all.slice(cut + 1);
const opt = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const since = opt('--since') ?? new Date(Date.now() - 86_400_000).toISOString();
const account = opt('--account');
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

const sql = `SELECT at, account_id, client, tool, args, result, is_error, ms FROM mcp_calls
  WHERE at >= ${quote(since)}${account ? ` AND account_id = ${quote(account)}` : ''} ORDER BY id`;
const out = execFileSync(
  'pnpm',
  [
    'exec',
    'wrangler',
    'd1',
    'execute',
    'DB',
    argv.includes('--local') ? '--local' : '--remote',
    '--json',
    '--command',
    sql,
    ...extra,
  ],
  { cwd: 'packages/service', encoding: 'utf8', maxBuffer: 1 << 30 },
);
const rows = JSON.parse(out)[0].results as {
  at: string;
  account_id: string;
  client: string | null;
  tool: string;
  args: string;
  result: string;
  is_error: number;
  ms: number;
}[];

/** A call's arguments, with `code` shown as a block of its own. */
function args(json: string) {
  const { code, ...rest } = JSON.parse(json) as { code?: string };
  const opts = Object.keys(rest).length ? ` ${JSON.stringify(rest)}` : '';
  return code === undefined ? opts : `${opts}\n\n\`\`\`\n${code}\n\`\`\``;
}

/** A reply's text parts, and a note for each image. */
function reply(json: string) {
  const r = JSON.parse(json) as {
    message?: string;
    content?: { type: string; text?: string; data?: string }[];
  };
  if (r.message) return r.message;
  return (r.content ?? [])
    .map(c => (c.type === 'image' ? `[image: ${c.data}]` : c.text))
    .join('\n');
}

let last: (typeof rows)[number] | undefined;
for (const row of rows) {
  const gap = last ? Date.parse(row.at) - Date.parse(last.at) : Infinity;
  if (!last || gap > 600_000 || row.account_id !== last.account_id || row.client !== last.client)
    console.log(`\n## ${row.at} · account ${row.account_id} · ${row.client ?? 'no client'}\n`);
  console.log(`### ${row.tool}${row.is_error ? ' (error)' : ''} · ${row.ms} ms${args(row.args)}\n`);
  console.log(`\`\`\`text\n${reply(row.result)}\n\`\`\`\n`);
  last = row;
}
if (!rows.length) console.log(`No MCP calls since ${since}.`);
