/**
 * A standalone SVG of a projected diagram for terminal and agent inspection. It draws with the
 * same appearance, shapes and title wrapping as the canvas and embeds the fonts it uses.
 */
import { PORTAL_DASH } from '../model/styles';
import {
  bandSwatch,
  panelSwatch,
  resolveAppearance,
  type ResolvedAppearance,
} from '../model/appearance';
import { oldDoc, panelDoc, withoutMargins } from '../model/panels';
import { countText, STACK_OFFSETS } from '../model/stack';
import { measureText } from '../model/fonts';
import { diagramFrame, FRAME_PAD, type DiagramFrame } from '../model/frame';
import { positionMarks, positionMarkup } from '../model/position-marks';
import { headingMarkup } from '../model/heading';
import { legendMarkup, markerMarkup } from '../model/legend';
import { footnoteMarkup } from '../model/footnote';
import { noteMarkup, placeNotes } from '../model/note';
import { detailInk, drawnSwatch, participantAccent } from '../model/colors';
import { truncateText } from '../model/fonts';
import { drawingBounds } from '../model/bounds';
import { timelineOrigin, timelineSvg } from '../model/timeline';
import {
  CODE_ADVANCE,
  captionBandPath,
  CAPTION_TINT,
  CODE_TYPE,
  codeLayout,
  codeRuns,
  columnX,
  lineBand,
  moreText,
  rowNumber,
  wrapMarkPath,
} from '../model/code';
import { codeColors, codeTokens, coloredRuns } from '../model/highlight';
import { BAND_OPACITY, LEADER_DOT_R, rangeMarks, type RangeMark } from '../model/ranges';
import {
  cellsBandOf,
  isCell,
  isOpenCell,
  isTableRow,
  shownTimelines,
  styleOf,
  timelineRoutes,
} from '../model/graph';
import { brokenRectPath } from '../model/geometry';
import { rowParts, type TableRow } from '../model/table';
import { ICONS } from '../model/icons';
import { iconAt } from '../model/iconify';
import {
  edgeLabelLines,
  edgeLabelType,
  groupTitleLines,
  nodeLabel,
  PHASE_TAB,
  phaseLabelLines,
} from '../model/labels';
import { groupLinkMark, LINK_MARK_PATH, linkMark, linkTarget, type LinkMark } from '../model/link';
import {
  headOf,
  markerBox,
  markerFill,
  MARKER_SHAPES,
  MARKER_STROKE,
  tailOf,
  type EndMarker,
} from '../model/markers';
import { computeRoutes, HALO_WIDTH } from '../model/routes';
import { findBundles } from '../model/bundles';
import {
  drawnLegend,
  sequenceDescription,
  edgeInk,
  HALO_GAP,
  haloInk,
  isDiff,
  listedStates,
  MARKER,
  statusPaint,
  usedStatuses,
  withState,
  type StatusPaint,
} from '../model/status';
import type { Diagram, Rect } from '../model/types';
import { visibleRects } from '../dsl/project';
import { haloPieces, panelDrawn, surfaces, phaseOpacity, type Surface } from '../model/surface';
import { LIFELINE, SOFT_PAD, SOFT_RADIUS, SOFT_TITLE } from '../dsl/frame';
import { rectsOutline } from '../model/outline';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** How an object's `href` is written into the file; as written unless the caller says. */
export interface SvgOptions {
  href?: (href: string) => string;
  /** Writes a link in note or footnote text; null draws the text without a link. */
  textHref?: (href: string) => string | null;
  /** Draw every emphasis state as its own panel. */
  states?: boolean;
  /** Host-owned policies used by the portable runtime. */
  idPrefix?: string;
  fontCss?: string;
  title?: string;
  description?: string;
  styleNonce?: string;
  linkTarget?: '_self' | '_blank';
  metadata?: string;
  maxOutputBytes?: number;
  /** Receives the boxes and routes of a one-panel drawing, as drawn (not for compare or states). */
  onDrawn?: (drawn: { rects: Map<string, Rect>; routes: Route[] }) => void;
  /**
   * The routes `onDrawn` gave for this document, so drawing it again in other colors routes
   * nothing again (not for compare or states).
   */
  routes?: Route[];
}

export class SvgLimitError extends Error {}

const utf8 = new TextEncoder();

/** Count output as chunks arrive, before joining the final document. */
class SvgChunks extends Array<string> {
  private bytes = 0;
  constructor(private limit = Infinity) {
    super();
  }
  override push(...chunks: string[]) {
    for (const chunk of chunks) {
      this.bytes += utf8.encode(chunk).length + (this.length ? 1 : 0);
      if (this.bytes > this.limit) throw new SvgLimitError('SVG output exceeds maxOutputBytes.');
      super.push(chunk);
    }
    return this.length;
  }
}

/** Wrap marks in a link when the object has one. */
function linked(href: string | undefined, marks: string[], opts: SvgOptions) {
  if (!href) return marks;
  const url = linkTarget(href).kind === 'url';
  return [
    `<a class="link" href="${esc(opts.href?.(href) ?? href)}"${opts.linkTarget === '_self' ? ' target="_self"' : opts.linkTarget === '_blank' || url ? ' target="_blank" rel="noopener noreferrer"' : ''}>`,
    ...marks,
    '</a>',
  ];
}

/** The ↗ that says an object is a link. */
const markMarkup = (m: LinkMark, x: number, y: number, ink: string) =>
  `<path class="link-mark" transform="translate(${x + m.x},${y + m.y}) scale(${m.size / 10})" d="${LINK_MARK_PATH}" fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`;

/** How a link in a note or footnote is written: as `href` on objects writes it. */
const writeHref = (opts: SvgOptions) =>
  opts.textHref ?? ((href: string) => opts.href?.(href) ?? href);

/** Hover for links, which a browser applies to an SVG opened on its own. */
const LINK_CSS =
  'a.link{cursor:pointer}a.link:hover .shape{stroke-width:2.4px}a.link:hover .link-mark{stroke-width:2px}';
/** Code reads as typed: `==` stays two characters, never a programming ligature (#629). */
const CODE_CSS = 'text.code-text{font-variant-ligatures:none}';

/** A status's title marks: strike and ink fade, as attributes on a text element. */
const strikeAttr = (p: StatusPaint) =>
  (p.strike ? ' text-decoration="line-through"' : '') +
  (p.inkFade ? ` fill-opacity="${p.inkFade}"` : '');

