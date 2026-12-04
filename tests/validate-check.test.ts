import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { validate } from '../src/runtime';
import { compile } from '../src/dsl/compile';
import { checkNotes } from '../src/dsl/conflicts';

// The service's check (MCP validate_diagram, /v1/validate) is the runtime's validate. It must give
// the notes `draftably check` gives, less those that need the file on disk.
it('validate gives the same notes as draftably check on every example', async () => {
  const files = fs.readdirSync('examples').filter(f => f.endsWith('.draft'));
  expect(files.length).toBeGreaterThan(20);
  for (const f of files) {
    const source = fs.readFileSync(path.join('examples', f), 'utf8');
    const result = await validate(source, { layoutChecks: true });
    const want = checkNotes(await compile(source)).map(d => `${d.level} ${d.line} ${d.message}`);
    const got = result.diagnostics.map(d => `${d.severity} ${d.location?.line} ${d.message}`);
    expect(got, f).toEqual(want);
  }
  // Routes every example twice: about 5 s on CI.
}, 60_000);

it('validate reports a link that leaves its box against the flow', async () => {
  const source = `diagram "Order approval workflow"
node start "Order starts" shape=pill
node validate "Validate order"
node payment "Payment authorized?" shape=diamond
node reserve "Reserve stock"
node stock "Stock available?" shape=diamond
node pack "Pack order"
node ship "Ship order"
node cancel "Cancel order"
node end "End" shape=pill
edge begin start -> validate
edge check_payment validate -> payment
edge payment_yes payment -> reserve "Yes"
edge payment_no payment -> cancel "No"
edge check_stock reserve -> stock
edge stock_yes stock -> pack "Yes"
edge stock_no stock -> cancel "No"
edge dispatch pack -> ship
edge shipped ship -> end
edge cancelled cancel -> end
layout root engine=layered direction=down
`;
  // Off by default: the Mermaid package's parse() only needs to know the source compiles.
  expect((await validate(source)).diagnostics.map(d => d.nativeCode)).not.toContain(
    'backward-side',
  );
  const result = await validate(source, { layoutChecks: true });
  expect(result.diagnostics.map(d => d.nativeCode)).toContain('backward-side');
});
