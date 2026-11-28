# Google Stitch prompt for Az Kavanu

Attach the screenshots in `docs/design/screenshots/` (`en-*` left-to-right, `he-*` right-to-left),
then paste the prompt below. They show the current UI at 390×844, which the redesign should replace.

```text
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
```

Notes for whoever applies the result
- Every string comes from `apps/web/src/i18n.ts`; keep both languages in sync.
- Styles are plain CSS in `apps/web/src/styles.css` with custom properties on `:root`.