/** A table row's key glyph, name and muted type, as the canvas's `TableRowText` draws them. */
function rowMarkup(
  name: string,
  row: TableRow,
  r: Rect,
  look: ResolvedAppearance,
  ink: string,
  muted: string,
  p: StatusPaint,
) {
  const parts = rowParts(row, r.w, r.h, look),
    g = parts.glyph,
    t = parts.type;
  return (
    (g
      ? `<path d="${g.d}" transform="translate(${r.x + g.x},${r.y + g.y}) scale(${g.scale})" fill="none" stroke="${row.keys.includes('pk') ? ink : muted}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"${p.inkFade ? ` stroke-opacity="${p.inkFade}"` : ''}/>`
      : '') +
    `<text x="${r.x + parts.name.x}" y="${r.y + parts.name.y}" dominant-baseline="central" ${font(look.title)} fill="${ink}"${strikeAttr(p)}>${esc(name)}</text>` +
    (t
      ? `<text x="${r.x + t.x}" y="${r.y + t.y}" text-anchor="end" dominant-baseline="central" ${font(look.detail)} fill="${muted}"${p.inkFade ? ` fill-opacity="${p.inkFade}"` : ''}>${esc(t.text)}</text>`
      : '')
  );
}

/** The removed marker on a shape's top-right corner. */
const cornerMarker = (p: StatusPaint, r: Rect, ink: string, canvas: string) =>
  p.marker ? markerMarkup(r.x + r.w - MARKER.inset, r.y + MARKER.inset, ink, canvas) : '';

/** A status's fade, as an attribute on the element that groups an object's marks. */
const fade = (p: StatusPaint) => (p.opacity < 1 ? ` opacity="${p.opacity}"` : '');

const font = (p: { family: string; size: number; weight: number }) =>
  `font-family="${esc(p.family)}" font-size="${p.size}" font-weight="${p.weight}"`;

function outline(shape: string, r: Rect, radius: number, paint: string, ink = '') {
  if (shape === 'diamond')
    return `<path d="M${r.x + r.w / 2},${r.y} L${r.x + r.w},${r.y + r.h / 2} L${r.x + r.w / 2},${r.y + r.h} L${r.x},${r.y + r.h / 2} Z" ${paint}/>`;
  if (shape === 'circle')
    return `<ellipse cx="${r.x + r.w / 2}" cy="${r.y + r.h / 2}" rx="${r.w / 2}" ry="${r.h / 2}" ${paint}/>`;
  if (shape === 'text') return '';
  if (shape === 'marker')
    return `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="2" class="node-marker" fill="${ink}"/>`;
  if (shape === 'portal')
    return `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${radius}" stroke-dasharray="${PORTAL_DASH}" ${paint}/>`;
  const rx = shape === 'pill' ? r.h / 2 : radius;
  return `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${rx}" ${paint}/>`;
}

/**
 * A code node's caption band, line numbers and listing. Each run of characters is a `tspan` at
 * its own column, so no renderer has to keep spaces.
 */
