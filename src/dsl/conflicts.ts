/**
 * Geometry conflicts in a drawn diagram, as `check` warnings: a line through a box or a group
 * title, boxes on top of each other, a label on a box or another label, and a box outside its
 * group's frame. Layout and routing avoid all of these on their own, so each one usually comes
 * from a refinement; the warning names that line and a fix. The rules follow the diagram-quality
 * audit (`scripts/diagram-audit.mjs`), measured on the drawing itself.
 *
 * `hintMoves` compares the drawing with the same file compiled without refinements, so `check
 * --hints` can say how far each refinement moved its target.
 */
import { NO_STATE, placeNotes } from '../model/note';
import { covers, segments, segmentInside, shrink } from '../model/geometry';
import { groupHeaderFor } from '../model/labels';
import { groupTitleInk, labelBoxes, labelTextBoxes, titleLineBoxes } from '../model/label-hits';
import { drawRoutes, routeResult, routeWork, type DrawnRoute } from '../model/routes';
import { drawnRect } from '../model/ranges';
import type { Diagram, Point, Rect } from '../model/types';
import { compile, type Diagnostic, type Scene } from './compile';
import { flowSideNotes } from './flow-sides';
import { projectScene, visibleRects } from './project';
import type { Hint } from './syntax';

/** Whether two boxes share more than `by` on both axes. */
const overlapsBy = (a: Rect, b: Rect, by: number) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > by &&
  Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > by;

/** Room a fix leaves between the moved box and what it cleared. */
const CLEAR = 16;

type Move = { dx: number; dy: number };
/** The smallest move of `box` that clears `other` by `CLEAR`. */
function clearOf(box: Rect, other: Rect): Move {
  const options: Move[] = [
    { dx: other.x + other.w + CLEAR - box.x, dy: 0 },
    { dx: other.x - CLEAR - box.x - box.w, dy: 0 },
    { dx: 0, dy: other.y + other.h + CLEAR - box.y },
    { dx: 0, dy: other.y - CLEAR - box.y - box.h },
  ];
  return options.sort((p, q) => Math.abs(p.dx + p.dy) - Math.abs(q.dx + q.dy))[0];
}

/** The smallest move that brings `box` inside `frame`'s content area. */
function into(box: Rect, frame: Rect, header: number): Move {
  const pad = 8,
    shift = (lo: number, size: number, from: number, to: number) =>
      lo < from ? from - lo : lo + size > to ? Math.max(from - lo, to - lo - size) : 0;
  return {
    dx: shift(box.x, box.w, frame.x + pad, frame.x + frame.w - pad),
    dy: shift(box.y, box.h, frame.y + header, frame.y + frame.h - pad),
  };
}

const describeMove = ({ dx, dy }: Move) =>
  [
    dx ? `${Math.abs(Math.round(dx))}px ${dx > 0 ? 'right' : 'left'}` : '',
    dy ? `${Math.abs(Math.round(dy))}px ${dy > 0 ? 'down' : 'up'}` : '',
  ]
    .filter(Boolean)
    .join(' and ');

/** Ids a refinement places or sizes. */
export const hintTargets = (h: Hint): string[] => ('ids' in h ? h.ids : [h.id]);

/** Refinements that place or size one object. */
const PLACING = new Set(['pin', 'near', 'nudge', 'stay', 'size', 'align']);

/**
 * The refinement most likely to have caused a conflict among `ids`, in the order given, and how
 * to fix it: remove it, or move its target by `move`. A pin gets the new coordinates.
 */
export function blame(scene: Scene, ids: string[], move?: (id: string) => Move | undefined) {
  for (const id of ids) {
    const h = scene.model.hints.find(h => PLACING.has(h.type) && hintTargets(h).includes(id));
    if (!h) continue;
    const m = move?.(id),
      fix =
        m && (m.dx || m.dy)
          ? h.type === 'pin'
            ? `, or change it to x=${Math.round(h.x + m.dx)} y=${Math.round(h.y + m.dy)}`
            : `, or move ${id} ${describeMove(m)}`
          : '';
    return { line: h.line, text: ` Remove the ${h.type} on line ${h.line}${fix}.` };
  }
  return { text: ' The layout could not avoid it; move or resize a neighbour.' };
}

/**
 * Warnings for conflicts in a drawing. `doc` is the projected scene, `rects` its visible
 * rectangles and `routes` its drawn routes with label boxes.
 */
