---
name: Az Kavanu Slate Sanctuary
colors:
  surface: '#10131b'
  surface-dim: '#10131b'
  surface-bright: '#363942'
  surface-container-lowest: '#0b0e16'
  surface-container-low: '#181b24'
  surface-container: '#1c1f28'
  surface-container-high: '#272a32'
  surface-container-highest: '#32353d'
  on-surface: '#e0e2ed'
  on-surface-variant: '#c5c6d2'
  inverse-surface: '#e0e2ed'
  inverse-on-surface: '#2d3039'
  outline: '#8f909b'
  outline-variant: '#444650'
  surface-tint: '#b4c5ff'
  primary: '#b4c5ff'
  on-primary: '#0f2c6d'
  primary-container: '#8fa6ee'
  on-primary-container: '#203a7a'
  inverse-primary: '#445b9e'
  secondary: '#45dfa4'
  on-secondary: '#003825'
  secondary-container: '#00bd85'
  on-secondary-container: '#00452e'
  tertiary: '#ffb783'
  on-tertiary: '#4f2500'
  tertiary-container: '#f68e38'
  on-tertiary-container: '#622f00'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#dbe1ff'
  primary-fixed-dim: '#b4c5ff'
  on-primary-fixed: '#00174a'
  on-primary-fixed-variant: '#2b4384'
  secondary-fixed: '#68fcbf'
  secondary-fixed-dim: '#45dfa4'
  on-secondary-fixed: '#002114'
  on-secondary-fixed-variant: '#005137'
  tertiary-fixed: '#ffdcc5'
  tertiary-fixed-dim: '#ffb783'
  on-tertiary-fixed: '#301400'
  on-tertiary-fixed-variant: '#713700'
  background: '#10131b'
  on-background: '#e0e2ed'
  surface-variant: '#32353d'
typography:
  display-lg:
    fontFamily: Noto Serif
    fontSize: 36px
    fontWeight: '600'
    lineHeight: 48px
  display-lg-mobile:
    fontFamily: Noto Serif
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 38px
  headline-lg:
    fontFamily: Noto Serif
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 38px
  headline-lg-mobile:
    fontFamily: Noto Serif
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 30px
  headline-md:
    fontFamily: Noto Serif
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  sacred-text-lg:
    fontFamily: Noto Serif
    fontSize: 22px
    fontWeight: '400'
    lineHeight: 36px
  sacred-text-md:
    fontFamily: Noto Serif
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 30px
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  label-md:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 18px
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 16px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-md: 1.5rem
  gutter-lg: 2rem
  margin: 1rem
  margin-md: 1.5rem
  margin-lg: 2.5rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

This design system establishes a focused, dignified digital sanctuary tailored for rigorous, daily Torah study (קביעות עתים לתורה). It bridges revered intellectual tradition with modern, clutter-free productivity. The aesthetic balances the reverence of a Beit Midrash library at night with the operational clarity of a precision focus tracker.

The emotional tone is calm, reverent, and non-distracting. Key design elements combine **Minimalism** with subtle **Tonal Layering** to support sustained reading sessions without eye strain. 

Key principles:
- **Calm Dignity:** No blinding whites, hyper-saturated neon glows, or visual clutter. Content, text hierarchies, and rhythm lead the experience.
- **RTL-Native Ergonomics:** Built ground-up to support right-to-left layout flows, accommodating Hebrew text blocks, diacritics, and bidirectional UI mechanics naturally.
- **Academic Distinction:** Sacred study disciplines are distinguished by refined, dedicated color tokens, preventing cognitive fatigue during multi-track study regimens.

## Colors

The palette is engineered for prolonged nocturnal and early-morning study. The background canvas uses deep, warm-tinted slate (`#14171f`), avoiding absolute blacks to maintain depth and optical softness.

### Track Identification Tokens
Each study curriculum possesses a distinct accent token calibrated for high-contrast accessibility against dark slate:
- **Daf Yomi (Talmud):** `#8fa6ee` (Periwinkle / Royal Indigo)
- **Mishnah Yomit:** `#34d399` (Emerald / Sage)
- **Daily Rambam:** `#fb923c` (Warm Amber / Terracotta)
- **Tanakh (929):** `#facc15` (Golden Ochre)
- **Halakha Yomit:** `#f43f5e` (Rose / Coral)
- **Yerushalmi:** `#38bdf8` (Sky Blue)
- **Custom Tracks:** `#c084fc` (Amethyst / Purple)

### Structural & Surface Roles
- **Canvas Base:** `#14171f`
- **Surface Level 1 (Cards, list panels):** `#1c212c`
- **Surface Level 2 (Floating sheets, popovers):** `#242a38`
- **Surface Level 3 (Active states, elevated badges):** `#2d3545`
- **Muted Borders / Dividers:** `#2e3748`
- **Text High Emphasis:** `#f1f5f9`
- **Text Medium Emphasis (Metadata, subheadings):** `#94a3b8`
- **Text Low Emphasis / Disabled:** `#64748b`