function codeMarkup(
  n: Diagram['graph']['nodes'][number],
  r: Rect,
  look: ResolvedAppearance,
  c: { fill: string; stroke: string; ink: string },
  p: StatusPaint,
  radius: number,
) {
  const code = n.code!,
    laid = codeLayout(code, n.title, look, { width: r.w, height: r.h }),
    muted = detailInk(look, c),
    mid = CODE_TYPE.lineHeight / 2,
    tokens = codeTokens(code),
    colors = codeColors(look, c.fill, c.ink),
    out: string[] = [];
  // The caption band takes a light tint of the stroke, so it reads apart from the code.
  if (laid.caption)
    out.push(
      `<path d="${captionBandPath(r.x, r.y, laid.frame, laid.caption, radius)}" fill="${c.stroke}" fill-opacity="${CAPTION_TINT}"/>`,
    );
  // Added and removed diff lines: a band behind every row of the line.
  tokens?.forEach((t, line) => {
    const band = (t.line === 'added' || t.line === 'removed') && lineBand(laid, line);
    if (band)
      out.push(
        `<rect x="${r.x + 1}" y="${r.y + band.y}" width="${laid.frame - 2}" height="${band.h}" fill="${colors[t.line as 'added'].fill}"/>`,
      );
  });
  // Named ranges: bands under the text and bars in the left margin; their tags go on top.
  const marks = rangeMarks(code, laid, look, c.fill);
  for (const m of marks) out.push(rangeMarkup(m, r, laid.frame));
  if (laid.caption)
    out.push(
      `<line x1="${r.x}" y1="${r.y + laid.caption}" x2="${r.x + laid.frame}" y2="${r.y + laid.caption}" stroke="${c.stroke}" stroke-width="1" stroke-opacity="0.5"/>`,
      `<text x="${r.x + laid.gutter}" y="${r.y + laid.caption / 2}" dominant-baseline="central" ${font(look.annotation)} fill="${c.ink}"${strikeAttr(p)}>${esc(truncateText(n.title, laid.frame - 2 * laid.gutter, look.annotation))}</text>`,
    );
  if (laid.rule !== undefined)
    out.push(
      `<line class="code-rule" x1="${r.x + laid.left}" y1="${r.y + laid.rule}" x2="${r.x + laid.ruleEnd!}" y2="${r.y + laid.rule}" stroke="${c.stroke}" stroke-width="1" stroke-opacity="0.5"/>`,
    );
  const spans: string[] = [],
    numbers: string[] = [];
  laid.rows.forEach((row, i) => {
    const y = r.y + row.y + mid,
      number = rowNumber(code, laid, row, i);
    if (number)
      numbers.push(
        `<tspan x="${r.x + laid.gutter + (laid.numberCols - number.length) * CODE_ADVANCE}" y="${y}">${number}</tspan>`,
      );
    const t = tokens?.[row.line],
      bandInk = t?.line === 'added' || t?.line === 'removed' ? colors[t.line].ink : undefined,
      // A table's header line is muted, over any token colors; the rule separates it.
      head = laid.rule !== undefined && row.line === 0;
    for (const run of coloredRuns(row, codeRuns(row, code.lines[row.line]), t)) {
      const ink = head ? muted : run.cls ? colors.tokens[run.cls] : bandInk;
      spans.push(
        `<tspan x="${r.x + columnX(laid, run.col)}" y="${y}"${ink ? ` fill="${ink}"` : ''}>${esc(run.text)}</tspan>`,
      );
    }
    if (row.wraps)
      out.push(
        `<path d="${wrapMarkPath(r.x + laid.right + laid.gutter / 2, r.y + row.y)}" fill="none" stroke="${muted}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
  });
  if (laid.moreShown)
    spans.push(
      `<tspan x="${r.x + columnX(laid, 0)}" y="${r.y + laid.moreY + mid}" fill="${muted}">${esc(moreText(laid.more))}</tspan>`,
    );
  if (numbers.length)
    out.push(
      `<text class="code-text" dominant-baseline="central" ${font(CODE_TYPE)} fill="${muted}">${numbers.join('')}</text>`,
    );
  if (spans.length)
    out.push(
      `<text class="code-text" dominant-baseline="central" ${font(CODE_TYPE)} fill="${c.ink}"${strikeAttr(p)}>${spans.join('')}</text>`,
    );
  for (const m of marks) if (m.tag) out.push(tagMarkup(m, r, look));
  return out.join('');
}

/** A range's band and its bar in the left margin. */
function rangeMarkup(m: RangeMark, r: Rect, frame: number) {
  const fade = m.opacity < 1 ? ` opacity="${m.opacity}"` : '';
  return (
    `<g class="code-range"${fade}>` +
    `<rect x="${r.x + 1}" y="${r.y + m.y}" width="${frame - 2}" height="${m.h}" fill="${m.band}" fill-opacity="${BAND_OPACITY}"/>` +
    `<line x1="${r.x + m.barX}" y1="${r.y + m.y}" x2="${r.x + m.barX}" y2="${r.y + m.y + m.h}" stroke="${m.bar}" stroke-width="${m.barW}"${m.dash ? ` stroke-dasharray="${m.dash}"` : ''}/>` +
    '</g>'
  );
}

/** A range's label: a tag in its band's color, outside on a leader or in the inside column. */
function tagMarkup(m: RangeMark, r: Rect, look: ResolvedAppearance) {
  const t = m.tag!,
    l = m.leader,
    fade = m.opacity < 1 ? ` opacity="${m.opacity}"` : '';
  return (
    `<g class="code-range-tag"${fade}>` +
    (l
      ? `<path d="M${r.x + l.x1},${r.y + l.y1}H${r.x + l.bend}V${r.y + l.y}H${r.x + l.x2}" fill="none" stroke="${m.bar}" stroke-width="1.25"/>` +
        `<circle cx="${r.x + l.x1}" cy="${r.y + l.y1}" r="${LEADER_DOT_R}" fill="${m.bar}"/>`
      : `<rect x="${r.x + t.x}" y="${r.y + t.y}" width="${t.w}" height="${t.h}" rx="3" fill="${m.band}"/>`) +
    `<text x="${r.x + t.x + t.w / 2}" y="${r.y + t.y + t.h / 2}" text-anchor="middle" dominant-baseline="central" ${font(look.annotation)} fill="${t.ink}">${esc(t.text)}</text>` +
    '</g>'
  );
}

/** The accent ring around an object a `rest=plain` state focuses. */
const haloMarkup = (shape: string, r: Rect, look: ResolvedAppearance) =>
  outline(
    shape === 'text' ? 'box' : shape,
    { x: r.x - HALO_GAP, y: r.y - HALO_GAP, w: r.w + 2 * HALO_GAP, h: r.h + 2 * HALO_GAP },
    look.radius + HALO_GAP,
    `fill="none" stroke="${haloInk(look)}" stroke-width="2"`,
  );

export type Route = ReturnType<typeof computeRoutes>['routes'][number];

/** A byte or bit layout's unit numbers and the run-on pieces of its fields. */
function cellsChromeMarkup(doc: Diagram, look: ResolvedAppearance, id: string, g: Rect) {
  const chrome = doc.layout.containers[id]?.cellsChrome,
    ink = drawnSwatch(doc, look, id, 'group').ink;
  if (!chrome) return [];
  return [
    ...(chrome.ruler?.ticks ?? []).map(
      t =>
        `<text x="${g.x + t.x}" y="${g.y + chrome.ruler!.y + chrome.ruler!.h / 2}" text-anchor="middle" dominant-baseline="central" ${font(look.annotation)} fill="${ink}">${esc(t.label)}</text>`,
    ),
    ...Object.entries(chrome.pieces ?? {}).flatMap(([cell, pieces]) => {
      const c = drawnSwatch(doc, look, cell, 'node'),
        title = doc.graph.nodes.find(n => n.id === cell)?.title ?? '';
      return pieces.map(
        r =>
          `<rect x="${g.x + r.x}" y="${g.y + r.y}" width="${r.w}" height="${r.h}" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.2"/>` +
          `<text x="${g.x + r.x + r.w / 2}" y="${g.y + r.y + r.h / 2}" text-anchor="middle" dominant-baseline="central" ${font(look.annotation)} fill="${c.ink}" opacity="0.75">${esc(truncateText(`… ${title}`, Math.max(0, r.w - 8), look.annotation))}</text>`,
      );
    }),
  ];
}

/** The connections' paths and label spots, routed around the document's own shapes. */
function routesOf(doc: Diagram) {
  const { vg, rects } = visibleRects(doc);
  return computeRoutes(doc, vg, rects, { previous: [] }).routes;
}

/**
 * The older panel's lines: the merged routes, so a line runs where it does in the newer panel,
 * except where an end changed shape or the label changed, so the old label sits by its own size.
 * Routing all of them as they were would move other lines too, since lines from one box share a
 * turn. A sequence's messages share nothing, and each label sits by its own size, so they all
 * take their older routes.
 */
function oldRoutes(doc: Diagram, merged: Route[]) {
  const shaped = new Set(doc.graph.nodes.filter(n => n.wasShape).map(n => n.id)),
    relabeled = new Set(doc.graph.edges.filter(e => e.was !== undefined).map(e => e.id)),
    rows = !!doc.layout.sequence;
  if (!rows && !shaped.size && !relabeled.size) return merged;
  const old = routesOf(oldDoc(doc));
  return merged.map(r => {
    const e = doc.graph.edges.find(x => x.id === r.id)!;
    return rows || shaped.has(e.from) || shaped.has(e.to) || relabeled.has(e.id)
      ? old.find(x => x.id === r.id)!
      : r;
  });
}

