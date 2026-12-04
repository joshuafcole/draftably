/**
 * The `.draft` diagram language: a line-based source format that keeps comments, plus a model
 * parser and a formatter. Adapted from the Meld 0.1 prototype in `reference/meld/original`.
 *
 * Source is kept as a list of lines so that edits can change single statements and formatting
 * keeps every comment and unrelated statement.
 */
import {
  BUILT_IN_FAMILIES,
  defaultAppearance,
  groupShadeFor,
  NODE_SHADE,
  HEX_COLOR,
  isBuiltInFamily,
  LEGEND_LINES,
  OVERRIDE_LIMITS,
  SHADES,
  THEME_IDS,
  type DiagramAppearance,
  type LegendLine,
  type Shade,
  type ThemeId,
} from '../model/appearance';
import { FONT_ROLES, type FontRole } from '../model/fonts';
import {
  checkWhen,
  readTimelineOptions,
  readWhen,
  TIMELINE_ATTRS,
  type TimelineOptions,
  type TimelineWhen,
} from './timeline';
import { MARKERS, MESSAGE_KINDS, type EndMarker, type MessageKind } from '../model/markers';
import { EDITORS } from '../model/link';
import { CODE_MAX_WIDTH, CODE_TAB, codeFromBody, type CodeBlock } from '../model/code';
import { drawTable, readTable } from '../model/code-table';
import { langOf, parseSrc, srcBody, type CodeFiles } from '../model/code-src';
import { NO_STATE, NOTE_SIDES, NOTE_WIDTH } from '../model/note';
import { ICON_NAME } from '../model/iconify';
import type { TableRow } from '../model/table';
import { readBodyRows } from './table-rows';
import type { Status } from '../model/status';
import type {
  ColorKey,
  LayoutAlgorithmId,
  LayoutSettings,
  Point,
  PortSide,
  DiagramSettings,
  ShapeKind,
} from '../model/types';

export class DslError extends Error {
  constructor(
    message: string,
    readonly line = 0,
    readonly column = 0,
  ) {
    super((line ? `Line ${line}${column ? `, column ${column}` : ''}: ` : '') + message);
    this.name = 'DslError';
  }
}

/** Change marks before `node`, `group` and `edge`, read like a diff, and the status each sets. */
export const MARKS = { '+': 'added', '-': 'removed', '~': 'changed', '.': 'context' } as const;
export type Mark = keyof typeof MARKS;

/** A word in a statement. Quoted words are strings; bare words are identifiers and numbers. */
export interface Word {
  value: string;
  quoted: boolean;
}

export interface Statement {
  kind: 'statement';
  command: string;
  /** Change mark written before the command, as in a diff: `+`, `-`, `~` or `.`. */
  mark?: Mark;
  args: Word[];
  attrs: Array<[string, Word]>;
  /** Inline comment including its `#` or `//` marker. */
  comment?: string;
  /** 1-based line in the source this statement was parsed from; 0 when added by an edit. */
  line: number;
  /**
   * A heredoc body: `<<TAG` ends the statement's line, and the lines after it, up to a line
   * holding only `TAG`, are kept verbatim. The statement spans all of them.
   */
  body?: HereBody;
}

export interface HereBody {
  tag: string;
  /** The body's lines exactly as written. */
  lines: string[];
  /** The closing line exactly as written (`TAG`, maybe with spaces around it). */
  close: string;
}

/** The most characters a `.draft` source may hold. */
export const SOURCE_LIMIT = 300_000;

/** `<<TAG` as the last word of a statement opens a body. */
const HEREDOC = /^<<([A-Za-z_][A-Za-z0-9_]*)$/;

export type SourceLine = { kind: 'blank' } | { kind: 'comment'; text: string } | Statement;

export interface SourceDoc {
  lines: SourceLine[];
}

export const bare = (value: string | number): Word => ({ value: String(value), quoted: false });
export const quoted = (value: string): Word => ({ value, quoted: true });

// --- Tokens ------------------------------------------------------------------------------------

const INNER_QUOTE =
  'A quote inside a quoted string needs a backslash: write \\" for each inner quote.';

/**
 * Split one line into raw tokens, each with its 1-based start column, and a trailing comment.
 * Quoted tokens keep their quotes.
 */
