import type { Geometry } from './geometry';
export type Severity = 'error' | 'warning' | 'info';

export interface SourceLocation {
  sourceId?: string;
  line: number;
  column?: number;
}

export interface Diagnostic {
  code: string;
  severity: Severity;
  message: string;
  location?: SourceLocation;
  itemIds: readonly string[];
  related?: readonly { message: string; location: SourceLocation }[];
  nativeCode?: string;
}

export interface CompileLimits {
  maxSourceChars: number;
  maxSourceBytes: number;
  maxObjects: number;
  maxEdges: number;
  maxDepth: number;
  /**
   * The most grid steps routing the lines may take, a count of work that stands for CPU time:
   * the same input always draws the same. Past it, rendering still returns a drawing, with a
   * `DRAFT_ROUTE_UNFINISHED` warning: some lines run straight through what is in the way. The
   * drawing checks of `validate` keep only the checks that need no lines, with the same warning.
   * No limit unless set.
   */
  maxRouteWork?: number;
}

export interface RenderLimits extends CompileLimits {
  maxOutputBytes: number;
}

export type LinkPolicy =
  | { mode: 'none' }
  | {
      mode: 'safe';
      baseUrl?: string;
      target?: '_self' | '_blank';
      resolve?: (request: { itemId: string; href: string }) => string | null;
      cacheKey?: string;
    };

export interface CommonRenderOptions {
  title?: string;
  description?: string;
  includeSource?: boolean;
  links?: LinkPolicy;
  styleNonce?: string;
  state?: string | null;
  sourceId?: string;
  signal?: AbortSignal;
  limits?: Partial<RenderLimits>;
  /**
   * `light` (default) draws the file's own colors. `dark` draws a file without a `theme` line in
   * the default theme's dark variant. `auto` writes both as `light-dark()` colors, so the page's
   * `color-scheme` picks one; the viewer and `<draft-diagram>` use it. A file's own theme line
   * always wins.
   */
  colorScheme?: 'light' | 'dark' | 'auto';
}

export type RenderOptions = CommonRenderOptions &
  (
    | { target?: 'image'; idPrefix?: never; fonts?: 'embed' }
    | { target: 'inline'; idPrefix: string; fonts?: 'embed' | 'host' }
  );

export interface ValidateOptions {
  sourceId?: string;
  signal?: AbortSignal;
  limits?: Partial<CompileLimits>;
  /**
   * Also give the drawing checks `draftably check` gives: overlaps, lines through boxes, links
   * against the flow. They route the drawing as rendering does (and share its route cache), so
   * they cost about one render, far more than compiling.
   */
  layoutChecks?: boolean;
}

export interface ItemSummary {
  id: string;
  kind: 'node' | 'group' | 'edge';
  label: string;
  line: number;
  from?: string;
  to?: string;
}

export interface DiagramSummary {
  title: string;
  description?: string;
  width: number;
  height: number;
  viewBox: readonly [number, number, number, number];
  items: readonly ItemSummary[];
  /** Every state in file order; `hidden` marks one `chips=hidden` keeps off a reader's list. */
  states: readonly { id: string; label: string; hidden?: true }[];
  activeState: string | null;
}

export interface RenderedDiagram extends DiagramSummary {
  svg: string;
  /**
   * Where each node, group and edge is drawn, in the SVG's own units (its `viewBox`), in the graph
   * API's shapes. `null` for `compare` and `states` drawings, which repeat items across panels.
   */
  geometry: Geometry | null;
  provenance: {
    runtimeVersion: string;
    dslVersion: 1;
    fontMetricsVersion: string;
    renderContextVersion: string;
  };
}

export type RenderFailure = {
  ok: false;
  reason: 'input' | 'limit' | 'aborted' | 'environment' | 'internal';
  diagnostics: readonly Diagnostic[];
};

export type RenderResult =
  { ok: true; value: RenderedDiagram; diagnostics: readonly Diagnostic[] } | RenderFailure;

export type ValidationResult = { ok: true; diagnostics: readonly Diagnostic[] } | RenderFailure;