## Typography

The typography architecture uses a bi-font discipline:
1. **Sacred & Title Font (Noto Serif / Noto Serif Hebrew):** Used for track titles, folio headings (e.g., ברכות ב׳), scripture, and commentary excerpts. The serif structure evokes authoritative print tradition and encourages mindful pacing.
2. **System & Interface Font (Inter / Heebo fallback):** Used for navigation, metrics, progress counters, completion toggles, and metadata. Ensures crisp scanning at small sizes.

Line heights for sacred texts are deliberately expanded (`line-height: 1.6 - 1.7`) to allow generous breathing room around complex Hebrew typography, cantillation marks, or nikud without vertical collision.

## Layout & Spacing

The layout model is an adaptive, fluid grid tailored for clean vertical scanning:
- **Mobile (up to 640px):** Single column with `margin: 1rem` (16px) and `gutter: 1rem`. Focus is placed on individual daily quotas and clear check-off touch targets.
- **Tablet (641px - 1024px):** 6-column or split 2-column layout (`gutter: 1.5rem`, `margin: 1.5rem`) balancing study schedules on one side and track progress on the other.
- **Desktop (1025px+):** Centered container (maximum width 1140px) with 12 columns, allocating space for multi-track daily dashboards and study calendars.

Every interactive touch target (e.g., mark as completed, track selection, calendar day cells) strictly enforces an absolute minimum bounding area of 44×44px to guarantee effortless thumb taps during active study.

## Elevation & Depth

To maintain an uncluttered slate aesthetic, this design system relies on **Tonal Layering** accompanied by **Subtle Low-Contrast Outlines** rather than heavy drop shadows:

- **Level 0 (App Canvas):** `#14171f` — Base dark background.
- **Level 1 (Card & Module Layer):** `#1c212c` with a 1px solid `#2e3748` structural border. No cast shadow.
- **Level 2 (Dropdowns, Floating Actions, Modals):** `#242a38` with a 1px border of `#3d495f` and an ambient diffuse shadow: `0 8px 24px -4px rgba(0, 0, 0, 0.45)`.
- **Level 3 (Tooltips & Popovers):** `#2d3545` with crisp border contrast and subtle ambient dispersion: `0 4px 12px rgba(0, 0, 0, 0.35)`.

Interactive elements communicate depth changes through background luminosity increases rather than exaggerated shadow expansion.

## Shapes

The design system implements a soft, contemporary curvature profile (`roundedness: 2`). Radii scale predictably:
- Small controls, tags, and status dots: `0.375rem` (6px) to `0.5rem` (8px).
- Main study cards, progress modules, and modal viewports: `0.75rem` (12px) to `1rem` (16px).
- Buttons and touch pills: Full pill radius (`9999px`) or `0.5rem` (8px) depending on contextual hierarchy.

This geometry softens the intellectual rigor of dense tabular text without rendering the UI playful or casual.

## Components

### 1. Daily Study Cards
- **Container:** Background `#1c212c`, border 1px solid `#2e3748`, radius `0.75rem` (12px), padding `1rem`.
- **Track Accent Stripe:** A 3px indicator line on the right border (in RTL) or top edge colored with the track's token (e.g., `#8fa6ee` for Daf Yomi).
- **Text:** Serif typeface for the Daf/Perek identifier (`headline-md`); Inter `body-md` for description and duration estimates.

### 2. Completion Checkboxes & Toggles
- **Hit Target:** 48×48px tap area with a 24×24px visual box.
- **Unchecked:** Border 2px solid `#64748b`, surface transparent.
- **Checked:** Background colored with the specific track token, border matching, displaying a solid white check icon.

### 3. Track Chips & Badges
- **Visuals:** Height 28px, padding `0.25rem 0.75rem`, rounded-full.
- **Styling:** Semi-transparent background using 12% opacity of the track color, paired with a solid 1px border at 25% opacity, and high-legibility track color text.

### 4. Action Buttons
- **Primary:** Background `#8fa6ee`, text `#14171f` (bold Inter), height 44px, radius `0.5rem`. On hover/press: background `#a3b8fa`.
- **Secondary / Ghost:** Transparent background, border 1px solid `#2e3748`, text `#f1f5f9`. On hover: surface transitions to `#242a38`.

### 5. Input Fields & Search Bars
- **Surface:** Background `#1c212c`, border 1px solid `#2e3748`, height 44px, padding `0 0.875rem`.
- **Focus State:** 1px border in `#8fa6ee` with a 2px outer glow ring of `rgba(143, 166, 238, 0.2)`.

### 6. Streak & Progress Trackers
- **Bar:** Track background `#242a38`, filled indicator using track accent colors with smooth CSS transitions. Height 6px, radius 3px.