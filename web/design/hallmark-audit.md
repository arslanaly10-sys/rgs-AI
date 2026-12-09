# Hallmark audit of the portal (December 2026)

[Hallmark](https://github.com/nutlope/hallmark) (MIT, vendored in `.claude/skills/hallmark/`) was run with its own
`audit` verb, then its findings were fixed at **polish** depth: the layout, the brand, the content and every link,
form and handler stay; only what a gate names changes.

## What was checked

| Screen | How | Scope |
| --- | --- | --- |
| `/login` | live, `sloplint --url` (renders at 320 to 1920 px) | page |
| `/` as the RGS admin, `/client` as the Aramco client, `/value`, `/insights`, `/scaffolds` | server-rendered HTML of each signed-in screen, linted with `--scope app --render` against the dev server's stylesheets | app |

The linter cannot sign in, so the signed-in screens were saved from the server (what a visitor gets with scripting
off) and linted as files. That is why gates 26a, 26b and 34 still read "no styling anywhere" on them: the linter
does not read the linked stylesheet in that mode. The live `/login` run, which does, passes all three, and a
browser check confirms the focus ring and `overflow-x: clip` on every screen.

## Result

| | Floor FAIL | Reflex | Warn |
| --- | --- | --- | --- |
| `/login` before | 9 | 5 | 2 |
| `/login` after | 1 (58, a note at polish depth) | 4 | 2 |
| app screens before | 184 | 262 | 11 |
| app screens after | 28, all waived or artefacts (below) | 256 | 10 |

## Fixed

- **Focus (26a).** One focus ring for the whole portal: 2 px in `--focus`, ink on light surfaces and white inside
  navy bands (`data-band="dark"` on the sidebar, phone drawer, login hero and CtaBand). The user switcher and the
  page finder no longer remove their outline.
- **Contrast (40).** Every colour that carries text now clears 4.5:1: `--brand-accent-strong` (orange buttons,
  badges, the RGS mark), `--tag-green-strong` (green tag pills and small green text), `--tag-yellow-ink` and
  `--tag-red-ink` (yellow and red used as text), `--label-blue` / `--label-teal` (service and severity badges).
  Grey text moved from slate-400/500 to `--muted`. Form fields are edged in `--field-edge` (3:1). The brand
  orange, tag colours and chart series are unchanged for marks.
- **Labels (54, 67).** No eyebrows and no tracked capitals: section labels, legends and the sidebar's group heads
  are sentence case. The CtaBand lost its eyebrow; the login hero lost its eyebrow pill (with its shimmer and
  pinging dot), and its one fact, "Eastern Province", moved into the lead sentence.
- **Tells (10a, 29, 30a, 63, 19).** The sidebar no longer animates its width. The blurred orange orbs are gone.
  Emoji used as icons became Lucide icons (`components/icons.tsx`). Arrows glued to link labels ("View →") are
  gone; from → to date ranges keep theirs. Flagged dot-joined meta lines use the new `Meta` component (a
  wrapping row with space between facts) or commas; flagged dashes in interface copy became colons, commas or
  full stops, in English and Arabic.
- **Colour tokens (48).** The chart, status, tag, map, service and agent-group colours are tokens in
  `globals.css`; `lib/palette.ts` hands out `var()` references.
- **Small text (75)** raised from 10 px to 11 px; **page overflow (34)** set to `clip` on `html` and `body`;
  **pressed and disabled states (26b)** added for every button.
- **A real bug the audit's screenshots exposed:** the dashboards page showed an empty type pill for "New work"
  requests (its label was missing). Fixed.

## Waived, with the reason

- **48, mask gradients and WebGL.** The `mask-image` gradients on the header backdrops are alpha masks (their
  colour never shows), and the WebGL backdrops need real hex values because shaders cannot read CSS variables.
- **56, two sticky elements.** The sidebar and the page header are both sticky at the top, but side by side; they
  never stack.
- **73, text under another element.** Request cards clamp their description to two lines; the linter reads the
  clipped third line as covered. Nothing overlaps on screen.
- **19 and 63 in data.** Waived at the time of the audit (dashes and dots inside demo records); since fixed, see
  the next section.
- **49b (link wraps to two lines), 64 (mono labels), 72.** Sidebar links wrap in Arabic by design; badge and
  device IDs are codes, so mono is their material.
- **58 (words on a screen) and 77/78/81 on `/login`.** Layout gates, reported as notes at polish depth.

## Dashes and middle dots, portal-wide

After the audit, every em dash, en dash and middle dot was taken out of the portal's text, not only on the
audited screens: interface copy, English and Arabic, and the demo records the seed loads. Separators became
commas (Arabic "،" in Arabic text), sentence dashes became colons, paired dashes became parentheses, number
ranges read "1 to 5", and an empty value shows "None" / "لا يوجد" (`none()` in `lib/i18n.ts`) instead of a
lone dash. A browser scan of 94 page loads (both roles, both languages) finds none left. Code comments keep
theirs; they are not rendered.

The live database was seeded before this change, so its demo records keep their old wording until the demo
data is reloaded (Admin, "Reset demo data").

## Not done

- Hallmark's `redesign` (restyle or full) was not run: that would replace the portal's look, and the board
  materials are built on the current one.
