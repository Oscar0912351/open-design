---
name: Open Design
description: English reference library, MCP setup and access console.
colors:
  ink:
    light: "#17181b"
    dark: "#f4f1e9"
  muted:
    light: "#60636b"
    dark: "#aaa79f"
  line:
    light: "#e3e4e7"
    dark: "#3a3935"
  accent:
    light: "#2754ea"
    dark: "#8fa9ff"
  paper:
    light: "#fcfcfb"
    dark: "#151514"
  on-accent:
    light: "white"
    dark: "#0d1324"
  surface:
    light: "white"
    dark: "#1d1d1b"
  surface-raised:
    light: "white"
    dark: "#242422"
  control-hover:
    light: "#f0f2f6"
    dark: "#2a2a27"
  primary-hover:
    light: "#35363a"
    dark: "#ffffff"
  frame:
    light: "#edeff1"
    dark: "#232321"
  frame-hover:
    light: "#e4e7ec"
    dark: "#2c2b28"
  compare-stage:
    light: "#0d0e10"
    dark: "#0d0e10"
  client-selected:
    light: "#f3f6ff"
    dark: "#1b2b57"
  client-hover-border:
    light: "#93aafc"
    dark: "#8fa9ff"
  snippet:
    light: "#ebedf2"
    dark: "#242422"
  snippet-setup:
    light: "#f5f5f4"
    dark: "#242422"
  created-bg:
    light: "#f2f5fc"
    dark: "#1b2b57"
  info-bg:
    light: "#edf2ff"
    dark: "#1b2b57"
  good:
    light: "#10704d"
    dark: "#69d1a4"
  bad:
    light: "#af3026"
    dark: "#ff8d84"
  success-bg:
    light: "#edf8f3"
    dark: "#15382d"
  error-bg:
    light: "#fff0ee"
    dark: "#4a211f"
  console-current:
    light: "#1949cf"
    dark: "#a9bcff"
  console-current-bg:
    light: "#eaf0ff"
    dark: "#1b2b57"
  selection-bg:
    light: "#cbdbff"
    dark: "#3659b8"
  selection-text:
    light: "#101e4b"
    dark: "#f4f7ff"
  backdrop:
    light: "#121722a8"
    dark: "#05070acc"
  scroll-thumb:
    light: "#aaa"
    dark: "#626874"
  input-border:
    light: "#afb4bf"
    dark: "#4a4944"
  table-head:
    light: "#f6f6f6"
    dark: "#242422"
  subtle-hover:
    light: "#efefee"
    dark: "#2a2a27"
  week-grid:
    light: "#6975931a"
    dark: "#a8b2c733"
  swatch-border:
    light: "#0001"
    dark: "#ffffff26"
shadows:
  image-shadow:
    light: "0 5px 14px #20252c12"
    dark: "0 8px 22px #00000066"
  tray-shadow:
    light: "0 5px 32px #1112"
    dark: "0 8px 34px #00000099"
typography:
  body:
    fontFamily: "DM Sans Variable, sans-serif"
    fontSize: "16px"
  landing:
    fontSize: "min(6.75vw, 108px)"
    fontWeight: 510
    lineHeight: 0.98
    letterSpacing: "-0.074em"
  emphasis:
    fontFamily: "Instrument Serif, serif"
    fontSize: "1.1em"
    lineHeight: 0.98
    letterSpacing: "-0.035em"
  library:
    fontSize: "clamp(38px, 4.2vw, 72px)"
    fontWeight: 510
    lineHeight: 1.06
    letterSpacing: "-0.065em"
  heading:
    fontSize: "clamp(34px, 4vw, 58px)"
    fontWeight: 560
    lineHeight: 1.06
    letterSpacing: "-0.04em"
  control:
    fontSize: "14px"
    fontWeight: 560
  eyebrow:
    fontFamily: "Courier New, monospace"
    fontSize: "12px"
    letterSpacing: "0.065em"
rounded:
  header-btn: "10px"
  btn: "12px"
  frame: "14px"
  setup-panel: "16px"
  tray: "18px"
  dialog: "20px"
  tab: "24px"
