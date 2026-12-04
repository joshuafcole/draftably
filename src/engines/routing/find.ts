import { conflicts, crossesItself, flatten, parallelConflicts, unflatten } from './conflicts.ts';
import type { Context } from './context.ts';
import { crossingFloor, doglegs, laneLines } from './doglegs.ts';
import {
  bendsOf,
  blocked,
  center,
  cmp,
  compress,
  distance,
  EPS,
  inflate,
  insideLength,
  lengthOf,
  pathLength,
  round,
  segments,
  SIDES,
  vector,
} from './geometry.ts';
import { Queue } from './heap.ts';

/** The sides a line to a code range may meet: the listing's left and right. */
const LEVEL_SIDES: Side[] = ['right', 'left'];
import { simplify } from './paths.ts';
import { port } from './ports.ts';
import { createScorer } from './score.ts';
import { search, WINDOWS, type Window } from './search.ts';
import { sidePairs } from './sidepairs.ts';
import { BACK_IN, BACK_OUT, BAND_COST, DETOUR_RATIO, DETOUR_SOFT } from './tuning.ts';
import type { Candidate, Obstacle, Point, PriorRoute, Route, RouteEdge, Side } from './types.ts';

/** The sides an edge had before, to keep them (`portStability`) or, with `quick`, to reuse them. */
type Prior = PriorRoute | null | undefined;
/** The best route so far: its candidate, points, score and place in the build order. */
type Best = Candidate & { points: Point[]; score: number; gen: number };
/** A path waiting in the queue: a straight line (`path`) or a dogleg before `compress` (`raw`). */
interface Trial {
  c: Candidate;
  o: Obstacle[];
  /** Under the score the path can get. */
  floor: number;
  /** Its side pair's place, then its own, in the build order. */
  idx: number;
  k: number;
  raw?: Point[];
  path?: Point[];
}
/** A side pair whose doglegs are not built yet. */
interface Stubbed {
  c: Candidate;
  o: Obstacle[];
  stubs: number;
  idx: number;
  min: number;
}

// A line may cross a title band straight into any member, not only a top one, when the
// way round the group is over `DETOUR_RATIO` times the length of the crossing route. A band is
// also a cost to weigh, not a wall (FEEL.md): a gated route that reads against the flow, or
// takes the long way round from a side the file set, tries the crossing too, and takes it when
// it scores better by more than `BAND_COST`.
export function retryLane(
  ctx: Context,
  e: RouteEdge,
  used: Route[],
  route: Route,
  old?: Prior,
  wall: Obstacle[] = [],
) {
  if (!route.blocked || !e.autoLane || !e.cfg.waypoints?.length) return route;
  // Let the line find its own approach to a blocked lane. Keep both ports and the
  // inner waypoints that carry the line along its track.
  const wp = e.cfg.waypoints;
  for (const waypoints of [wp.slice(1, -1), wp.slice(1), wp.slice(0, -1)]) {
    const free = find(ctx, { ...e, cfg: { ...e.cfg, waypoints } }, used, old, wall);
    if (free.blocked) continue;
    if (waypoints.length) free.retainedLane = true;
    return free;
  }
  return route;
}