export function tokenize(
  text: string,
  line = 0,
): { tokens: string[]; columns: number[]; comment?: string } {
  const tokens: string[] = [],
    columns: number[] = [];
  let token = '',
    start = 0,
    open = 0,
    inQuote = false,
    escaped = false;
  const push = () => {
    if (token) {
      tokens.push(token);
      columns.push(start + 1);
    }
    token = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (!token) start = i;
    if (escaped) {
      token += c;
      escaped = false;
      continue;
    }
    if (inQuote && c === '\\') {
      token += c;
      escaped = true;
      continue;
    }
    if (c === '"') {
      // A closing quote ends the word; text right after it means the label had a bare inner quote.
      if (
        inQuote &&
        i + 1 < text.length &&
        !/[\s#]/.test(text[i + 1]) &&
        !text.startsWith('//', i + 1)
      )
        throw new DslError(INNER_QUOTE, line, i + 1);
      if (!inQuote) open = i;
      inQuote = !inQuote;
      token += c;
      continue;
    }
    // `//` inside a bare word is text, so an unquoted URL keeps its path.
    const slashes = c === '/' && text[i + 1] === '/' && !/[^\s"]/.test(text[i - 1] ?? ' ');
    if (!inQuote && (c === '#' || slashes)) {
      push();
      return { tokens, columns, comment: text.slice(i).trim() };
    }
    if (!inQuote && /\s/.test(c)) push();
    else token += c;
  }
  if (inQuote) throw new DslError('Unclosed quoted string.', line, open + 1);
  push();
  return { tokens, columns };
}

function word(raw: string, line: number, column: number): Word {
  if (!raw.startsWith('"')) return bare(raw);
  try {
    return quoted(JSON.parse(raw));
  } catch {
    throw new DslError(
      'Invalid escape in a quoted string. Use \\" for a quote, \\\\ for a backslash and \\n for a line break.',
      line,
      column,
    );
  }
}

/** Read source text into lines. Only lexical errors are reported here. */
export function readSource(source: string): SourceDoc {
  if (typeof source !== 'string') throw new DslError('Source must be text.');
  if (source.length > SOURCE_LIMIT) throw new DslError('Limit: 300,000 source characters.');
  const texts = source.split(/\r?\n/),
    lines: SourceLine[] = [];
  for (let i = 0; i < texts.length; i++) {
    const line = i + 1,
      { tokens, columns, comment } = tokenize(texts[i], line);
    // A body is read before anything else, so its lines are never tokenized.
    const open = HEREDOC.exec(tokens[tokens.length - 1] ?? '');
    let body: HereBody | undefined;
    if (open && tokens.length > 1) {
      tokens.pop();
      columns.pop();
      const tag = open[1],
        end = texts.findIndex((t, j) => j > i && t.trim() === tag);
      if (end < 0)
        throw new DslError(
          `The body opened by <<${tag} has no closing line. End it with a line holding only ${tag}.`,
          line,
        );
      body = { tag, lines: texts.slice(i + 1, end), close: texts[end] };
      i = end;
    }
    lines.push(statementOf(tokens, columns, comment, line, body));
  }
  return { lines };
}

function statementOf(
  tokens: string[],
  columns: number[],
  comment: string | undefined,
  line: number,
  body: HereBody | undefined,
): SourceLine {
  if (!tokens.length) return comment ? { kind: 'comment', text: comment } : { kind: 'blank' };
  const [first, ...rest] = tokens,
    mark = MARKS[first[0] as Mark] && first.length > 1 ? (first[0] as Mark) : undefined,
    command = mark ? first.slice(1) : first,
    args: Word[] = [],
    attrs: Array<[string, Word]> = [];
  rest.forEach((raw, i) => {
    const eq = raw.indexOf('='),
      col = columns[i + 1];
    if (eq > 0 && !raw.startsWith('"')) {
      const key = raw.slice(0, eq);
      if (attrs.some(([k]) => k === key)) throw new DslError(`Duplicate attribute ${key}.`, line);
      attrs.push([key, word(raw.slice(eq + 1), line, col + eq + 1)]);
    } else args.push(word(raw, line, col));
  });
  return {
    kind: 'statement',
    command,
    ...(mark ? { mark } : {}),
    args,
    attrs,
    comment,
    line,
    ...(body ? { body } : {}),
  };
}

// --- Formatting --------------------------------------------------------------------------------

// A `:` stays bare so `icon=logos:aws-lambda` prints as written.
const BARE = /^[A-Za-z0-9_.,;+:-]+$|^->$/;
const printWord = (w: Word) =>
  w.quoted || !BARE.test(w.value) ? JSON.stringify(w.value) : w.value;

export function printStatement(s: Statement): string {
  const parts = [
    (s.mark ?? '') + s.command,
    ...s.args.map(printWord),
    ...s.attrs.map(([k, v]) => k + '=' + printWord(v)),
    ...(s.body ? ['<<' + s.body.tag] : []),
  ];
  const head = parts.join(' ') + (s.comment ? ' ' + s.comment : '');
  // The body and its closing line print exactly as written.
  return s.body ? [head, ...s.body.lines, s.body.close].join('\n') : head;
}

/**
 * Print source consistently: one space between words, no indentation, at most one blank line in a
 * row, and a final newline. Comments and statement order are kept.
 */
export function printSource(doc: SourceDoc): string {
  const out: string[] = [];
  for (const line of doc.lines) {
    if (line.kind === 'blank') {
      if (out.length && out.at(-1) !== '') out.push('');
    } else out.push(line.kind === 'comment' ? line.text : printStatement(line));
  }
  while (out.at(-1) === '') out.pop();
  return out.join('\n') + '\n';
}

/** Format source text. Throws `DslError` for lexical errors; semantics are not checked. */
export const formatSource = (source: string) => printSource(readSource(source));

// --- Model -------------------------------------------------------------------------------------

export type DslColor = ColorKey | 'auto';
export type DslShape = Exclude<ShapeKind, 'icon' | 'image'>;
/** `cells` lays a group's members edge to edge as one object: a sequence, table or byte layout. */
export type Algorithm = 'flow' | 'row' | 'column' | 'lanes' | 'sequence' | 'cells' | 'timeline';

export interface ModelObject {
  id: string;
  type: 'node' | 'group';
  label: string;
  parent: string;
  color: DslColor;
  /** Explicit shade; omitted means the default for the object type. */
  shade?: Shade;
  shape: DslShape;
  /** From a change mark; unchanged when omitted. */
  status?: Status;
  /** With `~`: the label before the change. */
  was?: string;
  /** With `~`, nodes only: the shape before the change. */
  wasShape?: DslShape;
  /** With `~`, nodes only: the count before the change; 1 means a single box. */
  wasCount?: number | string;
  /**
   * With `~`: the top-left corner before the change, relative to the parent's content area as
   * `pin` and `stay` give it.
   */
  wasAt?: Point;
  /** With `~`, nodes only: the width and height before the change. */
  wasSize?: { w: number; h: number };
  /** A link to open from exported drawings, such as a source file or URL. */
  href?: string;
  /** An icon by Iconify name: a bare name is Lucide (`database`), `prefix:name` another set. */
  icon?: string;
  /** Nodes only: `top` draws the icon large over the label; omitted means before the label. */
  iconPos?: IconPos;
  /**
   * Nodes only: how many things this one box stands for, drawn as a stack with a badge. A short
   * symbol such as `N` or `many` stands for an unknown number.
   */
  count?: number | string;
  /**
   * Groups only: `soft` draws a tint behind the members and `none` draws nothing. Either way the
   * group is not a layout scope: its members are laid out with the nearest framed container's.
   */
  frame?: 'soft' | 'none';
  /** Groups only: `fold=never` keeps the group's chain in one column even when it is much the tallest. */
  fold?: 'never';
  /** Code nodes only: the body and its options. */
  code?: CodeBlock;
  /** Set by the compiler: the soft groups this object sits in below its layout scope, outermost first. */
  soft?: string[];
  /** Cells only: how many columns (or units) of its group's grid the cell covers; `var` for a
   * field of variable length in a byte or bit layout. */
  span?: number | 'var';
  /** Timeline nodes: the dates and row text that place them; `milestone` lines set `milestone`. */
  when?: TimelineWhen;
  /** A member a group's body lists: its type, key marks and the row it refers to. */
  row?: TableRow;
  /** Nodes only: `role=` in an org chart. A vacant role draws dashed and muted anywhere. */
  role?: 'assistant' | 'vacant';
  /** Set by `withMindmaps` on every topic below the root: the family of its mind-map branch. */
  branch?: string;
  /** Set by `withMindmaps` below the first level: drawn as a pale card of `branch`. */
  card?: true;
  line: number;
}

export interface ModelEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  dashed: boolean;
  from: PortSide;
  to: PortSide;
  /** From a change mark; unchanged when omitted. */
  status?: Status;
  /** With `~`: the label before the change. */
  was?: string;
  /** `directed=false`: an undirected connection, drawn without an arrowhead. */
  directed?: false;
  /** `head=`: the mark at the target end, when it isn't the plain arrow. */
  head?: EndMarker;
  /** Set by `withMindmaps`: a mind-map branch line, drawn with no head. */
  branch?: true;
  /** `tail=`: the mark at the source end, when it has one. */
  tail?: EndMarker;
  /** `constraint=false`: drawn and routed, but layout doesn't rank or order by it. */
  constraint?: false;
  /** Set by `withMindmaps`: a mind-map cross-link with an end the tree does not reach. */
  offTree?: true;
  /** `kind=`, `head=`, `tail=` or `directed=` is written, so a mind map never makes it a branch. */
  styled?: true;
  /** Sequence diagrams: `message=`, or `action` for an `action` line. */
  message?: MessageKind;
  /** `answers=`: the earlier message a reply answers. */
  replyTo?: string;
  /** Set by `validateReferences` for an end written as a code range, `sql.copy2`. */
  fromRange?: string;
  toRange?: string;
  /** Drawn from a body row's `-> table.column`, not written as an `edge` line. */
  inferred?: true;
  line: number;
}

/** A layout engine run cold over a scope's subtree; see `src/engines/layout-engine.ts`. */
export interface EngineRecipe {
  algorithm: LayoutAlgorithmId;
  params: Partial<LayoutSettings>;
}

/** Image shapes a drawing can aim for (`fit=`, `vary --fit`): width over height. */
/** How an org chart places a manager whose reports are all leaves. */
export const ORG_LEAVES = ['auto', 'stack', 'split', 'row'] as const;
export type OrgLeaves = (typeof ORG_LEAVES)[number];

export const FITS = { wide: 2, slide: 1.78, square: 1, page: 0.77, tall: 0.6 } as const;
export type Fit = keyof typeof FITS;

export interface ModelLayout {
  scope: string;
  algorithm: Algorithm;
  /** Set when the scope is arranged by a layout engine instead of a built-in recipe. */
  engine?: EngineRecipe;
  /** `mindmap`: the center topic. The scope is a tree engine run with this node in the middle. */
  mindmap?: string;
  /** `orgchart`: the top of the chart and how leaf reports sit; see `src/dsl/orgchart.ts`. */
  orgchart?: { root: string; leaves: OrgLeaves };
  direction: 'auto' | 'right' | 'down';
  /** `cells` only: columns in each row of the grid; one row or column without it. */
  columns?: number;
  /** `cells` only: a byte or bit layout, where each column is one unit of the same width. */
  unit?: 'bit' | 'byte';
  /** `cells` only, from `layout g table`: one column of database rows. */
  table?: true;
  /** With `unit`: the width of one unit, and whether unit numbers run above the first row. */
  unitWidth?: number;
  ruler?: boolean;
  /** `sequence` only: draw a bar on a participant's lifeline while it is at work on a call. */
  activations?: true;
  /** `timeline` only: today, the zoom window and the axis width. */
  timeline?: TimelineOptions;
  /** `flow` only: whether a long run of ranks folds into bands. Engines take `fold` as a param. */
  fold: 'auto' | 'never';
  /** Root only: the image shape to aim for; compile tries direction and folding to get closest. */
  fit?: Fit;
  gap: number;
  minWidth: number;
  minHeight: number;
  line: number;
}

export type Hint =
  | { type: 'order'; scope: string; ids: string[]; line: number }
  | { type: 'align'; axis: 'x' | 'y'; ids: string[]; strength: Strength; line: number }
  | {
      type: 'near';
      id: string;
      ref: string;
      side: NearSide;
      gap: number;
      offset: number;
      strength: Strength;
      line: number;
    }
  | { type: 'nudge'; id: string; dx: number; dy: number; line: number }
  | { type: 'stay'; id: string; x: number; y: number; weight: number; line: number }
  | { type: 'pin'; id: string; x: number; y: number; line: number }
  /** `height` is unset for `height=auto`: the title's height at that width, as without a size. */
  /** `minHeight` is a floor under `height=auto`, for a host that draws more than the title. */
  | { type: 'size'; id: string; width: number; height?: number; minHeight?: number; line: number };

export type Strength = 'prefer' | 'required';

/**
 * `route id via=x1,y1;x2,y2 strength=soft|required`: points a connection passes through, each
 * relative to the content area of the container that holds both its ends (the root: the canvas).
 * A soft route gives way when a point falls inside a box or the router finds no way through it.
 */
export interface ModelRoute {
  id: string;
  via: Array<{ x: number; y: number }>;
  strength: 'soft' | 'required';
  line: number;
}

/** `label id at=0.4 offset=12`: a connection label's place, a fraction along its line and off it. */
export interface ModelLabelSpot {
  id: string;
  at: number;
  offset: number;
  line: number;
}

/** The most points one `route` may name. */
export const ROUTE_POINTS = 40;

/**
 * What `near id ref` places against: `ref` itself when it is a sibling of `id`, else the group
 * around `ref` that is `id`'s sibling. Undefined when `ref` is not inside one.
 */
export function nearAnchor(by: Map<string, ModelObject>, id: string, ref: string) {
  const scope = layoutParent(by, id);
  for (let at: string | undefined = ref; at && at !== 'root'; at = layoutParent(by, at))
    if (layoutParent(by, at) === scope) return at === id ? undefined : at;
  return undefined;
}
export type NearSide = 'right' | 'left' | 'above' | 'below';
export type HintType = Hint['type'];
export const POSITION_HINTS: HintType[] = ['near', 'nudge', 'stay', 'pin'];

export interface Model {
  title: string;
  objects: ModelObject[];
  /** Set by the compiler: the frameless groups it took out for layout. Timelines read their bands here. */
  dissolvedGroups?: ModelObject[];
  edges: ModelEdge[];
  layouts: ModelLayout[];
  hints: Hint[];
  /** Router settings from a `routing` statement. */
  routing: Partial<DiagramSettings['routing']>;
  /** Theme, overrides and color definitions from `theme` and `theme-color` statements. */
  appearance: DiagramAppearance;
  /** Source line of the `theme` statement, and of each `theme-color` by `family:shade`. */
  themeLine: number;
  colorLines: Map<string, number>;
  /** Source line of each `legend` entry, in order. */
  legendLines: number[];
  /** Source line of each `note`, in order. */
  noteLines: number[];
  /** Source line of each `footnote`, in order. */
  footnoteLines: number[];
  /** Source line of each `bundle`, in order. */
  bundleLines: number[];
  /** `route` statements: authored bends, by connection. */
  routes: ModelRoute[];
  /** `label` statements: authored label places, by connection. */
  labels: ModelLabelSpot[];
  /** Source line of each ID an emphasis state lists, by `state:id`, or `state:context:id`. */
  stateLines: Map<string, number>;
  /** Sequence diagrams: `phase` statements, each a run of messages drawn as a row band. */
  phases: Array<{ id: string; label: string; ids: string[]; line: number }>;
  /** Sequence diagrams: the `was-order` statement, the older version's message order. */
  wasOrder?: { ids: string[]; line: number };
  /** `range` statements, resolved onto their code nodes by `validateReferences`. */
  ranges: ModelRange[];
  /** Problems that do not stop the file from drawing, such as a `config` key set twice. */
  warnings: { code: string; message: string; line: number }[];
}

/** A `range` statement as written: its lines by number (`lines=`) or by pattern (`match=`). */
export interface ModelRange {
  node: string;
  name: string;
  lines?: [number, number];
  match?: string;
  span: number;
  color: string;
  label?: string;
  status?: Status;
  line: number;
}

/** `config` keys and the setting each sets. */
export const CONFIG_KEYS = {
  'link-base': 'linkBase',
  editor: 'editor',
  'strike-removed': 'strikeRemoved',
} as const;

/** Theme attributes in the file and the override each sets. */
export const THEME_ATTRS = {
  'padding-x': 'paddingX',
  'padding-y': 'paddingY',
  radius: 'radius',
  'title-font': 'titleFont',
  'annotation-font': 'annotationFont',
  canvas: 'canvas',
  text: 'text',
  connection: 'connection',
} as const;

// --- Engine and routing parameters ------------------------------------------------------------

type Param<K extends string> =
  { key: K; min: number; max: number } | { key: K; choices: readonly string[] };

/**
 * Layout engines a file can name. `separate` is left out: it only repairs overlaps in the current
 * drawing, so it cannot be recomputed from the source.
 */
export const ENGINES: readonly LayoutAlgorithmId[] = [
  'compound-flow',
  'boundary-align',
  'compound-spring',
  'tidy',
  'stress',
  'force',
  'flow',
  'layered',
  'tree',
  'grid',
];

/** Engine settings by source attribute. Ranges match the engine's own limits. */
export const ENGINE_PARAMS: Record<string, Param<keyof LayoutSettings>> = {
  'rank-gap': { key: 'rankGap', min: 12, max: 220 },
  'group-gap': { key: 'groupGap', min: 12, max: 180 },
  'node-gap': { key: 'nodeGap', min: 4, max: 160 },
  'boundary-pull': { key: 'boundaryPull', min: 0, max: 100 },
  'hierarchy-sweeps': { key: 'hierarchySweeps', min: 1, max: 4 },
  'edge-length': { key: 'edgeLength', min: 20, max: 260 },
  repulsion: { key: 'repulsion', min: 0, max: 100 },
  'flow-strength': { key: 'flowStrength', min: 0, max: 100 },
  alignment: { key: 'alignment', min: 0, max: 100 },
  compactness: { key: 'compactness', min: 0, max: 100 },
  'grid-strength': { key: 'gridStrength', min: 0, max: 100 },
  ordering: { key: 'ordering', choices: ['stable', 'crossings'] },
  fold: { key: 'fold', choices: ['auto', 'never'] },
  aspect: { key: 'aspect', choices: ['1', '1.333', '1.6', '2', '0.75'] },
  root: { key: 'rootId', choices: [] },
};

/** Router settings by source attribute. Ranges match the router's own limits. */
export const ROUTING_PARAMS: Record<string, Param<keyof DiagramSettings['routing']>> = {
  clearance: { key: 'clearance', min: 4, max: 30 },
  'port-gap': { key: 'portGap', min: 6, max: 28 },
  'edge-gap': { key: 'edgeGap', min: 4, max: 48 },
  'bend-penalty': { key: 'bendPenalty', min: 0, max: 100 },
  'crossing-penalty': { key: 'crossingPenalty', min: 0, max: 1200 },
  'shared-penalty': { key: 'sharedPenalty', min: 0, max: 20 },
  'parallel-penalty': { key: 'parallelPenalty', min: 0, max: 60 },
  'port-stability': { key: 'portStability', min: 0, max: 150 },
  'fanout-penalty': { key: 'fanoutPenalty', min: 0, max: 160 },
  passes: { key: 'passes', min: 1, max: 5 },
  'corner-radius': { key: 'cornerRadius', min: 0, max: 16 },
  standoff: { key: 'standoff', min: 0, max: 40 },
  bundle: { key: 'bundle', min: 2, max: 12 },
  hops: { key: 'hops', choices: ['off', 'on'] },
};

/** What to write instead of a layout attribute that a line does not take. */
function layoutHint(key: string, engine: boolean) {
  if (engine && key === 'gap') return 'Engine lines space boxes with node-gap= and rank-gap=.';
  if (!engine && key in ENGINE_PARAMS)
    return `${key}= needs an engine: add engine=layered or another engine.`;
  if (key === 'fit') return 'fit= goes on the layout root line.';
  return 'draftably skill print lists the layout settings.';
}

/** Source attribute for an engine or router setting. */
export const paramAttr = (table: Record<string, Param<string>>, key: string) =>
  Object.keys(table).find(attr => table[attr].key === key);

const ID = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
export const isIdentifier = (s: string) => ID.test(s);

export const COLORS: DslColor[] = ['auto', ...BUILT_IN_FAMILIES];
const FAMILY = /^[A-Za-z_][A-Za-z0-9_-]*$/;
export const DSL_SHAPES: DslShape[] = [
  'box',
  'pill',
  'circle',
  'diamond',
  'text',
  'marker',
  'portal',
  'code',
];
/** Attributes only a code node takes. */
/** Where a node's icon sits: before the label (the default) or large above it. */
export const ICON_POSITIONS = ['left', 'top'] as const;
export type IconPos = (typeof ICON_POSITIONS)[number];

const CODE_ATTRS = [
  'lang',
  'tab',
  'wrap',
  'numbers',
  'table',
  'labels',
  'start',
  'max-width',
  'src',
];
/** Shapes a node's box can draw as it was: a marker's box is a thin cut, so it has no other shape. */
export const PAST_SHAPES = DSL_SHAPES.filter(s => s !== 'marker' && s !== 'portal' && s !== 'code');
const FRAMES = ['box', 'soft', 'none'] as const;
/** A `count=` symbol for an unknown number: a letter or a short word, such as `N` or `many`. */
const COUNT_SYMBOL = /^[A-Za-z]{1,8}$/;
const SIDES: PortSide[] = ['auto', 'left', 'right', 'top', 'bottom'];

/**
 * Parse and validate source. Throws `DslError` with a line number for the first problem. `files`
 * holds the text of the files `src=` names, read by the host; without it a `src=` node draws a
 * placeholder.
 */
export function parseModel(source: string | SourceDoc, files?: CodeFiles): Model {
  const doc = typeof source === 'string' ? readSource(source) : source;
  const m: Model = {
    title: 'Untitled diagram',
    objects: [],
    edges: [],
    layouts: [],
    hints: [],
    routing: {},
    appearance: defaultAppearance(),
    themeLine: 0,
    colorLines: new Map(),
    legendLines: [],
    noteLines: [],
    footnoteLines: [],
    bundleLines: [],
    routes: [],
    labels: [],
    stateLines: new Map(),
    phases: [],
    ranges: [],
    warnings: [],
  };
  const configLines = new Map<string, number>();
  const objectIds = new Set<string>(),
    edgeIds = new Set<string>(),
    unique = new Set<string>();
  let diagramLine = 0;

  for (const s of doc.lines) {
    if (s.kind !== 'statement') continue;
    const line = s.line,
      { command, args } = s,
      attrs = new Map(s.attrs);
    const fail = (message: string): never => {
      throw new DslError(message, line);
    };
    const assert = (ok: unknown, message: string) => {
      if (!ok) fail(message);
    };
    const allow = (allowed: string[]) => {
      for (const key of attrs.keys())
        assert(allowed.includes(key), `Unknown ${command} attribute: ${key}.`);
    };
    const count = (lo: number, hi = lo) =>
      assert(args.length >= lo && args.length <= hi, `Wrong number of arguments for ${command}.`);
    const id = (w: Word | undefined) => {
      assert(
        w && !w.quoted && ID.test(w.value),
        'Expected a stable identifier (letters, digits, _, . or -).',
      );
      return w!.value;
    };
    const text = (w: Word | undefined) => w?.value ?? '';
    // A label read from `"a\\nb"` shows a backslash and an n: usually a line break escaped twice.
    const label = (w: Word | undefined, owner: string) => {
      const v = text(w);
      if (w?.quoted && v.includes('\\n'))
        m.warnings.push({
          code: 'literal-newline',
          message: `${owner} displays a literal backslash and n. For a line break, change \\\\n to \\n in the .draft source.`,
          line,
        });
      return v;
    };
    const num = (key: string, fallback: number, min = -100_000, max = 100_000) => {
      const w = attrs.get(key);
      if (w === undefined) return fallback;
      const n = Number(w.value);
      assert(
        !w.quoted && Number.isFinite(n) && n >= min && n <= max,
        `Expected ${key} from ${min} to ${max}; got ${w.value}.`,
      );
      return n;
    };
    const countOf = (key: string, min: number) => {
      const w = attrs.get(key)!;
      return !w.quoted && COUNT_SYMBOL.test(w.value) ? w.value : num(key, min, min, 1_000_000);
    };
    const choice = <T extends string>(key: string, fallback: T, choices: readonly T[]): T => {
      const value = (attrs.get(key)?.value ?? fallback) as T;
      assert(choices.includes(value), `Expected ${key}=${choices.join('|')}; got ${value}.`);
      return value;
    };
    // `icon=database` (Lucide) or `icon=prefix:name` (any Iconify set); `icon-pos=` places it.
    const iconOf = (shape?: string) => {
      const w = attrs.get('icon');
      assert(
        !attrs.has('icon-pos') || w,
        'icon-pos= places an icon. Add icon=<name>, or remove icon-pos=.',
      );
      if (!w) return {};
      assert(
        ICON_NAME.test(w.value),
        `Expected icon=<name> such as icon=database or icon=logos:aws-lambda; got ${w.value || 'nothing'}.`,
      );
      assert(
        shape !== 'diamond' && shape !== 'code' && shape !== 'marker',
        `A ${shape} takes no icon. Remove icon=, or use another shape.`,
      );
      const pos = choice('icon-pos', 'left', ICON_POSITIONS);
      return { icon: w.value, ...(pos === 'top' ? { iconPos: pos } : {}) };
    };
    const shadeOf = (w: Word) => {
      const n = Number(w.value);
      assert(
        !w.quoted && SHADES.includes(n as Shade),
        `Expected shade=${SHADES.join('|')}; got ${w.value}.`,
      );
      return n as Shade;
    };
    const hex = (key: string) => {
      const w = attrs.get(key)!;
      assert(
        w.quoted && HEX_COLOR.test(w.value),
        `Expected ${key}="#rrggbb" in double quotes; got ${w.value || 'nothing'}.`,
      );
      return w.value.toUpperCase();
    };
    const once = (key: string) => {
      assert(!unique.has(key), `Duplicate declaration: ${key}. Edit the existing line instead.`);
      unique.add(key);
    };
    // Only a code node takes a body; the node and group case says so for those two.
    assert(
      !s.body || command === 'node' || command === 'group',
      `The ${command} line takes no body. Only a code node (node id shape=code <<TAG) or a group does.`,
    );
    const status: Status | undefined = s.mark && MARKS[s.mark];
    assert(
      !s.mark || ['node', 'group', 'edge', 'range'].includes(command),
      `Only node, group, edge and range lines take a ${s.mark} mark.`,
    );
    /** Two numbers in one word, `x,y`, each within `min` and `max`. */
    const pair = (key: string, min: number, max: number): [number, number] => {
      const w = attrs.get(key)!,
        parts = w.value.split(',').map(Number);
      assert(
        !w.quoted &&
          parts.length === 2 &&
          parts.every(n => Number.isFinite(n) && n >= min && n <= max),
        `Expected ${key}=a,b with numbers from ${min} to ${max}; got ${w.value}.`,
      );
      return parts as [number, number];
    };
    /** A list of IDs in one word, `a,b,c`. */
    const idList = (key: string): string[] => {
      const w = attrs.get(key)!;
      assert(!w.quoted && w.value, `Expected ${key}=a,b with IDs; got ${w.value || 'nothing'}.`);
      return w.value.split(',').map(x => id(bare(x)));
    };
    const was = () => {
      // The old label, shape and count are changes; an old place or size is only layout, so a line
      // with no mark may carry them: it draws its ghost and counts as moved, not as changed.
      for (const key of ['was', 'was-shape', 'was-count'])
        assert(!attrs.has(key) || s.mark === '~', `${key}= belongs on a changed (~) line.`);
      for (const key of ['was-at', 'was-size'])
        assert(
          !attrs.has(key) || !s.mark || s.mark === '~',
          `${key}= belongs on a changed (~) line or one with no mark.`,
        );
      const at = attrs.has('was-at') ? pair('was-at', -100_000, 100_000) : undefined,
        size = attrs.has('was-size') ? pair('was-size', 1, 100_000) : undefined;
      return {
        ...(at ? { wasAt: { x: at[0], y: at[1] } } : {}),
        ...(size ? { wasSize: { w: size[0], h: size[1] } } : {}),
        ...(attrs.has('was') ? { was: attrs.get('was')!.value } : {}),
        ...(attrs.has('was-shape')
          ? { wasShape: choice('was-shape', 'box', PAST_SHAPES) as DslShape }
          : {}),
        ...(attrs.has('was-count') ? { wasCount: countOf('was-count', 1) } : {}),
      };
    };
    const readParams = <K extends string>(table: Record<string, Param<K>>) => {
      const out: Record<string, string | number> = {};
      for (const [attr, p] of Object.entries(table)) {
        if (!attrs.has(attr)) continue;
        if ('min' in p) out[p.key] = num(attr, 0, p.min, p.max);
        else if (p.choices.length) out[p.key] = choice(attr, p.choices[0], p.choices);
        else out[p.key] = id(attrs.get(attr));
      }
      return out as never;
    };

    switch (command) {
      case 'diagram':
        count(1);
        allow(['version', 'width']);
        assert(!diagramLine, 'Only one diagram declaration is allowed.');
        diagramLine = line;
        m.title = text(args[0]);
        num('version', 1, 1, 1);
        if (m.title) (m.appearance.heading ??= {}).title = m.title;
        if (attrs.has('width')) (m.appearance.heading ??= {}).width = num('width', 0, 160, 8000);
        break;
      case 'compare': {
        count(0, 2);
        allow(['direction', 'aspect']);
        once('compare');
        const direction = choice('direction', 'auto', ['auto', 'right', 'down'] as const);
        m.appearance.compare = {
          before: text(args[0]) || 'Before',
          after: text(args[1]) || 'After',
          ...(direction !== 'auto' ? { direction } : {}),
          ...(attrs.has('aspect') ? { aspect: num('aspect', 1.6, 0.25, 8) } : {}),
        };
        break;
      }
      case 'config': {
        count(0);
        allow(Object.keys(CONFIG_KEYS));
        assert(attrs.size, `config needs a setting: ${Object.keys(CONFIG_KEYS).join(', ')}.`);
        const config = (m.appearance.config ??= {});
        for (const [key, w] of attrs) {
          const earlier = configLines.get(key);
          if (earlier)
            m.warnings.push({
              code: 'config-repeated',
              message: `config ${key} is also set on line ${earlier}; this line wins.`,
              line,
            });
          configLines.set(key, line);
          if (key === 'editor') config.editor = choice('editor', 'vscode', EDITORS);
          else if (key === 'strike-removed')
            config.strikeRemoved = choice(key, 'off', ['on', 'off'] as const) === 'on';
          else {
            assert(w.quoted, `Expected ${key}="path" in double quotes.`);
            config.linkBase = w.value;
          }
        }
        break;
      }
      case 'state': {
        assert(args.length >= 1, 'A state needs an ID: state write "Write path" api orders.');
        allow(['rest', 'chips', 'context']);
        const sid = id(args[0]),
          label = args[1]?.quoted ? args[1].value : undefined,
          ids = args.slice(label === undefined ? 1 : 2).map(w => id(w)),
          states = (m.appearance.states ??= []);
        assert(
          sid !== NO_STATE,
          `${NO_STATE} is kept for a note's states=, the drawing with no state; give the state another ID.`,
        );
        let state = states.find(x => x.id === sid);
        // A long state continues on more lines with the same ID; its label comes from the first.
        if (!state) {
          state = { id: sid, label: label ?? sid, ids: [], rest: 'dim' };
          states.push(state);
        }
        if (attrs.has('rest')) state.rest = choice('rest', 'dim', ['dim', 'plain'] as const);
        if (attrs.has('chips')) {
          if (choice('chips', 'shown', ['shown', 'hidden'] as const) === 'hidden')
            state.hidden = true;
          else delete state.hidden;
        }
        for (const x of ids) {
          assert(!state.ids.includes(x), `${x} is already in state ${sid}.`);
          state.ids.push(x);
          m.stateLines.set(`${sid}:${x}`, line);
        }
        if (attrs.has('context'))
          for (const x of idList('context')) {
            const context = (state.context ??= []);
            assert(!context.includes(x), `${x} is already in the context of state ${sid}.`);
            context.push(x);
            m.stateLines.set(`${sid}:context:${x}`, line);
          }
        break;
      }
      case 'phase': {
        assert(
          args.length >= 3 && args[1]?.quoted,
          'A phase needs an ID, a label and its messages: phase preview "Preview" m1 m2.',
        );
        allow([]);
        const pid = id(args[0]);
        assert(!m.phases.some(p => p.id === pid), `Duplicate phase ${pid}.`);
        m.phases.push({ id: pid, label: args[1].value, ids: args.slice(2).map(w => id(w)), line });
        break;
      }
      case 'was-order':
        assert(args.length, 'was-order lists the older message order: was-order m2 m1.');
        allow([]);
        once('was-order');
        m.wasOrder = { ids: args.map(w => id(w)), line };
        break;
      case 'subtitle':
        count(1);
        allow([]);
        once('subtitle');
        assert(text(args[0]).trim(), 'A subtitle needs its text in quotes.');
        (m.appearance.heading ??= {}).subtitle = text(args[0]);
        break;
      case 'node':
      case 'group': {
        const code = command === 'node' && attrs.get('shape')?.value === 'code';
        // A code node's quoted label is an optional caption.
        if (code) count(1, 2);
        else count(2);
        assert(
          !s.body || code || command === 'group',
          'Only a code node or a group takes a body. Add shape=code, or remove the <<TAG body.',
        );
        assert(
          !(s.body && attrs.has('src')),
          'A code node has src= or a body, never both. Remove the <<TAG body or src=.',
        );
        assert(
          !code || s.body || attrs.has('src'),
          'A code node needs a body: end the line with <<TAG, then the code, then a line holding only TAG. Or read it from a file with src="path".',
        );
        for (const key of CODE_ATTRS)
          assert(code || !attrs.has(key), `${key}= belongs on a code node (shape=code).`);
        allow(
          command === 'node'
            ? [
                ...CODE_ATTRS,
                'in',
                'color',
                'shade',
                'shape',
                'was',
                'was-shape',
                'was-count',
                'was-at',
                'was-size',
                'href',
                'count',
                'span',
                'icon',
                'icon-pos',
                'role',
                ...TIMELINE_ATTRS,
              ]
            : ['in', 'color', 'shade', 'was', 'was-at', 'href', 'frame', 'fold', 'icon'],
        );
        const oid = id(args[0]);
        assert(oid !== 'root', 'root is reserved for the outer layout scope.');
        assert(!objectIds.has(oid), `Duplicate node/group id ${oid}.`);
        objectIds.add(oid);
        const color = attrs.get('color')?.value ?? 'auto';
        assert(
          !attrs.get('color')?.quoted && FAMILY.test(color),
          `Expected color=auto, a built-in color (${BUILT_IN_FAMILIES.join(', ')}) or a theme-color name; got ${color}.`,
        );
        const shade = attrs.has('shade') ? shadeOf(attrs.get('shade')!) : undefined;
        const codeBlock = (): CodeBlock => {
          const tab = num('tab', CODE_TAB, 1, 16),
            src = attrs.get('src'),
            ref = src && parseSrc(src.value);
          assert(
            !src || (src.value && ref),
            `Expected src="path" or src="path#L10-L40"; got ${src?.value}.`,
          );
          const read = ref ? srcBody(src!.value, ref, files?.[ref.path], tab) : undefined,
            lang = attrs.has('lang') ? text(attrs.get('lang')) : ref && langOf(ref.path),
            table = choice('table', 'off', ['on', 'off'] as const) === 'on',
            // The body is read once: a heredoc keeps its text for the Editor, and a table its cells.
            cells = read && table && !read.placeholder ? readTable(read.lines) : undefined,
            body = read
              ? { lines: cells ? drawTable(cells) : read.lines, ...(cells ? { cells } : {}) }
              : codeFromBody(s.body!.lines, table, tab);
          return {
            ...body,
            ...(table ? { table } : {}),
            ...(tab !== CODE_TAB ? { tab } : {}),
            ...(attrs.has('wrap') ? { wrapSet: true } : {}),
            ...(choice('labels', 'leader', ['leader', 'inside'] as const) === 'inside'
              ? { labels: 'inside' as const }
              : {}),
            ...(lang && !read?.placeholder ? { lang } : {}),
            wrap: choice('wrap', table ? 'off' : 'on', ['on', 'off'] as const) === 'on',
            numbers: choice('numbers', 'off', ['on', 'off'] as const) === 'on',
            start: num('start', read?.start ?? 1, 0, 1_000_000),
            maxWidth: num('max-width', CODE_MAX_WIDTH, 120, 8000),
            sourceLine: read
              ? line
              : line +
                1 +
                Math.max(
                  0,
                  s.body!.lines.findIndex(l => l.trim()),
                ),
            ...(read
              ? {
                  src: {
                    path: ref!.path,
                    ...(read.placeholder ? { placeholder: true } : {}),
                    ...(read.problem ? { problem: read.problem } : {}),
                  },
                }
              : {}),
          };
        };
        m.objects.push({
          id: oid,
          type: command,
          label: label(args[1], `${command === 'node' ? 'Node' : 'Group'} ${oid}`),
          parent: attrs.has('in') ? id(attrs.get('in')) : 'root',
          color,
          ...(shade !== undefined ? { shade } : {}),
          shape: command === 'node' ? choice('shape', 'box', DSL_SHAPES) : 'box',
          ...(code ? { code: codeBlock() } : {}),
          ...(s.mark ? { status } : {}),
          ...was(),
          ...(attrs.has('href') ? { href: text(attrs.get('href')) } : {}),
          ...iconOf(command === 'node' ? (attrs.get('shape')?.value ?? 'box') : 'group'),
          ...(attrs.has('count') ? { count: countOf('count', 2) } : {}),
          ...(attrs.has('role')
            ? { role: choice('role', 'vacant', ['assistant', 'vacant'] as const) }
            : {}),
          ...(command === 'group' && choice('fold', 'auto', ['auto', 'never']) === 'never'
            ? { fold: 'never' as const }
            : {}),
          ...(command === 'group' && choice('frame', 'box', FRAMES) !== 'box'
            ? { frame: choice('frame', 'box', FRAMES) as 'soft' | 'none' }
            : {}),
          ...(attrs.has('span')
            ? {
                span:
                  attrs.get('span')!.value === 'var' ? ('var' as const) : num('span', 1, 1, 4096),
              }
            : {}),
          ...(command === 'node' && readWhen(attrs, fail) ? { when: readWhen(attrs, fail) } : {}),
          line,
        });
        // A group's body lists its members, one per line, each an ordinary node `group.name`.
        if (command === 'group' && s.body)
          for (const r of readBodyRows(s.body.lines, line + 1, (message, at) => {
            throw new DslError(message, at);
          })) {
            const rid = `${oid}.${r.name}`;
            if (objectIds.has(rid)) throw new DslError(`Duplicate node/group id ${rid}.`, r.line);
            objectIds.add(rid);
            m.objects.push({
              id: rid,
              type: 'node',
              label: r.name,
              parent: oid,
              color: 'auto',
              shape: 'box',
              ...(r.mark ? { status: MARKS[r.mark] } : {}),
              row: r.row,
              line: r.line,
            });
          }
        break;
      }
      case 'milestone': {
        // A dated rule across every band of a timeline. It shares the node id namespace.
        count(2);
        allow(['at', 'from', 'to', 'in']);
        const oid = id(args[0]);
        assert(oid !== 'root', 'root is reserved for the outer layout scope.');
        assert(!objectIds.has(oid), `Duplicate node/group id ${oid}.`);
        objectIds.add(oid);
        m.objects.push({
          id: oid,
          type: 'node',
          label: label(args[1], `Milestone ${oid}`),
          parent: attrs.has('in') ? id(attrs.get('in')) : 'root',
          color: 'auto',
          shape: 'box',
          when: readWhen(attrs, fail, true) ?? fail('A milestone takes one date: at=YYYY-MM-DD.'),
          line,
        });
        break;
      }
      case 'edge': {
        count(4, 5);
        allow([
          'kind',
          'from',
          'to',
          'was',
          'constraint',
          'directed',
          'head',
          'tail',
          'message',
          'answers',
        ]);
        assert(
          args[2]?.value === '->' && !args[2].quoted,
          'Edges use: edge id source -> target "label".',
        );
        const eid = id(args[0]);
        assert(!edgeIds.has(eid), `Duplicate edge id ${eid}.`);
        edgeIds.add(eid);
        const undirected = choice('directed', 'true', ['true', 'false']) === 'false',
          head = choice('head', 'arrow', MARKERS),
          tail = choice('tail', 'none', MARKERS);
        assert(
          !undirected || !(attrs.has('head') || attrs.has('tail')),
          `Edge ${eid} has directed=false, so it has no ends to mark. Remove head= and tail=, or remove directed=false.`,
        );
        // `answers=` alone makes a reply: only a reply answers a message.
        const named = attrs.has('message')
            ? choice('message', 'interaction', MESSAGE_KINDS)
            : undefined,
          message = named ?? (attrs.has('answers') ? ('reply' as const) : undefined);
        assert(
          !attrs.has('answers') || message === 'reply',
          `Edge ${eid} has message=${named} and answers=, which disagree: answers= makes a reply. Remove answers=, or use message=reply.`,
        );
        // A kind of message draws its own line and ends, so it takes no style beside it.
        for (const key of ['kind', 'head', 'tail', 'directed'])
          assert(
            !message || !attrs.has(key),
            `Edge ${eid} has ${named ? `message=${named}` : 'answers='}, which sets how it is drawn. Remove ${key}=.`,
          );
        m.edges.push({
          id: eid,
          source: id(args[1]),
          target: id(args[3]),
          label: label(args[4], `Edge ${eid}`),
          dashed: choice('kind', 'sync', ['sync', 'async']) === 'async' || message === 'reply',
          ...(message ? { message } : {}),
          ...(attrs.has('answers') ? { replyTo: id(attrs.get('answers')) } : {}),
          from: choice('from', 'auto', SIDES),
          to: choice('to', 'auto', SIDES),
          ...(undirected ? { directed: false as const } : {}),
          ...(head !== 'arrow' ? { head } : {}),
          ...(tail !== 'none' ? { tail } : {}),
          ...(choice('constraint', 'true', ['true', 'false']) === 'false'
            ? { constraint: false as const }
            : {}),
          ...(['kind', 'head', 'tail', 'directed'].some(k => attrs.has(k))
            ? { styled: true as const }
            : {}),
          ...(s.mark ? { status } : {}),
          ...was(),
          line,
        });
        break;
      }
      case 'action': {
        // `action id participant "label"`: work one participant does, in its place among the messages.
        assert(
          args.length === 3 && args[2].quoted && args[2].value.trim(),
          'An action needs an ID, its participant and a label: action check auth "check hash".',
        );
        allow([]);
        const aid = id(args[0]),
          who = id(args[1]);
        assert(!edgeIds.has(aid), `Duplicate edge id ${aid}.`);
        edgeIds.add(aid);
        m.edges.push({
          id: aid,
          source: who,
          target: who,
          label: args[2].value,
          dashed: false,
          from: 'auto',
          to: 'auto',
          message: 'action',
          line,
        });
        break;
      }
      case 'layout': {
        const scope = id(args[0]);
        // A layout line only moves things, so a mistake in one is a warning, not a failure:
        // a repeated scope keeps the later line, and an attribute it does not take is ignored.
        const named = attrs.get('engine')?.value as LayoutAlgorithmId | undefined;
        const earlier = m.layouts.findIndex(l => l.scope === scope);
        if (earlier >= 0) {
          m.warnings.push({
            code: 'layout-repeated',
            message: `layout ${scope} is also set on line ${m.layouts[earlier].line}; this line wins.`,
            line,
          });
          m.layouts.splice(earlier, 1);
        }
        const allow = (allowed: string[]) => {
          for (const key of [...attrs.keys()])
            if (!allowed.includes(key)) {
              m.warnings.push({
                code: 'layout-attribute',
                message: `This layout line does not take ${key}=, so it is ignored. ${layoutHint(key, named !== undefined)}`,
                line,
              });
              attrs.delete(key);
            }
        };
        const common = [
          'direction',
          'min-width',
          'min-height',
          ...(scope === 'root' ? ['fit'] : []),
        ];
        let engine: EngineRecipe | undefined,
          mindmap: string | undefined,
          orgchart: ModelLayout['orgchart'];
        if (named === undefined && args[1]?.value === 'orgchart' && !args[1].quoted) {
          // An org chart places its own tree from the top down; see `src/dsl/orgchart.ts`.
          count(2);
          allow([
            'root',
            'leaves',
            'min-width',
            'min-height',
            ...(scope === 'root' ? ['fit'] : []),
          ]);
          assert(
            attrs.has('root'),
            `An org chart needs its top person: layout ${scope} orgchart root=<node id>.`,
          );
          const root = id(attrs.get('root'));
          orgchart = { root, leaves: choice('leaves', 'auto', ORG_LEAVES) };
          engine = { algorithm: 'tree', params: { rootId: root } };
        } else if (named === undefined && args[1]?.value === 'mindmap' && !args[1].quoted) {
          // A mind map is the tree engine with its root in the middle; see `src/dsl/mindmap.ts`.
          count(2);
          allow(['root', ...common]);
          assert(
            attrs.has('root'),
            `A mind map needs its center topic: layout ${scope} mindmap root=<node id>.`,
          );
          mindmap = id(attrs.get('root'));
          engine = { algorithm: 'tree', params: { rootId: mindmap } };
        } else if (named !== undefined) {
          count(1);
          assert(
            ENGINES.includes(named),
            `Unknown layout engine ${named}; use ${ENGINES.join(', ')}.`,
          );
          allow(['engine', ...common, ...Object.keys(ENGINE_PARAMS)]);
          engine = { algorithm: named, params: readParams(ENGINE_PARAMS) };
        } else {
          count(2);
          const recipe = args[1]?.value;
          allow(
            recipe === 'table'
              ? common.filter(k => k !== 'direction')
              : recipe === 'cells'
                ? ['columns', 'unit', 'unit-width', 'ruler', ...common]
                : [
                    'gap',
                    ...(recipe === 'flow' ? ['fold'] : []),
                    ...(recipe === 'sequence' ? ['activations'] : []),
                    ...(recipe === 'timeline'
                      ? ['today', 'zoom', 'width', 'scale', 'headers']
                      : []),
                    ...common,
                  ],
          );
        }
        // `table` is one column of cells, each a database row.
        const table = !named && args[1]?.value === 'table',
          algorithm = (
            named || mindmap || orgchart ? 'flow' : table ? 'cells' : args[1]?.value
          ) as Algorithm;
        assert(
          ['flow', 'row', 'column', 'lanes', 'sequence', 'cells', 'timeline'].includes(algorithm),
          `The ${algorithm} recipe is not supported; use flow, row, column, lanes, sequence, timeline, cells, table, mindmap or orgchart, or engine=.`,
        );
        assert(
          !['lanes', 'sequence'].includes(algorithm) || scope === 'root',
          `${algorithm} arranges the whole diagram: write layout root ${algorithm}.`,
        );
        assert(
          algorithm !== 'cells' || scope !== 'root',
          `${table ? 'A table lays out a group; write layout <group> table.' : 'Cells lay out a group; give the cells a group and use layout <group> cells.'}`,
        );
        m.layouts.push({
          scope,
          algorithm,
          ...(engine ? { engine } : {}),
          ...(mindmap ? { mindmap } : {}),
          ...(orgchart ? { orgchart } : {}),
          direction:
            table || orgchart
              ? 'down'
              : choice('direction', 'auto', ['auto', 'right', 'down'] as const),
          ...(table ? { table: true as const, columns: 1 } : {}),
          fold:
            named || mindmap || orgchart
              ? 'auto'
              : choice('fold', 'auto', ['auto', 'never'] as const),
          ...(attrs.has('fit') ? { fit: choice('fit', 'slide', Object.keys(FITS) as Fit[]) } : {}),
          ...(choice('activations', 'off', ['on', 'off'] as const) === 'on'
            ? { activations: true as const }
            : {}),
          ...(algorithm === 'timeline' ? { timeline: readTimelineOptions(attrs, fail) } : {}),
          ...(attrs.has('columns') ? { columns: num('columns', 1, 1, 512) } : {}),
          ...(attrs.has('unit')
            ? {
                unit: choice('unit', 'byte', ['bit', 'byte'] as const),
                ruler: choice('ruler', 'on', ['on', 'off'] as const) === 'on',
                ...(attrs.has('unit-width') ? { unitWidth: num('unit-width', 24, 8, 200) } : {}),
              }
            : {}),
          gap: num('gap', 28, 8, 300),
          minWidth: num('min-width', 0, 0, 10_000),
          minHeight: num('min-height', 0, 0, 10_000),
          line,
        });
        break;
      }
      case 'theme': {
        count(1);
        allow(Object.keys(THEME_ATTRS));
        once('theme');
        const name = args[0].value as ThemeId;
        assert(THEME_IDS.includes(name), `Unknown theme ${name}; use ${THEME_IDS.join(', ')}.`);
        m.appearance.theme = name;
        m.themeLine = line;
        const o = m.appearance.overrides;
        for (const [attr, key] of Object.entries(THEME_ATTRS)) {
          if (!attrs.has(attr)) continue;
          if (key === 'paddingX' || key === 'paddingY' || key === 'radius')
            o[key] = num(attr, 0, OVERRIDE_LIMITS[key].min, OVERRIDE_LIMITS[key].max);
          else if (key === 'titleFont' || key === 'annotationFont')
            o[key] = choice<FontRole>(attr, 'sans', FONT_ROLES);
          else o[key] = hex(attr);
        }
        break;
      }
      case 'theme-color': {
        count(1);
        allow(['shade', 'fill', 'stroke', 'ink']);
        const family = args[0].value;
        assert(
          !args[0].quoted && FAMILY.test(family) && family !== 'auto',
          'Expected a color family name (letters, digits, _ or -).',
        );
        const shade = attrs.has('shade') ? shadeOf(attrs.get('shade')!) : 500;
        once(`theme-color:${family}:${shade}`);
        const def = { family, shade } as DiagramAppearance['colors'][number];
        for (const key of ['fill', 'stroke', 'ink'] as const)
          if (attrs.has(key)) def[key] = hex(key);
        assert(
          isBuiltInFamily(family) || (def.fill && def.stroke && def.ink),
          `${family} is not a built-in color, so shade ${shade} needs fill, stroke and ink.`,
        );
        assert(def.fill || def.stroke || def.ink, 'Set at least one of fill, stroke and ink.');
        m.appearance.colors.push(def);
        m.colorLines.set(`${family}:${shade}`, line);
        break;
      }
      case 'legend': {
        if (args[0]?.value === 'line' && !args[0].quoted) {
          // `legend line dashed "meaning"`: a short connection in that style, then its meaning.
          count(3);
          allow(['head', 'tail']);
          const style = args[1].value as LegendLine;
          assert(
            !args[1].quoted && LEGEND_LINES.includes(style),
            `Expected legend line ${LEGEND_LINES.join('|')} "meaning".`,
          );
          once(
            `legend:line:${style}:${choice('head', 'none', MARKERS)}:${choice('tail', 'none', MARKERS)}`,
          );
          assert(text(args[2]).trim(), 'A legend entry needs its meaning in quotes.');
          const head = choice('head', 'none', MARKERS),
            tail = choice('tail', 'none', MARKERS);
          (m.appearance.legend ??= []).push({
            line: style,
            label: text(args[2]),
            ...(head !== 'none' ? { head } : {}),
            ...(tail !== 'none' ? { tail } : {}),
          });
          m.legendLines.push(line);
          break;
        }
        count(2);
        allow(['shade', 'icon']);
        const family = args[0].value;
        assert(
          !args[0].quoted && FAMILY.test(family) && family !== 'auto',
          `Expected legend family "meaning", with a built-in color (${BUILT_IN_FAMILIES.join(', ')}) or a theme-color name.`,
        );
        once(`legend:${family}:${attrs.get('shade')?.value ?? ''}`);
        const shade = attrs.has('shade') ? shadeOf(attrs.get('shade')!) : undefined;
        assert(text(args[1]).trim(), 'A legend entry needs its meaning in quotes.');
        (m.appearance.legend ??= []).push({
          family,
          label: text(args[1]),
          ...(shade !== undefined ? { shade } : {}),
          ...iconOf(),
        });
        m.legendLines.push(line);
        break;
      }
      case 'range': {
        count(1, 2);
        allow(['lines', 'match', 'span', 'color']);
        const rid = id(args[0]),
          dot = rid.lastIndexOf('.');
        assert(
          dot > 0 && dot < rid.length - 1,
          'A range is named after its code node: range sql.copy1 lines=3-6.',
        );
        assert(!objectIds.has(rid), `Duplicate id ${rid}: a node or group already has it.`);
        assert(!m.ranges.some(r => `${r.node}.${r.name}` === rid), `Duplicate range ${rid}.`);
        assert(
          attrs.has('lines') !== attrs.has('match'),
          'A range needs lines=a-b or match="pattern", not both.',
        );
        assert(!attrs.has('span') || attrs.has('match'), 'span= extends a match="pattern" range.');
        let lines: [number, number] | undefined;
        if (attrs.has('lines')) {
          const span = /^(\d+)(?:-(\d+))?$/.exec(attrs.get('lines')!.value);
          assert(span, `Expected lines=a-b, such as lines=3-6; got ${attrs.get('lines')!.value}.`);
          lines = [Number(span![1]), Number(span![2] ?? span![1])];
          assert(lines[0] <= lines[1], `lines=${lines[0]}-${lines[1]} runs backwards.`);
        }
        if (attrs.has('match')) {
          const w = attrs.get('match')!;
          assert(w.quoted && w.value, 'Expected match="pattern" in double quotes.');
          try {
            new RegExp(w.value);
          } catch {
            fail(`match="${w.value}" is not a valid regular expression.`);
          }
          assert(
            !nestedQuantifier(w.value),
            `match="${w.value}" repeats a group that repeats inside, such as (a+)+, which can take minutes to run. Repeat only the inside or only the group.`,
          );
        }
        const color = attrs.get('color')?.value ?? 'amber';
        assert(
          !attrs.get('color')?.quoted && FAMILY.test(color) && color !== 'auto',
          `Expected color= a built-in color (${BUILT_IN_FAMILIES.join(', ')}) or a theme-color name; got ${color}.`,
        );
        if (args[1]) assert(args[1].quoted, 'A range label goes in quotes.');
        m.ranges.push({
          node: rid.slice(0, dot),
          name: rid.slice(dot + 1),
          ...(lines ? { lines } : {}),
          ...(attrs.has('match') ? { match: attrs.get('match')!.value } : {}),
          span: num('span', 1, 1, 10_000),
          color,
          ...(args[1]?.value.trim() ? { label: args[1].value } : {}),
          ...(status ? { status } : {}),
          line,
        });
        break;
      }
      case 'note': {
        // `note "text"`, or `note id "text"` with an ID a host or tool can address it by.
        count(1, 2);
        allow(['near', 'side', 'width', 'states', 'leader']);
        const body = args[args.length - 1],
          nid = args.length === 2 ? id(args[0]) : undefined;
        assert(body.quoted && body.value.trim(), 'A note needs its text in quotes.');
        assert(attrs.has('near') || !attrs.has('side'), 'side= places a note beside near=<id>.');
        assert(attrs.has('near') || !attrs.has('leader'), 'leader= points a note at near=<id>.');
        if (nid) once(`note ${nid}`);
        (m.appearance.notes ??= []).push({
          ...(nid ? { id: nid } : {}),
          text: body.value,
          ...(attrs.has('near') ? { near: id(attrs.get('near')) } : {}),
          ...(attrs.has('side') ? { side: choice('side', 'below', NOTE_SIDES) } : {}),
          ...(attrs.has('width') ? { width: num('width', NOTE_WIDTH, 80, 1200) } : {}),
          ...(attrs.has('states') ? { states: idList('states') } : {}),
          ...(attrs.has('leader') && choice('leader', 'off', ['on', 'off'] as const) === 'on'
            ? { leader: true }
            : {}),
        });
        m.noteLines.push(line);
        break;
      }
      case 'footnote': {
        // `footnote "text"`, or `footnote 1 "text"` with a marker that labels point at as [1].
        count(1, 2);
        allow([]);
        const body = args[args.length - 1],
          mark = args.length === 2 ? args[0] : undefined;
        assert(body.quoted && body.value.trim(), 'A footnote needs its text in quotes.');
        assert(
          !mark || (!mark.quoted && /^[A-Za-z0-9*]{1,3}$/.test(mark.value)),
          'A footnote marker is a short word: footnote 1 "text".',
        );
        if (mark) once(`footnote:${mark.value}`);
        (m.appearance.footnotes ??= []).push({
          text: body.value,
          ...(mark ? { mark: mark.value } : {}),
        });
        m.footnoteLines.push(line);
        break;
      }
      case 'routing':
        count(0);
        allow(Object.keys(ROUTING_PARAMS));
        once('routing');
        m.routing = readParams(ROUTING_PARAMS);
        break;
      case 'bundle': {
        // `bundle a b "name"`: the lines between a and b run as one trunk, under that name.
        count(2, 3);
        allow([]);
        const [a, b] = [id(args[0]), id(args[1])],
          name = args[2] === undefined ? undefined : text(args[2]);
        assert(a !== b, 'A bundle runs between two different ends: bundle a b "name".');
        assert(args[2] === undefined || args[2].quoted, 'A bundle name goes in quotes.');
        assert(name === undefined || name.trim(), 'A bundle name needs some text, or none at all.');
        once(`bundle:${[a, b].sort().join(' ')}`);
        (m.appearance.bundles ??= []).push({ a, b, ...(name ? { name } : {}) });
        m.bundleLines.push(line);
        break;
      }
      case 'route': {
        // `route id via=x1,y1;x2,y2`: the points a line passes through, in its parent's content area.
        count(1);
        allow(['via', 'strength']);
        const rid = id(args[0]);
        once(`route:${rid}`);
        const w = attrs.get('via');
        assert(w && !w.quoted && w.value, 'A route needs via=x1,y1;x2,y2: the points it passes.');
        const via = w!.value.split(';').map(part => {
          const xy = part.split(',').map(Number);
          assert(
            xy.length === 2 &&
              xy.every(n => part.trim() && Number.isFinite(n) && Math.abs(n) <= 100_000),
            `Expected via=x1,y1;x2,y2 with numbers; got ${w!.value}.`,
          );
          return { x: xy[0], y: xy[1] };
        });
        assert(via.length <= ROUTE_POINTS, `A route passes at most ${ROUTE_POINTS} points.`);
        m.routes.push({
          id: rid,
          via,
          strength: choice('strength', 'soft', ['soft', 'required'] as const),
          line,
        });
        break;
      }
      case 'label': {
        // `label id at=0.4 offset=12`: a fraction along the line, and a distance off it.
        count(1);
        allow(['at', 'offset']);
        const lid = id(args[0]);
        once(`label:${lid}`);
        assert(attrs.has('at'), 'A label needs at=: how far along its line it sits, from 0 to 1.');
        m.labels.push({
          id: lid,
          at: num('at', 0.5, 0, 1),
          offset: num('offset', 0, -2000, 2000),
          line,
        });
        break;
      }
      case 'order':
        count(2, 300);
        allow([]);
        m.hints.push({ type: 'order', scope: id(args[0]), ids: args.slice(1).map(id), line });
        once('order:' + args[0].value);
        break;
      case 'align': {
        count(3, 300);
        allow(['strength']);
        const axis = args[0]?.value;
        assert(axis === 'x' || axis === 'y', 'Expected align x or align y.');
        const ids = args.slice(1).map(id);
        once(`align:${axis}:${ids.join(',')}`);
        m.hints.push({
          type: 'align',
          axis: axis as 'x' | 'y',
          ids,
          strength: choice('strength', 'prefer', ['prefer', 'required'] as const),
          line,
        });
        break;
      }
      case 'near':
      case 'nudge':
      case 'stay':
      case 'pin':
      case 'size': {
        count(command === 'near' ? 2 : 1);
        const hid = id(args[0]);
        once(`${command}:${hid}`);
        if (command === 'near') {
          allow(['side', 'gap', 'offset', 'strength']);
          const ref = id(args[1]);
          assert(ref !== hid, 'An object cannot be placed relative to itself.');
          m.hints.push({
            type: 'near',
            id: hid,
            ref,
            side: choice('side', 'right', ['right', 'left', 'above', 'below'] as const),
            gap: num('gap', 28, 0, 2000),
            offset: num('offset', 0),
            strength: choice('strength', 'prefer', ['prefer', 'required'] as const),
            line,
          });
        } else if (command === 'nudge') {
          allow(['dx', 'dy']);
          m.hints.push({ type: 'nudge', id: hid, dx: num('dx', 0), dy: num('dy', 0), line });
        } else if (command === 'stay') {
          allow(['x', 'y', 'weight']);
          m.hints.push({
            type: 'stay',
            id: hid,
            // The root has no frame, so an arrangement can place objects left of or above 0,0.
            x: num('x', 0),
            y: num('y', 0),
            weight: num('weight', 8, 1, 100),
            line,
          });
        } else if (command === 'pin') {
          allow(['x', 'y']);
          m.hints.push({ type: 'pin', id: hid, x: num('x', 0, 0), y: num('y', 0, 0), line });
        } else {
          allow(['width', 'height', 'min-height']);
          const auto = attrs.get('height')?.value === 'auto';
          assert(
            auto || !attrs.has('min-height'),
            'min-height is a floor under height=auto. Write height=auto, or remove min-height.',
          );
          m.hints.push({
            type: 'size',
            id: hid,
            width: num('width', 164, 40, 1200),
            ...(auto ? {} : { height: num('height', 56, 24, 1200) }),
            ...(attrs.has('min-height') ? { minHeight: num('min-height', 24, 24, 1200) } : {}),
            line,
          });
        }
        break;
      }
      case 'view':
      case 'snapshot':
      case 'box':
        fail(`${command} statements are not supported yet. Remove them to open this file.`);
        break;
      default:
        fail(`Unknown statement ${command}.`);
    }
  }

  if (m.objects.length > 500) throw new DslError('Limit: 500 nodes and groups.');
  addRowEdges(m);
  if (m.edges.length > 1200) throw new DslError('Limit: 1,200 edges.');
  // A timeline's bands draw as headings in its gutter, not as frames, so they are never scopes.
  for (const l of m.layouts)
    if (l.algorithm === 'timeline')
      for (const o of m.objects) if (o.type === 'group' && o.parent === l.scope) o.frame = 'none';
  validateReferences(m);
  return m;
}

/**
 * A body row's `-> table.column` draws a line from the row to the one it names: many rows here
 * to one there. Its id is the row's id and `.fk`, since a node and an edge never share an id.
 * A written `edge` between the same two rows, either way round, replaces it.
 */
function addRowEdges(m: Model) {
  const by = new Map(m.objects.map(o => [o.id, o])),
    edgeIds = new Map(m.edges.map(e => [e.id, e])),
    written = new Map(
      m.edges.flatMap(e => [
        [`${e.source}\0${e.target}`, e] as const,
        [`${e.target}\0${e.source}`, e] as const,
      ]),
    ),
    sequence = m.layouts.some(l => l.scope === 'root' && l.algorithm === 'sequence');
  for (const o of m.objects) {
    const ref = o.row?.ref;
    if (!ref) continue;
    const target = by.get(ref);
    if (target?.type !== 'node')
      throw new DslError(
        `${o.id} refers to ${ref}, which is not ${target ? 'a row: it is a group' : 'a node'}. Name a row of a table: -> table.column.`,
        o.line,
      );
    if (ref === o.id) throw new DslError(`${o.id} refers to itself.`, o.line);
    // In a change diagram, an added or removed written edge means the `->` line is the other
    // version's line: removed where the edge is added, added where it is removed.
    const over = written.get(`${o.id}\0${ref}`),
      swap =
        over?.status === 'added' && o.status !== 'added'
          ? 'removed'
          : over?.status === 'removed' && o.status !== 'removed'
            ? 'added'
            : undefined;
    if (over && (!swap || over.id === `${o.id}.fk`)) continue;
    if (sequence)
      throw new DslError(
        `A sequence diagram draws its messages from edge lines. Remove -> ${ref} from ${o.id}, or write an edge.`,
        o.line,
      );
    const id = `${o.id}.fk`;
    if (edgeIds.has(id) || by.has(id))
      throw new DslError(
        `${o.id} draws a line to ${ref} with the id ${id}, which a ${by.has(id) ? 'node or group' : 'written edge'} already has. Rename that one.`,
        o.line,
      );
    const e: ModelEdge = {
      id,
      source: o.id,
      target: ref,
      label: '',
      dashed: false,
      from: 'auto',
      to: 'auto',
      head: 'one',
      tail: 'many',
      ...(swap
        ? { status: swap }
        : o.status === 'added' || o.status === 'removed'
          ? { status: o.status }
          : {}),
      inferred: true,
      line: o.line,
    };
    m.edges.push(e);
    edgeIds.set(id, e);
    if (m.edges.length > 1200) throw new DslError('Limit: 1,200 edges.');
  }
}

/**
 * A line a mind map or org chart may use as a tree line: no `kind=`, ends, message or
 * `constraint=false`. A label does not matter: a labeled branch or reporting line stays in the
 * tree and draws its label on the line.
 */
export const treeLine = (e: ModelEdge) => !e.styled && !e.message && e.constraint !== false;

/**
 * The lines a mind map or org chart builds its tree from, by source. Labels play no part, so
 * adding or removing one never moves a topic; a second line that must stay out of the tree says
 * so with `kind=` or an end. Both layouts read their tree through this one function.
 */
export function treeCandidates(edges: ModelEdge[], inside: (id: string) => boolean) {
  const out = new Map<string, ModelEdge[]>();
  for (const e of edges)
    if (treeLine(e) && inside(e.source) && inside(e.target))
      out.set(e.source, [...(out.get(e.source) ?? []), e]);
  return out;
}

/**
 * The container that lays an object out: its parent, or the nearest framed container above it
 * when its parent is a soft or frameless group. Soft groups are never layout scopes.
 */
export function layoutParent(by: Map<string, ModelObject>, id: string): string {
  let p = by.get(id)?.parent ?? 'root';
  while (p !== 'root' && by.get(p)?.frame) p = by.get(p)!.parent;
  return p;
}

/**
 * A quantified group that holds a quantifier, such as `(a+)+`, `(a*)*` or `((ab)+){2,}`. These
 * can backtrack for minutes on one line, so `match=` refuses them.
 */
export function nestedQuantifier(pattern: string): boolean {
  const stack: boolean[] = [];
  let inner = false,
    inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (inClass) {
      if (c === ']') inClass = false;
      continue;
    }
    if (c === '[') inClass = true;
    else if (c === '(') {
      stack.push(inner);
      inner = false;
    } else if (c === ')') {
      const quantified = /[+*{]/.test(pattern[i + 1] ?? '');
      if (quantified && inner) return true;
      inner = (stack.pop() ?? false) || inner || quantified;
    } else if (c === '+' || c === '*' || c === '{') inner = true;
  }
  return false;
}

/**
 * Put each `range` onto its code node as body line indexes. `lines=` counts from the node's
 * `start=` (1 by default); `match=` takes the first line that matches, and `span=` lines from it.
 * Returns the ranges by ID, `node.name`.
 */
function resolveRanges(
  m: Model,
  by: Map<string, ModelObject>,
  defined: Map<string, Set<number>>,
): Map<string, ModelRange> {
  const out = new Map<string, ModelRange>(),
    assert = (ok: unknown, message: string, line: number) => {
      if (!ok) throw new DslError(message, line);
    };
  for (const r of m.ranges) {
    const rid = `${r.node}.${r.name}`,
      o = by.get(r.node);
    assert(!by.has(rid), `Duplicate id ${rid}: a node or group already has it.`, r.line);
    assert(o, `Unknown node ${r.node} in range ${rid}.`, r.line);
    assert(
      o!.code,
      `${r.node} is not a code node, so it has no lines to name. Give it shape=code and a body, or remove range ${rid}.`,
      r.line,
    );
    assert(
      isBuiltInFamily(r.color) || defined.has(r.color),
      `Unknown color ${r.color}. Define it with theme-color ${r.color} shade=… fill= stroke= ink=.`,
      r.line,
    );
    const code = o!.code!,
      last = code.start + code.lines.length - 1;
    let from: number, to: number;
    // A placeholder for an unread src= file has no real lines: the range marks its first line,
    // so edges and notes still find it.
    if (code.src?.placeholder) [from, to] = [0, 0];
    else if (r.lines) {
      assert(
        r.lines[0] >= code.start,
        `range ${rid} starts at line ${r.lines[0]}, before ${r.node}'s first line, ${code.start}.`,
        r.line,
      );
      assert(
        r.lines[1] <= last,
        `range ${rid} runs to line ${r.lines[1]}, past ${r.node}'s last line, ${last}.`,
        r.line,
      );
      [from, to] = [r.lines[0] - code.start, r.lines[1] - code.start];
    } else {
      const re = new RegExp(r.match!),
        hits = code.lines.flatMap((l, i) => (re.test(l) ? [i] : []));
      assert(hits.length, `range ${rid}: match="${r.match}" matches no line of ${r.node}.`, r.line);
      if (hits.length > 1)
        m.warnings.push({
          code: 'range-match',
          message: `range ${rid}: match="${r.match}" matches ${hits.length} lines of ${r.node} (${hits.map(i => i + code.start).join(', ')}), so it starts at the first. Make the pattern match one line.`,
          line: r.line,
        });
      [from, to] = [hits[0], hits[0] + r.span - 1];
      assert(
        to < code.lines.length,
        `range ${rid}: span=${r.span} from line ${from + code.start} runs past ${r.node}'s last line, ${last}.`,
        r.line,
      );
    }
    (code.ranges ??= []).push({
      name: r.name,
      from,
      to,
      color: r.color,
      ...(r.label ? { label: r.label } : {}),
      ...(r.status ? { status: r.status } : {}),
    });
    out.set(rid, r);
  }
  return out;
}

function validateReferences(m: Model) {
  const by = new Map(m.objects.map(o => [o.id, o]));
  const framed = (id: string, line: number, what: string) =>
    assert(
      !by.get(id)?.frame,
      `${id} is a ${by.get(id)?.frame} group, so it has no ${what} of its own. Use frame=box, or ${what === 'layout' ? 'set the layout of the container around it' : 'place its members'}.`,
      line,
    );
  const parentOf = (id: string) => layoutParent(by, id);
  const assert = (ok: unknown, message: string, line: number) => {
    if (!ok) throw new DslError(message, line);
  };
  // `sql.copy9` where `sql` is a code node names a range, so the message says which it has.
  const missing = (id: string) => {
    const dot = id.lastIndexOf('.'),
      o = dot > 0 ? by.get(id.slice(0, dot)) : undefined;
    if (!o?.code) return `Unknown node/group ${id}.`;
    const names = o.code.ranges?.map(r => r.name) ?? [];
    return `Unknown range ${id}: ${o.id} ${names.length ? `has ${names.join(', ')}` : 'has no ranges'}. Name it with range ${id} lines=a-b.`;
  };
  const exists = (id: string, line: number) => assert(by.has(id), missing(id), line);
  const scope = (id: string, line: number) =>
    assert(id === 'root' || by.get(id)?.type === 'group', `Unknown container ${id}.`, line);
  const defined = new Map<string, Set<number>>();
  for (const c of m.appearance.colors) {
    if (!defined.has(c.family)) defined.set(c.family, new Set());
    defined.get(c.family)!.add(c.shade);
  }
  const ranges = resolveRanges(m, by, defined);
  // An edge end written as a range ends on its code node, at the range's lines.
  for (const e of m.edges) {
    const a = ranges.get(e.source),
      b = ranges.get(e.target);
    for (const [r, side] of [
      [a, e.from],
      [b, e.to],
    ] as const)
      assert(
        !r || side === 'auto' || side === 'left' || side === 'right',
        `${e.id} ends on range ${r?.node}.${r?.name}, which it meets on the left or right side. Use from=/to= left or right, or remove it.`,
        e.line,
      );
    if (a) Object.assign(e, { source: a.node, fromRange: a.name });
    if (b) Object.assign(e, { target: b.node, toRange: b.name });
  }
  (m.appearance.legend ?? []).forEach((e, i) => {
    if (!e.family || isBuiltInFamily(e.family)) return;
    const shades = defined.get(e.family),
      shade = e.shade ?? NODE_SHADE;
    assert(
      shades?.has(shade),
      shades
        ? `${e.family} has no shade ${shade}; it defines ${[...shades].sort((a, b) => a - b).join(', ')}.`
        : `Unknown color ${e.family}. Define it with theme-color ${e.family} shade=… fill= stroke= ink=.`,
      m.legendLines[i],
    );
  });
  for (const o of m.objects) {
    if (o.color !== 'auto' && !isBuiltInFamily(o.color)) {
      const shades = defined.get(o.color),
        shade = o.shade ?? (o.type === 'group' ? groupShadeFor(m.appearance.theme) : NODE_SHADE);
      assert(
        shades,
        `Unknown color ${o.color}. Define it with theme-color ${o.color} shade=… fill= stroke= ink=.`,
        o.line,
      );
      assert(
        shades!.has(shade),
        `${o.color} has no shade ${shade}${o.shade === undefined ? ' (the default)' : ''}; it defines ${[...shades!].sort((a, b) => a - b).join(', ')}.`,
        o.line,
      );
    }
    scope(o.parent, o.line);
    const seen = new Set<string>();
    for (let x: ModelObject | undefined = o; x; x = by.get(x.parent)) {
      assert(!seen.has(x.id), `Containment cycle at ${x.id}.`, o.line);
      seen.add(x.id);
      assert(seen.size <= 12, 'Limit: 12 nesting levels.', o.line);
    }
  }
  // A portal stands for something outside the drawing, so it sits at the top level of a flow.
  const portalRecipe = m.layouts.find(l => l.scope === 'root')?.algorithm ?? 'flow';
  for (const o of m.objects) {
    if (o.shape !== 'portal') continue;
    assert(
      o.parent === 'root',
      `${o.id} is a portal, which sits at the drawing's edge; remove in=${o.parent}.`,
      o.line,
    );
    assert(
      portalRecipe === 'flow' || portalRecipe === 'row' || portalRecipe === 'column',
      `${o.id} is a portal, which a ${portalRecipe} diagram has no edge for; use another shape.`,
      o.line,
    );
  }
  // Lanes: every top-level object is a boxed group, so every node sits in a lane.
  if (m.layouts.some(l => l.scope === 'root' && l.algorithm === 'lanes'))
    for (const o of m.objects) {
      if (o.parent !== 'root') continue;
      assert(
        o.type === 'group',
        `In a lanes diagram every node sits in a lane; put ${o.id} in= one of the top-level groups.`,
        o.line,
      );
      assert(!o.frame, `${o.id} is a lane, so it needs its frame; remove frame=.`, o.line);
    }
  // Timelines: each member of a timeline scope is a dated row, a band (a group directly inside
  // it) holds rows, and nothing in it is placed by hand. Everything else is an ordinary object.
  const timelines = new Map(
    m.layouts.filter(l => l.algorithm === 'timeline').map(l => [l.scope, l] as const),
  );
  const timelineOf = (id: string): string | undefined => {
    const o = by.get(id);
    if (!o) return;
    if (timelines.has(o.parent)) return o.parent;
    const band = by.get(o.parent);
    if (band?.type === 'group' && timelines.has(band.parent)) return band.parent;
  };
  for (const o of m.objects) {
    const scope = timelineOf(o.id);
    if (o.type === 'group') {
      if (!scope) continue;
      assert(
        timelines.has(o.parent) && !timelines.has(o.id),
        `${o.id} sits in a band of timeline ${scope}; a band holds rows, not groups.`,
        o.line,
      );
      assert(
        !o.wasAt,
        `${o.id} is a band of timeline ${scope}, placed by its rows' dates; remove was-at=.`,
        o.line,
      );
      assert(
        m.objects.some(x => x.parent === o.id),
        `Band ${o.id} has no rows, so it has nothing to draw. Put a row in=${o.id} or remove the band.`,
        o.line,
      );
      continue;
    }
    if (!scope) {
      assert(
        !o.when,
        o.when?.milestone
          ? `Milestone ${o.id} needs a timeline: put it in= a group with layout <group> timeline.`
          : `${o.id} has a date but sits in no timeline. Put it in= a group with layout <group> timeline, or remove at=, from= and to=.`,
        o.line,
      );
      continue;
    }
    assert(
      o.when,
      `${o.id} is a row of timeline ${scope}, so it needs at=DATE, or from= and to=.`,
      o.line,
    );
    assert(
      !o.status && o.was === undefined,
      `${o.id} is a timeline row; a row can't carry a change mark or was= yet.`,
      o.line,
    );
    assert(
      !o.wasAt && !o.wasSize,
      `${o.id} is a timeline row, placed and sized by its dates; remove was-at= and was-size=.`,
      o.line,
    );
    assert(
      !o.when!.milestone || timelines.has(o.parent),
      `Milestone ${o.id} crosses every band: put it in=${scope}, not in a band.`,
      o.line,
    );
    checkWhen(o.when!, timelines.get(scope)!.timeline?.today, msg => {
      throw new DslError(msg, o.line);
    });
  }
  for (const e of m.edges)
    assert(
      !by.get(e.source)?.when?.milestone && !by.get(e.target)?.when?.milestone,
      `${e.id} ends on a milestone, which is a rule, not a box. Connect a row instead.`,
      e.line,
    );
  for (const h of m.hints) {
    const row = [...('id' in h ? [h.id] : []), ...(h.type === 'align' ? h.ids : [])].find(id =>
      timelineOf(id),
    );
    assert(
      !row,
      `${row} is a timeline row, placed by its dates; remove this ${h.type} line.`,
      h.line,
    );
  }
  if (timelines.size && m.appearance.compare)
    assert(
      false,
      "A comparison can't show changes inside a timeline yet. Remove the compare line or the timeline.",
      [...timelines.values()][0].line,
    );
  const rootRecipe = m.layouts.find(l => l.scope === 'root')?.algorithm;
  if (timelines.size && (rootRecipe === 'lanes' || rootRecipe === 'sequence'))
    assert(
      false,
      `A ${rootRecipe} diagram places every node itself, so it can't hold a timeline. Draw the timeline in its own file, or use a flow.`,
      m.layouts.find(l => l.scope === 'root')!.line,
    );
  // Sequence: participants and messages only.
  const sequence = m.layouts.some(l => l.scope === 'root' && l.algorithm === 'sequence');
  if (sequence)
    // Groups gather participants into column bands; they hold nodes and sit at the top level.
    for (const o of m.objects) {
      assert(
        o.type === 'node' ? by.get(o.parent)?.type !== 'node' : o.parent === 'root' && !o.frame,
        `In a sequence diagram a group is a band of participants: put ${o.id} at the top level and its participants in=${o.id}.`,
        o.line,
      );
      assert(
        o.type === 'node' || m.objects.some(x => x.parent === o.id),
        `Group ${o.id} has no participants, so it has no band to draw. Put a participant in=${o.id} or remove the group.`,
        o.line,
      );
    }
  const messageIds = new Set(m.edges.map(e => e.id)),
    phased = new Set<string>();
  for (const p of m.phases) {
    assert(
      sequence,
      'A phase groups messages in a sequence diagram; use layout root sequence.',
      p.line,
    );
    for (const x of p.ids) {
      assert(
        messageIds.has(x),
        `Unknown message ${x} in phase ${p.id}; a phase lists edge IDs.`,
        p.line,
      );
      assert(!phased.has(x), `${x} is already in another phase.`, p.line);
      phased.add(x);
    }
    // A phase's band runs from its first message to its last, so it covers all those between.
    const at = m.edges.flatMap((e, i) => (p.ids.includes(e.id) ? [i] : [])),
      skipped = m.edges
        .slice(at[0], at[at.length - 1] + 1)
        // A `-` message is only the older version's, so it breaks no run of the newer one.
        .filter(e => !p.ids.includes(e.id) && e.status !== 'removed')
        .map(e => e.id);
    assert(
      !skipped.length,
      `Phase ${p.id} skips ${skipped.join(', ')}: a phase is a run of consecutive messages. Include it or split the phase.`,
      p.line,
    );
  }
  // Kinds of message: only a sequence has them, and a reply names an earlier message it answers.
  m.edges.forEach((e, i) => {
    if (!e.message) return;
    assert(
      sequence,
      e.message === 'action'
        ? 'An action is work one participant does in a sequence diagram; use layout root sequence.'
        : `message= gives the kind of a sequence message; use layout root sequence, or remove it from ${e.id}.`,
      e.line,
    );
    assert(
      !by.has(e.id),
      `${e.id} names both a participant and ${e.message === 'action' ? 'an action' : 'a message'}; give one another ID.`,
      e.line,
    );
    if (!e.replyTo) return;
    const at = m.edges.findIndex(x => x.id === e.replyTo),
      asked = m.edges[at];
    assert(asked, `Unknown message ${e.replyTo} in answers= on ${e.id}.`, e.line);
    assert(
      at < i,
      `${e.id} replies to ${e.replyTo}, which comes after it. A reply follows the message it answers.`,
      e.line,
    );
    assert(
      asked.message && ['interaction', 'call', 'send'].includes(asked.message),
      asked.message
        ? `${e.id} replies to ${e.replyTo}, which is ${asked.message === 'action' ? 'an action' : `a${asked.message === 'outcome' ? 'n' : ''} ${asked.message}`}. A reply answers an interaction, a call or a send.`
        : `${e.id} replies to ${e.replyTo}, which has no kind. Give ${e.replyTo} message=interaction, call or send.`,
      e.line,
    );
    assert(
      asked.source === e.target && asked.target === e.source,
      `${e.id} replies to ${e.replyTo}, so it runs back from ${asked.target} to ${asked.source}.`,
      e.line,
    );
  });
  if (m.wasOrder) {
    const { ids, line } = m.wasOrder,
      edge = (id: string) => m.edges.find(e => e.id === id),
      warn = (message: string) => m.warnings.push({ code: 'was-order', message, line });
    assert(
      m.layouts.some(l => l.scope === 'root' && l.algorithm === 'sequence'),
      'was-order gives the older order of a sequence diagram; use layout root sequence.',
      line,
    );
    assert(new Set(ids).size === ids.length, 'was-order lists a message twice.', line);
    for (const x of ids) {
      assert(edge(x)?.status !== 'added', `${x} is added, so was-order can't list it.`, line);
      if (!edge(x)) warn(`was-order lists ${x}, which is not a message. The panels skip it.`);
    }
    for (const e of m.edges)
      if (e.status !== 'added' && !ids.includes(e.id))
        warn(`was-order leaves out ${e.id}, so the older panel keeps it on its new row.`);
  }
  for (const e of m.edges)
    for (const end of [e.source, e.target]) {
      exists(end, e.line);
      // A line may end on a boxed group's frame, but not on a tint or on a group around its other end.
      const o = by.get(end)!,
        other = end === e.source ? e.target : e.source;
      assert(
        !sequence || o.type === 'node',
        `A message joins participants, and ${end} is a group. End ${e.id} on one of its participants.`,
        e.line,
      );
      assert(
        o.type === 'node' || !o.frame,
        `${end} is a ${o.frame} group, which has no frame for a line to end on. Connect to one of its members, or use frame=box.`,
        e.line,
      );
      let around = false;
      for (let p = by.get(other)?.parent; p && p !== 'root'; p = by.get(p)?.parent)
        if (p === end) around = true;
      assert(
        !around,
        `${other} is inside ${end}, so a line between them has nowhere to go.`,
        e.line,
      );
    }
  (m.appearance.bundles ?? []).forEach((x, i) => {
    exists(x.a, m.bundleLines[i]);
    exists(x.b, m.bundleLines[i]);
  });
  for (const r of [...m.routes, ...m.labels]) {
    const what = 'via' in r ? 'route' : 'label';
    assert(messageIds.has(r.id), `Unknown edge ${r.id} in a ${what}.`, r.line);
    assert(
      !sequence,
      `A message is drawn straight between its lifelines, at its row; a ${what} does not move it.`,
      r.line,
    );
  }
  const stateIds = new Set((m.appearance.states ?? []).map(x => x.id));
  (m.appearance.notes ?? []).forEach((n, i) => {
    assert(
      !n.id || (!by.has(n.id) && !messageIds.has(n.id)),
      `Note ${n.id} has the ID of an object or connection; give the note its own.`,
      m.noteLines[i],
    );
    for (const x of n.states ?? [])
      assert(
        x === NO_STATE || stateIds.has(x),
        `Unknown state ${x} in a note's states=.`,
        m.noteLines[i],
      );
    if (!n.near || by.has(n.near) || ranges.has(n.near)) return;
    if (!messageIds.has(n.near)) return exists(n.near, m.noteLines[i]);
    assert(
      sequence,
      `near=${n.near} names a connection. Only a sequence diagram anchors a note to a message; use a node or group here.`,
      m.noteLines[i],
    );
  });
  const edgeIds = new Set(m.edges.map(e => e.id));
  // A table row and an edge never share an id: the Editor holds both in one set.
  for (const e of m.edges)
    assert(
      !by.get(e.id)?.row,
      `Edge ${e.id} has the id of a table row. Give the edge another id.`,
      e.line,
    );
  // A sequence's participants and a timeline's rows have shapes of their own, not table rows.
  // A lane is laid out by the lanes; a table goes inside one.
  const lanes = m.layouts.some(l => l.scope === 'root' && l.algorithm === 'lanes');
  for (const l of m.layouts)
    assert(
      !l.table || !lanes || by.get(l.scope)?.parent !== 'root',
      `${l.scope} is a lane, and the lanes lay it out. Put the table in a group inside the lane.`,
      l.line,
    );
  for (const l of m.layouts)
    assert(
      !l.orgchart || !lanes || by.get(l.scope)?.parent !== 'root',
      `${l.scope} is a lane, and the lanes lay it out. Put the org chart in a group inside the lane.`,
      l.line,
    );
  for (const l of m.layouts)
    assert(
      !l.table ||
        !m.layouts.some(
          r => r.scope === 'root' && (r.algorithm === 'sequence' || r.algorithm === 'timeline'),
        ),
      `A table can't sit in a ${m.layouts.find(r => r.scope === 'root')?.algorithm} diagram. Remove layout ${l.scope} table.`,
      l.line,
    );
  for (const s of m.appearance.states ?? []) {
    for (const x of s.ids) {
      const line = m.stateLines.get(`${s.id}:${x}`)!;
      assert(
        by.has(x) || edgeIds.has(x) || ranges.has(x),
        missing(x).startsWith('Unknown range')
          ? `${missing(x)} (in state ${s.id})`
          : `Unknown node, group, edge or range ${x} in state ${s.id}.`,
        line,
      );
    }
    for (const x of s.context ?? [])
      assert(
        by.has(x) || edgeIds.has(x),
        `Unknown node, group or edge ${x} in the context of state ${s.id}.`,
        m.stateLines.get(`${s.id}:context:${x}`)!,
      );
  }
  const cells = new Map(m.layouts.filter(l => l.algorithm === 'cells').map(l => [l.scope, l]));
  for (const o of m.objects) {
    const grid = cells.get(o.parent);
    if (grid) {
      assert(
        o.type === 'node',
        `Cells are nodes; ${o.id} is a group inside cells ${o.parent}.`,
        o.line,
      );
      assert(
        o.shape !== 'marker' || ((grid.columns ?? 0) <= 1 && !grid.unit),
        grid.unit
          ? `A marker cuts a sequence of cells; ${o.parent} is a ${grid.unit} layout.`
          : `A marker cuts one row or column of cells; ${o.parent} has ${grid.columns} columns.`,
        o.line,
      );
      assert(
        o.span !== 'var' || !!grid.unit,
        `span=var is for a byte or bit layout; give ${o.parent} unit=byte or unit=bit.`,
        o.line,
      );
    } else {
      assert(
        o.shape !== 'marker',
        `A marker sits between cells; put ${o.id} in a group with layout cells.`,
        o.line,
      );
      assert(o.span === undefined, `span= is for cells; ${o.parent} has no layout cells.`, o.line);
    }
  }
  for (const l of m.layouts) {
    scope(l.scope, l.line);
    framed(l.scope, l.line, 'layout');
    const root = l.engine?.params.rootId;
    if (root) {
      exists(root, l.line);
      assert(by.get(root)!.type === 'node', `The tree root ${root} must be a node.`, l.line);
    }
    // The root is one of the scope's own members: the layout places members, not their contents.
    const top = l.mindmap ?? l.orgchart?.root,
      what = l.mindmap ? "The mind map's root" : "The org chart's root";
    if (top)
      assert(
        parentOf(top) === l.scope,
        l.scope === 'root'
          ? `${what} ${top} must be a top-level node: remove its in=.`
          : `${what} ${top} must be a member of ${l.scope}: give it in=${l.scope}.`,
        l.line,
      );
  }
  for (const h of m.hints) {
    // A timeline orders its bands, and a band its rows, by the model's own parents.
    const timelineScope = (id: string) =>
      m.layouts.some(l => l.algorithm === 'timeline' && l.scope === id);
    const inTimeline =
      h.type === 'order' &&
      (timelineScope(h.scope) || timelineScope(by.get(h.scope)?.parent ?? ''));
    if (h.type === 'order' && inTimeline) {
      assert(new Set(h.ids).size === h.ids.length, 'Duplicate member in order.', h.line);
      for (const id of h.ids) {
        exists(id, h.line);
        assert(
          by.get(id)!.parent === h.scope,
          `${id} is not a direct child of ${h.scope}.`,
          h.line,
        );
      }
    } else if (h.type === 'order') {
      scope(h.scope, h.line);
      framed(h.scope, h.line, 'layout');
      for (const id of h.ids) {
        exists(id, h.line);
        framed(id, h.line, 'position');
        assert(parentOf(id) === h.scope, `${id} is not a direct child of ${h.scope}.`, h.line);
      }
    } else if (h.type === 'align') {
      h.ids.forEach(id => exists(id, h.line));
      h.ids.forEach(id => framed(id, h.line, 'position'));
      assert(new Set(h.ids).size === h.ids.length, 'Duplicate member in align.', h.line);
      const parent = parentOf(h.ids[0]);
      assert(
        h.ids.every(id => parentOf(id) === parent),
        'Members of align must be direct siblings.',
        h.line,
      );
    } else {
      exists(h.id, h.line);
      framed(h.id, h.line, 'position');
      if (h.type === 'near') {
        exists(h.ref, h.line);
        framed(h.ref, h.line, 'position');
        // The reference may sit inside a sibling group: compile places against that group,
        // lined up with the reference.
        assert(
          nearAnchor(by, h.id, h.ref) !== undefined,
          `Relative placement is between siblings, or with something inside a sibling group. ${h.id} is inside ${parentOf(h.id)}; place ${parentOf(h.id)} relative to ${h.ref} instead.`,
          h.line,
        );
      }
      if (h.type === 'size')
        assert(
          by.get(h.id)!.type === 'node',
          'Use layout min-width/min-height to reserve room in a group.',
          h.line,
        );
    }
  }
}
