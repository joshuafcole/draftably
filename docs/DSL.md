# Diagram files (`.draft`)

A `.draft` file is a readable diagram source that a person and an agent can both edit. It holds the
model (objects, groups, connections), the automatic layout recipe, and layout refinements. It
never holds a picture of the final layout: the same file always compiles to the same geometry.

```draft
diagram "Checkout architecture" version=1

# Comments start with # or // and are kept when the file is formatted.
group platform "Commerce platform" color=mint
node api "API gateway" in=platform
group services "Domain services" in=platform
node orders "Orders" in=services
node payments "Payments" in=services shape=pill
node db "Postgres" color=violet

edge dispatch api -> orders "create order"
edge persist orders -> db "persist" kind=async

layout root flow gap=48
layout services row gap=24
near payments orders side=right gap=32
```

To write a first file, read [Get started](https://draftably.dev/docs/get-started). To look up a
statement, read [Rules](#rules).

Views and checkpoints are not supported yet.

## Rules

Write one statement per line. Indentation means nothing; containment comes from `in=`. Strings
use JSON double quotes. Inside a string, write `\"` for a quote, `\\` for a backslash and `\n` for
a line break: `node n "Says \"hi\""`. A bare quote inside a string is an error that names its
column. `\\n` draws a backslash and an n, so `check` warns `literal-newline` on a label that holds
it; change it to `\n` for a line break, or keep it when the label shows code. IDs match `[A-Za-z_][A-Za-z0-9_.-]*` and must be unique across nodes
and groups. References may point to later lines.

| Statement                           | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `diagram "title" version=1`         | Optional title. At most one. Exports and the Editor draw it above the drawing. `width=` (160–8000) sets the frame's width. See [Title and subtitle](#title-and-subtitle).                                                                                                                                                                                                                                                                                                                                                                 |
| `compare "before" "after"`          | Draw the change marks as two aligned panels. `direction=auto\|right\|down`, `aspect=` (0.25–8). At most one. See [Side by side](#side-by-side).                                                                                                                                                                                                                                                                                                                                                                                           |
| `was-order m2 m1`                   | The older message order of a sequence diagram. At most one. See [Side by side](#side-by-side).                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `subtitle "text"`                   | One short line under the title: the takeaway in about 10 words. At most one. A longer one wraps.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `node id "label"`                   | A shape. `in=group`, `color=`, `shade=`, `shape=box\|pill\|circle\|diamond\|text\|marker\|portal\|code`, `href=`, `count=`, `icon=`, `icon-pos=left\|top` ([Icons](#icons)), `role=assistant\|vacant` ([Org charts](#org-charts)). A code node takes a `<<TAG` body or `src=`; see [Code](#code).                                                                                                                                                                                                                                         |
| `group id "label"`                  | A container. `in=group`, `color=`, `shade=`, `frame=box\|soft\|none`, `fold=never`, `icon=` in the title band. A `<<TAG` body lists its members, one per line; see [Database tables](#database-tables). See [Soft groups](#soft-groups).                                                                                                                                                                                                                                                                                                  |
| `theme name`                        | The diagram's theme and diagram-wide overrides. See [Themes and colors](#themes-and-colors).                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `theme-color family`                | One shade of a color family. See [Themes and colors](#themes-and-colors).                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `legend family "meaning"`           | One entry of the key: a swatch of `family` (`shade=` optional; by default the shade its nodes draw), an optional `icon=`, and what it means. `legend line dashed\|solid "meaning"` explains a line style. See [Legend](#legend).                                                                                                                                                                                                                                                                                                          |
| `note "text"`                       | A sentence on the diagram that never moves anything. `near=id side=below\|above\|left\|right` puts it beside an object or a sequence message; without `near` it sits under the subtitle and `check` warns `heading-prose`. `width=` (80–1200). `note id "text"` names it, `states=a,b` shows it only in those states, `leader=on` points it at its object. See [Notes](#notes).                                                                                                                                                           |
| `range node.name lines=a-b "label"` | Names lines of a code node: a tinted band, a bar and a label. `match="pattern" span=n` instead of `lines=`, `color=`. See [Line ranges](#line-ranges).                                                                                                                                                                                                                                                                                                                                                                                    |
| `footnote 1 "text"`                 | An entry in the block under the drawing, above the legend. The marker (`1`, `a`, `*`) is optional; a label points at it as `[1]`. Text takes `[label](href)` links. See [Footnotes](#footnotes).                                                                                                                                                                                                                                                                                                                                          |
| `edge id source -> target "label"`  | A connection between two nodes, or a node and a boxed group (the line ends on the group's frame). `kind=async` draws it dashed; in a sequence `message=` and `answers=` say what it is (see [Kinds of message](#kinds-of-message)); `from=`/`to=` choose sides (`auto\|left\|right\|top\|bottom`); `constraint=false` draws it without letting it rank or order anything (for feedback edges); `head=` and `tail=` choose the marks at its ends (see [Line ends](#line-ends)). A long label wraps to about 140px; `\n` starts a new line. |
| `layout scope flow\|row\|column`    | How a scope (`root` or a group) arranges its direct children. `gap=` (8–300), `direction=auto\|right\|down`, `min-width=` and `min-height=` (0–10000).                                                                                                                                                                                                                                                                                                                                                                                    |
| `layout root lanes`                 | Swim lanes: each top-level group is a lane. See [Swim lanes](#swim-lanes).                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `layout root sequence`              | A sequence diagram: nodes are participants, edges are messages in file order. `activations=on` draws activation bars. See [Sequence diagrams](#sequence-diagrams).                                                                                                                                                                                                                                                                                                                                                                        |
| `layout group cells`                | The group's nodes touch, edge to edge, as one object. `columns=`, `unit=byte\|bit`. See [Cells](#cells).                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `layout group table`                | The group's members as database rows: a key glyph, the column name and its type. See [Database tables](#database-tables).                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `layout scope mindmap root=id`      | A mind map: `id` in the middle and its branches to the left and right. `direction=down` puts them above and below. See [Mind maps](#mind-maps).                                                                                                                                                                                                                                                                                                                                                                                           |
| `layout scope orgchart root=id`     | An org chart: `id` at the top and each manager's reports on one bus below. `leaves=auto\|stack\|split\|row`, `fit=`. See [Org charts](#org-charts).                                                                                                                                                                                                                                                                                                                                                                                       |
| `layout scope engine=name`          | Arrange a scope's whole subtree with a layout engine. See [Layout engines](#layout-engines).                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `layout root … fit=slide`           | Aim the drawing at a shape: `wide` (2:1), `slide` (16:9), `square`, `page` (portrait) or `tall`. Compile also tries folding on and off and, unless the line sets `direction=`, the other reading direction. It keeps the closest and says which in an `info` note.                                                                                                                                                                                                                                                                        |
| `routing`                           | Router settings for every connection. See [Routing](#routing).                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `config key=value`                  | File settings. See [Links and counts](#links-and-counts).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `state id "label" ids...`           | A named emphasis state. See [Emphasis states](#emphasis-states).                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `phase id "label" message ids...`   | Sequence diagrams: a run of messages drawn as a row band. See [Sequence diagrams](#sequence-diagrams).                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `action id participant "label"`     | Sequence diagrams: work one participant does, drawn as a box on its lifeline. See [Kinds of message](#kinds-of-message).                                                                                                                                                                                                                                                                                                                                                                                                                  |

Colors are covered in [Themes and colors](#themes-and-colors). An `auto` color inherits the
family of the nearest colored group. Without a `layout` line, `root` uses `flow gap=48` and groups
use `column gap=24`.

In a `column`, every box and pill takes the widest one's width, so the column's edges line up. A
node with a `size` line keeps its size, and diamonds, circles and groups keep their own. A title
that wraps less at the wider width makes its box shorter.

A `row` or `column` keeps declaration order (or the scope's `order` line); it does not rank by
connections. An edge to an earlier child runs backwards: up in a column, left in a row. Move the
`node` line of the shared target below the boxes that point to it, write an `order` line, or use
`flow`. When no edges among the children form a loop, `check` notes `order-backward` with the
order that makes every edge run forwards. A loop gets no note, because one edge in it must run back.

`flow` ranks objects along its direction by their connections. A loop keeps its path in that
direction, and only the edge that closes it runs backwards. Within its rank, an object lines up
with what it connects to in the rank before: the first of several branches continues its
parent's line and the others follow it, so a main path runs straight and a tree reads as a tree.
A gap between ranks widens until each line that turns in it has a lane of its own. A run of ranks that is wider than
the canvas (1100×720) and more than three times longer than it is deep folds into rows (or
columns, for `direction=down`) that each start again at the beginning, like lines of text.
`fold=never` keeps it on one line. `engine=layered` folds the same way unless it has `fold=never`.
Where to fold is decided without edge labels, so labelling or relabelling an edge keeps every
object in its row; labels only widen the gaps they need, and add a row only when the labelled
rows run more than a quarter past the canvas.

Under `engine=layered` or `engine=compound-flow`, a drawing that holds groups is packed instead:
a drawing wider than the canvas and more than five times longer than it is deep first folds its
longest group into rows, one group at a time, so the groups keep their order; only if no group
can fold do the groups themselves wrap into rows. A group that only receives lines (an upstream
API, a cache) sits beside the group that calls it rather than past it. `fold=never` on the root
engine keeps one long line. Stays and pins never change what folds.

### Title and subtitle

`inspect --svg`, the Editor's SVG and PNG exports and the Editor's canvas
draw the `diagram` title and the `subtitle` line above the drawing, left-aligned with the legend,
in one frame round the drawing, so a copied image still says what it shows and why it matters.
Like the legend, they never move anything. A file without either draws no heading. The frame is
as wide as the drawing, the title and the legend; `width=` on the `diagram` line makes it wider
(`diagram "Checkout" version=1 width=900`), for room on the right. The title is one line. The
subtitle wraps to the drawing's width, at least 360px and at most about 70 characters, so it never
widens the frame. Keep it to one short takeaway, about 10 words: `check` warns `heading-prose` when
it wraps at 70 characters. A diagram stands on its own; the drawing says the rest.

### Notes

`note "A plan is one pricing tier: Free, Team or Enterprise." near=plan` adds a sentence beside
the object it explains. Write one only when the drawing cannot say it. Like the legend, a note
never moves anything. Without `near=` it sits in the frame under the subtitle, several notes stack
in file order, and `check` warns `heading-prose`: anchor it to its object, or make it a
[footnote](#footnotes). With
`near=id` it is placed after layout beside that node or group: `side=below` (the default),
`above`, `left` or `right`, at the first spot along that side that is clear of shapes, lines,
group borders and other notes. In a sequence, `near=` also takes a message ID (see
[Sequence reference](#sequence-reference)). A note wraps at 280px; `width=80..1200` changes that.
`check` warns (`note-overlap`) when an anchored note found no clear spot. `leader=on` draws a
short line across the gap from the note to its object (not to a message). If you delete its object or message, the note keeps its text and moves under the
subtitle.

A note may take an ID before its text, `note billing "Billed monthly." near=seat`, so a tool or a
host page can address it: an SVG marks the note `data-note="billing"`, and an embedding page can
select it or bring it into view by that ID. The ID is the note's own: no other note, object or
connection may have it. A note without one works as before.

`states=a,b` shows a note only while one of those [emphasis states](#emphasis-states) is drawn,
such as a remark that belongs to one step of a walkthrough. A note without `states=` shows in
every drawing, as before, and a note with it shows in none when no state is drawn, unless it
lists `none`: `states=none,step-2` shows the note with no state drawn and in `step-2`, and in no
other state. No state may take the ID `none`. Like a
state, it never moves anything: a note that shows everywhere keeps its spot in every state, and a
state's own notes find clear spots around it. The frame grows only round the notes it shows.
`--states` panels draw only notes without `states=`. `check` reports a state that the file does
not declare.

```text
note "Seats are billed monthly." near=seat side=below width=220
```

A note's text may hold links written `[label](href)`: `note "See [the billing doc](docs/billing.md)." near=seat`
draws `the billing doc` underlined. The href works like an object's `href=` and joins
`config link-base=` (see [Links and counts](#links-and-counts)). In the Editor a click on the link
opens it; in `inspect --svg`, SVG exports and PDF it is an `<a>`. PNG keeps the text without the link.

### Footnotes

`footnote` lines make a block under the drawing, above the legend: one entry per line, in file
order, at the subtitle's text size, wrapped to the frame's width. Use it for references and
detail that would crowd the drawing, such as the PRs behind each step. An entry may start with a
short marker (`1`, `a`, `*`, up to three letters or digits) drawn in a column before its text; a
node or message label points at it by writing `[1]`. `check` warns (`footnote-missing`) when a
label points at a marker that no footnote has, once the file has a marked footnote. Text takes
`[label](href)` links, as notes do. Footnotes never move the drawing and never warn
`heading-prose`.

```text
config link-base="https://github.com/org/repo/"
edge m2 api -> queue "retry later [1]"
footnote 1 "[#1997](pull/1997) moved retries to the queue."
footnote "Times are from the staging run."
```

In the Editor, a footnote, like a note, legend row or phase label, selects on a click and edits on
a double-click; the edit saves to its own line. Dragging a note to another shape, container or
message saves its new `near=` and `side=`.

### Links and counts

`href="src/api.ts"` on a node or group makes it a link in `inspect --svg`
and exports, to a source file, a URL or anything else the reader should open. A linked object
draws a small ↗ mark at its top-right corner (beside a container's title). In the Editor the mark
is the open button, and the Inspector shows the link with an **Open** button; a click elsewhere on
the object still selects it. The link opens as written: a URL (`https://…`, a GitHub link) in a
new tab, a `.draft` in the Editor, and a file path in VS Code. A file path may end in `:42` or
`:42:5` to open at that line and column. A relative path starts at the diagram's git root, or its
folder outside a repository.

In `inspect --svg` and the Editor's SVG export, each linked object is an `<a>`, and its outline
thickens on hover. Nothing pops up on hover, so the browser's status bar shows the target. A URL stays as written and opens in a new
tab. A file link is written as a path from the diagram's folder, without its line, so it opens
when the SVG is saved beside the `.draft`. Each object's group carries `data-id` with its ID.

`config` lines hold file settings. One line may set several keys, or each key may have its own
line; a key set twice is a warning and the later line wins.

```text
config link-base="../.." editor=cursor
```

`link-base` is where relative links start, relative to the `.draft` file's folder, for a
diagram whose paths don't start at the git root. It may also be a URL, such as source pinned at
one commit, `config link-base="https://github.com/org/repo/blob/<sha>/"`: then `href="src/parser.py#L40"`
joins it, opens as a web link and is written that way into SVG and PNG exports. `check` doesn't
look for those files on disk. `editor` is the editor file links open in:
`vscode` (the default), `vscode-insiders`, `cursor`, `windsurf` or `zed`. `check` warns about a
relative link whose file does not exist at the link base, and suggests the path it probably meant:
the same path from the diagram's folder, or the one file in the repository whose path ends the
same way. It never changes the link.

`count=42` on a node
says the box stands for 42 things: it draws as a stack with a `×42` badge, so a component used in
hundreds of places is one box rather than hundreds. When there is no real number to show, give a
letter or short word instead: `count=N` draws `×N`, and `count=many` draws `×many`.

### Icons

`icon=database` puts an icon in a box. A bare name is a [Lucide](https://lucide.dev/icons) icon,
the set draftably ships. `prefix:name` names an icon in any other
[Iconify](https://icon-sets.iconify.design) set, such as `logos:aws-lambda` or `ph:cloud`, once
that set is installed (see [More icon sets](#more-icon-sets)). Nothing is fetched from the network.

```draft
group aws "AWS us-east-1" color=slate icon=cloud
node web "Web app" icon=monitor
node api "Orders API" in=aws icon=zap icon-pos=top
node db "Orders DB" in=aws icon=database color=violet
legend violet "Data stores" icon=database
edge e1 web -> api "HTTPS"
edge e2 api -> db "persist"
```

- On a node, the icon sits before the label at the label's line height. `icon-pos=top` draws it
  large over the label instead, the tile look of cloud architecture diagrams. Boxes, pills,
  circles and text take an icon; a diamond and a code node do not.
- On a boxed group, the icon replaces the frame mark in the title band. On a legend entry, it
  sits after the swatch.
- A one-color icon, such as every Lucide icon, draws in the box's text color, so it follows the
  theme and dark pages. A color logo keeps its own colors.
- An icon has the same size in every theme, so a theme never moves a box. The Editor,
  `inspect --svg`, PNG and PDF draw the same icon in the same place. An export holds only the path
  data of the icons it uses, so `extract` gives back a file that draws the same.
- To find a name, run `draftably icons <word>`, search in the Inspector's **Icon** field (it
  writes `icon=` for you), or type `icon=` in the live editor for a list with pictures. `check`
  warns about an unknown name and suggests close ones: `icon=postgres` suggests `database`, and
  `logos:postgresql` when the `logos` set is installed. A box with an unknown icon keeps the
  icon's room and draws a dashed square there.

#### More icon sets

Draftably ships Lucide only. Cloud vendor logos (AWS, Google Cloud, Azure) are trademarks, and
their icon terms give no right to bundle them in a tool, so draftably cannot ship them. Install
an [Iconify](https://icon-sets.iconify.design) set yourself, and draftably reads it from disk:

1. In the folder that holds your `.draft` files (or any folder above it), install the set as a
   dev dependency. With no `package.json` there, run `npm init -y` first.

   ```bash
   pnpm add -D @iconify-json/logos          # or: npm install --save-dev @iconify-json/logos
   ```

2. Find names in it: `draftably icons aws` prints `logos:aws`, `logos:aws-s3`,
   `logos:aws-ec2` and more. The Inspector's **Icon** search lists the set's icons too.
3. Write the name with its prefix: `icon=logos:aws-lambda`.

| Set                          | Prefix          | What it has                                                                                                                                                          |
| ---------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@iconify-json/logos`        | `logos:`        | Color logos: 65 AWS services (`aws-lambda`, `aws-s3`, `aws-dynamodb`, `aws-sqs`), `google-cloud`, `google-cloud-run`, `microsoft-azure`, `kubernetes`, `postgresql`. |
| `@iconify-json/simple-icons` | `simple-icons:` | One-color brand marks, so they follow the theme like Lucide: `simple-icons:amazonwebservices`, `simple-icons:googlecloud`, `simple-icons:stripe`.                    |
| `@iconify-json/ph`           | `ph:`           | Phosphor: general icons in six weights (`ph:cloud`, `ph:cloud-duotone`).                                                                                             |
| `@iconify-json/tabler`       | `tabler:`       | A larger set of stroke icons in the Lucide style.                                                                                                                    |

- The CLI looks in `node_modules/@iconify-json` of the working folder, the `.draft` file's
  folder, and each folder above them. `draftably open` looks from the folder it serves.
- `logos` has few Google Cloud and Azure service icons. For a service it lacks, use a Lucide noun
  (`database`, `server`, `zap`) and name the service in the label.
- An exported SVG, PNG or PDF carries the icons it uses, so it draws the same on a machine
  without the set. To draw the `.draft` file again there, install the set there too; until then
  `check` warns `unknown-icon` and the box draws a dashed square.
- The official AWS, Google Cloud and Azure icon downloads are SVG files, not Iconify sets.
  Draftably does not read icon files.

## Code

`shape=code` draws real code in the diagram: a query, a function, a config file or a diff. Put
the code in a body under the node, then point edges and notes at the lines that matter:

```draft
diagram "Why the orders report is slow"

node report "Orders report" color=blue
node sql "orders_report.sql" shape=code lang=sql numbers=on <<SQL
  SELECT c.name, totals.amount, counts.n
  FROM customers AS c
    JOIN (SELECT customer_id, SUM(total) AS amount
          FROM orders GROUP BY customer_id) AS totals
      ON totals.customer_id = c.id
    JOIN (SELECT customer_id, COUNT(*) AS n
          FROM orders GROUP BY customer_id) AS counts
      ON counts.customer_id = c.id
SQL

range sql.scan1 lines=3-5 color=red "scan 1"
range sql.scan2 lines=6-8 color=red "scan 2"
edge runs report -> sql.scan1 "runs"
note "Each scan reads every order row." near=sql.scan2
```

The body is a heredoc. It starts after `<<TAG`, the last word of the line, and ends at a line
that holds only `TAG`:

- Paste code in as it is. `"`, `#`, `//` and `\` are text, so JSON and shell need no escapes.
- Indent the body as you like. The indent that all its lines share is removed. A diff keeps its
  `+`, `-` and space column.
- Pick a tag that the body never holds alone on a line. A shell sample that uses `EOF` takes
  `<<SH`.
- `draftably format` keeps the body byte for byte. `check` gives a body line's line number in the
  file.

The box fits the code, so a code node needs no `size` line. Every character sits in its own
JetBrains Mono column in the viewer, SVG, PNG and PDF. Options:

| Option       | Default       | Effect                                                                                                        |
| ------------ | ------------- | ------------------------------------------------------------------------------------------------------------- |
| `"label"`    | none          | A tinted caption band above the code, like a file tab.                                                        |
| `lang=`      | none          | Colors the code: `sql`, `python`, `ts`, `js`, `json`, `yaml`, `sh` or `diff`. Another value draws plain text. |
| `numbers=`   | `off`         | `on` adds line numbers.                                                                                       |
| `table=`     | `off`         | `on` draws the body as a light table. See [Code tables](#code-tables).                                        |
| `labels=`    | `leader`      | `inside` puts range labels in a column inside the box. See [Line ranges](#line-ranges).                       |
| `start=`     | `1`           | The first line number. Ranges count from it too.                                                              |
| `max-width=` | `960`         | The widest the box grows (120–8000 px; 960 is about 130 columns).                                             |
| `wrap=`      | `on`          | `on` continues a long line on the next row, with a hanging indent and ↩. `off` cuts it with `…`.              |
| `tab=`       | `4`           | Columns per tab (1–16).                                                                                       |
| `color=`     | the node fill | Fills the box with shade 50 of the family (950 in a dark theme).                                              |
| `src=`       | none          | Reads the code from a file instead of a body. See [Code from a file](#code-from-a-file).                      |

A `size id width=… height=…` line still sets the box. A width wraps or cuts lines at that width.
A height keeps the rows that fit and ends with "… N more lines".

Syntax highlighting: with `lang=`, keywords, strings, numbers, comments, function names, operators and punctuation
take the theme's own colors, each at 4.5:1 contrast or more. In `lang=diff`, `+` lines get a
green band and `-` lines a red band. SQL, JSON, YAML and diff color exactly. Python, TS/JS and
shell are close: regex literals, `${…}` in template literals and quoting nested in `$(…)` stay
uncolored.

In the viewer, a code node moves, sizes, groups and connects like any node. Edit its code and
caption in the file.

### Code tables

`table=on` draws a small fixed-width table, such as a query result, with no boxed cells. Paste the
table as it is, with no dashed rule under the header:

```draft
node df "Query result" shape=code table=on <<T
name    cat     count
apple   fruit   10
bread   bakery  4
T
range df.row lines=3
```

- Line 1 is the header. It is drawn muted, with a thin rule under it.
- Paste Markdown and psql tables as they are. When every line has a `|`, pipes split the cells and
  are not drawn. Otherwise two or more spaces split the cells. If the lines do not all split into
  the same number of cells, a column break is a run of positions that are blank in every line, so
  `New York` stays one cell.
- A rule typed under the header (`-----`, `|---|---:|`, `----+----`) is removed, because the table
  draws its own. Its `:` marks set the alignment: `---:` aligns right, `:---:` centres, `:---` aligns left.
- The columns are aligned two spaces apart. A column whose cells under the header are all numbers
  aligns right. `12ms`, `$48.2k`, `1,204` and `0.2%` are numbers. Empty cells, `NULL` and `-` do
  not stop a column from counting as numbers.
- psql's `(3 rows)` line stays under the table, outside the columns.
- The header is muted only when the table has rows under it. A table with one line draws as plain code.
- A table does not wrap: `wrap=` defaults to `off`, so a long row is cut with `…`.
- The rows are still code: the same font, line numbers and ranges. `range` counts the header as
  line 1 and does not count a removed rule.

**Edit a table in the Editor.** Double-click the table, or select it and press `Enter`. The table
opens as a grid of cells over the node:

- `Tab` goes to the next cell, and past the last cell it adds a row. `Enter` goes to the cell
  below, and on the last row it adds a row.
- Paste cells copied from a spreadsheet, or a Markdown table, into any cell. They fill the grid
  from that cell, and rows and columns are added as needed.
- The bar adds and deletes rows and columns, and sets the alignment of the column that has the caret.
- The **Table** switch turns `table=on` off or on. With it off, the body edits as plain text.
- Click **Done**, press `Ctrl/⌘ Enter` or click outside the table to save. `Escape` cancels.

The Editor writes the columns two spaces apart. If you set an alignment that differs from the one
numbers give, it writes a Markdown table with `:---:` marks, so the file reads back the same.
Empty rows and empty columns at the right are removed, and a psql `(3 rows)` line is counted again.

Paste spreadsheet cells, or a Markdown or psql table, on the canvas to add a table node.

### Line ranges

`range` names lines of a code node. The range draws a band behind the lines, a bar in the left
margin and its label outside the box's right edge. A leader runs from a dot just inside the edge,
level with the range's first line, and the label sits just above it. Every label starts at the
same x, and a label longer than about 170px ends with `…`. The labels count as part of the node,
so layouts, lines and the drawing's bounds keep clear of them. A range without a label never
changes the node's size or the layout.

`labels=inside` on the code node puts the labels in a column inside the box instead, right of the
code. The code then wraps before the column. Use it when nothing may sit outside the box.

```draft
node report "Orders report" color=blue
node sql "orders_report.sql" shape=code lang=sql numbers=on <<SQL
  SELECT c.name, totals.amount, counts.n
  FROM customers AS c
    JOIN (SELECT customer_id, SUM(total) AS amount
          FROM orders GROUP BY customer_id) AS totals
      ON totals.customer_id = c.id
    JOIN (SELECT customer_id, COUNT(*) AS n
          FROM orders GROUP BY customer_id) AS counts
      ON counts.customer_id = c.id
SQL

range sql.totals lines=3-5 "totals"
range sql.counts match="COUNT\\(\\*\\)" span=3 color=red "counts"
edge runs report -> sql.counts "slow part"
```

Pick the lines one of two ways:

- `lines=3-5` counts body lines from 1, or from `start=`. `lines=7` is one line.
- `match="pattern"` takes the first line that matches a regular expression, and `span=3` extends
  the range over three lines. The range follows its line when lines above it change. The pattern
  is a quoted string, so write each backslash twice: `\\(`.

Then use it:

- The ID is `<node>.<name>`, and it works like any ID. An `edge` may start or end on it, a
  `note near=` sits beside its lines, and a `state` may list it.
- An edge to a range meets the node's left or right side at the range's middle line, or at its
  label's dot when it has one. On the right side, the line leaves along the label's leader, so the
  label sits above the line like a line label. `to=` and `from=` take `left` or `right` only.
- No line crosses a label or a leader: lines meet the drawn box and pass the labels between rows
  or beyond them.
- `color=` picks the family (default `amber`). The label is optional.
- Ranges may nest or overlap: bands blend, bars stand side by side, and a label whose row another
  label holds moves down to the next free row.
- In a state, the listed ranges stay in focus and the node's other ranges fade. A change mark
  (`+range`, `-range`, `~range`) draws the range in green, red or amber.
- When you delete a code node in the viewer, its ranges go too, with every line that names them.

### Code from a file

`src=` reads the code from a file, so the diagram shows the real source, not a copy that goes
stale:

```text
node sql "orders.sql" shape=code src="queries/orders.sql#L10-L40" numbers=on
range sql.join lines=14-16 color=red "the slow join"
```

- The path is relative to the `.draft` file. `#L10-L40` takes lines 10 to 40, `#L10` takes one
  line, and no `#L` takes the whole file.
- `lang=` comes from the extension: `.sql`; `.py`; `.ts`, `.tsx`, `.mts`, `.cts`; `.js`, `.jsx`,
  `.mjs`, `.cjs`; `.json`; `.yaml`, `.yml`; `.sh`, `.bash`, `.zsh`; `.diff`, `.patch`. Set
  `lang=` to override it.
- `start=` comes from the first line of the range. So `numbers=on` and `range … lines=` use the
  file's own line numbers: `lines=14-16` above means lines 14 to 16 of `orders.sql`.
- A node has `src=` or a body, never both.

Where it works:

- `draftably open` and the CLI read the file. The open viewer redraws when you save the file.
- The Playground, the static Editor and the bundled examples cannot read files. There the node
  draws a placeholder that names the file. That is why this page shows the line as text.
  `examples/code-from-file/` in the repository has a complete example to open.
- Exports are self-contained. PNG, SVG and PDF embed the source with the code inline, so an
  exported image opens and checks with no other file.

Limits:

- The file must be inside the folder `draftably open` serves. For the CLI, it must be inside the
  `.draft` file's git root, or its folder outside a repository. A symbolic link that points out of it is refused too.
- The file must be a regular file of 200 KB or less.
- The CLI reads `src=` only for a `.draft` input. A source embedded in an image can come from
  anyone, so there `src=` draws the placeholder.
- An export fails when the inlined source passes the 300,000-character limit of a `.draft`.
  Narrow the line ranges, or export with `--no-source`.

### Code check messages

| Code           | Level   | When                                                                                                                                                                   |
| -------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (error)        | error   | A body with no closing line, a body or code option on another shape, a code node with no body or `src=`, or both                                                       |
| (error)        | error   | A range on a node that is not code or outside its body, a `match=` with no hit, a `span=` past the last line, an unknown range ID, or `to=top`/`bottom` on a range end |
| (error)        | error   | A `match=` pattern that repeats a repeated group, such as `(a+)+`, which can take minutes to run                                                                       |
| `code-src`     | error   | The file is missing, not a regular file, over 200 KB or outside the folder; or the `#L` range is `#L0`, backwards or past its end                                      |
| `code-src`     | warning | The host cannot read files, so the node draws a placeholder                                                                                                            |
| `range-match`  | warning | `match=` hits more than one line. The range takes the first, and the message lists them all                                                                            |
| `code-wrap`    | warning | Lines wrap. The message names the longest, so you can break it or raise `max-width=`                                                                                   |
| `code-clip`    | warning | `wrap=off` cuts lines                                                                                                                                                  |
| `code-clipped` | warning | A `size` height leaves lines out                                                                                                                                       |
| `code-lang`    | info    | `lang=` names a language with no colors                                                                                                                                |

## Soft groups

A boxed group pads its members, reserves a title band and takes one place in its container's
layout, so its members move as one block. A title wider than the members wraps to their width
(at least 240px for the frame), up to three lines, and the band grows a line for each; only a
title that still needs more than three lines widens the frame. `frame=soft` keeps the group but not the box:

```draft
group monitoring "namespace: monitoring" color=amber frame=soft
node prometheus "prometheus" in=monitoring
node grafana "grafana" in=monitoring
```

A soft group's members are laid out with the nearest boxed container around the group (or the
root), each ranked by its own connections, as if the group line were not there. The drawing then
puts a light tint of the group's color behind them, with its title small at the top left. Lines
cross a tint freely. `frame=none` lays out the same way and draws nothing; the members still
belong to the group, so `color=auto` still inherits its family. `frame=box` is the default.

Layout still keeps a soft group's members together where it can: within each rank they sit side
by side, and the gaps where a tint starts or ends widen to fit its padding and label, as does a
box that holds soft groups. The tint is one rectangle round the members when that covers nothing
else. Otherwise it is the members' own padded boxes, joined by strips across the gaps between
them that cover nothing else; `check` notes `soft-split` when some members cannot be joined, and
`soft-overlap` when a tint still covers an object outside the group.

A soft group has no layout or position of its own: `layout`, `order`, `near`, `align`, `nudge`,
`stay` and `pin` on it are errors. Place its members instead; refinements between a member and
an object beside the group work, since they share a container.

## Swim lanes

`layout root lanes` draws a process by who does each step. Every top-level group is a lane, and
every node must sit in one; a node outside every group is an error on its line.

```draft
group customer "Customer"
group agents "Support agents"
node opens "Opens a ticket" in=customer
node triage "Triage" in=agents
node resolved "Sees it resolved" in=customer
edge e1 opens -> triage
edge e2 triage -> resolved
layout root lanes
```

Each step takes its rank from the connections of the whole drawing, so one rank is one column
across every lane, and a step that follows another sits after it even when it is in a different
lane. Steps of one lane in one rank stack across it. With `direction=right` (the default) lanes
are bands stacked top to bottom, in file order or the order an `order root` line gives; with
`direction=down` they are columns side by side and the steps run down the page. Every lane is as
long as the drawing. `gap=` sets the least gap between ranks (56 at least).

A group inside a lane follows its own `frame=`: a boxed group takes one place, and a soft group's
members rank on their own. Position refinements inside a lane (`near`, `stay`, `nudge`, `pin`)
do not apply yet. Lines that run back against the order take the long way round the lanes.

### Undirected connections

`edge relation a -> b "related" directed=false` joins two endpoints without an arrowhead.
The existing `->` separates the endpoints; `directed=false` makes the connection undirected.
Omitting the attribute, or setting `directed=true`, keeps the usual directed connection.
The same flag survives formatting, visual edits, JSON projection, and SVG export.

Undirected connections do not impose a reading order in the built-in flow or swim-lane recipes.
Layout engines still receive them as undirected adjacency and can use them to keep connected
objects near one another. For a relationship graph, try `layout root engine=stress`.
Use `constraint=false` independently to remove an edge from the layout engine altogether.

### Line ends

`head=` sets the mark at the target end. `tail=` sets the mark at the source end. A plain edge is
`head=arrow tail=none`, so you write only the end that differs.

```draft
node order "Order"
node line "Order line"
node product "Product"
node digital "Digital product"
edge lines order -> line "contains" tail=diamond head=none
edge names line -> product "names"
edge is-digital product -> digital head=none tail=open-triangle
```

| Value           | Draws               | Common use                        |
| --------------- | ------------------- | --------------------------------- |
| `arrow`         | An open arrowhead   | Flow. The default `head`.         |
| `none`          | Nothing             | No mark. The default `tail`.      |
| `triangle`      | A solid triangle    | A strong arrow.                   |
| `open-triangle` | A hollow triangle   | Inheritance. It points at parent. |
| `diamond`       | A solid diamond     | Composition, at the owner.        |
| `open-diamond`  | A hollow diamond    | Aggregation, at the owner.        |
| `circle`        | A solid circle      | An end that stops at a port.      |
| `cross`         | A cross on the line | A path that stops.                |
| `one`           | Two bars            | Exactly one row.                  |
| `many`          | A crow's foot       | Many rows.                        |
| `zero-or-one`   | A ring and a bar    | At most one row.                  |
| `zero-or-many`  | A ring and a foot   | Any number of rows.               |
| `one-or-many`   | A bar and a foot    | At least one row.                 |

`tail=arrow` gives a two-ended arrow. `head=none` hides the head but keeps a directed relation:
the edge still ranks layout, so `directed=false` and `head=none` are different things. Use
`directed=false` when the relation has no direction. Use `head=none` when it has one and you don't
want to show it. `check` rejects `head=` or `tail=` on a `directed=false` edge.

To put the mark on the side you want and keep the reading order, choose which end is the source.
In the example, `product -> digital` puts the parent first, and `tail=open-triangle` puts the
triangle at the parent.

The line stops at the back of a solid or hollow mark, so no line runs through it. A hollow mark
fills with the canvas color. Labels keep off marks. Marks survive formatting, visual edits and
SVG export, and they work on sequence messages.

The last five are crow's feet for database tables: each says how many rows sit at its end. A
table row's `-> table.column` draws `tail=many head=one` for you; see
[Database tables](#database-tables). The line runs on to the end through a crow's foot, and a ring
fills with the canvas color.

## Sequence diagrams

A sequence diagram shows the messages between participants in time order, from top to bottom.
Use one to explain a single exchange: who asks, who answers and who does the work. It shows
order, not time, and it says so in a line under the drawing.

```draft
node user "User"
node app "Web app"
edge m1 user -> app "sign in"
edge m2 app -> user "welcome" kind=async
layout root sequence
```

**Try it:** add `edge m3 app -> app "load profile"` between the `m1` and `m2` lines. A loop with
the label appears on the Web app's lifeline, between the two arrows. Messages draw in the order of
their `edge` lines.

### Sequence reference

`layout root sequence` draws an exchange between participants. Every node is a participant,
drawn in a row across the top in file order (or the order an `order root` line gives), with a
dashed lifeline below it. Every edge is a message, drawn on its own row in the order the edge
lines appear, as a straight arrow from the sender's lifeline to the receiver's, so the file
reads top to bottom as the exchange does. Rows show order, not elapsed time, and the drawing
says so in a line under it. A message's label sits just above its arrow, a step
larger than other labels, and wraps to about 170px; a self-message's label sits beside its loop.
Participants are spaced for the wrapped labels, and a short participant title gets a box only as
wide as it needs.

```draft
node user "User" shape=pill
node app "Web app"
node auth "Auth service"
edge m1 user -> app "sign in"
edge m2 app -> auth "verify"
edge m3 auth -> auth "check hash"
edge m4 auth -> app "token" kind=async
layout root sequence
```

`kind=async` draws a dashed message, the usual mark of a reply. A message from a participant to
itself draws a short loop. A label sits in one gap between two lifelines, and that gap is wide
enough for it. A message between distant participants puts its label in one of the gaps it
crosses, so the label covers no lifeline. A self-message's loop and label keep clear of the next
lifeline and the next row, and a self-message on the last participant widens the panel.

A participant's header is only as tall as its title: 32 for one line. The headers stand on one
line, so a taller header rises above the others.

Position refinements do not apply. In the editor, drag a participant or a band past a neighbor
to change the order; the drop saves an `order` line, and a drag that keeps the order saves
nothing.

The diagram is drawn on a framed panel, and each participant is outlined in its color with a
thin stripe of it along the top, so the row of headers stays quiet. A participant with no color
gets the theme's plain outline and no stripe.

A top-level `group` gathers participants (`in=group`) into a lightly tinted column band behind
their lifelines, with its title above them. A group needs at least one participant, and a message
ends on a participant, not on a group. The band stays whole, by default where its first
participant falls. `order root` places bands and ungrouped participants, and `order group` places
the participants inside one band:

```draft
group server "Server"
node auth "Auth" in=server
node app "App"
node db "Store" in=server
order root app server
order server db auth
layout root sequence
```

This draws App, Store, Auth. A `phase` lists messages that belong together and draws them as a
row band across the panel, its label in a tab at the left; alternate phases are tinted, so
neighbours read apart:

```draft
group client "Client" color=blue
group server "Server" color=teal
node app "Web app" in=client
node auth "Auth service" in=server
node db "Database" in=server
edge m1 app -> auth "verify"
edge m2 auth -> db "read user"
edge m3 auth -> db "write session"
edge m4 auth -> app "token" kind=async
phase check "Check: nothing written" m1 m2
phase commit "Commit" m3 m4
layout root sequence
```

A phase is a run of consecutive messages. A listed run can't skip a message, so `check` reports
`m1 m3` around `m2`: include `m2` or split the phase. A message belongs to at most one phase, and
messages outside every phase are fine. Deleting a message takes it out of its phase, and deleting
a phase's last message removes the phase. A phase's label wraps at about 96px, so a long label
moves no participant far. The band grows to hold its label, and bands stand 16 apart. Change marks
work as anywhere else: a `+edge` line shows a new message in place.

The language has no fragments (`alt`, `opt`, `loop`, `par`). A phase names a run of messages; it
makes no claim that the run repeats or that only one branch runs. To show another path, draw a
second diagram with the same participants in the same order, and say in a `footnote` what each
one leaves out. A sequence also has no clock: the space between rows means nothing.

### Kinds of message

A plain `edge` says only that one participant sends something to another. `message=` says what
the message is, and the drawing gives each kind its own mark:

| Kind                  | Meaning                                                                       | Drawn as                  |
| --------------------- | ----------------------------------------------------------------------------- | ------------------------- |
| `message=interaction` | A message, with no claim about waiting                                        | Solid line, open arrow    |
| `message=call`        | The sender waits for the answer                                               | Solid line, solid arrow   |
| `message=send`        | The sender does not wait                                                      | Solid line, dot at sender |
| `answers=id`          | A reply to the message `id`. `message=reply` is a reply that names no message | Dashed line, open arrow   |
| `message=outcome`     | A result shown to a participant, such as a person                             | Solid line, open arrow    |
| `action` line         | Work one participant does                                                     | A box on its lifeline     |

```draft
node user "User"
node app "Web app"
node auth "Auth service"
edge m1 user -> app "submit password" message=interaction
edge m2 app -> auth "verify" message=call
action m3 auth "check password hash"
edge m4 auth -> app "session token" answers=m2
edge m5 app -> user "signed in" message=outcome
phase check "Check" m2 m3 m4
layout root sequence
```

`action id participant "label"` takes its place among the messages in file order. It is an event
like a message: a `phase`, a `state` and a note's `near=` can name it. It is not a message to
itself, so it draws no arrow. An action takes no change mark.

The drawing never reads a kind from a line's style. Write the kind you mean:

- `answers=id` makes the edge a reply, so it needs no `message=` beside it. It names an earlier
  message that runs the other way and has the kind `interaction`, `call` or `send`. Two replies
  can answer one message.
- `message=reply` alone is a reply that names no message. `message=reply answers=id` is the
  long form of `answers=id` and draws the same. `answers=` with another kind, such as
  `message=call answers=m1`, is an error: the two disagree.
- The editor and `draftably` write a reply that names its message in the short form.
- `message=` sets the line and its ends, so it takes no `kind=`, `head=`, `tail=` or
  `directed=` beside it.
- A file that uses kinds gets a key under the drawing, with one row for each mark in use. A
  plain sequence gets none. An exported SVG of a sequence also carries the exchange in words,
  in order, as its description for a screen reader. `check` warns `message-kind` when a `kind=async` message sits beside
  messages that have a kind, because the key cannot say what its dashes mean.
- A kind says nothing about time, delivery or storage. Say what the drawing leaves out in a
  `footnote`, such as `footnote "Valid credentials only; error paths are left out."`. The
  drawing itself adds the line "Rows show order, not elapsed time."

`draftably compare` refuses a file that uses `message=` or `action`: change marks cannot show
that a message changed kind. `draftably rm action.m3` removes an action, and `draftably mv`
renames the ID in each `answers=`, `phase` and `state` that uses it. In the editor, the
Inspector's Kind field sets a message's kind and turns a self-message into an action.

In the editor, with a message selected, Tab adds a message after it and Shift Tab adds one
before it. The new message is selected with the caret in its label, and Enter gives the keys
back to the drawing. Its ID follows the file's numbering (`m8` after `m7`). Alt with the up or
down arrow moves a message one place, and it stays selected. A new message joins the phase of
the message above it. The editor refuses a move that puts a reply above the message it answers,
or that splits a phase, and says why. A selected call shows its replies in the accent color,
and a selected reply shows its call, with their activation bar.

### Activation bars

`layout root sequence activations=on` draws a bar on a participant's lifeline while it is at
work on a call. Bars are off by default. They need no line of their own: the drawing reads them
from each `message=call` and the reply that names it with `answers=`.

```draft
node app "Web app"
node api "Orders API"
node db "Database"
edge m1 app -> api "create order" message=call
edge m2 api -> db "insert order" message=call
edge m3 db -> api "order row" answers=m2
action m4 api "build the receipt"
edge m5 api -> app "order number" answers=m1
layout root sequence activations=on
```

- A bar opens on the participant that receives a call, at the call's row. It closes at the row
  of the reply that answers the call. With more than one such reply, it closes at the last.
- A call with no reply closes at the next message its participant sends to another
  participant. If it sends none, the bar is a short stub under the call.
- A participant that receives a call while one of its bars is open gets a second bar, a step
  to the right of the first.
- A message ends on the side of a bar, not on the lifeline. An action sits on its participant's
  bar. Labels and self-message loops keep clear of bars, so a file with bars can be a little wider.
- Only `message=call` opens a bar. A plain message, a send, and a call a participant sends to
  itself open none.
- The key gets a row for the bar. With `activations=off`, or without the word, the file draws
  exactly as it did before.
- In the editor, with nothing selected, the Inspector's Activation bars switch writes the word
  to the layout line.

`note "text" near=m1` anchors a note to a message. Like every note, it moves no lane and no row.

```draft
node user "User"
node app "Web app"
edge m1 user -> app "sign in"
edge m2 app -> user "welcome" kind=async
note "Sent over TLS only." near=m1 side=left
note "The session lasts 15 minutes." near=m2
layout root sequence
```

- `side=right` (the default) and `side=left` put the note in the margin past the outer lanes,
  level with the row. The panel grows round the note. Two notes that would touch stack down the
  margin in row order. A note on a message in a phase stays inside that phase's band, and
  the band grows to hold its notes.
- `side=above` and `side=below` put the note next to the row, at the first clear spot along it.
  Rows are close together, so a clear spot often does not exist. `check` then warns
  (`note-overlap`); use a side margin.

Outside a sequence, a message ID in `near=` is an error. If a node and a message share an ID, the
note goes beside the node.

## Timelines

A timeline places things on a real date axis: when each bug arrived and when it was fixed, a
roadmap, a release history, an incident. Equal time takes equal width. A timeline is a group like
any other, so it sits in the same drawing as boxes, code and lines, and lines join its rows to them.

```draft
group history "Bug history"
layout history timeline today=2025-11-23

group open "Still open" in=history color=red
group fixed "Fixed" in=history color=teal
milestone v2 "v2.0.0" at=2025-11-03 in=history

node b6 "Mixed number comparison fails" in=open key=B6 from=2025-02-27 to=open detail="#142"
node c2 "Divide by zero returned NaN" in=fixed key=C2 from=?2025-11-03 to=2025-11-16 steps=2025-11-04 end-label="#538"

node planner "Query planner"
edge fix c2 -> planner "fixed by"
```

**Try it:** add `zoom=2025-11-03..2025-11-23` to the layout line. The fixed band moves to a detail
panel about 19 times wider per day, under an overview with the window shaded.

Pick `timeline` when elapsed time matters: how long, how far apart, what overlapped. Pick
`sequence` when only the order of messages matters, and `scale=ordinal` (below) for a history
where the order of dates matters more than the gaps between them.

### What each mark means

| Mark                                               | Means                             | Written as                                |
| -------------------------------------------------- | --------------------------------- | ----------------------------------------- |
| Bar with a ring at the left and a dot at the right | A span with a known start and end | `from=DATE to=DATE`                       |
| Bar ending in an arrowhead at Today                | Still going                       | `to=open`, with `today=` on the layout    |
| Dotted lead-in with a chevron                      | Began some time before this date  | `from=?DATE`                              |
| Hollow circles on a bar                            | Partial steps                     | `steps=DATE,DATE`                         |
| Solid part over a lighter track                    | How much is done                  | `progress=40`                             |
| Dot with a hollow center                           | One day, a point in time          | `at=DATE`                                 |
| Dashed rule with a tag above the axis              | A release or other milestone      | `milestone id "v2" at=DATE`               |
| Pale wash with a tag above the axis                | A period, such as a freeze        | `milestone id "Freeze" from=DATE to=DATE` |
| Dark solid rule                                    | Today                             | `today=DATE`                              |
| Elbow arrow between two rows                       | This, then that                   | `edge e a -> b` between rows              |

The legend under the timeline lists only the marks the drawing uses.

### Rows

Each node in the timeline is a row: `at=DATE` for a point, or `from=DATE to=DATE` for a span. Dates
are `YYYY-MM-DD`.

- `to=+3d`, `to=+2w` or `to=+1m` ends a span by duration from `from=`. A month keeps the day of the
  month (January 31 plus one month is February 28).
- `key=` adds an ID column, bold in the row's color. `detail=` adds a second line under the name.
  `tag=` adds a column after the name, such as an owner or a platform.
- `end-label=` puts text beside the end, such as the fixing PR. `start-label=` puts text at the
  start: above a bar, or to the left of a point. The words `date` and `duration` print the date or
  the span's length for you: `end-label=duration` gives "3 weeks", and an open span adds "so far"
  ("2 months so far").
- A span too short to show as a bar (one day on a long axis) draws as a point.

### Bands and color

- A group directly inside a timeline is a band. Its title heads its rows, and its color is its rows'
  default. Bands with `color=auto` take blue, teal, orange, violet, rose, green, amber and red in
  turn. A row's own `color=` wins.
- Rows keep file order. `order <timeline> band1 band2` orders the bands, and `order <band> row1
row2` the rows in one band.
- `headers="Workstream|Owner"` on the layout line heads the name column and the tag column.
- Bars keep 3:1 contrast and band titles 4.5:1 on the page or the group that holds the timeline,
  in every theme.

### Milestones and periods

- `milestone id "v2.0.0" at=DATE in=<timeline>` draws a dashed rule through every band, with its
  tag above the axis.
- `milestone id "Code freeze" from=DATE to=DATE in=<timeline>` shades a period through every band.
- Tags that would touch move up a rail. A milestone takes no row, so a line cannot end on one. To
  connect a release, write it as a point row (`at=`) in a band of its own.
- `today=DATE` draws Today's rule and ends `to=open` spans. Give a fixed date, so the drawing is
  the same every time it renders.

### The axis: zoom and ordinal scale

- Ticks (days, weeks, months, quarters or years) come from the span and the width, so their labels
  never collide. `width=` sets the axis width (880 by default).
- `zoom=START..END` adds a detail panel for a crowded stretch. A band whose dates all fall in the
  window moves to the detail panel, under an overview of the whole history with the window shaded.
  The detail heading states how much wider it is.
- `scale=ordinal` gives every distinct date one equal step and labels each gap with its length
  ("8 years"). Use it for an event history, as a Mermaid `timeline` draws one. Years written as
  January 1st read as years.

### Lines

- A line from a row to something outside the timeline is routed like any other line. A row's box
  spans the whole timeline, so the line leaves past every bar and label.
- A line between two rows of one timeline draws on the chart: from the first row's end, down or up
  to the second row, then across into its start. Its label sits beside the arrow, clear of other
  arrows and marks.

### From Mermaid

`draftably import plan.mmd` and `draftably migrate` convert Mermaid `gantt` and `timeline` charts to
native timelines, and the `@draftably/mermaid` drop-in draws them with Draftably.

| Mermaid                                         | Native                                                                 |
| ----------------------------------------------- | ---------------------------------------------------------------------- |
| `section Build`                                 | A band                                                                 |
| `Task :a1, 2025-01-06, 10d`                     | A row with the dates Mermaid computed (`excludes` and `after` applied) |
| `after a1`                                      | The same dates, and a drawn arrow from `a1`                            |
| `done` · `crit` · `active`                      | `progress=100` · `color=red` · not drawn                               |
| `:milestone`                                    | A point row (`at=`) on the day Mermaid centers it                      |
| `:vert`                                         | A milestone rule                                                       |
| `timeline` periods (`2004 : Facebook : Google`) | `scale=ordinal`, one point row per event                               |

A Mermaid timeline whose periods are not dates (`Industry 4.0`) stays Mermaid: write each period as
a year, `YYYY-MM` or `YYYY-MM-DD` to convert it. Times of day round to whole days, and
`axisFormat` and `tickInterval` give way to the native ticks.

### What check reports

- A node in a timeline with no date, a date that is not a real `YYYY-MM-DD` day, a span that ends
  before it starts, `steps=` outside its span, and `to=open` without `today=`.
- A date on a node outside a timeline, and a band with no rows.
- `near`, `nudge`, `stay`, `pin`, `size` and `align` on a row: dates place it.
- A timeline under `layout root lanes` or `layout root sequence`, and `compare` on a file with a
  timeline.

In the viewer, rows and bands select but don't drag. Drag the timeline's frame to move the whole
timeline, and double-click a row or band title to rename it.

## Cells

Cells draw a group as one object made of parts that touch, such as the fields of a record or the
parts of a request.

```draft
group req "Request" color=slate
layout req cells
node method "Method" in=req
node path "Path" in=req
node body "Body" in=req
```

**Try it:** change the layout line to `layout req cells columns=2`. The cells become a grid with two
columns, and Body starts a second row.

Cells also pack a list: a group of boxes with no edges of their own, such as shipped items or
follow-ups. As a `row` such a group runs wide and fills the drawing with white space; as
`cells columns=2` it is a compact grid, and edges go to the group. `check` notes `pack-cells` for
a row or column of three or more such boxes that is over 2.5 times longer than it is deep.

### Cells reference

`layout group cells` draws a group as one object made of parts, like the parts of a request in
order. The group's nodes are its cells: they touch and share borders, in declaration order (or the
group's `order` line), under a band that holds the group's title. There is no gap and no inset.

```draft
node client "Agent loop" color=blue
group req "Request" color=slate
layout req cells
node sys "System prompt" in=req
node tools "Tool definitions" in=req
node hist "Conversation so far" in=req
node cp "cache point" in=req shape=marker
node turn "New user turn" in=req color=amber shade=200
node cache "Prompt cache" color=violet
edge build client -> sys "assembles"
edge hit cache -> cp "cached prefix"
```

- Cells form one row by default; `direction=down` makes one column. Every cell in a row has the
  row's height; every cell in a column has the column's width.
- `columns=N` makes a grid, such as a table: cells fill each row of N columns in order. Each
  column is as wide as its widest cell. `span=N` on a cell covers N columns; a cell that does not
  fit the rest of its row starts the next row. A spanning cell wider than its columns widens the
  last of them.
- A cell is as wide as its title on one line, from 64 to 240 pixels, and wraps past that. A
  `size` line sets it exactly. A title band wider than the cells stretches the last cell.
- A cell has no color of its own unless it names one, so the band carries the group's color.
- `shape=marker` marks a seam, such as a cache point. It takes no room: a bar in the theme's text
  color cuts the object, title band included, before the next cell, and its label sits above.
  Lines reach a marker from below.
- Lines can start or end at any cell. A line meets a cell on a side that lies on the group's
  outline, facing the line's other end; a cell's top faces the title band, so it is never used.
  A cell with no such side, inside a grid, is reached across the cells in the way: the line
  enters the outline facing its other end, is drawn over the cells, and ends with a dot at the
  cell. `from=` and `to=` still choose a side.
- A marker needs one row or one column: it cannot cut a grid.
- A cell stays in its place. `near`, `nudge`, `stay` and `pin` on a cell are reported and
  ignored; move the group instead, by its title band. An engine on the root moves the group as
  one block.
- In the Editor, dragging a cell and dropping it among the others reorders the group: it writes
  the group's `order` line. A marker keeps its place before the cell it preceded. The Inspector's
  **Span** field writes `span=`.
- Cells are nodes, so colors, links, `count=` and change marks work on them.

For a table of a database entity, use [Database tables](#database-tables): a group body is
shorter, and it draws keys, types and crow's feet.

### Byte and bit layouts

`unit=byte` or `unit=bit` on a cells layout draws an on-disk or on-the-wire structure, like the
figures in the PNG spec or an RFC packet header. Every column is one unit of the same width, so a
field's width is its size.

```draft
group chunk "PNG chunk" color=teal
layout chunk cells unit=byte columns=8
node chunk.length "Length" in=chunk span=4
node chunk.type "Chunk type" in=chunk span=4
node chunk.data "Chunk data" in=chunk span=var
node chunk.crc "CRC" in=chunk span=4
```

- `columns=` sets the units in each row: 16 by default for bytes, 32 for bits. `span=N` is the
  field's size in units; a field without one is one unit.
- A field longer than the rest of its row runs on into the next rows. Its title sits in its
  longest piece; the other pieces show it after an ellipsis.
- `span=var` is a field of variable length. It fills the rest of its row, or a whole row, and its
  sides are drawn broken.
- A ruler numbers the units between the title band and the first row. `ruler=off` hides it.
- `unit-width=` sets the width of one unit in pixels: 48 for bytes and 24 for bits by default.
  Titles wrap to fit their field, so give one-bit flags short titles.
- Markers do not apply to byte or bit layouts.

## Database tables

A group's `<<TAG` body lists its members, one per line, and `layout group table` draws them as a
database table: a key glyph, the column name, and the type in a muted column at the right.

```draft
group orgs "orgs" color=teal <<T
  id    uuid  pk
  name  text  nn
T
layout orgs table

group users "users" color=blue <<T
  id      uuid  pk
  email   text  uk nn
  org_id  uuid  fk -> orgs.id
T
layout users table
```

**Try it:** add `+ plan  text` as a new line in the orgs body. The row draws as added.

- A row is `name  type  [pk|fk|uk|nn]…  [-> table.column]`. The name is the first word. The type
  is every word after it up to the first mark or `->`, so `timestamp with time zone` is one type.
  With two or more spaces (or a tab) between columns, the third column holds only marks and `->`,
  so `check` reports a misspelt mark there. Blank lines and lines that start with `#` are skipped.
- `pk` draws a key and `fk` (or a `->`) draws a link in the glyph column. `uk` and `nn` follow the
  type, as `text uk nn`.
- Each row is an ordinary node with the id `table.name`, such as `users.org_id`. `edge`,
  `note near=` and `state` accept it, and a `size` line sets its size.
- A leading `+`, `-` or `~` and a space is a change mark on that row, as on a statement.
- `-> orgs.id` draws a line from the row to the row it names, with `tail=many head=one`: many rows
  here to one there. Its id is the row's id and `.fk`, as `users.org_id.fk`, since a node and an
  edge never share an id. `check` reports a `->` to a node that does not exist.
- A written `edge` between the same two rows, either way round, replaces that line. Use it for a
  label or other ends:
  `edge member users.org_id -> orgs.id tail=zero-or-many head=one "belongs to"`.
- A table is a one-column [cells](#cells) group, so a line meets a row on its left or right side,
  rows stay in their place, and dragging a row among the others writes an `order` line.
- In the Editor, a row and the line its `->` draws are read-only: edit the body in the source.
  Deleting the whole table works.
- A group body works without `layout group table`; its members then draw as plain boxes, laid out
  by the group's layout.

## Mind maps

A mind map is plain nodes and edges with one layout line. The root topic sits in the middle, and
its branches spread out to the left and right, balanced by size.

```draft
node launch "Launch 1.0"
node mk "Marketing"
node blog "Blog post"
node hn "Show HN"
node eng "Engineering"
node docs "Docs site"

edge b1 launch -> mk
edge b2 mk -> blog
edge b3 mk -> hn
edge b4 launch -> eng
edge b5 eng -> docs

layout root mindmap root=launch
```

**Try it:** add `color=rose` to `eng`. Engineering and its topics change from their given color to
rose, and the other branch keeps its color.

- **Branches:** an edge with no `kind=`, `head=`, `tail=` or `directed=` is a branch line. It may
  have a label, which draws on the line. The tree follows branch lines forward from `root=`.
  Branch lines draw with no arrowhead.
- **Colors:** each first-level topic takes the next color family in turn, and the topics under it
  draw as pale cards of the same family. A topic with `color=` keeps it, and the topics under it
  take it. The root keeps the neutral surface. Branch colors need no `legend` row.
- **Cross-links:** an edge with `kind=` or an end, or one more edge into a topic that already has
  a branch, draws as written but does not move the topics. A label alone never makes a
  cross-link: give a second line `kind=async` so it cannot become the branch. An edge to an object outside the map
  is a normal edge.
- **Off the tree:** a topic that no branch line reaches from the root sits past the outermost
  topics, on the side of the topic it links to. A topic with no link to the tree sits below the
  map.
- **Groups:** `layout g mindmap root=id` draws a mind map inside group `g`, so a map can sit in a
  larger drawing. The root must be a member of `g`. The topics are the scope's own members: a
  group in a map is one topic, and an edge to something inside it is a normal edge.

`check` reports a mind map with no `root=`, and a `root=` that names no node.

## Org charts

An org chart is plain nodes and edges with one layout line. The person named by `root=` sits at
the top. Each manager's reports hang below on one bus: a stem from the middle of the manager, one
bar, and a drop to each report. People at one level line up.

```draft
node ceo "Dana Ruiz\nCEO"
node ea "Sam Ito\nExecutive assistant" role=assistant
node cto "Priya Nair\nCTO" color=blue
node cfo "Hannah Kim\nCFO" color=amber
node sec "Head of Security" color=blue role=vacant
node web "Noah Fox\nEM, Web" color=blue
node web1 "Sara Diaz\nEngineer" color=blue
node web2 "Omar Aziz\nEngineer" color=blue
node web3 "Lena Vogt\nEngineer" color=blue

edge r1 ceo -> ea
edge r2 ceo -> cto
edge r3 ceo -> cfo
edge r4 cto -> sec
edge r5 cto -> web
edge r6 web -> web1
edge r7 web -> web2
edge r8 web -> web3

layout root orgchart root=ceo
```

**Try it:** add `leaves=stack` to the layout line. The three engineers move from a row into a
column right of Noah's stem, and the chart gets narrower.

- **Reporting lines:** an edge with no `kind=`, `head=`, `tail=` or `directed=` is a reporting
  line. It may have a label, such as `"interim"`, which draws on the line. The tree follows
  reporting lines down from `root=`. They draw with no arrowhead.
  Put a person's name on the first line of their node label and the title after `\n`.
- **Leaves:** a manager whose reports have no reports of their own can stack them.
  `leaves=stack` puts them in one column right of the stem, `leaves=split` in two columns either
  side of it (for three or more), and `leaves=row` keeps them side by side. The default,
  `leaves=auto`, keeps rows until the chart is wider than `fit=` asks for (2:1 without `fit=`),
  then stacks the widest rows first.
- **Assistants:** `role=assistant` on a report with no reports of its own places it beside the
  manager's stem, above the other reports.
- **Open roles:** `role=vacant` draws a dashed outline, a pale card and faded text. A label with
  one line gets "Open role" as its second line. It works in any layout, not only an org chart.
- **Dotted lines:** an edge with `kind=`, or one more edge into a person who already has a
  manager, draws as written but moves no one. A label alone does not make a dotted line. Write a dotted-line report as
  `edge dot pm -> web "partners with" kind=async`, and add a `legend line dashed` row for it.
- **Off the tree:** a person that no reporting line reaches from the root sits in a row below the
  chart.
- **Groups:** `layout g orgchart root=id` draws an org chart inside group `g`. The root must be a
  member of `g`. An org chart always reads down, so it takes no `direction=`.

`check` reports an org chart with no `root=`, a `root=` that names no node, and a `role=` other
than `assistant` or `vacant`.

## Change marks

To show what changed between two versions, write one file and mark the lines that differ, as in a
diff. A mark is one character before `node`, `group` or `edge`:

```draft
node api "API gateway"
~node orders "Orders service" was="Orders"
+node refunds "Refunds"
-node hook "Legacy webhook"
.node audit "Audit log"
+edge refund orders -> refunds "refund"
-edge notify api -> hook "notify"
```

| Mark | Meaning                      | Drawn as                                                                        |
| ---- | ---------------------------- | ------------------------------------------------------------------------------- |
| `+`  | Added                        | Pale green fill, strong green border; green line                                |
| `~`  | Changed                      | Pale amber fill, strong amber border; amber line                                |
| `-`  | Removed                      | Paler red fill, dashed red border, a − disc on the corner; title stays readable |
| `.`  | Unchanged, shown for context | Neutral and faded                                                               |

`config strike-removed=on` also strikes each removed title through.

`draftably compare before.draft after.draft` writes these marks for you. It matches nodes,
groups and edges by ID, prints the newer file with `+` and `~` on its new and changed lines, and
puts each removed declaration back, marked `-`, after the line that preceded it in the older file.
It also prints the size of the change, such as `3 added, 1 changed, 2 removed.`, on stderr, so
stdout stays the file. A node that moved to another container, or an edge that now joins
different objects, becomes two declarations: the old one removed under the ID `<id>-was` and the
new one added. The lines of a moved node are split the same way. Each panel then draws its own
version, and the merged drawing shows the move. A group that moved keeps one position, so both
panels draw it in its new container; `compare` names those groups on stderr. A tool that generates
diagrams only has to write two plain files.

Every changed attribute marks its line `~`. The file keeps the old values that a Before panel
can draw:

```draft
~node gate "Valid card?" shape=diamond was="Card OK?" was-shape=circle
~node web "Web worker" count=3 was-count=2
~edge dispatch gate -> web "create" was="start"
```

| Word           | Goes on                            | Records                                                                                          |
| -------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------ |
| `was="old"`    | `~node`, `~group`, `~edge`         | The label before the change.                                                                     |
| `was-shape=`   | `~node`                            | The shape before the change. Any shape but `marker`.                                             |
| `was-count=`   | `~node`                            | The count before the change. `was-count=1` is one box.                                           |
| `was-at=x,y`   | `~node`, `~group`, `node`, `group` | The top-left corner before the change, in the parent's content area as `pin` and `stay` give it. |
| `was-size=w,h` | `~node`, `node`                    | The width and height before the change.                                                          |

`check` refuses `was`, `was-shape` and `was-count` on a line with no `~` mark, and every was word on a `+` or `-` line. `was-at` and `was-size` are the exception: an old place or size is a change of layout only, so they also go on a line with no mark. Such an object is not changed. It draws its ghost, the legend counts it as `moved` or `resized` and not as `changed`, and the file is a diff, so it draws in change colors. A `~` line with `was-at` behaves as it did, counted under both. `compare` writes them for you. A timeline row or band takes none of them: its dates place it, so `check` refuses `was-at` and `was-size` there too.

`was-at=` and `was-size=` draw on the merged drawing itself, in the changed mark's amber, as a
dotted ghost of the old box. The ghost of a box that moved clear of where it was takes one
hairline, from the ghost to a dot on the box; a resize, or a ghost that overlaps its box, takes
none, since the pairing is already plain. An old corner outside the drawing's frame draws no
ghost: a dot on the box's side that faces it, a line straight out to the frame's edge, and a tick
there. The legend counts these as `moved` and `resized`, beside `changed`, which counts them
too. Like the other marks they move nothing, and the ghosts sit outside the drawing's bounds.

```draft
~node api "API" was-at=0,0
pin api x=320 y=0
~node db "Orders DB" was-size=164,56
size db width=240 height=80
```

`compare` writes `was-at=` when the older file has a `pin` or `stay` line for an object and the
newer one moved or dropped it, and `was-size=` when the older file has a `size` line with both
numbers that the newer one changed or dropped. A place only the newer file gives, or a
`height=auto` size, is on the `compare` report instead.

`compare` reports everything else with no old version on stderr, such as
`Changes with no old version to draw: a (color), layout root, participant order.` That list covers
other changed attributes, a shape change to or from a `marker`, statements other than
declarations, and participant order in a sequence. Both panels draw the new version of these, so
read a Before panel with that line. An image with panels carries the same list in small grey
text beside the Before label: `Drawn as new: a (color), layout root`.

Unmarked lines are unchanged, though one with `was-at=` or `was-size=` is unchanged but moved or resized. In panels it stays in both, since it exists in both, at the merged position; the ghost shows where it was, in each panel.

In a file with marks, color means change and nothing else. Unchanged shapes are drawn on the
theme's neutral surface, containers become quiet outlines, and unchanged lines turn grey, so only
the marked objects carry a hue. `color=` and `legend` lines are kept but not drawn; remove the
marks and the file draws in its own colors again. The green, amber and red come from the theme,
so every theme draws a diff in its own palette. Each mark also has a border weight, dash, fade
or strike, so it reads in grayscale too, and the legend is one row of the marks the file uses, each with how many objects carry it and then how many lines (`5 added · 5 lines`). Marks never move anything: the drawing
holds both versions at once, so unchanged objects stay where they are.

### Side by side

Add a `compare` line to draw the two versions as panels instead of one merged
drawing: `compare "main" "PR 123"` names them (`Before` and `After` by default). The old panel
leaves out `+` objects and draws the `was` values; the new panel leaves out `-` objects. Both
panels use the merged positions and the merged routes, so every unchanged object and line sits at
the same place in each. A changed shape takes the merged box, in the same place, and only the
lines that end on it take another path to reach its outline. `direction=right` sets the
panels side by side, so every row lines up across them; `direction=down` stacks them, so every
column lines up. Without it, the arrangement whose whole image comes closest to `aspect` (width
over height, 1.6 by default) wins: a wide flow usually stacks and a tall one sits side by side. Each panel takes
only the room its version needs along that axis, and a container that lost members in a panel
shrinks to fit the rest; no object moves, so the alignment holds. The canvas keeps
showing the merged drawing, where edits go; `inspect --svg` and exports draw the panels.

When a sequence's messages change order, the merged file holds the new order, and a `was-order`
line lists the old one:

```draft
layout root sequence
node user "Browser"
node api "API"
edge token api -> user "token"
edge login user -> api "login"
was-order login token
```

The new panel draws rows in file order. The old panel draws them in `was-order` order, with the
same lanes, and its phase bands follow its rows. A phase's members come from the `phase` line, so
a changed phase is on the `compare` report. List every message of the older version. `+` messages
aren't in the list, and they keep their own rows, so the old panel leaves a gap there. `check`
refuses `was-order` outside a sequence, a repeated message and a `+` message. It only warns on an
unknown or missing message, so a visual edit that adds or deletes a message leaves the file open;
a missing message stays on its new row in the old panel. Panels draw every note in the frame, so a
note on a message sits on no row in either panel, and no panel keeps a side margin for it.

## Emphasis states

One diagram often answers several questions: what the write path touches, what a request reads.
A `state` line names a way to draw the diagram: the objects and connections it lists are in
focus, and everything else fades.

```draft
node web "Web app"
node api "API"
node orders "Orders"
node payments "Payments"
node catalog "Catalog"
node cache "Cache"
node db "Database"
node queue "Event queue"
edge e1 web -> api
edge e2 api -> orders
edge e3 orders -> payments
edge e4 orders -> db
edge e5 api -> catalog
edge e6 catalog -> cache
edge publish orders -> queue
state write "Write path" web api orders payments db queue
state read "Read path" web api catalog cache
state events "Events" queue publish rest=plain
```

**Try it:** pick **Write path**, then **Read path**, in the State row over the drawing. The boxes
stay in place; only the focus changes. The Editor has the same row over its canvas.

The first word is the state's ID, then an optional label in quotes, then the IDs in focus:
nodes, groups (a group brings all its members) and connections. A connection between two
focused nodes is in focus too. A long state may continue on more lines with the same ID.

In focus, an object keeps its colors and draws a heavier border; a connection draws a heavier
line. Everything else fades to the theme's neutral surface, like a `.` context line, except the
containers that hold something in focus, so the context still reads. `rest=plain` leaves
everything else as it is, for a soft highlight; with nothing faded, focused objects take a ring
and focused connections a line in the theme's `secondary` accent. A state never moves anything:
every state of a file has the same layout. In a file with change marks, hue still means change;
a state only adds the heavier border or the fade.

`context=a,b,c` adds a middle tier: the IDs it lists draw as usual, neither in focus nor faded,
and so does a connection whose ends are both in focus or context. Use it to show one step of a
route inside the whole route: `state step2 "Charge" orders payments context=web,api,db`. Like
the focus list, it takes nodes, groups and connections, and a continued state adds to it.
Context only matters with `rest=dim`; with `rest=plain` nothing fades anyway.

`inspect --svg --state write` draws one state; without `--state`, the drawing has none.
`inspect --svg --states` (or `--png`) draws every state as its own labelled panel, in file
order, in a grid whose whole image comes closest to 1.6 wide per tall. Every object sits at the
same place in every panel, so the eye can jump between them.

In the Editor, a file with states shows a row of chips over the canvas: **All**, each state, and
**Grid**. A chip draws that state in place, and `[` and `]` step through them in file order.
**Grid** shows every state side by side, as `--states` draws them; click a panel to draw that
state. The state is part of the address (`?state=write`), so a link or a reload keeps it, but it
is never written to the file.

`chips=hidden` keeps a state off that list: no chip, no grid panel, no stop for `[` and `]`, and
no panel in `--states`. It is for a file that holds many states for a tool that steps through
them itself, such as one per step of a walkthrough. A hidden state is still a state:
`?state=` and `--state` draw it, and so does a host's `showState`. Edits work in any state, on faded objects too. `check`
reports an ID a state lists that the file does not declare. Deleting an object or connection in
the Editor takes it out of every state.

## Themes and colors

The file owns the diagram's appearance. A `theme` line picks a preset and may override its
diagram-wide values; `theme-color` lines change or add colors. Every value is optional: anything
not written comes from the preset, and a file with no `theme` line uses Drafting. On a dark page,
the viewer and the editor draw a Drafting file in Drafting's dark variant, with the same sizes:
with no `theme` line or with `theme drafting`, also with padding and font overrides. Another
theme, a `theme-color` line, or `canvas=`, `text=` or `connection=` on the `theme` line keeps the
file's colors on every page.

```draft
theme fieldnotes padding-x=18 padding-y=12 radius=3 title-font=serif annotation-font=sans
theme-color blue shade=500 fill="#405D48"
theme-color brand shade=100 fill="#EAF1ED" stroke="#9AB4A4" ink="#244431"
theme-color brand shade=800 fill="#244431" stroke="#244431" ink="#FFFFFF"
node context "Context" color=brand shade=100
node focus "Main step" color=brand shade=800
```

| Theme        | Character                                                                    | Titles     | Padding x / y |
| ------------ | ---------------------------------------------------------------------------- | ---------- | ------------- |
| `drafting`   | Navy ink on cool paper, drafting blue and marker gold. Compact. The default. | sans-serif | 12 / 20       |
| `fieldnotes` | Editorial: serif titles on warm paper, indigo and terracotta.                | serif      | 18 / 22       |
| `signal`     | Color-blind-safe Okabe–Ito hues on white, monospace connection labels.       | sans-serif | 16 / 20       |
| `ink`        | Sumi ink tones, indigo and a vermilion seal, generous padding.               | sans-serif | 22 / 26       |
| `blueprint`  | Dark: white lines on blueprint blue, cyan and yellow, monospace titles.      | monospace  | 16 / 20       |

`theme` attributes: `padding-x` and `padding-y` (4–48, the space between a node's edge and its
title), `radius` (0–24, rectangle corners), `title-font` and `annotation-font` (`sans`, `serif` or
`mono`), and `canvas`, `text` and `connection` colors. Colors are hex values in double quotes:
`#` outside quotes starts a comment.

Switching themes keeps rows and order, but it can move and resize boxes. Nodes are placed on slots
sized in Drafting (with the file's own overrides) and drawn at the theme's size in their slot,
centred along the reading direction
with each row keeping its top. A slot grows only where the theme's node is larger than the gap
around it can absorb, so rows and order always hold.

Padding and title type change node sizes and so the layout; colors and shades never move
anything. Choosing a theme in the Editor's **Appearance** menu rewrites the `theme` line, clears
the old preset's overrides and keeps your own `theme-color` families.

Titles wrap using width tables for the bundled fonts (Inter, Source Serif 4 and JetBrains Mono,
under the SIL Open Font License), so the compiler, the Editor and `inspect --svg` break every
title at the same place. A word too long for a line breaks where an identifier's parts meet
(`annotation` / `Commands`, `src/` / `viz/`), and a node without a `size` grows wider, up to twice
its default width, rather than break a word in the middle. Exported SVG files embed the fonts
they use.

A node title's first `\n` splits it into a name and a detail: `node gh "GitHub\nopen PRs, CI"`.
The name keeps the title type. The detail lines are 1px smaller, in the lighter annotation weight,
and in a muted ink: the theme's `muted` on a neutral node, or the family's ink moved toward its
fill on a colored one (at least 4.5:1). Later `\n` breaks start new detail lines. Group titles
and connection labels draw every line alike.

### Families and shades

Built-in families: `primary` and `secondary` (the theme's own accents),
`slate`, `stone`, `blue`, `sky`, `teal`, `mint`, `green`, `amber`, `orange`, `red`, `rose` and
`violet`. Each has shades `50 100 200 300 400 500 600 700 800 900 950`; lower numbers are lighter
and higher numbers darker in every theme, dark ones included. Shades 50–300 are pale fills with
dark text and 400–950 are fills with white text, each held to WCAG contrast targets (7:1 and
4.5:1). Warm families (`amber`, `orange`, and a theme accent of those hues) keep 400 and 500
bright with dark text, since a warm fill dark enough for white text turns brown; their 600 and
darker carry white text. A theme may tune a family's hue: Signal draws `green`, `orange`, `red`
and `rose` as Okabe–Ito's bluish green, orange, vermilion and reddish purple. A node that names a color without a shade uses 500; a group uses a quiet surface shade
(100, or 900 in Blueprint). Shade is chosen per object: `color=auto` inherits a group's family,
never its shade. A node with neither color nor shade uses the theme's neutral surface.

Drawing keeps an object apart from a container of its own family. A group inside a same-family
group steps one shade toward emphasis per level (100, 200, 300 in light themes; 900, 800, 700 in
Blueprint), so nested frames read as layers rather than one fill. A node in its container's
family with no `shade=` of its own is a member card: shade 50 on the frame's tint (950 in
Blueprint), with the family's outline and ink, so members stand apart from the frame by fill and
a group of them stays calm. This holds while the frame is a pale surface shade (300 or lighter;
700 or darker in Blueprint). A node that names a color keeps 500, so it can be the one strong
highlight. Any other node whose shade is within two steps of its container's moves three steps
past it. `check` notes a file with more than four
accent families (`many-colors`; `slate` and `stone` don't count) and a member that names its
container's family (`color-matches-container`).

`theme-color family shade=N fill= stroke= ink=` sets one shade (`shade` defaults to 500). For a
built-in family any of the three may be given and the rest come from the theme. A new family,
such as `brand`, defines each shade it uses with all three. Referencing a family or shade that is
not defined is an error on the referencing line. Each family and shade may be declared once.

### Legend

`legend family "meaning"` adds an entry to the diagram's key, in file order: a swatch of that
family (`shade=` picks one) and its meaning. With no `shade=`, the swatch draws what the
family's nodes draw: 500 when a node names the family, or the member card's 50 (950 in
Blueprint) when the family's nodes all inherit it from a group. `legend line dashed "meaning"` and
`legend line solid "meaning"` add a short line in that style and its meaning, for files whose
dashed lines say something. `head=` and `tail=` on a line row draw those [line ends](#line-ends),
as `legend line solid "many to one" tail=many head=one`. The viewer, `inspect --svg` and exports draw the key under the
drawing, left to right, and start a new row only when the next entry would pass the drawing's
width. Each family and shade, and each line style with its ends, may appear once. A legend never moves anything.

A key must explain everything it colors. `check` warns when a file has a legend and an accent
family in the drawing has no row (`legend-missing`; `slate` and `stone` need none), and when a
swatch's shade matches none of its family's nodes (`legend-shade`), such as the default 500 for
nodes drawn at `shade=200`. It notes a file that mixes dashed and solid lines with no
`legend line` row (`legend-lines`); in a sequence a dashed reply needs none.

```draft
group edge "Edge" color=blue
node api "API" in=edge
node db "Postgres" color=violet
edge save api -> db "write"
edge audit api -> db "audit" kind=async
legend blue "Public entry points"
legend violet "Data stores"
legend line solid "Request path"
legend line dashed "Background job"
```

## Layout engines

`layout scope engine=name` arranges a scope with one of the Editor's layout engines instead of a
built-in recipe. The engine runs from scratch each time the file compiles, so the result depends
only on the objects, their sizes and the connections, never on an earlier drawing. Adding an
object lays the scope out again.

A scope takes one `layout` line. Each line here is a separate choice:

- `layout root engine=compound-flow` arranges the whole drawing.
- `layout root engine=layered direction=down rank-gap=96 fold=auto` also sets the direction, the
  gap between ranks and folding.
- `layout services engine=grid` arranges only the group `services`.

### Choose an engine

Start with `compound-flow` if the drawing has groups, and `layered` if it has none. Change the
engine only when you can name what is wrong with the drawing.

| Engine            | Name in the Editor | Use it when                                                                                                                                                                             | Example                                                    |
| ----------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `compound-flow`   | Compound flow      | The drawing has groups and reads in one direction. It orders groups by all their connections and packs them tight. The first engine to try for groups.                                  | Web, service and data tiers                                |
| `layered`         | Layered + fold     | The drawing reads in one direction. It puts objects in ranks and reduces crossings. A long run folds into rows, and `fold=never` keeps one row. The first engine to try without groups. | A seven-step pipeline in a slide                           |
| `tree`            | Subtree tree       | Each object has one parent. It centers parents next to their children and gives each subtree its own space. `root=` names the top object.                                               | A tree of parts; for people, see [Org charts](#org-charts) |
| `grid`            | Soft grid          | Objects have few connections or none. It packs them into a block that follows `aspect`. Many lines take long routes through a grid.                                                     | Nine services with no lines between them                   |
| `boundary-align`  | Boundary alignment | Straight lines between groups matter more than size. It lines up connected objects across groups, so the groups move apart and the drawing grows.                                       | A few groups with many links between                       |
| `compound-spring` | Compound spring    | Packed groups read as a long strip, and you want a shape nearer a square. It relaxes groups by the connections of their members. It follows `aspect`.                                   | Groups for a page or a square slide                        |
| `flow`            | Directional flow   | You want a reading direction, but ranks look too rigid. Boxes keep the direction without a shared column.                                                                               | A data platform with many sources                          |
| `stress`          | Stress descent     | The drawing is a network with no main direction. It sets the distance between two objects from the number of lines on the path between them.                                            | Services that call each other                              |
| `force`           | Spring network     | Connected clusters should find their own shape, and a loose result is fine. It often leaves more space between objects.                                                                 | A map of related topics                                    |
| `tidy`            | Local tidy         | Ranks are close, but some lines are stretched. It shortens long lines and aligns neighbors. To tidy the current drawing instead, use **Tidy**. See [Layout tools](#layout-tools).       | A flow with one long line                                  |

`compound-flow`, `boundary-align` and `compound-spring` differ only when a scope holds groups.
Without groups, those three, `flow` and `tidy` often draw almost the same result, because each
starts from the same ranks. `stress` and `force` start there too, so they keep that order with
more space. If a change of engine does nothing, try another `direction`, `fold` on `layered`, or
`aspect` on `grid` or `compound-spring`.

This file has three groups. `compound-flow` packs them, and the lines from Auth and Jobs cross:

```draft
group web "Web"
group svc "Services"
group data "Data"
node ui "App" in=web
node cdn "CDN" in=web
node api "API" in=svc
node jobs "Jobs" in=svc
node auth "Auth" in=svc
node db "Postgres" in=data
node cache "Redis" in=data
edge e1 cdn -> ui
edge e2 ui -> api
edge e3 api -> auth
edge e4 api -> db
edge e5 auth -> cache
edge e6 jobs -> db
layout root engine=compound-flow
```

**Try it:** change `compound-flow` to `boundary-align`. The groups move apart, the crossing goes,
and the drawing gets larger.

To compare engines on your own file, run
`draftably vary diagram.draft --try engine=layered,tree,grid`, or select **Compare alternatives**
(**Alt E**) in the Editor. To set one in the Editor, select **Arrange** (**Alt L**), then **Exact
layout**. **Rebuild with** lists the engines by the names in the table. Choose one, select
**Preview rebuild**, then select **Keep** to write the `layout` line. Choose **Built-in recipe** to
remove an engine.

### Scopes and groups

An engine on `root` arranges everything, including the contents of groups. A group with its own
`layout` line keeps that recipe instead. An engine on a group arranges only that group. Groups
are then sized to fit their content, as with the built-in recipes, and `near`, `stay`, `pin` and
the other refinements apply on top of the engine's arrangement.

Under `compound-flow` or `layered` reading down, a group whose chain is at least 1.5 times as tall
as every other column folds into side-by-side columns, when that makes the drawing smaller.
`fold=never` on the `group` line keeps it in one column.

Under `compound-flow` or `layered`, groups are packed tight. Members of a group rank by the
connections between them, so a chain reads as a straight row or column in the reading direction.
They don't keep the drawing's global rank columns. The engine still decides their order across
each rank. A scope that holds groups is packed the same way. Every gap next to a group is the same
across the drawing: `group-gap`, widened up to 96px when more lines cross a gap, at 16px pitch
(the router's `edge-gap`).

### Engine settings

| Setting            | Values                   | Setting         | Values                |
| ------------------ | ------------------------ | --------------- | --------------------- |
| `direction`        | `auto\|right\|down`      | `edge-length`   | 20–260                |
| `node-gap`         | 4–160                    | `repulsion`     | 0–100                 |
| `rank-gap`         | 12–220                   | `flow-strength` | 0–100                 |
| `group-gap`        | 12–180                   | `alignment`     | 0–100                 |
| `boundary-pull`    | 0–100                    | `compactness`   | 0–100                 |
| `hierarchy-sweeps` | 1–4                      | `grid-strength` | 0–100                 |
| `ordering`         | `stable\|crossings`      | `fold`          | `auto\|never`         |
| `aspect`           | `1\|1.333\|1.6\|2\|0.75` | `root`          | a node ID, for `tree` |

`min-width` and `min-height` work as they do for the built-in recipes; `gap` does not apply.

### Feedback lines and ties

An edge with `constraint=false` is drawn and routed but takes no part in layout: it neither
ranks nor orders the objects it joins, as if it weren't there. Use it for a feedback edge (a
sync that refetches, a retry back to the start) that would otherwise pull its target's section
below its source.

A dashed edge (`kind=async`) ranks its target only when no solid edge goes to that target. A
solid edge already places the box, so a dashed side input such as "same shapes" or a progress
feed doesn't push it, or its group, past the boxes that call it. A dashed edge into a box that
only dashed edges reach, such as a queue's worker, still ranks it. This holds for the built-in
layouts; `engine=` recipes see every edge except `constraint=false` ones.

Where an engine has no reason from the connections to put one object before another, file order
decides, and a scope's `order` line overrides file order. Under `layered` without groups, the
order line holds within each rank unless reordering removes clearly more crossings. Ids never
matter: renaming an object doesn't move anything.

## Routing

One `routing` statement sets the router for every connection:

```text
routing edge-gap=24 clearance=12 corner-radius=0
```

Without a `routing` line, the router's defaults apply. A setting outside its range is an error
with the line number, such as `Expected crossing-penalty from 0 to 1200; got 2000.`

| Setting            | Menu name            | What it does                                                                                                                                                                                                                 | Default | Range  |
| ------------------ | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------ |
| `clearance`        | Shape clearance      | The hard distance in pixels a line keeps from boxes and from groups it does not enter.                                                                                                                                       | 10      | 4–30   |
| `standoff`         | —                    | The distance a line prefers when it runs alongside a box or a group border. `0` turns it off.                                                                                                                                | 20      | 0–40   |
| `port-gap`         | Port spacing         | The least space the router prefers between two line ends on one side of a box.                                                                                                                                               | 16      | 6–28   |
| `edge-gap`         | Parallel edge gap    | The space the router prefers between two parallel lines. Gaps next to groups widen by this step.                                                                                                                             | 16      | 4–48   |
| `bend-penalty`     | Bend cost            | The cost of each bend. Higher values give simpler routes with fewer bends.                                                                                                                                                   | 32      | 0–100  |
| `crossing-penalty` | Crossing cost        | The cost of each crossing. Higher values take a longer way round instead of a crossing.                                                                                                                                      | 360     | 0–1200 |
| `shared-penalty`   | Shared-path cost     | The cost of each pixel of a segment that another line also uses.                                                                                                                                                             | 8       | 0–20   |
| `parallel-penalty` | Lane separation cost | The cost of two parallel lines closer than `edge-gap`. Higher values keep lines apart.                                                                                                                                       | 18      | 0–60   |
| `port-stability`   | Keep previous sides  | The cost of moving a line's end to another side than the earlier drawing used. It never locks a side.                                                                                                                        | 20      | 0–150  |
| `fanout-penalty`   | Spread fan-out       | The cost of each extra line on a side that other lines use. Higher values spread branches over more sides.                                                                                                                   | 50      | 0–160  |
| `passes`           | Routing passes       | Routing passes: one first pass, then up to four passes that repair crossings and shared segments.                                                                                                                            | 3       | 1–5    |
| `corner-radius`    | Corner radius        | The radius of the rounded corners in pixels. `0` gives square corners.                                                                                                                                                       | 6       | 0–16   |
| `hops`             | —                    | `on` draws a small arc where one line crosses another: of each crossing pair the line with the greater id hops, up on a level run and right on an upright one. Labels placed for themselves keep off the arcs. Drawing only. | `off`   | on/off |

The router adds the costs to the route length in pixels and keeps the cheapest route. So
`bend-penalty=32` means the router accepts a route up to 32 pixels longer to remove one bend, and
`crossing-penalty=360` a route up to 360 pixels longer to remove one crossing.

`clearance` is a hard limit. `standoff` is a preference: a line comes closer only when no clearer
route exists. Only a group's title blocks its header band, so a line can enter a group straight
down beside the title.

Which setting to change for a problem:

- **Too many bends:** raise `bend-penalty`, for example to 64.
- **Lines cross:** raise `crossing-penalty`, for example to 900. See also
  [Fixing line crossings](#fixing-line-crossings). The Editor's **Fewer crossings**
  preset writes `crossing-penalty=900 shared-penalty=9 port-stability=10`.
- **Parallel lines too close together:** raise `edge-gap`, then `parallel-penalty`.
- **Lines too close to boxes:** raise `clearance` (a hard limit) or `standoff` (a preference).
- **Line ends bunched on one side of a box:** raise `port-gap`, then `fanout-penalty`.
- **Rounded corners not wanted:** set `corner-radius=0`.

This file asks for fewer bends and square corners. Remove the `routing` line to see the defaults:

```draft
node client "Client"
node gateway "Gateway"
node orders "Orders"
node billing "Billing"
edge e1 client -> gateway "request"
edge e2 gateway -> orders
edge e3 gateway -> billing
edge e4 client -> billing "invoice"
routing bend-penalty=64 crossing-penalty=900 corner-radius=0
```

In the Editor, select **Arrange** (**Alt L**), then **Exact routing**, for a slider for each
setting. **Connections** above it shows the crossings, bends and close lines of the current drawing.
A preset there previews until you select **Keep**. A slider writes the `routing` line.

When the root `layout` line declares `direction=right` or `direction=down`, a forward connection
between objects that layout places leaves its source's trailing side and enters its target's
leading side (bottom to top going down), turning in the gap between ranks. It uses another side
only when those are blocked. Connections inside a group with its own recipe are left to that recipe.

### Fixing line crossings

Layout and routing are heuristics: they remove most crossings but do not promise none. To fix a
crossing, change the source first, then compare the results. In this file, `web` connects to
`orders` and `mobile` to `accounts`, but the `services` group lists them the other way round, so
the two lines cross:

```draft
group apps "Apps"
group services "Services"
node web "Web" in=apps
node mobile "Mobile" in=apps
node accounts "Accounts" in=services
node orders "Orders" in=services
edge e1 web -> orders
edge e2 mobile -> accounts
layout root row
```

`draftably check --metrics` warns `Edges e1 and e2 cross.` and counts the crossings. Add
`order services orders accounts` to remove the crossing. The two lines then run straight.

Try these steps in order, and stop when the drawing reads well:

1. **Change the order.** The order of `node` lines, or a scope's `order` line, decides where a box
   goes when nothing else does. Put boxes in the same order as the boxes they connect to.
2. **Let the engine reorder.** On a `compound-flow` or `layered` engine, add `ordering=crossings`:
   `layout root engine=layered ordering=crossings`. In the Editor, the same setting is
   **Order within a stage** → **Reduce crossings** under **Arrange** → **Exact layout** →
   **Tidy**, which applies to small moves. A rebuild always reduces crossings.
3. **Move one box.** A `near` line with `side=` puts a box on the other side of its neighbor. A
   `pin` holds a box at an exact place. See [Refinements](#refinements).
4. **Choose the sides.** `from=` and `to=` on an `edge` line choose the sides a line leaves and
   enters.
5. **Route around it.** Raise `crossing-penalty` on the `routing` line, for example to 900. In the
   Editor, **Arrange** → **Connections** → **Fewer crossings** writes that line.

To compare more than one result at once:

- **In the Editor:** **Arrange** → **Connections** shows the crossings in the current drawing. Its
  **Compare** button draws routing candidates side by side, and **Compare alternatives** (**Alt E**)
  does the same for layout recipes. **Apply** writes the candidate's `routing` or `layout` line into
  the file. **Reroute** (**Alt R**) routes every line again without moving shapes. Undo steps back
  through the file's versions. See [Layout tools](#layout-tools).
- **From the command line:** `draftably vary diagram.draft` tries layouts and a router that avoids
  crossings harder. Its table has a `crossings` column and its contact sheet draws each variant.
  `--try crossing-penalty=360,900` or `--try ordering=stable,crossings` compares exact values.
  `--apply v1` writes the variant you chose. The `recommended` variant also weighs size, so read
  the `crossings` column. See [Layout variants](#layout-variants).

When a crossing remains:

- Some sets of connections cannot be drawn without a crossing. Keep the result with the fewest.
- A feedback line, such as a retry back to the start, can pull boxes out of order. Add
  `constraint=false` to its `edge` line so layout ignores it.
- A `route` line draws one line through the points you choose (see [Refinements](#refinements)).
  Use it last: it does not adapt as the drawing changes, though a soft one gives way.

### Portals and bundles

A node with `shape=portal` stands for something outside the drawing, such as a system a line leads
to that the diagram does not draw. Layout leaves it out, as it leaves out a `constraint=false` line,
so it never pulls a box out of place. Once the drawing is laid out, each portal sits just outside
its frame, on the side facing what it connects to, with room for its lines' labels; its lines are
routed with the rest. It is drawn with a broken outline. A portal sits at the top level of a flow,
and `near`, `stay`, `pin`, `nudge`, `order` and `align` do not move it (`check` says so as
`portal-placed`); `size` sets its size.

`routing bundle=3` runs three or more lines between one pair of ends as one trunk, labelled with
how many it carries (`3 flows`). `bundle a b "name"` names the trunk between `a` and `b`, and bundles
that pair whenever it has two or more lines, whatever `bundle=` says. The router routes every line
on its own; the trunk is the middle lane's route. In the viewer, pointing at, focusing or pressing a
trunk spreads it into those lanes, so each line can be selected; a selected line stands out of the
trunk. Double-clicking the trunk's label names it, which writes the `bundle` statement.

```draft
node crawler "Crawler"
node offsite "Offsite" shape=portal
edge a crawler -> offsite "warm fetch"
edge b crawler -> offsite "purge"
edge c offsite -> crawler "origin pull"
routing bundle=3
bundle crawler offsite "Edge sync"
```

## Refinements

Refinements adjust the automatic layout for one object. Positions are relative to the parent's
content area, not the whole canvas, so moving a group moves everything inside it.

```draft
node web "Web"
node orders "Orders"
node users "Users"
node cache "Cache"
edge e1 web -> orders
edge e2 web -> users
edge e3 users -> cache
order root web users orders
near cache users side=right gap=64
```

The `order` line puts Users above Orders. The `near` line keeps Cache to the right of Users.

**Try it:** change `side=right` to `side=above`. Cache moves above Users, and the drawing gets
narrower. Remove the `order` line, and Orders goes back above Users.

| Statement                                | Strength | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `near id ref side=right gap=28 offset=0` | soft     | Place next to a sibling, or next to something inside a sibling group: then beside that group, lined up with `ref`. `side=right\|left\|above\|below`, `gap=` 0–2000. `strength=required` enforces side and gap.                                                                                                                                                                                                                                                  |
| `nudge id dx=0 dy=0`                     | soft     | Offset from the automatic position.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `stay id x= y= weight=8`                 | soft     | Prefer this position; resists movement when content changes. `weight=` 1–100. Layout tools write these.                                                                                                                                                                                                                                                                                                                                                         |
| `pin id x= y=`                           | hard     | Exactly this position. Automatic layout never moves it.                                                                                                                                                                                                                                                                                                                                                                                                         |
| `size id width= height=`                 | —        | Exact node size: `width=` 40–1200, `height=` 24–1200. A title that does not fit is reported, not grown. A diamond stays square at the larger side. `height=auto` fits the title at that width, so the line survives label edits; `min-height=` (24–1200, with `height=auto` only) is a floor under that height, for a host that puts more than the title in the node. A width-only resize in the editor keeps both.                                             |
| `order scope id...`                      | soft     | Preferred order of a scope's children.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `align x\|y id...`                       | soft     | Align centers of siblings. `strength=required` locks them.                                                                                                                                                                                                                                                                                                                                                                                                      |
| `route id via=x1,y1;x2,y2`               | soft     | The points an edge's line passes through, in order, relative to the content area of the container that holds both its ends (the canvas for the root). Up to 40 points. A soft route gives way when a point lands inside a box or a group the line does not enter, or the router finds no way through it: the line is routed as if it had none, and `check` reports `route-gave-way` with the line. `strength=required` keeps the points whatever is in the way. |
| `label id at=0.4 offset=12`              | —        | Where an edge's label sits: `at` is a fraction of the drawn line's length from its source (0–1), `offset` a distance off the line (−2000–2000, default 0), positive to the left of the line's way (above a line running right). Other labels keep clear of it. A label more than half its height off its line takes a dotted leader back to it, and `check` reports `label-detached`.                                                                           |

Soft rules give way to keep siblings from overlapping. When one does, `check` reports it with its
line. Pins never move; conflicting pins are reported as errors.

In the Editor, double-clicking a line adds a bend, dragging a bend moves it, and double-clicking
a bend removes it; each writes the edge's `route` line, and **Reset bends** removes it. Dragging
a selected line's label (or any label with Alt held) writes its `label` line: the spot on the line
nearest where it was let go.

```draft
group svc "Services"
node api "API" in=svc
node db "Store" in=svc
node web "Web"
edge read api -> db "reads"
edge call web -> api "calls"
route read via=112,80
label call at=0.3 offset=-12
routing hops=on
```

## Command line

This page lists each command and explains how variants, conflicts and exports work. To learn a command by use, read the [CLI guide](https://draftably.dev/docs/cli).

The samples use the `draftably` command. Without a global install, write `npx draftably`
([Get started](https://draftably.dev/docs/get-started)). To run them, save this file as
`plan.draft`:

```draft
diagram "Plan"
group app "App"
node web "Web" in=app
node api "API" in=app
group data "Data"
node db "Database" in=data
node cache "Cache" in=data
edge e1 web -> api "calls"
edge e2 api -> db "reads"
edge e3 api -> cache "checks"
```

```bash
draftably check plan.draft                 # errors, diagnostics, conflicts; exit 1 on errors
draftably check plan.draft --hints         # also: how far each refinement moved its target
draftably check . --quiet                  # every .draft in a folder (or several files); no info notes
draftably format plan.draft                # print formatted source (--write to save)
draftably format plan.draft --drop-stale --write  # also drop refinements that no longer hold
draftably inspect plan.draft               # canonical node and route geometry as JSON
draftably inspect plan.draft --svg > plan.svg
draftably inspect plan.draft --png plan.png --scale 2
draftably compare plan.draft new.draft     # one file with + - ~ marks (--write, --svg)
draftably extract plan.png                 # print the source embedded in a PNG or SVG export
draftably set plan.draft api label="Public API" color=teal  # change a declaration by id (key= removes)
draftably mv plan.draft cache store        # rename an id everywhere
draftably rm plan.draft store              # remove it with its edges, refinements and state mentions
draftably vary plan.draft                  # layout variants: contact sheet, metrics, ranking
draftably vary plan.draft --apply v1       # write variant v1 into the file
draftably open plan.draft                  # serve the Editor for this file
draftably open                             # start page for the current folder's diagrams
draftably open --status                    # running editors: URL, folder, version (open reuses one)
draftably vary --help                      # any command's options; --version for the version
draftably skill install                    # agent skill into ./.claude/skills/draftably
draftably docs legend                      # one section of this guide; docs alone lists them
draftably icons database                   # icon names for icon= that match a word
```

`compare` needs a second version of the file, here `new.draft`.

`check`, `format`, `inspect`, `compare` and `open` also take a PNG or SVG export in place of a
`.draft` file, and read the source embedded in it. `open` writes that source to a `.draft` beside
the image first. `extract --write plan.draft` saves the source instead of printing it. `extract`
exits 1 when the image carries no source.

### open

`open` serves a folder: the current folder, the folder you name, or the current folder around
the file you name. Without a file, the Editor starts on a page that lists every `.draft` file in
the folder (skipping dot folders and `node_modules`), creates a new one, or opens an example. Each
file opens at `?file=path/in/folder.draft`, so links and reloads keep it.

`open` watches the open file. Edits made in another program appear in the Editor at once. If the
source becomes invalid, the Editor keeps the last valid drawing and shows the error line.

### inspect

`--png <file>` on `inspect` or `compare` saves a PNG at `--scale` times the SVG's size (2 by
default) and prints its size in pixels. `--max-width <px>` lowers the scale so the image is at
most that wide. The CLI draws the PNG itself with the bundled fonts, so it needs no browser.

`inspect` uses the Editor's own router and the same font tables, so its geometry matches the
Editor. `inspect --svg` draws with the file's theme and embeds its fonts.

### skill

`skill install` copies the [agent skill](https://draftably.dev/docs/agent-skill), which
teaches coding agents to write and check `.draft` files. `--global` installs it under
`~/.claude/skills`, `--dir` names another skills folder, and `--force` replaces an existing copy.
`npx skills add byronwall/draftably` installs the same skill from the repository.

### Source in exported images

`inspect --png`, `inspect --svg`, `compare --png` and `compare --svg` embed the formatted source,
and the Editor's PNG and SVG exports embed the open file's source. Each `src=` code node's file is
inlined as a body, so the embedded source draws on its own. A `compare` export embeds the
marked file, so both versions come back. `--no-source`, or the checkbox in the Editor's export
dialog, leaves it out. Dropping or pasting an image with source into the Editor opens it as a new
scratch diagram. The format is stable, so other tools can read it:

- **PNG:** an `iTXt` chunk with keyword `draftably`. Its text is the UTF-8 source, with the
  compression flag set to 1 (zlib) or 0 (none); readers accept both. A `tEXt` chunk with keyword
  `draftably-version` names the draftably version that drew it. Both sit before `IEND`. The
  chunks do not change the pixels.
- **SVG:** a `<metadata id="draftably-source" data-draftably-version="…">` element inside the root
  `<svg>`, holding the XML-escaped source.
- **PDF:** `draftably pdf` attaches each file's formatted source as an embedded file (the
  catalog's `EmbeddedFiles` name tree) named after the file, such as `checkout.draft`, with the
  diagram's title as its description. `check`, `extract` and `open` read every attachment whose
  name ends in `.draft`; `diagrams.pdf#checkout.draft` names one.

Hosts that recompress images drop the PNG chunk. [Save, share and reopen](https://draftably.dev/docs/saving)
has more on this.

### Layout variants

`vary` tries other `layout` and `routing` lines for a file, draws each one as the CLI does, and
ranks them against the file as it is. It reads the diagram's shape (groups, the longest chain of
connections, a tree with one start, long connection labels) and tries the engines and settings
that suit it: `compound-flow` for groups and `layered` without, in both reading directions,
`ordering=crossings`, `flow` for a long chain, `tree` for a tree, a wider `rank-gap` for long
labels, and a router that avoids crossings harder. Files whose root uses `lanes`, `sequence` or
`cells` get routing variants only.

Here is `plan.draft` after the `set`, `mv` and `rm` samples above:

```text
$ draftably vary plan.draft
5 variants tried (3 kept). Sheet: plan.vary/contact-sheet.png
id  change               crossings  bends   size            warnings  moved  notes
v0  current              0          2       578×359         0
v1  compound-flow down   0          0 (-2)  292×539 (-24%)  0         162px  recommended, smallest, fewest bends
v2  compound-flow right  0          0 (-2)  810×254 (-1%)   0         169px  fewest bends
v3  data frame=soft      0          2       540×387 (+1%)   0         29px   least moved
v1: 2 groups, reading down.
v2: 2 groups, reading right.
v3: fewer containers: soften group data.
Recommended: v1. Apply: draftably vary plan.draft --apply v1
```

- Output goes to `<name>.vary/` beside the file, or to `--out <folder>`: `contact-sheet.png`
  with every variant as a labeled tile, `v0.png` (the file as it is), `v1.png` and on, and
  `variants.json`. Each PNG embeds its variant's source.
- **Metrics:** crossings, bends, canvas size, the warnings `check` would print (plus `soft-split`
  notes, since a soft group drawn in pieces no longer reads as one group), and `moved`, the
  mean distance a box moved from where the file draws it. Changes from `v0` show in brackets.
- **Ranking:** variants that draw the same picture as an earlier one are dropped. A variant
  counts as better than the file when it has fewer warnings and no more crossings, or when it
  has no more warnings, crossings or area and less of one; those come first. Among them, a
  variant that removes at least two bends and half of them, no wider (within 5%), or one that
  takes at most 85% of the area with no more bends and shorter lines, comes first even when its
  aspect is farther from `--fit`. Then fewest warnings, crossings, area and bends.
  `fit-direction` does not count as a warning here: the aspect already ranks it. `--limit N` keeps
  N (default 4, up to 12). The run is deterministic: the same file gives the same variants.
- **Recommended** is the first variant better than the file, or `v0` when none is.
- **From the file itself**, the suggestions also try:
  - for one unbranched chain through groups, `compound-flow right`, which draws it as one
    straight line;
  - dropping the refinement lines `check` blames for drawing conflicts, so layout places those
    objects (`no line 15`);
  - for a file with change marks or a `compare` line, panels side by side and stacked;
  - fewer containers: `frame=soft` on leaf groups, then also on groups whose members span more
    than one rank, never on the group that holds most of the drawing. Only groups with no
    `layout` or position lines of their own qualify, so applying one changes only `group`
    lines;
  - cells for a list: a group of three or more plain boxes, none of which an edge starts or ends
    on, packs into `layout groupId cells columns=2` (`done cells columns=2`). Edges still reach
    the group.
- `--try key=a,b` tries exactly those values instead of suggesting, in order, and keeps every
  one. A second `--try` makes a grid (12 variants at most), with the first axis varying fastest.
  `--try key` alone uses the steps the Editor's **Compare** offers (`rank-gap` → 28, 52, 88). Keys
  are `engine`, `direction`, the engine settings in [Layout engines](#layout-engines) and the
  settings in [Routing](#routing). An engine setting on a scope with a built-in recipe also sets
  the engine: the scope's own, else `compound-flow` with groups or `layered` without.
- `--grid` tries `layered`, `compound-flow` and `flow`, plus `tree` for a tree with one start,
  each reading right and then down. Sweeps keep a variant that draws the same picture as an
  earlier one and tag it `same as v1`, so a setting with no effect shows. On a `lanes` root,
  `--grid` and `--try engine=…` try engines while `v0` keeps the lanes, so lanes are one more
  option to compare.
- `--budget 60s` (or `2m`, `5000ms`) stops trying new variants after that long and ranks the
  ones found; the table says how many were left. Each variant prints a line to stderr as it
  finishes, with its crossings, size and time, so a long run shows its progress.
- `--fit wide|slide|square|page|tall` aims for an image shape (aspect 2, 1.78, 1, 0.77, 0.6).
  It changes what is tried (the matching direction first, and the engine's `aspect` with
  folding) and what ranks first: closeness to the shape comes right after warnings. A variant
  then counts as better when it fits the shape better and grows by at most half; more growth
  is empty space, not a better fit. With `--fit` the
  table adds an `aspect` column.
- `--prefer fewer-crossings|compact|stable` sets the order after warnings: crossings then area
  (the default), area then crossings, or the least movement from the current drawing.
- `--from <id>` searches around a variant of the last run: that variant as it was, the other
  direction, the other rank ordering and folding, `rank-gap`, `node-gap` and `group-gap` one
  step either way, and two router settings. Each keeps the variant's own edits, so the loop is:
  `vary`, look, `vary --from v2`, look, `vary --apply v1`.
- `--scope <group>` varies that group's `layout` line instead of the root's. The suggestions
  then use the group's own shape, and routing (which is the whole file's) stays as it is.
- `--json` prints `variants.json`: for each variant its id, title, reason, the exact lines it
  changes (`before` and `after`), its edits and metrics.
- `--apply <id>` writes that variant from the last run into the file and prints the lines it
  changed; `--apply best` takes the recommended one. It changes only those lines and keeps
  comments, IDs and refinements. An engine that replaces a built-in recipe drops the recipe and
  its `gap`. It then checks the file. It refuses when the file changed since the run.

### Drawing conflicts

`check` also measures the drawing and reports conflicts as warnings. Layout and routing avoid
them on their own, so a conflict usually comes from a refinement. Each warning ends with its
rule:

| Rule                 | Meaning                                                                                                                                                                                               |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `edge-through-node`  | A line runs through a box that is not one of its ends.                                                                                                                                                |
| `edge-through-title` | A line crosses a group's title.                                                                                                                                                                       |
| `node-overlap`       | Two boxes overlap (across scopes; siblings are an `overlap` error).                                                                                                                                   |
| `label-collision`    | An edge label's text cannot be read: a box is drawn over it, its box covers a group's title or another label's text, or another line runs through it.                                                 |
| `label-crowded`      | An edge label's padding is under a box or on another label, but its text is clear.                                                                                                                    |
| `outside-group`      | A box sits outside its group's frame.                                                                                                                                                                 |
| `note-overlap`       | A `note` with `near=` found no clear spot beside its object or message.                                                                                                                               |
| `backward-side`      | In a `direction=right` or `down` layout, a forward line leaves a box by its left or top, or enters by its right or bottom: no forward route was clear. A side set with `from=`/`to=` is not reported. |

Labels are tested by their text, not their box. Lines and their labels are drawn before boxes,
so a box hides the part of a label under it; a label's box is opaque, so it hides a group's title
or another label's text. Each line of text is measured as the canvas sets it.

When a refinement on one of the objects caused it, the warning names its line and a fix:

```text
warning line 13: Edge call (web -> api) runs through cache. Remove the pin on line 13, or change it to x=0 y=-64. [edge-through-node]
```

`check --hints` adds a table with one row for each object a refinement names: its id, the
refinement and line, where layout alone puts it (raw), where it is drawn (final), and the distance
between them. A last line lists objects that moved only because a refinement pushed them.
`inspect --json --hints` adds `raw: {x, y}` to every node a refinement moved. Raw positions come from the
same file compiled without its refinement lines.

`check --metrics` measures the drawing as `vary` does and prints one line: size and aspect,
crossings, bends, total line length and warnings. It also warns on how the drawing reads:

| Rule                  | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `crossing`            | Two edges that share no end cross. (The metrics line counts every crossing the router sees.)                                                                                                                                                                                                                                                                                                                                            |
| `detour`              | A route is over 2.5 times, and 300px more than, the distance between its ends.                                                                                                                                                                                                                                                                                                                                                          |
| `stranded`            | A node is over 480px from every node it connects to.                                                                                                                                                                                                                                                                                                                                                                                    |
| `aspect`              | Wider than 2:1 and wider than 960px, so it shrinks in a page column; taller than 3:1; or with `--fit <shape>`, more than 1.5 times off that shape's aspect.                                                                                                                                                                                                                                                                             |
| `label-detached`      | An edge label stands more than half its height clear of its own line: no spot on its line was free, or a `label` line put it there. Labels are never hidden, and a dotted leader ties this one back to its line.                                                                                                                                                                                                                        |
| `label-overflows-run` | An edge label's text is wider (across an upright run, taller) than the straight run it sits on, by more than 7px (an eighth of a node's height, about a character), so it reaches past a bend.                                                                                                                                                                                                                                          |
| `faces-away`          | A line leaves by its left or top toward something wholly the other way, or arrives on a right or bottom side from something wholly the other way, so it loops round ("never arrive from below"). Leaving right or bottom and arriving left or top is how lines read, even round a loop, so those sides are never reported. Needs no layout direction; a line `backward-side` names is skipped, and so is a side set with `from=`/`to=`. |
| `arrow-room`          | The last run into an arrowhead or other end mark is under 11px (a fifth of a node's height), so the mark sits on a bend.                                                                                                                                                                                                                                                                                                                |
| `frame-sprawl`        | The drawing covers more than 8 times the summed area of its boxes: groups, gaps and long lines take most of it. Half the example and corpus files are under 4.4 and nine in ten under 7.4. A sequence diagram is not measured.                                                                                                                                                                                                          |
| `route-blocked`       | The router found no clear way for a line, so it is drawn as a plain elbow over what is in its way. The editor draws it red and dashed; an export draws it like any other line.                                                                                                                                                                                                                                                          |
| `route-gave-way`      | A soft `route` line gave way: one of its points is inside a box or a group the line does not enter, or the router found no way through them, so the line is drawn as if it had no route. The finding names the `route` line.                                                                                                                                                                                                            |

When the `layout root` line sets `direction=down` or `direction=right`, `check --metrics` also draws
the file the other way. If that removes at least two bends and half of them, with no more
crossings and shorter lines, it notes `direction-bends` with both sizes. Change the direction to
take it, or keep it when the direction is deliberate.

When the `layout root` line sets no direction and the drawing is one unbranched chain through
groups (one line in and one out at each step), `check --metrics` also draws it as
`engine=compound-flow direction=right`. If that removes at least two bends and half of them, no
wider (within 5%) and with shorter lines, it notes `direction-bends` with that line and both
sizes.

When a `routing` line sets `crossing-penalty` above the default (360), `check --metrics` also
draws the file at the default. If one line then loses a long detour (at least 200px and 40% of
its length) for a crossing more, it notes `crossing-detour` with that line's length and bends both
ways. Lower the penalty or reorder the boxes to take it, or keep it when no crossing is worth the
detour.

`inspect --json --metrics` adds the same numbers as a `metrics` object, so a script can compare
two versions of a file without drawing an image, and a `findings` list: every diagnostic
`check --metrics` prints, each with its `level`, `code`, `message`, `ids` and, when a line caused
it, `line`. A host that compiles a source itself gets the same list from the library's
`checkScene(scene, { metrics: true })`.

`check --score` (it implies `--metrics`) weighs every warning into one number per drawing, for
ranking several: with more than one file it ends with the files ranked, highest first. **It ranks;
it does not judge.** There is no pass mark, and a file passes `check` whatever its score. Each
finding costs what it hides from a reader:

| Weight | Rules                                                                                          | A reader…                       |
| ------ | ---------------------------------------------------------------------------------------------- | ------------------------------- |
| 10     | `node-overlap`, `edge-through-node`, `edge-through-title`, `label-collision`, `outside-group`  | loses a word or part of it      |
| 3      | `label-detached`, `note-overlap`, `backward-side`, `faces-away`, `arrow-room`, `route-blocked` | places a relation or word worse |
| 2      | `crossing`, `detour`                                                                           | follows a line worse            |
| 1      | `label-crowded`, `label-overflows-run`, `stranded`, `aspect`                                   | sees a rougher drawing          |
| cost   | `frame-sprawl`: 2 points for each unit of footprint past 8                                     | scans more empty space          |

Other notes (`heading-prose`, `relaxed`, `legend-missing` and the like) are advice about the
source and cost nothing. The score is the sum over the drawing's size, its nodes, groups and
connections counted together but never fewer than 8, so a large drawing does not rank worse for
being large. Thresholds are stated in node units, the default box being 164×56: 7px is an eighth
of its height, 11px a fifth. `inspect --json --metrics --score` adds the score as a `score`
object: `score`, `raw`, `size`, `sprawl`, `issues`, `lost` (the weight-10 findings) and `counts`
by rule.

## Examples

draftably comes with these diagrams. Select a name to open a copy in the Editor. You need no install, and nothing is saved until you ask.

### Flows and states

- [Support ticket triage](https://draftably.dev/app/?example=support-triage): A flat decision flow: no containers, decision diamonds, and labeled branches.
- [Order lifecycle](https://draftably.dev/app/?example=order-lifecycle): A state machine with loops back to earlier states and two terminal states.
- [Order pipeline](https://draftably.dev/app/?example=order-pipeline): An order from intake to fulfilment, arranged by a layout engine instead of a built-in recipe.
- [CI/CD pipeline](https://draftably.dev/app/?example=ci-cd-pipeline): One level of containers: each stage is a group, jobs run inside it.
- [Order saga](https://draftably.dev/app/?example=order-saga): Event-driven services around a broker. Dashed lines are asynchronous events.
- [Observability stack](https://draftably.dev/app/?example=observability-stack): Telemetry flows from instrumented services through collectors into storage and tools.
- [Launch plan](https://draftably.dev/app/?example=launch-plan): A mind map: three colored branches round the root, a cross-link and a topic beside the tree.
- [Org chart](https://draftably.dev/app/?example=org-chart): 23 people on five levels, with an assistant, an open role, stacked engineers and a dotted line.

### Architecture

- [Checkout architecture](https://draftably.dev/app/?example=checkout): Two levels: a platform group holds the API and a nested group of domain services.
- [Checkout on AWS](https://draftably.dev/app/?example=checkout-icons): Cloud services as icon tiles: icon-pos=top in the AWS group, small icons before the label elsewhere.
- [RAG support assistant](https://draftably.dev/app/?example=rag-assistant): Two levels: the platform contains a retrieval subsystem and a generation subsystem.
- [Monorepo packages](https://draftably.dev/app/?example=monorepo-packages): A dependency graph grouped by workspace folder, with a nested group for shared UI.
- [Data lakehouse](https://draftably.dev/app/?example=data-lakehouse): Medallion layers as containers between external sources and consumers.
- [Hexagonal billing service](https://draftably.dev/app/?example=hexagonal-billing): Ports and adapters: the domain core sits inside the application, adapters on either side.
- [Kubernetes cluster](https://draftably.dev/app/?example=kubernetes-cluster): Three levels: cluster > namespace > deployment, with pods inside each deployment.
- [AWS VPC network](https://draftably.dev/app/?example=aws-vpc-network): Four levels of containment: account > region > VPC > availability zone > subnet.
- [Multi-region failover](https://draftably.dev/app/?example=multi-region-failover): Two mirrored regions, each split into tiers. Replication crosses region boundaries.
- [Web app component tree](https://draftably.dev/app/?example=web-app-components): A UI shell nested five levels deep, with data hooks feeding the components that use them.

### Lanes and sequences

- [Support ticket lanes](https://draftably.dev/app/?example=support-lanes): Swim lanes: each top-level group is a role. Steps take their place in order across all lanes.
- [Incident response](https://draftably.dev/app/?example=incident-response): One container per role, with hand-offs crossing between lanes.
- [Successful password sign-in](https://draftably.dev/app/?example=login-sequence): A sequence diagram: each message says what it is, phases name the steps, and the key explains each mark.
- [Sign-in, in brief](https://draftably.dev/app/?example=sign-in-overview): The short companion of the sign-in sequence: the same participants in the same order, fewer messages.
- [Checkout: place an order](https://draftably.dev/app/?example=checkout-sequence): A sequence with participant bands, phases, a message between distant lanes and a send that expects no reply.
- [Webhook delivery with one retry](https://draftably.dev/app/?example=webhook-delivery): A sequence of sends: no sender waits, one message gets two replies, and actions show each side's own work.
- [How a label reaches the page](https://draftably.dev/app/?example=label-history): A sequence whose labels point at footnotes; each footnote links its PR.
- [How a request is built](https://draftably.dev/app/?example=prompt-request): The request is one group of touching cells, and a marker shows the cache point.

### Timelines

- [Example project bugs](https://draftably.dev/app/?example=bug-timeline): Open bugs run to today, release rules cross every band, and a detail panel enlarges three crowded weeks.
- [Search rewrite roadmap](https://draftably.dev/app/?example=roadmap): Progress, durations, a holiday freeze and dependency arrows, beside a box the plan depends on.
- [Number formatting](https://draftably.dev/app/?example=release-investigation): A timeline beside code: rows say when, lines say where each fix lives.
- [A short history of the web](https://draftably.dev/app/?example=company-history): An ordinal timeline: one step per date, with every gap labeled.

### Tables and byte layouts

- [Billing schema](https://draftably.dev/app/?example=billing-schema): Database tables: each group's body lists its columns, and `-> table.column` draws a crow's-foot line.
- [Store domain model](https://draftably.dev/app/?example=store-domain): Composition, aggregation, inheritance and two-way links, drawn as line ends.
- [PNG file layout](https://draftably.dev/app/?example=png-file): A byte layout: each group of cells uses `unit=byte`, so a field's width is its size.
- [TCP header](https://draftably.dev/app/?example=tcp-header): A bit layout: `unit=bit` with 32 columns, fields sized in bits, and options of variable length.

### Marks, states and themes

- [Checkout: add refunds](https://draftably.dev/app/?example=checkout-change): Change marks: `+` added, `-` removed, `~` changed, `.` unchanged context.
- [Order intake: check cards first](https://draftably.dev/app/?example=worker-pool-change): Before and After panels that draw the old shape and count from `was-shape=` and `was-count=`.
- [Order service paths](https://draftably.dev/app/?example=emphasis): Emphasis states: one diagram drawn three ways, for the write path, the read path and events.
- [Field service intake](https://draftably.dev/app/?example=theme-proof): The `fieldnotes` theme: serif titles, wrapped labels, a diamond and nested groups.

### Code

- [Why the orders report is slow](https://draftably.dev/app/?example=code-review): Code nodes: SQL and a diff colored by `lang=`, named line ranges, and edges that end on a range.
- [Which accounts are slipping](https://draftably.dev/app/?example=slipping-accounts): Code tables: a query beside its result, drawn with `table=on`, with numbers aligned right and ranges on the rows that matter.

The repository's `examples/code-from-file/` folder holds a `src=` example with its SQL file. Open it with `draftably open`, because the Editor's bundled examples cannot read files.

### Where else to find them

The **Examples** link at the top of this site goes to the home page gallery, which shows some of these. The [Playground](https://draftably.dev/play) picker and the Editor's File menu list all of them, and `draftably open` offers them on its start page.

### How an example opens

The examples are bundled into the Editor, so they open without a server at `?example=id`. An example is a scratch copy:
an amber **Example** bar stays across the top, the toolbar reads _Example · not on disk_, and
nothing is written anywhere. Edits behave exactly as in a file. **Save as file…** writes the
current source to a new file in the served folder and opens it; on the static site the bar offers
**Download .draft** instead. Leaving an edited example asks first.

The file is the source of truth while it is open: browser storage is not read or written, and
moving the camera never changes the file.

## Editing in the viewer

When you edit a diagram in the Editor, the Editor writes each change into the `.draft` file as a
readable line, so the file stays the source.

```draft
node api "API"
node cache "Cache"
edge read api -> cache "read"
```

**Try it:** save these lines as `cache.draft` and run `npx draftably open cache.draft`. Open the
Inspector from the toolbar. Select Cache and choose teal as its color. The box turns teal, and the
file's `node cache` line gets `color=teal`. Then drag Cache below API: the file gets a `near` line
for Cache. Undo returns the file to its earlier version.

### Editor edits reference

Edits made in the Editor are written back to the file as readable statements:

| In the Editor                          | In the file                                                               |
| -------------------------------------- | ------------------------------------------------------------------------- |
| Drag an object                         | `near` the closest sibling it does not overlap; `nudge` if none.          |
| Drag a soft group's tint               | A `stay` for each member at its new place; the group gets none.           |
| Pin or unpin (**P**)                   | `pin` at its position; unpinning leaves a soft `stay`.                    |
| Resize a shape or container            | `size`, or `min-width`/`min-height` on the container's `layout`.          |
| Drag a cell among its group's cells    | The group's `order` line. **Span** in Inspector writes `span=`.           |
| Edit a table row or its `->` line      | Refused: edit the group's body in the source.                             |
| Add, rename, connect, delete, recolor  | `node`, `group` and `edge` declarations, with IDs from the label.         |
| Color family or shade in Inspector     | `color=` and `shade=` on the declaration.                                 |
| Theme or padding in **Appearance**     | The `theme` line; preset changes drop built-in `theme-color` lines.       |
| Double-click the title or subtitle     | The `diagram` title and the `subtitle` line.                              |
| Double-click a code node, then Done    | The node's body and caption; the **Table** switch sets `table=on`.        |
| Paste spreadsheet cells on the canvas  | A `node table shape=code table=on` declaration with the cells.            |
| Drag the frame's right edge            | `width=` on the `diagram` line; back to its content removes it.           |
| Wrap in a container or ungroup         | A `group` and the members' `in=`.                                         |
| Clear manual markers                   | Removes the object's soft position refinements.                           |
| Direction or Format in **Arrange**     | `direction=` or `fit=` on the scope's `layout` line.                      |
| Rebuild, or Apply in Compare           | `layout scope engine=…` for the diagram or the selected container.        |
| Tidy, a timeline step, the brush       | `stay` for each object that moved, plus anchors around them.              |
| Connections in **Arrange**, or Compare | The `routing` line.                                                       |
| Add, drag or remove a line's bend      | The edge's `route` line; **Reset bends** removes it.                      |
| Drag a selected line's label           | The edge's `label` line: a fraction along the line and a distance off it. |

An accepted move or pin also writes soft `stay` anchors for the objects around it: every
top-level object, and the siblings of the edited object and of its containers. A resize writes only
its `size` line, so the layout moves the objects around it to make room. When an agent later
adds content, nearby objects make room while anchored regions hold. If growth forces an anchor to
give way, the status bar's **layout notes** name it with its line, and the change notice lists the
objects outside the edit that moved. **Reflow group** (Edit menu or Inspector) removes the soft
refinements inside a group so its recipe arranges it again, and anchors what is around it.

Each save is checked against the file's revision. If the file changed on disk first, the Editor
shows the file and keeps your edit aside: **Keep file** discards the edit, and **Save my edit over
it** replaces the newer file. Undo and redo step through the file's versions; a change from
outside the Editor clears them, so undo never erases someone else's work.

## Layout tools

The automatic layout is a start. These tools change it, in the file or in the Editor.

### Fix a layout

Find what is wrong, then use the tool for it. Start at the top: a small fix keeps more of the
drawing.

- **One box is in the wrong place.** Drag it in the Editor, or add a `near` line. To hold it at an
  exact place, add a `pin` line. See [Refinements](#refinements).
- **Boxes are in the wrong order.** Add an `order` line, or move the `node` lines. See
  [Refinements](#refinements). In a `row` or `column`, an arrow that points back to an earlier box
  goes forwards when you move that box's `node` line after the boxes that point to it.
- **The drawing is mostly white space.** Look for a group of boxes with no edges of their own laid
  out as a row, and change it to `layout group cells columns=2`. See [Cells](#cells).
- **Lines cross.** Follow [Fixing line crossings](#fixing-line-crossings).
- **Lines have too many bends, or run too close.** Change one setting on the `routing` line. See
  [Routing](#routing).
- **Shapes overlap or crowd after a resize or other edits.** Select **Lay out again** (**Shift L**)
  at the top of **Arrange**. It runs the automatic layout from the file's recipe and previews the
  result. Soft position refinements inside the scope go; pins and sizes stay.
- **Shapes are close, but a few lines are stretched or uneven.** Select **Tidy** (**L**).
- **A group is out of shape after edits.** Select **Reflow group**. It removes the soft refinements
  inside the group. To clear one object, select **Clear manual markers**.
- **The whole drawing has the wrong shape.** Choose a **Direction** or **Format** in **Arrange**
  (**Alt L**), set `direction=` on the `layout` line, or run
  `draftably vary diagram.draft --fit slide`. See [Layout variants](#layout-variants).
- **The whole arrangement is wrong.** Change the engine. See
  [Choose an engine](#choose-an-engine), and use **Compare alternatives** (**Alt E**) to see the
  results side by side.

### What each tool changes

| Action               | What it changes                              | Applies to                                  | How to reverse                         |
| -------------------- | -------------------------------------------- | ------------------------------------------- | -------------------------------------- |
| Tidy                 | Small moves from the current drawing         | The selection, a group or the whole diagram | Undo                                   |
| Lay out again        | A preview of the recipe, without refinements | The whole diagram or one group              | Discard the preview, or Undo           |
| Direction or Format  | A preview of the scope's `layout` line       | The whole diagram or one group              | Discard the preview, or Undo           |
| Compare alternatives | Nothing until you Apply a candidate          | The whole diagram or one group              | Close it, or Undo after Apply          |
| Layout timeline      | Steps from the current drawing               | The diagram                                 | Close it, or Undo a kept step          |
| Layout brush         | The shapes you paint over                    | The shapes under the brush                  | Undo                                   |
| Reroute              | Connection paths. Shapes stay where they are | Every connection                            | Not needed: the source does not change |

The **Arrange** panel (**Alt L**) follows the selection: with nothing selected it arranges the whole
diagram, and with one group selected it arranges that group. **Lay out again** at its top runs the
automatic layout once more.

A resize in the Editor saves a `size` line and compiles the file again, so the layout runs from
the recipe and neighbours move to make room. **Direction** and **Format** show what
the scope's `layout` line says. Choosing another preview it at once, and further choices add to the
same preview. Each rebuild candidate in **Compare** also compiles the file with a new `layout` line.
What you see is exactly what the file will draw, and **Keep** (**Enter**) or **Apply** saves that
line. The preview shows the line, and how many hand placements it removes: soft position refinements
inside the scope go, so the new arrangement shows. Pins, sizes and the nested groups' own `layout`
lines stay. **Exact layout** has every engine and spacing setting, and **Exact routing** has every
`routing` value. Corner rounding is in **Appearance**, because it changes how lines look and not
where they go.

**Compare alternatives** opens on the current drawing and up to three others. Every engine runs, and
drawings that match the current one or each other are left out. Each card says what it gains and
costs against the current drawing, from its crossings, area, width, line length and bends, and a drawing
with a blocked line or an overlap comes last. Those numbers are a guide: look at the drawing. **More**
shows every other result, including any that failed. The sliders button holds the method list,
parameter grids, cameras and export. For connections, **Compare** tries `clearance=4`, `clearance=22`
and `port-gap=28`. Each is a trade: more clearance can block a route in a tight drawing.

**Tidy**, a kept **timeline** step, a **brush** stroke, and warm-start or pass candidates in
Compare all start from the current drawing, so a recipe could not reproduce them. They are saved as an arrangement instead: each object that moved gets a soft `stay` at its
new position relative to its parent (an existing `stay` is updated in place), and the objects
around them are anchored as for a drag. Groups follow their contents, so a group whose children
moved left or up moves with them. Pins never move. A root-level `stay` may be negative, because
the root has no frame.

For a step-by-step way to remove a crossing, see [Fixing line crossings](#fixing-line-crossings).

Checkpoints are unavailable while a file is open, because undo steps through the file's versions.
Connection bends, label positions, start/end preferences and images are unavailable because the
file cannot store them yet.