/**
 * One drawing's marks in its own coordinates, and the box they need with a margin. A comparison
 * panel passes routes of the whole merged drawing, so every line it keeps runs where it does in
 * the other panel.
 */
function sceneMarkup(
  doc: Diagram,
  look: ResolvedAppearance,
  marker: MarkerRef,
  opts: SvgOptions,
  shared?: Route[],
) {
  const { vg, rects } = visibleRects(doc);
  const kept = new Set(doc.graph.edges.map(e => e.id)),
    routes = shared ? shared.filter(r => kept.has(r.id)) : routesOf(doc);
  const out = new SvgChunks(opts.maxOutputBytes),
    diff = isDiff(doc);
  // Timeline rows draw as the timeline's marks, not as boxes.
  const timelines = shownTimelines(doc),
    onTimeline = new Set(timelines.flatMap(t => t.ids));
  const backdrop = sequenceBackdrop(doc, look);
  out.push(...backdrop.panel);
  for (const g of vg.groups) {
    const r = rects.get(g.id)!,
      c = drawnSwatch(doc, look, g.id, 'group'),
      p = statusPaint(look, styleOf(doc, g.id).status, styleOf(doc, g.id).spot),
      // A `cells` group is a title band over cells drawn edge to edge, with no group glyph.
      cells = cellsBandOf(doc, g.id),
      band = cells ? cells / 2 : look.groupHeader / 2 - 7,
      tx = cells ? 12 : 33,
      title = cells
        ? [truncateText(g.title, Math.max(40, r.w - tx - 12), look.groupTitle)]
        : groupTitleLines(g.title, r.w, look, g.titleLines);
    if (g.frame === 'none') continue;
    if (g.frame === 'soft') {
      const hull = g.hull?.length ? g.hull : [{ x: 0, y: 0, w: r.w, h: r.h }];
      out.push(
        ...linked(
          g.href,
          [
            `<g data-id="${esc(g.id)}"${fade(p)}>`,
            `<path d="${rectsOutline(
              hull.map(h => ({ ...h, x: r.x + h.x, y: r.y + h.y })),
              SOFT_RADIUS,
            )}" fill="${c.fill}"/>`,
            `<text x="${r.x + hull[0].x + SOFT_TITLE.x}" y="${r.y + hull[0].y + SOFT_TITLE.y}" dominant-baseline="central" ${font(look.annotation)} fill="${c.ink}"${strikeAttr(p)}>${esc(truncateText(g.title, Math.max(40, hull[0].w - 2 * SOFT_PAD), look.annotation))}</text>`,
            '</g>',
          ],
          opts,
        ),
      );
      continue;
    }
    out.push(
      ...linked(
        g.href,
        [
          `<g data-id="${esc(g.id)}"${fade(p)}>`,
          p.halo ? haloMarkup('box', r, { ...look, radius: Math.min(10, look.radius + 4) }) : '',
          `<rect class="shape" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${cells ? Math.min(4, look.radius) : Math.min(10, look.radius + 4)}" fill="${c.fill}" stroke="${c.stroke}" stroke-width="${p.width ?? 1}" stroke-opacity="${p.stroke ? 1 : 0.65}"${p.dash ? ` stroke-dasharray="${p.dash}"` : ''}/>`,
          cells
            ? ''
            : g.icon
              ? iconAt(
                  doc.icons,
                  g.icon,
                  r.x + 11,
                  r.y + band - 8,
                  16,
                  c.ink,
                  `${opts.idPrefix ?? ''}icon-${g.id}`,
                )
              : `<svg x="${r.x + 12}" y="${r.y + band - 6.5}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${c.ink}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${ICONS.group}</svg>`,
          ...cellsChromeMarkup(doc, look, g.id, r),
          ...title.map(
            (line, i) =>
              `<text x="${r.x + tx}" y="${r.y + band + i * look.groupTitle.lineHeight}" dominant-baseline="central" ${font(look.groupTitle)} fill="${c.ink}"${strikeAttr(p)}>${esc(line)}</text>`,
          ),
          g.href
            ? markMarkup(
                groupLinkMark(
                  title[title.length - 1],
                  look.groupTitle,
                  band + (title.length - 1) * look.groupTitle.lineHeight,
                ),
                r.x,
                r.y,
                c.ink,
              )
            : '',
          cornerMarker(p, r, c.stroke, look.canvas),
          '</g>',
        ],
        opts,
      ),
    );
  }
  for (const t of timelines) {
    const o = timelineOrigin(t, rects.get(t.scope));
    out.push(
      `<g transform="translate(${o.x},${o.y})">`,
      timelineSvg(
        look,
        t,
        // Bands first, rows over them: a click on a row reaches the row, elsewhere the band.
        [
          ...doc.graph.groups
            .filter(g => (g.parentId ?? 'root') === t.scope && g.id !== t.scope)
            .map(g => g.id),
          ...t.ids,
        ].flatMap(id => {
          const r = rects.get(id);
          return r && r.w > 1 ? [{ id, rect: { ...r, x: r.x - o.x, y: r.y - o.y } }] : [];
        }),
        // A row or band with href= links from its whole area, as a box links from its shape.
        (id, markup) =>
          linked(
            [...doc.graph.nodes, ...doc.graph.groups].find(n => n.id === id)?.href,
            [markup],
            opts,
          ).join(''),
        // A timeline in a group draws on the group's fill, so its marks measure against that.
        t.scope === 'root' ? look.canvas : drawnSwatch(doc, look, t.scope, 'group').fill,
      ),
      '</g>',
    );
  }
  // Phases go over the groups' column bands, faint enough that both read where they cross.
  out.push(...backdrop.phases);
  // Sequence participants' lifelines, under the message lines.
  for (const n of vg.nodes) {
    const r = rects.get(n.id);
    if (!r || !n.lifeline) continue;
    const x = r.x + r.w / 2;
    out.push(
      `<line x1="${x}" y1="${r.y + r.h}" x2="${x}" y2="${r.y + r.h + n.lifeline}" stroke="${look.muted}" stroke-width="${LIFELINE.width}" stroke-dasharray="${LIFELINE.dash}"/>`,
    );
  }
  out.push(...backdrop.bars);
  const under = surfaces(doc, look);
  // Lines a bundle carries are drawn as its trunk (model/bundles.ts).
  const bundles = shared ? [] : findBundles(doc, vg, routes),
    bundled = new Set(bundles.flatMap(b => b.members));
  for (const b of bundles) {
    const edge = doc.graph.edges.find(e => e.id === b.members[0])!,
      ink = edgeInk(look, edge, diff),
      type = edgeLabelType(look, false),
      l = b.label,
      arrow = marker('arrow', ink);
    out.push(
      `<g data-bundle="${esc(b.id)}">`,
      `<path d="${b.path}" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"${b.toB ? ` marker-end="url(#${arrow})"` : ''}${b.toA ? ` marker-start="url(#${marker('arrow', ink, true)})"` : ''}/>`,
      `<rect x="${l.x - l.w / 2}" y="${l.y - l.h / 2}" width="${l.w}" height="${l.h}" rx="${l.h / 2}" fill="${look.canvas}" stroke="${ink}" stroke-width="1"/>`,
      `<text x="${l.x}" y="${l.y}" text-anchor="middle" dominant-baseline="central" ${font(type)} fill="${ink}">${esc(b.text)}</text>`,
      '</g>',
    );
  }
  for (const route of routes) {
    if (bundled.has(route.id)) continue;
    const edge = doc.graph.edges.find(e => e.id === route.id)!,
      p = statusPaint(look, edge.status, edge.spot),
      ink = edgeInk(look, edge, diff),
      dash = p.dash ?? (edge.dashed ? '5 5' : ''),
      head = headOf(edge),
      tail = tailOf(edge);
    out.push(
      `<g data-id="${esc(edge.id)}"${fade(p)}>`,
      ...haloPieces(under, route.halo).flatMap(({ surface, d }) =>
        paintSurface(
          surface,
          s => `<path d="${d}" fill="none" stroke-width="${HALO_WIDTH}" ${s}/>`,
          'stroke',
        ),
      ),
      `<path d="${route.path}" class="edge-stroke" fill="none" stroke="${ink}" stroke-width="${p.width ? p.width - 0.5 : 1.4}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}${head === 'none' ? '' : ` marker-end="url(#${marker(head, ink)})"`}${tail === 'none' ? '' : ` marker-start="url(#${marker(tail, ink, true)})"`}/>`,
    );
    const l = route.label,
      message = doc.layout.edges[route.id]?.row !== undefined,
      type = edgeLabelType(look, message),
      lines = edgeLabelLines(edge.label, look, message, l?.wrap),
      k = route.leader;
    if (k)
      out.push(
        `<line class="edge-label-leader" x1="${k.x1}" y1="${k.y1}" x2="${k.x2}" y2="${k.y2}" stroke="${ink}" stroke-width="1" stroke-dasharray="2 3" stroke-linecap="round"/>`,
      );
    if (l)
      out.push(
        ...paintSurface(
          under(l),
          s =>
            `<rect x="${l.x - l.w / 2}" y="${l.y - l.h / 2}" width="${l.w}" height="${l.h}" rx="4" ${s}/>`,
        ),
        `<text x="${l.x}" y="${l.y - ((lines.length - 1) * type.lineHeight) / 2}" text-anchor="middle" dominant-baseline="central" ${font(type)} fill="${ink}"${strikeAttr(p)}>${lines.length === 1 ? esc(lines[0]) : lines.map((line, i) => `<tspan x="${l.x}" dy="${i ? type.lineHeight : 0}">${esc(line)}</tspan>`).join('')}</text>`,
      );
    out.push('</g>');
  }
  for (const n of vg.nodes) {
    if (onTimeline.has(n.id)) continue;
    // A code node's layout box holds its outside label lane; the outline is the drawn box.
    const full = rects.get(n.id)!,
      r = n.code
        ? { ...full, w: codeLayout(n.code, n.title, look, { width: full.w, height: full.h }).frame }
        : full,
      style = styleOf(doc, n.id),
      c = drawnSwatch(doc, look, n.id, 'node'),
      p = statusPaint(look, style.status, style.spot, style.role === 'vacant'),
      radius = isCell(doc, n.id) ? 0 : look.radius,
      label = nodeLabel(doc, n.id, n.title, r),
      inside = label.mode === 'center' && style.shape !== 'text',
      ink = inside ? c.ink : look.text,
      detail = `font-size="${look.detail.size}" font-weight="${look.detail.weight}" fill="${inside ? detailInk(look, c) : look.muted}"`,
      accent = participantAccent(doc, look, n.id),
      paint = `class="shape" fill="${c.fill}" stroke="${c.stroke}" stroke-width="${p.width ?? (accent ? 1.5 : 1.2)}"${p.dash ? ` stroke-dasharray="${p.dash}"` : ''}`;
    const badge = n.count ? countText(n.count) : '',
      bw = measureText(badge, look.annotation) + 12,
      bh = look.annotation.lineHeight + 4;
    const mark = n.href ? linkMark(style.shape, r.w, r.h, badge ? bw : 0) : undefined;
    out.push(
      ...linked(
        n.href,
        [
          `<g data-id="${esc(n.id)}"${fade(p)}>`,
          ...(n.count && style.shape !== 'text'
            ? STACK_OFFSETS.map(d =>
                outline(style.shape, { ...r, x: r.x + d, y: r.y + d }, radius, paint),
              )
            : []),
          p.halo ? haloMarkup(style.shape, r, look) : '',
          isOpenCell(doc, n.id)
            ? `<path d="${brokenRectPath(r)}" ${paint}/>`
            : outline(style.shape, r, radius, paint, look.text),
          accent && style.shape === 'box'
            ? `<path d="${accentPath(r, radius)}" fill="${accent}"/>`
            : '',
          n.code
            ? codeMarkup(n, full, look, c, p, radius)
            : isTableRow(doc, n.id) && n.row
              ? rowMarkup(n.title, n.row, r, look, c.ink, detailInk(look, c), p)
              : `<text x="${r.x + label.x}" y="${r.y + label.y}" text-anchor="middle" dominant-baseline="central" ${font(look.title)} fill="${ink}"${strikeAttr(p)}>` +
                label.lines
                  .map(
                    (line, i) =>
                      `<tspan x="${r.x + label.x}" y="${r.y + label.y + label.offsets[i]}"${line.detail ? ` ${detail}` : ''}>${esc(line.text)}</tspan>`,
                  )
                  .join('') +
                '</text>',
          n.icon && label.icon
            ? iconAt(
                doc.icons,
                n.icon,
                r.x + label.icon.x,
                r.y + label.icon.y,
                label.icon.size,
                ink,
                `${opts.idPrefix ?? ''}icon-${n.id}`,
              )
            : '',
          badge
            ? `<rect x="${r.x + r.w - bw + 6}" y="${r.y - bh / 2}" width="${bw}" height="${bh}" rx="${bh / 2}" fill="${c.stroke}"/>` +
              `<text x="${r.x + r.w - bw / 2 + 6}" y="${r.y}" text-anchor="middle" dominant-baseline="central" ${font(look.annotation)} fill="${look.canvas}">${esc(badge)}</text>`
            : '',
          mark ? markMarkup(mark, r.x, r.y, mark.inside ? c.ink : look.muted) : '',
          badge ? '' : cornerMarker(p, r, c.stroke, look.canvas),
          '</g>',
        ],
        opts,
      ),
    );
  }
  // Where changed objects were, over the boxes so a grown box can't hide its old outline, and
  // outside the bounds: marks move nothing.
  const past = positionMarkup(
    doc,
    look,
    positionMarks(doc, rects, drawingBounds(doc, vg, rects, routes)),
  );
  if (past) out.push(past);
  // A line that crosses cells to reach one is drawn over them, ending in a dot.
  for (const route of routes) {
    if (!route.cross) continue;
    const edge = doc.graph.edges.find(e => e.id === route.id)!,
      p = statusPaint(look, edge.status),
      ink = edgeInk(look, edge, diff),
      [a, b] = route.cross;
    out.push(
      `<g${fade(p)}>`,
      `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${ink}" stroke-width="${p.width ? p.width - 0.5 : 1.4}"${p.dash || edge.dashed ? ` stroke-dasharray="${p.dash ?? '5 5'}"` : ''}/>`,
      `<circle cx="${b.x}" cy="${b.y}" r="3.5" fill="${ink}"/>`,
      '</g>',
    );
  }
  return {
    markup: out.join('\n'),
    nodeIds: vg.nodes.map(n => n.id),
    bounds: drawingBounds(doc, vg, rects, routes, FRAME_PAD),
    rects,
    routes,
  };
}