spacing:
  row: "10px"
  tabs: "6px"
  grid: "40px 24px"
  directions: "20px"
components:
  btn:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.btn}"
    padding: "0 19px"
  btn-hover:
    backgroundColor: "{colors.control-hover}"
    textColor: "{colors.accent}"
  btn-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.btn}"
  btn-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.paper}"
  tab-pressed:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.tab}"
    padding: "9px 15px"
  frame:
    backgroundColor: "{colors.frame}"
    rounded: "{rounded.frame}"
  frame-hover:
    backgroundColor: "{colors.frame-hover}"
  setup-panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.setup-panel}"
    padding: "33px"
  client-selected:
    backgroundColor: "{colors.client-selected}"
    textColor: "{colors.accent}"
    padding: "18px 6px 14px"
---

# Design System: Open Design

## Overview

**Creative North Star: "Open Design"**

[PRODUCT.md](PRODUCT.md) separates the English visual library from the local review archive and access console. The library places original images above titles and credits. The inspection view adds source, usage and available detail. A reference's own palette and typography describe the work on display.

[Main](web/main.tsx) loads the fonts and [shared stylesheet](web/style.css). [Landing](web/Landing.tsx), [Connect](web/Connect.tsx) and [Console](web/Console.tsx) reuse these rules. Console adds [console.css](web/console.css). The marketing photograph is confined to the sign-in artwork in the inspected screens.

**Key Characteristics:**
- Warm off-white paper, dark text and blue interactive details in light; warm charcoal, ivory text and lighter blue details in dark.
- Large, tightly spaced variable sans headings with italic serif emphasis.
- Image grids with captions outside the frame and a fixed comparison tray. Reference imagery keeps its original color and contrast in both appearances.

## Colors

[web/style.css](web/style.css) owns one semantic token set. `:root` defines the light values with `color-scheme: light`; `:root[data-theme="dark"]` reassigns the same roles with `color-scheme: dark`. The frontmatter records both values for each role. Dark mode is therefore a reassignment of meaning, not a collection of component-specific overrides.

### Primary

- **Ink** is primary text and the monochrome fill of main actions and pressed tabs. Those actions use **paper** for text, so the inverted relationship survives in both appearances.
- **Accent** marks the brand, current header link, keyboard outline, caret, checked client and saved icon. It moves from `#2754ea` in light to `#8fa9ff` in dark. Ordinary enabled links and buttons turn blue on hover unless a variant overrides them.
- **On-accent** is reserved for text or icons placed directly on an accent fill. It is white in light and `#0d1324` in dark; the console identity initial uses it.
- **Console current** uses its own blue on a blue fill. **Good** and **bad** mark setup and console feedback, with `success-bg` and `error-bg` carrying ledger pills. Sign-in errors share bad.

### Neutral

- **Paper** fills the page. **Surface** fills controls, cards, inputs and setup panels. **Surface-raised** fills dialogs and the floating comparison tray. **Line** divides groups and outlines controls. **Muted** carries descriptions, credit lines and counts.
- **Frame** surrounds images and lifts slightly on tile hover. Comparison of individual elements uses the intentionally dark **compare-stage** in both appearances. Text selection uses the paired `selection-bg` and `selection-text` tokens.
- Dark neutral values stay warm: paper `#151514`, surface `#1d1d1b`, raised surface `#242422` and line `#3a3935`. Hover states lift dark surfaces rather than flattening them with light-mode gray.

## Theming

**Appearance** is the stored user preference; **theme** is the resolved light or dark mode. `localStorage` key `od-appearance` accepts `system`, `light` and `dark`, with `system` as the default and fallback.