export function find(
  ctx: Context,
  e: RouteEdge,
  used: Route[],
  old?: Prior,
  wall: Obstacle[] = [],
  seekClearance = false,
): Route {
  const { rects, titleBands, obsFor, scores, opened } = ctx;
  const gated = findIn(ctx, e, used, old, false, wall, seekClearance);
  if (!titleBands || !obsFor(e, false).some(r => r.gates)) return gated;
  const a = rects.get(e.from)!,
    b = rects.get(e.to)!,
    ca = center(a),
    cb = center(b),
    // No route between the boxes is shorter than the gap between them.
    floor =
      Math.max(0, Math.abs(ca.x - cb.x) - (a.w + b.w) / 2) +
      Math.max(0, Math.abs(ca.y - cb.y) - (a.h + b.h) / 2),
    gatedLength = gated.blocked ? Infinity : pathLength(gated.points),
    long = gatedLength > DETOUR_RATIO * floor,
    pinned = [e.cfg.fromSide, e.cfg.toSide].some(x => x && x !== 'auto'),
    weigh =
      !gated.blocked &&
      (against(ctx, e, gated) || (pinned && gatedLength > DETOUR_SOFT * floor + 40));
  if (!long && !weigh) return gated;
  const open = findIn(ctx, e, used, old, true, wall, seekClearance);
  if (open.blocked) return gated;
  const shorter = long && gatedLength > DETOUR_RATIO * pathLength(open.points),
    better = weigh && scores.get(open)! + BAND_COST < scores.get(gated)!;
  if (!shorter && !better) return gated;
  opened.add(open);
  return open;
}
// Whether route `r` of forward edge `e` reads against its layout's direction: out of or into
// a backward side (`BACK_OUT`, `BACK_IN`).
function against(ctx: Context, e: RouteEdge, r: Route) {
  const { rects, flowOf } = ctx;
  const ca = center(rects.get(e.from)!),
    cb = center(rects.get(e.to)!),
    flow = flowOf(e);
  return (
    !!flow &&
    e.from !== e.to &&
    (flow === 'down' ? cb.y - ca.y : cb.x - ca.x) > 20 &&
    (BACK_OUT[flow].includes(r.fromSide) || BACK_IN[flow].includes(r.toSide))
  );
}
// `used` stays the same through a `findIn`, which checks many candidates against it.
function findIn(
  ctx: Context,
  e: RouteEdge,
  used: Route[],
  old: Prior,
  open: boolean,
  wall: Obstacle[] = [],
  seekClearance = false,
) {
  const flattened = flatten(used);
  try {
    return findAmong(ctx, e, used, old, open, wall, false, seekClearance);
  } finally {
    if (flattened) unflatten(used);
  }
}
function findAmong(
  ctx: Context,
  e: RouteEdge,
  used: Route[],
  old: Prior,
  open: boolean,
  wall: Obstacle[] = [],
  loose = false,
  seekClearance = false,
): Route {
  const { rects, groups, s, near, rawOptions, obsFor, scores } = ctx;
  const a = rects.get(e.from)!,
    b = rects.get(e.to)!,
    cfg = e.cfg,
    all = wall.length ? [...obsFor(e, open), ...wall] : obsFor(e, open),
    // `loose`: the groups that hold neither end stop being walls, only boxes block. A line still
    // crosses a group's title band only upright, never along it.
    edgeObs = loose
      ? all.flatMap((r): Obstacle[] => {
          const g = groups.get(r.id ?? '');
          if (!g) return [r];
          const lip = Math.max(s.clearance, s.standoff);
          return [
            {
              id: g.id + ':header-band',
              x: g.x - s.clearance,
              w: g.w + 2 * s.clearance,
              y: g.y - lip,
              h: (g.titleHeight ?? 28) + s.clearance + lip,
              across: true,
            },
          ];
        })
      : all;
  // `e.pin`: the repair pass's port order for a fan, a side and offset at either end.
  const pin = e.pin || {};
  // An end at a code range (`fromAt`, `toAt`) meets its node's left or right side.
  const from: Side[] = pin.from
      ? [pin.from.side]
      : cfg.fromSide && cfg.fromSide !== 'auto'
        ? [cfg.fromSide]
        : cfg.fromAt !== undefined
          ? LEVEL_SIDES
          : rawOptions.quick && old
            ? [old.fromSide]
            : SIDES,
    to: Side[] = pin.to
      ? [pin.to.side]
      : cfg.toSide && cfg.toSide !== 'auto'
        ? [cfg.toSide]
        : cfg.toAt !== undefined
          ? LEVEL_SIDES
          : rawOptions.quick && old
            ? [old.toSide]
            : SIDES;
  const { axis, score, sideFloor } = createScorer(ctx, e, used, old, from, to);
  const candidates: Candidate[] = [];
  let best = null as Best | null;
  // Paths are tried best first, not in the order the side pairs build them. A path built earlier
  // (`gen`, lower) still wins a tie within 0.01, as it did when it was tried first; a later one
  // must beat the best by 0.01.
  const boundFor = (gen: number) =>
    !best ? Infinity : gen < best.gen ? best.score + 0.01 : best.score - 0.01;
  const remember = (points: Point[] | null, c: Candidate, o = c.obs, gen = Infinity) => {
    if (!points) return;
    const bound = boundFor(gen);
    const full = compress([c.start, ...points, c.end]);
    for (let i = 2; i < full.length; i++) {
      const a = full[i - 2],
        b = full[i - 1],
        d = full[i];
      if (
        ((Math.abs(a.x - b.x) < EPS && Math.abs(b.x - d.x) < EPS) ||
          (Math.abs(a.y - b.y) < EPS && Math.abs(b.y - d.y) < EPS)) &&
        (b.x - a.x) * (d.x - b.x) + (b.y - a.y) * (d.y - b.y) < -0.001
      )
        return;
    }
    // A path whose cheap terms cannot beat the best needs no obstacle checks.
    if (best && score(full, c, bound, true) === Infinity) return;
    // No doubled-back first/last segments after attaching shape stubs.
    if (
      full.length < 2 ||
      segments(full).some(([u, v], i) => i > 0 && i < full.length - 2 && blocked(u, v, o))
    )
      return;
    const scoreValue = score(full, c, bound);
    if (!best || scoreValue < bound) best = { ...c, points: full, score: scoreValue, gen };
  };
  const lanes = laneLines(used, s);
  // Every straight line and dogleg of every side pair, tried best first below. `floor` is under
  // the score `remember` gives the path: its length with its stubs (`compress` keeps length) and
  // the side terms, less `score`'s slack and a unit for the coordinates `compress` rounds.
  // Ties go to the side pair, then the path, built first.
  const pool = new Queue<Trial>(
    (p, q) =>
      p.floor < q.floor ||
      (p.floor === q.floor && (p.idx < q.idx || (p.idx === q.idx && p.k < q.k))),
  );
  // The terms of `score` that depend on the side pair alone: far sides, conventions, port
  // stability, fan-out and axis.
  // Side pairs whose doglegs are built only when the best path so far leaves them room: `min`
  // is under the floor of each of their doglegs.
  const pairs: Stubbed[] = [];
  const addDoglegs = (c: Candidate, o: Obstacle[]) => {
    const stubs = sideFloor(c) + distance(c.start, c.as) + distance(c.bs, c.end);
    pairs.push({ c, o, stubs, idx: pairs.length, min: stubs + distance(c.as, c.bs) });
  };
  // A path at or above this can win nothing: not even a tie.
  const cutoff = () => (best ? best.score + 0.01 : Infinity);
  // A path's place in the order the side pairs build them.
  const genOf = (p: Trial) => p.idx * 1e6 + p.k + 1;
  // Crossings no dogleg can avoid also go in its floor.
  const crossed = crossingFloor(used);
  const expand = ({ c, o, stubs, idx }: Stubbed) => {
    const crossings = crossed(c.as, c.bs);
    doglegs(c.as, c.bs, o, s, lanes, near, cutoff() - stubs, (raw, k, horizontal) => {
      let floor = stubs + lengthOf(raw) + bendsOf(c.start, raw, c.end) * s.bendPenalty;
      if (floor >= cutoff()) return;
      floor += crossings(raw, horizontal) * s.crossingPenalty;
      if (floor < cutoff()) pool.push({ c, o, raw, floor, idx, k });
    });
  };
  // Out of work, no side pair is tried: the line is drawn through what is in the way, below.
  const pairsOf = ctx.work.left < 0 ? [] : sidePairs(ctx, e, used, edgeObs, from, to, axis, old);
  for (const pair of pairsOf) {
    const { c } = pair;
    if (!pair.tight) candidates.push(c);
    if (!pair.paths) continue;
    // Preserve genuinely straight facing connections even when two 13px
    // stubs would overlap inside a narrow but valid inter-node gap.
    if (pair.straight)
      pool.push({
        c,
        o: c.obs,
        path: [c.start, c.end],
        floor: sideFloor(c) + distance(c.start, c.end),
        idx: pairs.length,
        k: -1,
      });
    addDoglegs(c, pair.walls);
  }
  // Best first, so the best route is found early and the floor stops the rest. A side pair's
  // doglegs join the queue before any path whose floor is at or above the pair's `min`.
  pairs.sort((p, q) => p.min - q.min || p.idx - q.idx);
  // Each side pair's doglegs and each path tried cost a step per four obstacles they are tested
  // against: about what a search step costs. Out of work, the paths found so far are all there is.
  const { work } = ctx;
  for (let next = 0; ;) {
    if (work.left < 0) {
      work.out = true;
      break;
    }
    const head = pool.items[0];
    if (next < pairs.length && (!head || pairs[next].min <= head.floor)) {
      if (pairs[next].min >= cutoff()) next = pairs.length;
      else {
        work.left -= 1 + (pairs[next].o.length >> 2);
        expand(pairs[next++]);
      }
      continue;
    }
    if (!head || head.floor >= cutoff()) break;
    const p = pool.pop();
    work.left -= 1 + (p.o.length >> 2);
    if (p.path) {
      remember(p.path, p.c, p.c.obs, genOf(p));
      continue;
    }
    const ps = compress(p.raw!);
    if (!segments(ps).some(([u, v]) => blocked(u, v, p.o))) remember(ps, p.c, p.o, genOf(p));
  }
  candidates.sort((a, b) => a.lower - b.lower || cmp(a.fs + ':' + a.ts, b.fs + ':' + b.ts));
  // Search is reserved for candidates whose lower bound can beat the best.
  // Dragging keeps this bounded; settled diagrams receive refinement passes.
  let searches = 0;
  for (const c of candidates) {
    if (best && c.lower > best.score) continue;
    if (searches++ >= (rawOptions.quick ? 1 : 3)) break;
    // A clean route out of or into a far side still loops round the outside: a forward route
    // with one bend more is found only by the search, so the search goes on.
    if (
      best &&
      !(ctx.facingFans && ctx.far({ ...e, fromSide: best.fs, toSide: best.ts })) &&
      !conflicts(best.points, used).crossings &&
      !parallelConflicts(best.points, used, s.edgeGap).lanePairs &&
      !cfg.waypoints?.length &&
      !seekClearance &&
      best.points.length <= 6
    )
      break;
    // No grid search can reach a waypoint inside a solid obstacle.
    if (
      cfg.waypoints?.some(point => {
        const grid = { x: round(point.x), y: round(point.y) };
        return blocked(grid, grid, c.obs);
      })
    )
      continue;
    const points = [c.as, ...(cfg.waypoints || []), c.bs],
      path: Point[] = [];
    let ok = true;
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1],
        q = points[i];
      // Crossing and standoff costs dwarf the distance heuristic, so an open search floods most
      // of the grid. It searches the two boxes' span plus a margin first, and widens only when
      // that fails.
      const span = {
          x0: Math.min(a.x, b.x, p.x, q.x),
          y0: Math.min(a.y, b.y, p.y, q.y),
          x1: Math.max(a.x + a.w, b.x + b.w, p.x, q.x),
          y1: Math.max(a.y + a.h, b.y + b.h, p.y, q.y),
        },
        grow = (r: Window, m: number): Window => ({
          x0: r.x0 - m,
          y0: r.y0 - m,
          x1: r.x1 + m,
          y1: r.y1 + m,
        });
      let part: Point[] | null = null;
      for (const m of rawOptions.window === false ? [null] : WINDOWS) {
        const win = m === null ? null : grow(span, m);
        // The standoff makes some searches wander; it gets a larger budget.
        part = search(p, q, c.obs, used, s, near, near.length ? 64000 : 16000, win, ctx.work);
        if (part) break;
      }
      if (!part) {
        ok = false;
        break;
      }
      path.push(...part);
    }
    if (ok) remember(path, c);
  }
  // A search on either side of a waypoint can return a path that reverses at the join.
  // Try the four direct orthogonal approaches through the same waypoint.
  if (!best && cfg.waypoints?.length === 1) {
    const point = cfg.waypoints[0];
    for (const c of candidates) {
      for (const into of [
        { x: c.as.x, y: point.y },
        { x: point.x, y: c.as.y },
      ])
        for (const out of [
          { x: c.bs.x, y: point.y },
          { x: point.x, y: c.bs.y },
        ]) {
          const path = [c.as, into, point, out, c.bs];
          if (
            segments(path).every(([a, b]) => !blocked(a, b, c.obs)) &&
            !crossesItself(compress([c.start, ...path, c.end]))
          )
            remember(path, c);
        }
    }
  }
  if (!best && rawOptions.quick && old)
    return findAmong(ctx, e, used, null, open, wall, loose, seekClearance);
  // Groups stacked edge to edge (rows of a lane layout) can leave no way round one that holds
  // neither end: the line crosses it, square through its borders, rather than give up.
  if (!best && !loose && ctx.facingFans && edgeObs.some(r => groups.has(r.id ?? '')))
    return findAmong(ctx, e, used, old, open, wall, true, seekClearance);
  if (!best) {
    // No clear route: draw one anyway, through what is in the way. It still leaves and enters
    // square to its sides, a stub out, and turns in the gap between them, never along a box.
    const ca = center(a),
      cb = center(b),
      facing = (x: Side, p: Point, q: Point) =>
        vector[x].x * (q.x - p.x) + vector[x].y * (q.y - p.y),
      toward = (sides: Side[], p: Point, q: Point) =>
        ctx.facingFans
          ? sides.reduce((x, y) => (facing(y, p, q) > facing(x, p, q) + EPS ? y : x))
          : sides[0],
      // An end at a code range or row keeps its line on the range's side.
      at = (v: number | undefined, x: Side) =>
        typeof v === 'number' && LEVEL_SIDES.includes(x) ? v : 0,
      n = s.clearance + 3,
      upright = (x: Side) => x === 'top' || x === 'bottom',
      // The boxes a line runs through, other than its own ends: what a reader sees as broken
      // (check's edge-through-node). A line on a box's border is hidden in it, so it counts.
      boxes = [...rects].filter(([id, r]) => id !== e.from && id !== e.to && !r.frame),
      crossed = (ps: Point[]) =>
        boxes.filter(([, r]) => insideLength(ps, inflate(r, 1)) > EPS).length,
      // How far a stub can leave side `x` at `p` before it meets another box: half the gap to
      // the nearest one in its way, so the line runs down the middle of the gap.
      room = (x: Side, p: Point) => {
        let gap = Infinity;
        for (const [, r] of boxes) {
          const d = upright(x)
            ? p.x > r.x && p.x < r.x + r.w
              ? x === 'top'
                ? p.y - (r.y + r.h)
                : r.y - p.y
              : Infinity
            : p.y > r.y && p.y < r.y + r.h
              ? x === 'left'
                ? p.x - (r.x + r.w)
                : r.x - p.x
              : Infinity;
          if (d >= 0) gap = Math.min(gap, d);
        }
        return Math.min(n, gap / 2);
      },
      // Out square, a stub `na`/`nb` long, and across: in the middle between the stubs, or, with
      // `outer` and both ends on the same side, round the outside of the farther one.
      squareOut = (fs: Side, ts: Side, start: Point, end: Point, na = n, nb = n, outer = false) => {
        const as = { x: start.x + vector[fs].x * na, y: start.y + vector[fs].y * na },
          bs = { x: end.x + vector[ts].x * nb, y: end.y + vector[ts].y * nb },
          far = (u: number, v: number, x: Side) =>
            x === 'right' || x === 'bottom' ? Math.max(u, v) : Math.min(u, v),
          mx = outer && fs === ts && !upright(fs) ? far(as.x, bs.x, fs) : (as.x + bs.x) / 2,
          my = outer && fs === ts && upright(fs) ? far(as.y, bs.y, fs) : (as.y + bs.y) / 2,
          bridge = !upright(fs)
            ? upright(ts)
              ? [{ x: bs.x, y: as.y }]
              : [
                  { x: mx, y: as.y },
                  { x: mx, y: bs.y },
                ]
            : upright(ts)
              ? [
                  { x: as.x, y: my },
                  { x: bs.x, y: my },
                ]
              : [{ x: as.x, y: bs.y }];
        return compress([start, as, ...bridge, bs, end]);
      },
      fs0 = toward(from, ca, cb),
      ts0 = toward(to, cb, ca),
      // A lane's waypoints can double back on a stand-in, so it keeps the plain corner.
      search = ctx.facingFans && !cfg.waypoints?.length,
      line = (fs: Side, ts: Side, fitted = false) => {
        const start = port(a, fs, at(cfg.fromAt, fs)),
          end = port(b, ts, at(cfg.toAt, ts));
        if (!ctx.facingFans || cfg.waypoints?.length)
          return [compress([start, { x: end.x, y: start.y }, end])];
        if (!fitted) return [squareOut(fs, ts, start, end)];
        const na = room(fs, start),
          nb = room(ts, end);
        return [squareOut(fs, ts, start, end, na, nb), squareOut(fs, ts, start, end, na, nb, true)];
      };
    // The sides that face each other, square out of and into them, unless that line runs
    // through a box and another does not: with boxes pinned flush round an end, every side's
    // full stub can land in a neighbour, so the others are tried with stubs that fit their gaps.
    let pick = { fs: fs0, ts: ts0, points: line(fs0, ts0)[0] },
      count = crossed(pick.points);
    if (search && count)
      choose: for (const fs of [fs0, ...from.filter(x => x !== fs0)])
        for (const ts of [ts0, ...to.filter(x => x !== ts0)])
          for (const points of line(fs, ts, true)) {
            const c = crossed(points);
            if (c < count) {
              pick = { fs, ts, points };
              count = c;
            }
            if (!count) break choose;
          }
    const { fs, ts, points } = pick;
    return {
      id: e.id,
      from: e.from,
      to: e.to,
      fromSide: fs,
      toSide: ts,
      fromOffset: 0,
      toOffset: 0,
      points,
      blocked: true,
      reason: 'No clear route within the search budget and current side / waypoint constraints.',
    };
  }
  best.points = simplify(ctx, best.points, e, best.fs, best.ts, edgeObs, used);
  const found: Route = {
    id: e.id,
    from: e.from,
    to: e.to,
    fromSide: best.fs,
    toSide: best.ts,
    fromOffset: best.fo,
    toOffset: best.toff,
    points: best.points,
    blocked: false,
  };
  scores.set(found, best.score);
  return found;
}