/** Height of a panel's label band in a side-by-side comparison, and the gap between panels. */
const PANEL_LABEL = 24,
  PANEL_GAP = 0;

/** A `<marker>` id, for one end's kind on a line of one color. */
type MarkerRef = (kind: EndMarker, ink: string, tail?: boolean) => string;

/**
 * One marker per kind and line color: an arrowhead for the theme's connection color and each other
 * color used, and any other mark the edges ask for. A tail needs its own, turned to face out.
 */
function markersFor(look: ResolvedAppearance, docs: Diagram[], prefix = '') {
  const inks = [
    ...new Set([
      look.connection,
      ...docs.flatMap(d => d.graph.edges.map(e => edgeInk(look, e, isDiff(d)))),
    ]),
  ];
  const marker: MarkerRef = (kind, ink, tail = false) => {
    const i = inks.indexOf(ink);
    return `${prefix}${kind}${i ? `-${i}` : ''}${tail ? '-tail' : ''}`;
  };
  const defs = new Map<string, string>();
  const add = (kind: EndMarker, ink: string, tail = false) => {
    if (kind === 'none') return;
    const box = markerBox(kind, tail),
      id = marker(kind, ink, tail);
    defs.set(
      id,
      `<marker id="${id}" markerWidth="${box.markerWidth}" markerHeight="${box.markerHeight}" refX="${box.refX}" refY="${box.refY}" orient="${box.orient}" markerUnits="userSpaceOnUse"><path d="${MARKER_SHAPES[kind].d}" fill="${markerFill(kind, ink, look.canvas)}" stroke="${ink}" stroke-width="${MARKER_STROKE}" stroke-linecap="round" stroke-linejoin="round"/></marker>`,
    );
  };
  for (const ink of inks) add('arrow', ink);
  for (const d of docs)
    for (const e of d.graph.edges) {
      const ink = edgeInk(look, e, isDiff(d));
      add(headOf(e), ink);
      add(tailOf(e), ink, true);
    }
  return { defs: [...defs.values()].join(''), marker };
}