- A small inline bootstrap in [index.html](web/index.html) reads the key before React loads, resolves the system media query and sets both `data-appearance` and `data-theme` on `<html>`. This prevents a first-paint flash and gives CSS a resolved `data-theme` selector.
- [theme.ts](web/theme.ts) validates stored values, resolves `prefers-color-scheme`, applies the attributes and tolerates unavailable storage. A failed write still applies the choice in the current tab.
- [main.tsx](web/main.tsx) keeps the preference in React state. While appearance is `system`, a media listener reapplies the resolved theme when the operating system changes. Manual light or dark choices ignore later operating-system changes. A `storage` listener synchronizes open tabs.
- Choosing an appearance adds `theme-animating` for roughly 260ms. The shared stylesheet transitions color, background, border, outline and shadow only when reduced motion is not requested; reduced motion removes transitions.
- `color-scheme` follows the resolved theme so native scrollbars, form controls, selection carets and other browser chrome use the correct light or dark behavior.
- The header control is named **Appearance** and exposes System, Light and Dark with icons and pressed states. It is intentionally separate from the library's **Theme** filter, which describes a reference work's own light, dark or mixed aesthetic.

## Typography

**Body and display** use DM Sans Variable. **Emphasis** uses the locally imported italic 400 face of Instrument Serif on `em`. **Mono** varies with context. The eyebrow uses uppercase Courier New, while Connect code uses `ui-monospace, Cascadia Code, Consolas, monospace` at 13px/1.6.

### Hierarchy

- **Display.** Landing uses the landing role with serif emphasis on “a visual direction.” At 780px and below the size becomes `min(12vw, 76px)`. The adjacent paragraph uses `clamp(17px, 1.35vw, 22px)`, 1.52 line height and a 37ch maximum, dropping to 16px.
- **Page title.** Library and Connect share the library role. This later rule overrides the generic `main.wrap h1` mobile size of 31px. Console section titles use 36px, dropping to 29px at 860px and below. The brand is 22px/730 with −.045em tracking.
- **Headings and labels.** Generic h2 uses heading. Dialog h2 uses 25px. The setup h2 goes from 25px to 22px. Generic h3 is 20px/600 with −.025em tracking. Tile titles use 620, direction labels 570 and small text normally 450.
- **Body.** Paragraphs use 1.58 line height. Console uses 14px with tabular figures. Sign-in artwork sets 76px/.95 italic Instrument Serif over the alpine image.

## Layout

- `.wrap` is centered at `min(90%, 1400px)`. The 88px header aligns brand and navigation with 34px between nav items. At 780px and below navigation moves beneath the brand. Main pages start with 60px top and 120px bottom padding before route overrides.
- Landing uses 1.75fr / 1fr with a 5% gap, changing to 1.4fr / 1fr at 1000px. Directions use three equal columns. Intro, directions and picks become blocks at 780px.
- The library grid starts 32px after filters. Three equal columns become two at 960px and one at 570px with a 26px gap. Comparison articles switch from a row with an 18px gap to a column at 960px.
- Connect caps at 1120px with 32% for steps and an 8% gap, reduced to 4% at 1000px. At 780px it stacks and the setup panel padding drops to 18px.
- Console and auth cap at 1180px with a 6% gap. Auth divides evenly. Console pairs a 210px sidebar with a flexible main column. At 860px both become single-column with a 28px gap, auth artwork disappears and console links occupy three columns. At 720px ledger rows switch to grids.

## Elevation & Depth

Most separation comes from strokes, whitespace and background changes. The native modal locks body scroll, uses `surface-raised` and dims the page with `backdrop`: `#121722a8` in light and `#05070acc` in dark.

**Shadow Vocabulary**

- Frame images use `image-shadow`: `0 5px 14px #20252c12` in light and `0 8px 22px #00000066` in dark. A later rule clears this on non-website tile images.
- The comparison tray floats 20px above the bottom on `surface-raised` with `tray-shadow`: `0 5px 32px #1112` in light and `0 8px 34px #00000099` in dark. A checked radio label gains `inset 0 0 0 1px` in the current color.
- Dark mode uses deeper black shadows because low-contrast dark surfaces need separation, while light mode keeps shadows pale and editorial. Hover colors are tokens rather than fixed lightening or darkening.
- Shared controls transition color and background over .18s. Tabs opt out. Direction entries animate over .32s only with no motion preference. Appearance changes use the short `theme-animating` transition. Reduced motion removes transitions.

## Shapes

Radii are literal per selector. Header and snippet buttons share 10px, standard fields and buttons 12px, frames and snippets 14px. Setup, tray and dialog each have separate values. Both tabs and the large sign-in image use 24px. Round icon controls are 40px circles, reduced to 34px with transparent background and no border inside the grid. The fields list uses a 36px rounded square instead.