export function findConflicts(
  scene: Scene,
  doc: Diagram,
  rects: Map<string, Rect>,
  routes: DrawnRoute[],
): Diagnostic[] {
  const out: Diagnostic[] = [];
  const parent = new Map(
    [...doc.graph.nodes, ...doc.graph.groups].map(o => [o.id, o.parentId ?? 'root']),
  );
  const groups = new Set(doc.graph.groups.map(g => g.id));
  const ancestors = (id: string) => {
    const list: string[] = [];
    for (let p = parent.get(id); p && p !== 'root'; p = parent.get(p)) list.push(p);
    return list;
  };
  const related = (a: string, b: string) => ancestors(a).includes(b) || ancestors(b).includes(a);
  // A soft or frameless group draws a tint (or nothing) that lines cross freely; `compile`
  // reports a tint over other objects as `soft-overlap`. Only boxes are checked here.
  const tinted = new Set(doc.graph.groups.filter(g => scene.byId.get(g.id)?.frame).map(g => g.id));
  // A code node's outside range labels are not its box: lines run beside them in the label lane.
  const nodes = new Map(doc.graph.nodes.map(n => [n.id, n]));
  const boxes = [...rects]
    .filter(([id]) => !tinted.has(id))
    .map(([id, r]) => ({ id, r: nodes.has(id) ? drawnRect(nodes.get(id)!, scene.look, r) : r }));
  const leaves = boxes.filter(b => !groups.has(b.id));
  // A marker takes no room: its bar sits on a seam and runs past the cells on purpose.
  const solid = boxes.filter(b => scene.byId.get(b.id)?.shape !== 'marker');
  const edges = new Map(doc.graph.edges.map(e => [e.id, e]));
  const look = scene.look;
  const warn = (code: string, ids: string[], message: string, cause: ReturnType<typeof blame>) =>
    out.push({
      level: 'warning',
      code,
      message: message + cause.text,
      ...(cause.line ? { line: cause.line } : {}),
      ids,
    });
  const name = (r: DrawnRoute) => {
    const e = edges.get(r.id);
    return e ? `${r.id} (${e.from} -> ${e.to})` : r.id;
  };

  // Boxes on top of each other. `refine` already reports siblings it could not separate.
  const reported = new Set(
    scene.diagnostics.filter(d => d.code === 'overlap').map(d => [...d.ids].sort().join(' ')),
  );
  for (let i = 0; i < solid.length; i++)
    for (let j = i + 1; j < solid.length; j++) {
      const a = solid[i],
        b = solid[j];
      if (related(a.id, b.id) || !covers(a.r, b.r)) continue;
      if (reported.has([a.id, b.id].sort().join(' '))) continue;
      warn(
        'node-overlap',
        [a.id, b.id],
        `${a.id} overlaps ${b.id}.`,
        blame(scene, [a.id, b.id], id => (id === a.id ? clearOf(a.r, b.r) : clearOf(b.r, a.r))),
      );
    }

  // A box outside its group's frame.
  for (const { id, r } of solid) {
    const p = parent.get(id),
      frame = p && !tinted.has(p) && rects.get(p);
    if (!frame) continue;
    const out = Math.max(
      frame.x - r.x,
      r.x + r.w - frame.x - frame.w,
      frame.y - r.y,
      r.y + r.h - frame.y - frame.h,
    );
    if (out <= 0.5) continue;
    warn(
      'outside-group',
      [id, p!],
      `${id} sits ${Math.round(out)}px outside its group ${p}.`,
      blame(scene, [id, p!], k =>
        k === id ? into(r, frame, groupHeaderFor(look, scene.byId.get(p!)?.titleLines)) : undefined,
      ),
    );
  }

  for (const route of routes) {
    const segs = segments(route.points);
    const ends = [route.from, route.to];
    // A line through a box that is not one of its ends, or a group inside one of them.
    for (const { id, r } of leaves) {
      if (ends.includes(id)) continue;
      const body = shrink(r, 2),
        hit = segs.find(s => segmentInside(s, body) > 1);
      if (!hit) continue;
      const upright = Math.abs(hit[0].x - hit[1].x) < 0.5;
      const clear = (): Move => {
        if (upright) {
          const right = hit[0].x + CLEAR - r.x,
            left = hit[0].x - CLEAR - r.x - r.w;
          return { dx: Math.abs(right) < Math.abs(left) ? right : left, dy: 0 };
        }
        const down = hit[0].y + CLEAR - r.y,
          up = hit[0].y - CLEAR - r.y - r.h;
        return { dx: 0, dy: Math.abs(down) < Math.abs(up) ? down : up };
      };
      warn(
        'edge-through-node',
        [route.id, id],
        `Edge ${name(route)} runs through ${id}.`,
        blame(scene, [id, ...ends], k => (k === id ? clear() : undefined)),
      );
    }
    // A line through a group's title: its icon and text, as the canvas draws them.
    for (const g of doc.graph.groups) {
      const r = rects.get(g.id);
      if (!r || tinted.has(g.id)) continue;
      const ink = groupTitleInk(g, r, look);
      if (!segs.some(s => segmentInside(s, ink) > 1)) continue;
      warn(
        'edge-through-title',
        [route.id, g.id],
        `Edge ${name(route)} crosses the title of ${g.id}.`,
        blame(scene, [g.id, ...ends]),
      );
    }
  }

  // Labels where their text cannot be read. Lines and their labels are drawn before boxes, so a
  // box hides the label text it covers, and a title outside its shape is printed over it. A
  // label's own box is opaque, so it hides a group's title or another label's text under it.
  // Only text counts: a label's padding under a box's edge, or on another label's padding,
  // crowds it (`label-crowded`) but loses no word.
  const labels = labelBoxes(routes),
    text = (r: DrawnRoute) => edges.get(r.id)?.label ?? '',
    ink = new Map(labels.map(l => [l.route, labelTextBoxes(doc, l.route, text(l.route), look)])),
    strikes = (a: Rect[], b: Rect) => a.some(t => overlapsBy(t, b, 1)),
    titles = new Map(
      doc.graph.nodes.map(n => {
        const r = rects.get(n.id);
        return [n.id, r ? titleLineBoxes(doc, n.id, n.title, r, look) : []];
      }),
    ),
    same = (p: Point, q: Point) => Math.abs(p.x - q.x) < 1 && Math.abs(p.y - q.y) < 1;
  for (const [i, l] of labels.entries()) {
    const words = ink.get(l.route)!,
      quoted = `The label "${text(l.route)}" on ${name(l.route)}`;
    for (const { id, r } of leaves) {
      const filled = scene.byId.get(id)?.shape !== 'text',
        hidden =
          (filled && strikes(words, shrink(r, 1))) ||
          (titles.get(id) ?? []).some(t => strikes(words, t));
      if (!hidden && !covers(l.box, shrink(r, 1))) continue;
      warn(
        hidden ? 'label-collision' : 'label-crowded',
        [l.route.id, id],
        hidden
          ? `${quoted} is drawn under ${id}, which hides its text.`
          : `${quoted} sits on the edge of ${id}.`,
        blame(scene, [id, l.route.from, l.route.to], k =>
          k === id ? clearOf(r, l.box) : undefined,
        ),
      );
    }
    for (const g of doc.graph.groups) {
      const r = rects.get(g.id);
      if (!r || tinted.has(g.id) || !covers(l.box, groupTitleInk(g, r, look))) continue;
      warn(
        'label-collision',
        [l.route.id, g.id],
        `${quoted} covers the title of ${g.id}.`,
        blame(scene, [g.id, l.route.from, l.route.to]),
      );
    }
    for (const m of labels.slice(i + 1)) {
      if (!covers(l.box, m.box)) continue;
      const hidden = strikes(words, m.box) || strikes(ink.get(m.route)!, l.box);
      warn(
        hidden ? 'label-collision' : 'label-crowded',
        [l.route.id, m.route.id],
        hidden
          ? `The labels on ${l.route.id} and ${m.route.id} overlap.`
          : `The labels on ${l.route.id} and ${m.route.id} touch.`,
        blame(scene, [l.route.from, l.route.to, m.route.from, m.route.to]),
      );
    }
    // Another line through the text. Lines that fan out of or into one port share a trunk with
    // this label's own line.
    const [start, end] = [l.route.points[0], l.route.points.at(-1)!];
    for (const route of routes) {
      if (route === l.route || same(route.points[0], start) || same(route.points.at(-1)!, end))
        continue;
      if (!segments(route.points).some(s => words.some(t => segmentInside(s, t) > 1))) continue;
      warn(
        'label-collision',
        [l.route.id, route.id],
        `Edge ${name(route)} runs through the label "${text(l.route)}" on ${l.route.id}.`,
        blame(scene, [l.route.from, l.route.to, route.from, route.to]),
      );
    }
  }
  return out;
}