/** The file's opening: the canvas, fonts, link hover, markers, and the title above it all. */
function openSvg(
  doc: Diagram,
  look: ResolvedAppearance,
  markers: string,
  { x, y, w, h, heading }: DiagramFrame,
  opts: SvgOptions,
) {
  const prefix = opts.idPrefix ?? 'draft',
    // A sequence says itself in words when the host gives no description.
    description = opts.description ?? sequenceDescription(doc),
    css = LINK_CSS.replace(/a\.link/g, `#${prefix}-svg a.link`),
    codeCss = `#${prefix}-svg ${CODE_CSS}`,
    out = new SvgChunks(opts.maxOutputBytes);
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" id="${prefix}-svg" role="img" aria-labelledby="${prefix}-title${description ? ` ${prefix}-description` : ''}" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}" data-theme="${look.theme}">`,
    `<title id="${prefix}-title">${esc(opts.title ?? doc.title)}</title>`,
    description ? `<desc id="${prefix}-description">${esc(description)}</desc>` : '',
    opts.metadata ?? '',
    `<defs><style${opts.styleNonce ? ` nonce="${esc(opts.styleNonce)}"` : ''}>${opts.fontCss ?? ''}${doc.graph.nodes.some(n => n.href) || doc.graph.groups.some(g => g.href) ? css : ''}${doc.graph.nodes.some(n => n.code) ? codeCss : ''}</style>` +
      markers +
      '</defs>',
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${look.canvas}"/>`,
    // The title and subtitle sit above the drawing, left-aligned with the legend under it.
    headingMarkup(look, doc.appearance.heading, heading.x, heading.y, heading.wrap),
  );
  return out;
}

/**
 * Every emphasis state as its own labelled panel, in file order, in a grid whose whole image
 * comes closest to the target aspect ratio. States never move anything, so every panel shares one
 * box and one set of routes, and each object sits at the same place in every panel.
 */
