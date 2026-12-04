import { createContext, type Context } from './context.ts';
import { find, retryLane } from './find.ts';
import { cmp } from './geometry.ts';
import { improve } from './improve.ts';
import { centre, nudge } from './nudge.ts';
import { planned } from './planned.ts';
import { repair } from './repair.ts';
import { tidy } from './tidy.ts';
import type { RouteInput, RoutingOptions, RoutingReport, RoutingResult } from './types.ts';

/**
 * Routes every edge between boxes that stay where they are: each edge in turn (locked ones and
 * short ones first), then the improvement, repair, nudge and tidy passes unless `quick`.
 */
export function compute(input: RouteInput, rawOptions: RoutingOptions = {}): RoutingResult {
  const ctx = createContext(input, rawOptions),
    { previous, edges, state } = ctx;
  // Planned routes stay as planned: the passes below trade a crossing for bends or a backwards
  // side, which the plan's ranks avoid.
  for (const e of edges) {
    if (rawOptions.stopWhenOut && ctx.work.out) {
      const now = ctx.metrics(state.routes);
      return {
        routes: state.routes,
        report: {
          ...now,
          initial: now,
          accepted: 0,
          nudged: 0,
          edges: state.routes.length,
          milliseconds: Date.now() - ctx.began,
          passes: 0,
          unfinished: 'lines',
          ...spentOf(ctx),
        },
      };
    }
    const plan = planned(ctx, e);
    if (plan) state.fixedPlans.add(e.id);
    state.routes.push(plan ?? find(ctx, e, state.routes, previous.get(e.id)));
  }
  ctx.work.lines = ctx.work.out;
  return finish(ctx);
}

/** `spent` for the report: the steps used of `work`, when it was set. */
const spentOf = ({ rawOptions: { work }, work: { left } }: Context) =>
  work === undefined ? {} : { spent: Math.min(work, work - left) };

/** Run the quality passes with the routes in edge order. Fixed routes stay in their lanes. */
export function finish(ctx: Context): RoutingResult {
  const { rawOptions, work, facingFans, began, s, previous, edges, state, syncOpen, metrics } = ctx;
  // Keep ordinary paths in place before a blocked lane tries a different approach.
  const recover = () => {
    for (const [i, route] of state.routes.entries()) {
      if (!route.blocked || !edges[i].autoLane) continue;
      state.routes[i] = retryLane(
        ctx,
        edges[i],
        state.routes.filter((_, j) => j !== i),
        route,
        previous.get(route.id),
      );
    }
  };
  if (rawOptions.quick) recover();
  syncOpen();
  const before = metrics(state.routes);
  const accepted = improve(ctx),
    repaired = repair(ctx);
  if (!rawOptions.quick) {
    recover();
    syncOpen();
  }
  const nudged = nudge(ctx),
    tidyOn = !rawOptions.quick && rawOptions.tidy !== false,
    tidied = tidyOn ? tidy(ctx) : 0,
    centred = tidyOn ? centre(ctx) : 0,
    routes = state.routes;
  routes.sort((a, b) => cmp(a.id, b.id));
  const report: RoutingReport = {
    ...metrics(routes),
    initial: before,
    accepted,
    ...(facingFans && !rawOptions.quick ? { repaired } : {}),
    nudged,
    ...(tidyOn ? { tidied, centred } : {}),
    edges: routes.length,
    milliseconds: Date.now() - began,
    passes: rawOptions.quick ? 1 : s.passes,
    ...(work.out ? { unfinished: work.lines ? ('lines' as const) : ('passes' as const) } : {}),
    ...spentOf(ctx),
  };
  return { routes, report };
}