## Components

[Shared React components](web/shared.tsx) provide the modal, preview, clipboard controls, snippets and client chooser. Library composition lives in [main.tsx](web/main.tsx).

- **Navigation and buttons.** The current header link uses `aria-current="page"`. Buttons have a 1px line border, 46px minimum height and 10px internal gap. The header minimum is 40px, landing action minimum 48px. SVGs default to 18px with 1.8 stroke. Disabled opacity is .48. Global visible focus uses a 3px accent outline offset 4px. Primary buttons and pressed tabs use ink fills with paper text in both appearances.
- **Appearance control.** The global header ends in a compact segmented control with a pill-shaped surface container and three 30px circular icon buttons. Pressed uses the same ink/paper inversion as primary actions. English accessible labels are `Appearance`, `System`, `Light` and `Dark`.
- **Search and filters.** Scope uses a 2px current-color underline for pressed choices. Kind tabs use filled pressed states and wrap with 6px gaps. At 760px and below they use 13px text and 8px 11px padding. Search labels and selects are 48px high with 0 16px padding. Focus moves to the label border. At 570px padding becomes 0 10px and the input text grows to 16px.
- **Preview.** A 1.55 aspect frame clips the image. Website and interface tiles both use `.website`, with top-aligned full-width images. Element tiles remove the default 6% padding and contain the entire image. Hover outlines the tile in 2px accent offset 3px. The title row follows after 8px. Library credits show the owner or fall back to source title. Loading shows a status and failed images expose “Image unavailable. Retry”. Reference images, motion frames, page context and palette swatches are never inverted or recolored by the shell theme.
- **Selection and inspection.** Saved icons fill blue. The tray appears after one selection, enables comparison at two and caps it at three. Dialog uses `min(94%, 920px)` width, 90dvh maximum height, `surface-raised` and 26px section padding, reduced to 16px at 760px. Folder and console dialogs cap at 520px and 480px respectively. Escape, backdrop and close button dismiss. Reading mode scrolls the full image. Empty results distinguish saved items from unmatched filters.
- **ClientSelect.** Setup and console Preferences reuse labeled radios with a 10px gap in three columns. Two columns apply up to 560px and from 781px through 940px. Hover uses `client-hover-border`. Focus outlines the label. Checked uses the client-selected role. Preferences reports success or storage failure in a status region. Only monochrome client or provider logos shown as images may invert in dark; reference artwork may not.
- **Snippet and CopyButton.** Captions separate label and action with a line. Preformatted content uses 14px 16px padding and `snippet`. Code scrolls horizontally. Setup overrides the snippet background with `snippet-setup`. The copy action shows a check or manual-copy message for 2400ms. Icon-only feedback is announced through a hidden status.
- **Console and auth.** Console cards, tables, inputs, key rows, sidebar states, feedback pills and usage gridlines use semantic tokens. The identity initial sits on accent and therefore uses `on-accent`. The auth photograph keeps its white serif and white mark in both appearances; dark uses a heavier photographic overlay for readability without filtering the image itself.

## Do's and Don'ts

### Do:

- **Do** preserve source and maker context and distinguish original images, page context and ordered motion frames.
- **Do** keep reference images, motion frames, page context and palette swatches at their original color and contrast in both appearances.
- **Do** use the semantic shell tokens and check light and dark together before introducing a new color role.
- **Do** follow “Brug engelsk på forsiden, i biblioteket, arkivet, opsætningen, login og konsollen.” The document language is English. No mixed Danish and English interface strings were found in the reviewed TSX.

### Don't:

- **Don't** treat a sampled reference's colors, tags or type choices as Open Design shell tokens.
- **Don't** infer reuse permission from an item's format or treat local archive entries as part of the agent library.
- **Don't** invert, darken or tint reference imagery so it matches the shell. The narrow exception is monochrome client or provider UI logos that are illegible as black images on charcoal.
- **Don't** turn dark mode into a generic blue-black dashboard, and don't confuse the shell's Appearance control with the library's Theme filter.
