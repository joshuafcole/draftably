#!/usr/bin/env node
/**
 * The hosted service's routing limit (`ROUTE_WORK`, `maxRouteWork`): times cold renders and checks
 * of grouped layered DAGs under it, each in its own process, and checks that every .draft in the
 * repository still draws in full under it, byte for byte as with no limit.
 *
 * Usage: pnpm bench:route-work [--max-ms 3500]
 *
 * Fails (exit 1) when a render or check takes longer than --max-ms, when one returns no drawing,
 * or when a repository file draws differently under the limit. The Worker allows 5 s of CPU; the
 * default bound leaves room for a slower machine than the one this ran on.
 */
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dist = path.join(root, 'packages/runtime/dist/index.js');
// The service's limit, read from its source so the two cannot drift.
const WORK = Number(
  /ROUTE_WORK = ([\d_]+)/
    .exec(fs.readFileSync(path.join(root, 'packages/service/src/draw.ts'), 'utf8'))[1]
    .replaceAll('_', ''),
);
const i = process.argv.indexOf('--max-ms'),
  maxMs = i > 0 ? Number(process.argv[i + 1]) : 3500;

/** A layered DAG of `n` labeled nodes in `groups` groups, with about `extra` more links a node. */
export function grouped(n, groups, seed, extra) {
  let s = seed;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const lines = ['diagram "Grouped" version=1'];
  for (let k = 0; k < groups; k++) lines.push(`group g${k} "Group ${k}"`);
  const per = Math.ceil(n / 6);
  for (let k = 0; k < n; k++)
    lines.push(`node n${k} "Service ${k}" in=g${Math.floor(rand() * groups)}`);
  let e = 0;
  for (let k = per; k < n; k++) {
    const a = (Math.floor(k / per) - 1) * per + Math.floor(rand() * per);
    lines.push(`edge e${e++} n${a} -> n${k} "call ${e}"`);
    for (let x = extra; x > 0; x--)
      if (rand() < x) {
        const b = Math.floor(rand() * k);
        if (b !== a) lines.push(`edge e${e++} n${b} -> n${k} "use ${e}"`);
      }
  }
  return lines.join('\n') + '\n';
}

// One cold call, in a child process: node route-work.mjs --one <render|validate> <json case>
if (process.argv[2] === '--one') {
  const [mode, spec] = [process.argv[3], JSON.parse(process.argv[4])];
  const { renderSvg, validate } = await import(dist);
  const source = grouped(spec.n, spec.groups, spec.seed, spec.extra),
    limits = { maxRouteWork: WORK },
    t = performance.now(),
    r =
      mode === 'render'
        ? await renderSvg(source, { limits })
        : await validate(source, { limits, layoutChecks: true });
  const note = r.diagnostics.find(d =>
    /ROUTE_UNFINISHED|route-unfinished/.test(d.code + d.nativeCode),
  );
  console.log(
    JSON.stringify({
      ms: Math.round(performance.now() - t),
      ok: mode === 'render' ? r.ok : !r.diagnostics.some(d => d.severity === 'error'),
      end: !note ? 'full' : mode === 'render' ? note.nativeCode : 'checks unfinished',
      edges: source.split('\nedge ').length - 1,
    }),
  );
  process.exit(0);
}

const cases = [
  ...[20, 40, 60, 80, 100].map(n => ({ n, groups: 5, seed: 7, extra: 0.4 })),
  { n: 100, groups: 5, seed: 7, extra: 3.5 },
  { n: 100, groups: 50, seed: 11, extra: 13 },
];
let failed = false;
console.log(`maxRouteWork ${WORK.toLocaleString()}, bound ${maxMs} ms\n`);
console.log('| nodes | groups | links | render ms | drawing | check ms | checks |');
console.log('| ---: | ---: | ---: | ---: | --- | ---: | --- |');
for (const c of cases) {
  const one = mode =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [fileURLToPath(import.meta.url), '--one', mode, JSON.stringify(c)],
        {
          encoding: 'utf8',
        },
      ),
    );
  const r = one('render'),
    v = one('validate');
  if (!r.ok || !v.ok || r.ms > maxMs || v.ms > maxMs) failed = true;
  console.log(`| ${c.n} | ${c.groups} | ${r.edges} | ${r.ms} | ${r.end} | ${v.ms} | ${v.end} |`);
}

// Every file in the repository draws in full under the limit, as with none.
const { renderSvg } = await import(dist);
const files = execSync("git ls-files '*.draft'", { cwd: root, encoding: 'utf8' })
  .trim()
  .split('\n');
let drawn = 0;
const differ = [];
for (const f of files) {
  const source = fs.readFileSync(path.join(root, f), 'utf8');
  const base = await renderSvg(source);
  if (!base.ok) continue;
  drawn++;
  const r = await renderSvg(source, { limits: { maxRouteWork: WORK } });
  if (!r.ok || r.value.svg !== base.value.svg) differ.push(f);
}
console.log(
  `\n${drawn - differ.length} of ${drawn} repository drawings unchanged under the limit.`,
);
if (differ.length) {
  console.error('Drawn differently under the limit:\n  ' + differ.join('\n  '));
  failed = true;
}
process.exit(failed ? 1 : 0);