function statesSvg(doc: Diagram, look: ResolvedAppearance, opts: SvgOptions): string {
  const states = listedStates(doc),
    docs = states.map(s => withState(withoutMargins(doc), s.id)),
    { defs, marker } = markersFor(look, docs, opts.idPrefix ? `${opts.idPrefix}-` : ''),
    shared = routesOf(doc),
    scenes = docs.map(d => sceneMarkup(d, look, marker, opts, shared));
  const b = scenes.map(s => s.bounds).reduce(union),
    x0 = Math.floor(b.x),
    y0 = Math.floor(b.y),
    cw = Math.ceil(b.x + b.w) - x0,
    ch = Math.ceil(b.y + b.h) - y0 + PANEL_LABEL,
    statuses = usedStatuses(doc),
    legend = drawnLegend(doc),
    // Panels repeat the drawing, so every note sits in the frame.
    notes = placeNotes(doc, look, new Map(), []);
  const target = doc.appearance.compare?.aspect ?? 1.6,
    grid = (cols: number) => {
      const rows = Math.ceil(states.length / cols),
        frame = diagramFrame(
          look,
          doc.appearance.heading,
          legend,
          statuses,
          { x: x0, y: y0, w: cols * cw, h: rows * ch },
          notes,
          doc.appearance.footnotes,
        );
      return { cols, frame, w: frame.w, h: frame.h };
    },
    { cols, frame } = states
      .map((_, i) => grid(i + 1))
      .reduce((a, c) =>
        Math.abs(Math.log(c.w / c.h / target)) < Math.abs(Math.log(a.w / a.h / target)) ? c : a,
      ),
    out = openSvg(doc, look, defs, frame, opts);
  scenes.forEach((scene, i) => {
    const col = i % cols,
      row = Math.floor(i / cols),
      px = x0 + col * cw,
      py = y0 + row * ch;
    out.push(
      `<text x="${px + 40}" y="${py + 36}" dominant-baseline="central" ${font(look.groupTitle)} fill="${look.text}">${esc(states[i].label)}</text>`,
    );
    if (col)
      out.push(
        `<line x1="${px}" x2="${px}" y1="${py + 16}" y2="${py + ch - 16}" stroke="${look.muted}" stroke-opacity="0.35"/>`,
      );
    if (row && !col)
      out.push(
        `<line x1="${x0 + 40}" x2="${x0 + cols * cw - 40}" y1="${py}" y2="${py}" stroke="${look.muted}" stroke-opacity="0.35"/>`,
      );
    out.push(
      `<g data-state="${esc(states[i].id)}" transform="translate(${col * cw},${row * ch + PANEL_LABEL})" data-panel-nodes="${esc(JSON.stringify(scene.nodeIds))}" data-panel-edges="${esc(JSON.stringify([...scene.routes, ...timelineRoutes(docs[i], scene.rects)].map(r => r.id)))}">`,
      scene.markup,
      '</g>',
    );
  });
  out.push(footnoteMarkup(look, frame.foot, frame.foot.x, frame.foot.y, writeHref(opts)));
  out.push(legendMarkup(look, frame.key, frame.legend.x, frame.legend.y, doc.icons));
  out.push(noteMarkup(look, frame.notes, writeHref(opts)));
  out.push('</svg>\n');
  return out.join('\n');
}

/**
 * A sequence diagram's panel, a light surface with a border that bounds the exchange, and a row
 * band for each phase with its label in a tab at the left edge. Drawn under everything else.
 */
export function sequenceBackdrop(doc: Diagram, look: ResolvedAppearance) {
  const seq = doc.layout.sequence;
  if (!seq) return { panel: [], phases: [], bars: [] };
  const { panel } = seq,
    band = bandSwatch(look),
    tab = seq.phaseX ?? panel.x;
  return {
    panel: [
      panelDrawn(doc) &&
        `<rect class="sequence-panel" x="${panel.x}" y="${panel.y}" width="${panel.w}" height="${panel.h}" rx="${Math.min(10, look.radius + 4)}" fill="${panelSwatch(look).fill}" stroke="${band.stroke}" stroke-opacity="0.6"/>`,
    ].filter(Boolean) as string[],
    // Activation bars go over the lifelines and under the messages, which end on their sides.
    bars: (seq.activations ?? []).map(b => {
      // A bar fades with its call when an emphasis state leaves the call out.
      const dim = doc.graph.edges.find(e => e.id === b.call)?.spot === 'dim';
      return `<rect class="sequence-activation" data-call="${esc(b.call)}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="1.5" fill="${look.canvas}" stroke="${look.connection}" stroke-width="1.2"${dim ? fade(statusPaint(look, undefined, 'dim')) : ''}/>`;
    }),
    // Alternate phases are tinted, so neighbours read apart even without their divider.
    phases: seq.phases.flatMap((ph, i) => [
      `<rect class="sequence-phase" data-phase="${esc(ph.id)}" x="${panel.x}" y="${ph.y}" width="${panel.w}" height="${ph.h}" fill="${band.stroke}" fill-opacity="${phaseOpacity(i)}"/>`,
      `<line x1="${panel.x}" x2="${panel.x + panel.w}" y1="${ph.y}" y2="${ph.y}" stroke="${band.stroke}" stroke-opacity="0.5"/>`,
      ...phaseLabelLines(ph.label, look).map(
        (line, k) =>
          `<text x="${tab + PHASE_TAB}" y="${ph.y + PHASE_TAB + (k + 0.5) * look.annotation.lineHeight}" dominant-baseline="central" ${font(look.annotation)} fill="${look.muted}">${esc(line)}</text>`,
      ),
    ]),
  };
}

/** Markup painted with a surface: its fill, then a phase band's tint over it. */
function paintSurface(surface: Surface, mark: (paint: string) => string, attr = 'fill') {
  const t = surface.tint;
  return [
    mark(`${attr}="${surface.fill}"`),
    t ? mark(`${attr}="${t.fill}" ${attr}-opacity="${t.opacity}"`) : '',
  ];
}

export { PHASE_TAB };