/** Project a compiled scene, route it as the CLI draws it, and report its conflicts. */
/**
 * Every note `draftably check` gives for a compiled scene, in its order: the compiler's notes,
 * then `fileNotes` (link checks that need the file on disk), then drawing conflicts. The CLI and
 * the runtime's `validate` (and so the service's check) both use this, so they cannot drift.
 * `work` limits the routing (see `RoutingOptions.work`).
 */
export const checkNotes = (
  scene: Scene,
  fileNotes: Diagnostic[] = [],
  work?: number,
): Diagnostic[] => [...scene.diagnostics, ...fileNotes, ...sceneConflicts(scene, work)];

/**
 * The drawing's conflicts. When routing runs out of `work`, only the checks that need no lines
 * (boxes on boxes, a box outside its group), and a note that the others did not finish.
 */
export function sceneConflicts(scene: Scene, work?: number): Diagnostic[] {
  const doc = projectScene(scene);
  const { vg, rects } = visibleRects(doc);
  // Labels are placed only for lines routed in full: the line checks need both.
  const { value: routes, end } = routeWork(work, () => {
    const result = routeResult(doc, vg, rects, { previous: [] });
    return result.report.unfinished ? null : drawRoutes(doc, vg, rects, result);
  });
  if (end !== 'full' || !routes)
    return [
      ...findConflicts(scene, doc, rects, []),
      {
        level: 'warning',
        code: 'route-unfinished',
        message:
          'The checks that need the lines did not finish: routing stopped at its work limit. Box overlaps were checked; lines through boxes, label and note overlaps, and links against the flow were not. `draftably check` runs them all.',
        ids: [],
      },
    ];
  return [
    ...findConflicts(scene, doc, rects, routes),
    ...noteConflicts(scene, doc, rects, routes),
    ...flowSideNotes(scene, doc, rects, routes),
  ];
}

