import { expect, it } from 'vitest';
import { renderSvg, validate } from '../src/runtime';

// A layered DAG of 20 labeled nodes in 5 groups: groups make routing costly (TASK-0099 W6.8).
function grouped() {
  let s = 7;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const lines = ['diagram "Grouped" version=1'];
  for (let g = 0; g < 5; g++) lines.push(`group g${g} "Group ${g}"`);
  for (let i = 0; i < 20; i++)
    lines.push(`node n${i} "Service ${i}" in=g${Math.floor(rand() * 5)}`);
  for (let i = 4; i < 20; i++) {
    const a = Math.floor(i / 4 - 1) * 4 + Math.floor(rand() * 4);
    lines.push(`edge e${i} n${a} -> n${i} "call ${i}"`);
  }
  return lines.join('\n') + '\n';
}

const end = (r: { diagnostics: readonly { code: string; nativeCode?: string }[] }) =>
  r.diagnostics.find(d => d.code === 'DRAFT_ROUTE_UNFINISHED')?.nativeCode ?? 'full';

it('renders a drawing within a route work limit and says how routing ended', async () => {
  const source = grouped();
  // Too little for the full routing, enough for quick mode.
  const rough = await renderSvg(source, { limits: { maxRouteWork: 1_000_000 } });
  expect(rough.ok && end(rough)).toBe('rough');
  // Too little for either: some lines run through what is in the way.
  const stopped = await renderSvg(source, { limits: { maxRouteWork: 1_000 } });
  const again = await renderSvg(source, { limits: { maxRouteWork: 1_000 } });
  expect(stopped.ok && end(stopped)).toBe('stopped');
  // Work, not time: the same source and limit draw the same.
  expect(stopped.ok && again.ok && stopped.value.svg === again.value.svg).toBe(true);
  expect(end(await renderSvg(source))).toBe('full');
});

it('validate keeps the box checks and says the line checks did not finish', async () => {
  const result = await validate(grouped(), {
    layoutChecks: true,
    limits: { maxRouteWork: 1_000 },
  });
  expect(result.ok).toBe(true);
  const codes = result.diagnostics.map(d => d.nativeCode);
  expect(codes).toContain('route-unfinished');
  for (const line of ['edge-through-node', 'edge-through-title', 'label-collision'])
    expect(codes).not.toContain(line);
});

it('a limited Compare keeps both color schemes', async () => {
  // The dark pass routes the panels again: it must route them as the light pass did.
  const source = grouped()
    .replace('version=1', 'version=1\ncompare "before" "after"')
    .replace(/^node n3 "Service 3"(.*)$/m, '~node n3 "Service 3"$1 shape=diamond was-shape=box');
  const r = await renderSvg(source, { colorScheme: 'auto', limits: { maxRouteWork: 1_000 } });
  expect(r.ok && end(r)).toBe('stopped');
  expect(r.ok && r.value.svg.includes('light-dark(')).toBe(true);
});