/** A thin stripe across the top of a box, inside its rounded corners. */
export function accentPath(r: Rect, radius: number) {
  const k = Math.min(radius, r.w / 2, 4),
    t = 4;
  return `M${r.x} ${r.y + t}V${r.y + k}Q${r.x} ${r.y} ${r.x + k} ${r.y}H${r.x + r.w - k}Q${r.x + r.w} ${r.y} ${r.x + r.w} ${r.y + k}V${r.y + t}Z`;
}

export function renderSvg(doc: Diagram, opts: SvgOptions = {}): string {
  const look = resolveAppearance(doc.appearance),
    compare = doc.appearance.compare;
  if (opts.states) return statesSvg(doc, look, opts);
  const { defs, marker } = markersFor(look, [doc], opts.idPrefix ? `${opts.idPrefix}-` : '');
  // With `compare`, each version is its own panel drawn from the merged positions, so the panels
  // share one box and every unchanged object lines up across them.
  const merged = compare ? routesOf(doc) : undefined,
    shared = merged ? [oldRoutes(doc, merged), merged] : [],
    panelDocs = compare ? [panelDoc(doc, 'before'), panelDoc(doc, 'after')] : [doc],
    scenes = panelDocs.map((d, i) =>
      sceneMarkup(d, look, marker, opts, shared[i] ?? (compare ? undefined : opts.routes)),
    );
  const b = scenes.map(s => s.bounds).reduce(union),
    x0 = Math.floor(b.x),
    y0 = Math.floor(b.y),
    bw = Math.ceil(b.x + b.w) - x0,
    bh = Math.ceil(b.y + b.h) - y0,
    label = compare ? PANEL_LABEL : 0,
    statuses = usedStatuses(doc),
    legend = drawnLegend(doc),
    // A comparison's panels repeat the drawing, so its notes sit in the frame.
    notes = compare
      ? placeNotes(doc, look, new Map(), [])
      : placeNotes(doc, look, scenes[0].rects, scenes[0].routes);
  // Along the stacking axis each panel takes only the room its own version needs; across it, the
  // panels share the merged extent, which is what keeps unchanged objects aligned: stacked panels
  // line up left to right, side-by-side panels top to bottom.
  const arrange = (stacked: boolean) => {
    const spans = scenes.map(({ bounds: r }) =>
        stacked
          ? { from: Math.floor(r.y), size: Math.ceil(r.y + r.h) - Math.floor(r.y) }
          : { from: Math.floor(r.x), size: Math.ceil(r.x + r.w) - Math.floor(r.x) },
      ),
      starts = spans.map((_, i) =>
        spans.slice(0, i).reduce((sum, p) => sum + p.size + PANEL_GAP + (stacked ? label : 0), 0),
      ),
      total = starts.at(-1)! + spans.at(-1)!.size,
      areaW = stacked ? bw : total,
      areaH = stacked ? total + label : bh + label,
      frame = diagramFrame(
        look,
        doc.appearance.heading,
        legend,
        statuses,
        { x: x0, y: y0, w: areaW, h: areaH },
        notes,
        doc.appearance.footnotes,
      );
    return { stacked, spans, starts, areaH, frame, w: frame.w, h: frame.h };
  };
  // An explicit direction wins; otherwise take the arrangement whose whole image comes closest to
  // the target aspect ratio.
  const target = compare?.aspect ?? 1.6,
    fit = (a: ReturnType<typeof arrange>) => Math.abs(Math.log(a.w / a.h / target)),
    options = compare?.direction
      ? [arrange(compare.direction === 'down')]
      : [arrange(true), arrange(false)],
    { stacked, spans, starts, areaH, frame } = options.reduce((a, b) => (fit(b) < fit(a) ? b : a));
  const out = openSvg(doc, look, defs, frame, opts);
  // One panel draws at the world origin, so its boxes are the drawing's own coordinates.
  if (!compare) opts.onDrawn?.({ rects: scenes[0].rects, routes: scenes[0].routes });
  scenes.forEach((scene, i) => {
    // Panel i's corner, and the shift that brings its own span to that corner.
    const px = stacked ? x0 : x0 + starts[i],
      py = stacked ? y0 + starts[i] : y0,
      dx = stacked ? 0 : px - spans[i].from,
      dy = (stacked ? py - spans[i].from : 0) + label;
    if (compare) {
      const name = i ? compare.after : compare.before;
      out.push(
        `<text x="${px + 40}" y="${py + 36}" dominant-baseline="central" ${font(look.groupTitle)} fill="${look.text}">${esc(name)}</text>`,
      );
      if (!i && compare.undrawn) {
        const from = px + 40 + measureText(name, look.groupTitle) + 12,
          room = (stacked ? bw : spans[0].size) - (from - px) - 40;
        out.push(
          `<text x="${from}" y="${py + 36}" dominant-baseline="central" ${font(look.annotation)} fill="${look.muted}">${esc(truncateText(`Drawn as new: ${compare.undrawn}`, room, look.annotation))}</text>`,
        );
      }
      if (i)
        out.push(
          stacked
            ? `<line x1="${x0 + 40}" x2="${x0 + bw - 40}" y1="${py - PANEL_GAP / 2}" y2="${py - PANEL_GAP / 2}" stroke="${look.muted}" stroke-opacity="0.35"/>`
            : `<line x1="${px - PANEL_GAP / 2}" x2="${px - PANEL_GAP / 2}" y1="${y0}" y2="${y0 + areaH}" stroke="${look.muted}" stroke-opacity="0.35"/>`,
        );
    }
    const panelEdges = compare
      ? ` data-panel-edges="${esc(JSON.stringify([...scene.routes, ...timelineRoutes(panelDocs[i], scene.rects)].map(r => r.id)))}"`
      : '';
    const panelNodes = ` data-panel-nodes="${esc(JSON.stringify(scene.nodeIds))}"`;
    out.push(
      `<g transform="translate(${dx},${dy})"${panelEdges}${panelNodes}>`,
      scene.markup,
      '</g>',
    );
  });
  // The legend sits under the drawing, left-aligned with it, its rows wrapped to the frame.
  out.push(footnoteMarkup(look, frame.foot, frame.foot.x, frame.foot.y, writeHref(opts)));
  out.push(legendMarkup(look, frame.key, frame.legend.x, frame.legend.y, doc.icons));
  out.push(noteMarkup(look, frame.notes, writeHref(opts)));
  out.push('</svg>\n');
  return out.join('\n');
}

const union = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
