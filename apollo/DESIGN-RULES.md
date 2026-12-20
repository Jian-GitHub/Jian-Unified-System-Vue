# Apollo UI rules

Standing rules from Jian for every UI change in this app. Read them before you design anything, and check every item
yourself before you ship. Jian should never have to point one of these out.

## Before shipping: self-check

1. **Spec and platform first.** The Figma file (h6clqRhmtacmUpO8dixoXP) is a first draft. Follow its standards strictly:
   tokens, the 1000px grid, glass, card states and i18n. Follow Apple HIG on top of it. Before inventing a control,
   find the HIG pattern for the job, and reuse a component that already exists in the design (for example the
   day/night toggle). Do not add options nobody asked for.
2. **It has to scale.** Design for the content growing: more languages, longer translations, more rows. Menus stay
   short (HIG Menus): long option sets go into a submenu or a height-limited list where only the list scrolls. A
   popover never fills the screen.
3. **It has to look refined.** Check proportions, weight, spacing and the material. If a control looks crude, it is
   wrong even if it works.
4. **Check every factor, not only the one that was reported.** Sweep widths 320–1920 (including live resizing),
   zh/en/ja/ko, light and dark, and the login and account pages. Trigger every state (loading, error, open, closed,
   focus) and click every interaction (outside click, Esc, Enter, Tab).

## Layout

- Align by TEXT edges, not component boxes. Icon buttons put the glyph on the line, and the 44px hit area extends
  outward invisibly.
- Below 980px the page aligns to the header divider. Its ends sit on the 1.25rem gutter, which is also the card
  edges.
- Cards are always landscape rectangles, never near-squares and never wide strips.
  - Phones (<768) use two columns of about 2:1 cards. Like the desktop card, the title is top-left, the icon is
    top-right and the summary sits at the bottom.
  - Below 360px the cards go to one column.
  - From 768 to 979, full design cards sit in a 15rem grid.
- The header blends into the page: no border, tint, radius or shadow. When scrolled, it shows only a fading blur plus
  the liquid-glass layer, full width and square.
- Keep the 99° sheen on cards.
- Never use `el-affix`; use CSS sticky.

## Dialogs

- On narrow screens, dialogs are centred with at least 20px on all four sides.
- A dialog fits in one panel when it can. Only lists scroll, never the whole panel, and nothing ever scrolls
  horizontally.
- Each dialog has one left and one right text line. The close × is in the same place in every dialog.
- Dialogs close on an outside click.
- Focus rings must not be clipped. A focused field shows an accent border and a 3px soft ring.

## Settings control

- From 980px up, the settings are a fixed glass pill.
- Below 980px, the settings are a single appearance glyph that lives inside the header's nav row. It moves with the
  header, including scroll and rubber-band; on the login page it scrolls with the page. Tapping it opens a compact,
  keeper liquid-glass menu with only a slight blur (no thick tint). The menu has two rows:
  - The existing day/night toggle, with a label that follows the state (Light mode / Dark mode).
  - Language, which opens a submenu.
- The language submenu shows each language's own name plus its name in the current UI language (as the original
  design does). The list is limited in height and scrolls.

## Glass and background

- Liquid glass is the keeper GlassSurface as is: 2px blur, SVG edge refraction, thin tint, highlights and gradient rim.
  Do not replace it with heavier frosted layers. Safari has no SVG refraction and falls back to frost; this is a
  known, accepted fallback.
- Page backdrop = HdrBackdrop.vue, a port of keeper's WebGL ribbons. HDR is OFF for now (Jian 12-20): standard
  premultiplied alpha; keeper's premultipliedAlpha:false boost made the ribbons glare white on iPhone. Do not
  "improve" it: brightness lives only in three thin flowing ribbons, the 6 colour pools only pick the hue, alpha is
  edge*(.08 + energy*k) fading to 0 at the screen edges, and the container has opacity .8/.94 plus the hairline.
  Our own big gaussian pools (high alpha, saturated colour over the whole canvas) washed the iPhone page white or
  pink/blue, and big CSS colour fields were rejected. Never invent new full-screen colour layers.
- The ribbon HUES and strength come from theme tokens (--jus-backdrop-hue-1..6, --jus-backdrop-strength). Hues are
  OUR theme hues at keeper-like saturation and mid lightness: pastel tokens (#8ABCFA, #F4BEBD...) clip to big white
  patches under the HDR boost. Never blank out the top with a veil (Jian: no colour up top is ugly). Text that sits
  directly on the ribbons is made legible by the TEXT: --jus-text-on-backdrop-secondary (darker than the usual
  secondary) plus a --jus-text-halo text-shadow; ribbons behind it are only scaled to x0.75 with a 30%-height fade.
  Check contrast over the brightest frames (>= 4.5:1) and the near-white area after any backdrop change.
- body stays transparent; the Figma gradient lives on html, or it covers the z-index:-1 backdrop.
- Never animate opacity or filter on an ancestor of a backdrop-filter layer: animate transform and fade the content.

## CSS gotchas

- In scoped styles, `:global(...) .x` is silently dropped. Use `[data-theme="dark"] .x` directly, or an unscoped
  `<style>` block.

## Login page on phones (<768)

- Pattern (Jian chose the light prototype, 2026-12-20): brand row + large title/lede at the top, a frosted
  glass card at the bottom with the segmented control, the form and one row of three short third-party buttons.
- Forgot-password and confirm-password share ONE fixed-height slot and crossfade: switching never changes the
  card height and never moves the button.
- Rejected by Jian (do not bring back): vertical panel swap, circular ripple sweep, wired/frosted glass panel,
  single form whose rows expand/collapse.

## Light backdrop

- Light must never look darker or greyer: "偏暗就脏" (Jian). No hairline texture in light, re-saturate the
  mixed hues, order hues so only analogous colours neighbour, no dimming band behind text in light.
- Measure before shipping: background-only mean L >= .90, zero grey-brown pixels (S < .15 and L < .85),
  near-white < 10%, same numbers on login and signed-in pages.