/**
 * An anchored note with no clear spot beside its object, so it covers part of the drawing. A note
 * with `states=` is placed in each state it lists, among that state's notes, and reported once.
 */
function noteConflicts(
  scene: Scene,
  doc: Diagram,
  rects: Map<string, Rect>,
  routes: DrawnRoute[],
): Diagnostic[] {
  const notes = doc.appearance.notes ?? [],
    states = [...new Set(notes.flatMap(n => n.states ?? []))].filter(x => x !== NO_STATE),
    overlapping = new Set<number>();
  for (const drawnState of [undefined, ...states])
    placeNotes({ ...doc, drawnState }, scene.look, rects, routes).forEach((n, i) => {
      if (n.overlaps) overlapping.add(i);
    });
  return notes.flatMap((note, i) =>
    overlapping.has(i)
      ? [
          {
            level: 'warning' as const,
            code: 'note-overlap',
            message: `The note beside ${note.near} covers part of the drawing. Try another side=, a smaller width=, or a note without near= in the frame.`,
            line: scene.model.noteLines[i],
            ids: [note.near!],
          },
        ]
      : [],
  );
}

export interface HintMove {
  id: string;
  hint: Hint['type'];
  line: number;
  raw: Point;
  final: Point;
  delta: number;
}

/**
 * How far each refinement moved its targets from where layout alone put them: the file compiled
 * again without its refinement lines. Also lists objects no refinement names that moved anyway.
 */
export async function hintMoves(source: string, scene: Scene) {
  const hints = scene.model.hints;
  const drop = new Set(hints.map(h => h.line));
  const raw = await compile(
    source
      .split(/\r?\n/)
      .map((text, i) => (drop.has(i + 1) ? '' : text))
      .join('\n'),
  );
  const move = (id: string) => {
    const a = raw.byId.get(id),
      b = scene.byId.get(id);
    if (!a || !b) return undefined;
    return {
      raw: { x: a.x, y: a.y },
      final: { x: b.x, y: b.y },
      delta: Math.round(Math.hypot(b.x - a.x, b.y - a.y)),
    };
  };
  const rows: HintMove[] = hints.flatMap(h =>
    hintTargets(h).flatMap(id => {
      const m = move(id);
      return m ? [{ id, hint: h.type, line: h.line, ...m }] : [];
    }),
  );
  const named = new Set(rows.map(r => r.id));
  const pushed = scene.objects
    .filter(o => !named.has(o.id))
    .flatMap(o => {
      const m = move(o.id);
      return m && m.delta > 0 ? [{ id: o.id, ...m }] : [];
    });
  return { rows, pushed };
}
