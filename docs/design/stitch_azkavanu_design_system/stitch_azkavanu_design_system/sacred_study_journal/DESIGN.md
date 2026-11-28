---
name: Sacred Study Journal
colors:
  surface: '#fdf9f2'
  surface-dim: '#dddad3'
  surface-bright: '#fdf9f2'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f7f3ed'
  surface-container: '#f1ede7'
  surface-container-high: '#ebe8e1'
  surface-container-highest: '#e6e2dc'
  on-surface: '#1c1c18'
  on-surface-variant: '#444651'
  inverse-surface: '#31302c'
  inverse-on-surface: '#f4f0ea'
  outline: '#757682'
  outline-variant: '#c5c5d3'
  surface-tint: '#435aa6'
  primary: '#082874'
  on-primary: '#ffffff'
  primary-container: '#27408b'
  on-primary-container: '#9ab0ff'
  inverse-primary: '#b5c4ff'
  secondary: '#445b9e'
  on-secondary: '#ffffff'
  secondary-container: '#a0b6ff'
  on-secondary-container: '#2d4687'
  tertiary: '#4e2200'
  on-tertiary: '#ffffff'
  tertiary-container: '#703400'
  on-tertiary-container: '#f49e64'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#dce1ff'
  primary-fixed-dim: '#b5c4ff'
  on-primary-fixed: '#00164e'
  on-primary-fixed-variant: '#29428d'
  secondary-fixed: '#dbe1ff'
  secondary-fixed-dim: '#b4c5ff'
  on-secondary-fixed: '#00174a'
  on-secondary-fixed-variant: '#2b4384'
  tertiary-fixed: '#ffdbc7'
  tertiary-fixed-dim: '#ffb688'
  on-tertiary-fixed: '#311300'
  on-tertiary-fixed-variant: '#723601'
  background: '#fdf9f2'
  on-background: '#1c1c18'
  surface-variant: '#e6e2dc'
  paper-light: '#f6f4ef'
  paper-surface: '#ffffff'
  paper-elevated: '#ece9e0'
  paper-border: '#e2ded5'
  slate-dark: '#14171f'
  slate-surface: '#1d222e'
  slate-elevated: '#262c3c'
  slate-border: '#31384c'
  text-primary-light: '#1d1f24'
  text-secondary-light: '#585a62'
  text-primary-dark: '#f0f2f7'
  text-secondary-dark: '#a2a8b8'
  track-pomegranate: '#b83232'
  track-terracotta: '#c05621'
  track-olive: '#436a3e'
  track-forest: '#256858'
  track-azur: '#1d69a6'
  track-indigo: '#3f4eb5'
  track-amethyst: '#6f4299'
  track-copper: '#8c4d28'
typography:
  headline-lg:
    fontFamily: Noto Serif
    fontSize: 30px
    fontWeight: '600'
    lineHeight: 38px
  headline-lg-mobile:
    fontFamily: Noto Serif
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
  headline-md:
    fontFamily: Noto Serif
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  headline-sm:
    fontFamily: Noto Serif
    fontSize: 17px
    fontWeight: '600'
    lineHeight: 24px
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
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
  label-lg:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
  hebrew-subtext:
    fontFamily: Noto Serif
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  margin: 1rem
  margin-tablet: 1.5rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 0.75rem
  space-lg: 1rem
  space-xl: 1.5rem
  space-2xl: 2rem
---

Redesign the mobile UI of "Az Kavanu" (אז קבענו), a study tracker and scheduler for Jewish learning
(daf yomi, Mishnah, Tanakh, custom tracks). The attached screenshots are the current, weak design.
Keep the same screens and features; improve layout, hierarchy, typography and delight.
Product facts
- Mobile-first PWA and Android app. Fully bilingual, Hebrew (right-to-left) and English. Every screen must
  work in both directions; use logical start/end alignment, never left/right.
- Offline-first. Data lives on the phone and optionally in the user's own Google Drive. No accounts, no ads.
- Audience: people who study daily, often religious, of all ages. Calm, respectful, trustworthy, not gamified
  or childish.
Screens (4)
1. Calendar (home): today's sessions on top as large tappable cards, each with a track colour stripe, the
   unit to study (e.g. "Berakhot 12a"), a big checkbox to mark it done, and a streak counter. Below, a month
   grid that shows both Gregorian and Hebrew dates, with a coloured dot per track on days it is scheduled and a
   highlighted today. Month navigation and a Hebrew/Gregorian switch. Empty state invites the user to add the
   first track.
2. Tracks: list of study tracks (colour, title, schedule such as "every day" or "Sun-Thu", progress), and a
   "New track" flow: choose a category preset (Daf Yomi, Mishnah Yomit, Tanakh, custom), then schedule,
   colour, optional link template, reminder.
3. Groups: study groups that share one track. Each group card shows its members with a 7-day dot row, streaks,
   an invite-by-email field, "Share invite link" and "Copy invite link" buttons, and "Leave" or "Delete".
   Include the state where Google Drive is not connected yet.
4. Settings, opened from a gear icon in the header (not a tab): Google Drive connection and sync status,
   reminders, language (Hebrew/English), calendar type, Israel/diaspora Torah-reading schedule, export and delete
   data. At the very bottom, a row of small icon links: GitHub, Website, Code, Privacy, Email, Feedback.
Navigation: header with app icon, app name, a sync-status pill ("Local only", "Synced") and a gear button.
Below it, three tabs: Calendar, Tracks, Groups. No footer.
Visual direction
- Warm paper background (#f6f4ef) and deep indigo accent (#27408b), as on the attached screenshots; dark mode
  with a soft slate background (#14171f) and a lighter periwinkle accent (#8fa6ee).
- Each track has its own colour, used for stripes, dots and checkboxes. Provide a palette of 8 colours that
  keep 4.5:1 contrast on both themes.
- A Hebrew-friendly font pairing: a refined serif (e.g. Frank Ruhl Libre) for titles and Hebrew text-of-study,
  a clean sans (e.g. Heebo or Inter) for UI. Generous spacing, 12-16px radii, soft borders, almost no shadows.
- Touch targets of at least 44px. Bottom-reachable primary actions where possible.
- Accessible: visible focus, semantic structure, sufficient contrast, reduced motion respected.
Deliver: the four screens in light and dark, in Hebrew (RTL) and English (LTR), plus the empty and populated
states of Calendar and Groups, and a short design-token sheet (colours, type scale, spacing, radii).