# Plan: choosing what to study when making a track

Status: **proposal, nothing built.** For the owner's approval before any code (the project rules
ask for a plan first when a data model or a new data source is involved).

## What is wrong today

- Making a track starts from a field list (`CATEGORIES` in `apps/web/src/presets.ts`), then ready-made
  tracks, then a form whose first choice is **Material** with four options: an established cycle,
  Talmud daf by daf, Mishnah one by one, numbered units, no fixed material. "Numbered units" and "no
  fixed material" read as the same thing, and a person who wants "Yerushalmi at my own pace" or
  "Rambam from where I am" finds no entry (`talmudOwn` and `mishnahOwn` exist; Kitzur Shulchan Aruch
  and Mishnah Berurah exist as unit counts; Yerushalmi, Rambam, Tanakh books and Tehillim at your own
  pace do not).
- There is nothing to type. A person who knows they want "Bava Metzia" or "Rambam" must browse.
- Starting somewhere other than the beginning is possible (`startUnit` in the sequential schedule,
  `Schedule` in `packages/core/src/model.ts`) but is buried in the form and counted in raw numbers.

## Proposal

One entry point for a new track, in this order on the screen:

1. **A search box**, "What do you want to study?". Typing shows suggestions from the first letter;
   tapping one starts the track.
2. **Below it, the same fields as today** (Judaism, Languages, and so on), for browsing.

**What a suggestion is.** Every suggestion is one of three kinds, shown with plain labels:

- *A daily cycle*: "Daf Yomi, with everyone". Needs no further question.
- *A text at my own pace*: "Bava Metzia, from where I am". The next screen asks, in this order, **where
  are you up to?** (the text's own sections: tractate, then daf; book, then chapter; and "from the
  beginning" as the default), **how much each time**, and **which days**. The first sentence on that
  screen shows the result in words: "Berakhot 2a today, then one daf each study day".
- *My own list*: for things that are not a known text. Two choices, with plain wording replacing "numbered
  units" and "no fixed material": "My own list (lessons, exercises, chapters you number yourself)" asks
  for a name for one item and how many there are; "Just count my sessions" asks for nothing.

**Search.** Client-side, over a static index of names with aliases in English, Hebrew (with and without
vowel marks) and French. It matches the start of any word, ignores case, vowel marks and final letters,
and shows at most 8 results grouped by kind. No dependency: a small function in `packages/core`
(`searchMaterials`), tested with a table of queries.

**Where the texts come from.**

| Material | Source today | Gap |
| --- | --- | --- |
| Talmud Bavli, Mishnah | `getCurriculum('talmud' / 'mishnah')` in `packages/core/src/curricula.ts`, built from `@hebcal/learning` (already a dependency) | none |
| Daily cycles | `FIXED_CYCLES` in `model.ts` | none |
| Yerushalmi, Rambam, Shulchan Aruch / Mishnah Berurah, Tanakh books and chapters, Tehillim | only as fixed cycles or unit counts (`totalUnits`) | needs a table of sections and unit counts per text |

The tables for the gap row are small static data: names in Hebrew, English and (where the source has
them) French, and a count of units per section. **Decided: take only the structure from the owner's other
apps, never their texts.** The three apps (Shas Radar, Ot va-Ot, Helech va-Ruach) already hold the
structure of these texts in their `data/` folders, all exported from Sefaria:

| Material | Found in | What the structure gives |
| --- | --- | --- |
| Talmud Bavli, 37 tractates | Shas Radar `data/shas.json.gz` | Hebrew and English names, the seder, the dafim |
| Mishnah | Shas Radar `data/mishnah.json.gz`, `mishnayomi.json` | tractates, chapters |
| Yerushalmi, 39 tractates | Shas Radar `data/yerushalmi.json.gz` | names, seder, chapters and halakhot |
| Tanakh, 39 books | Ot va-Ot `data/tanakh.json.gz` | Hebrew, English and French names, chapters, the section (Torah, Prophets, Writings) |
| Mishneh Torah, 88 units | Helech va-Ruach `data/mishneh-torah.json.gz` | the laws and their chapters |
| Shulchan Arukh (7 units), Kitzur, Mishnah Berurah | Helech va-Ruach `data/shulchan-arukh.json.gz` and the others | parts and simanim |

Those files are 300 MB together because they hold the whole texts; Az Kavanu needs none of that. A
generator script in `scripts/` reads them and writes one small file (names and unit counts only, a few
hundred kilobytes at most) into `packages/core`, with Sefaria credited as the source. A test compares the
file's counts with `@hebcal/learning` wherever it covers the same text, and the generator can be run again
when the sources change. Nothing from the texts themselves is copied, so the texts' licenses (the Gemara's
is CC-BY-NC, the Tanakh, Mishneh Torah and Shulchan Arukh are public domain) do not apply to what is
stored; the source is named in the file and on the privacy page's sources line only if the owner wants it
there. The generator needs the three repos checked out beside this one and is run by hand, not in CI.

**Links.** Each text keeps the link it has now: the built-in link, or a Sefaria template, or the
author's own apps (`packages/core/src/apps.ts`). A new text starts with a Sefaria template if it has one.

## Data model and compatibility

- Tracks that exist keep working unchanged: the new flow produces the same `sequential` and `fixedCycle`
  schedules.
- New texts need new values in `CURRICULA` (`'yerushalmi'`, `'rambam'`, `'tanakh'`, …). An older app reading
  a track with an unknown value would fail validation, so these tracks are written at a new tracks-document
  version (the pattern `TRACK_GOAL_SCHEMA_VERSION` already uses): an older app refuses the document and
  keeps syncing, instead of dropping the track. Tracks of Talmud, Mishnah and cycles stay at the old version.
- No new place data goes, and the privacy page does not change (everything stays on the device and in the
  person's own Drive).

## Wording change that goes with it

Replace "Material" and its four options with the three kinds above; no "numbered units" or "no fixed
material" on screen. Every string in English, Hebrew and French, and the layout works right to left.

## Phases

1. Core: the table of texts, `searchMaterials`, `CURRICULA` additions with the version gate. Tests first.
2. New-track screen: search box and suggestions, "where are you up to" step, the three kinds, wording.
3. Remove the old material select; strings; docs; repo map.
4. Independent review; try on a phone and a computer.

Not in the first release: suggestions based on what the person has done before, searching inside a text
for a specific passage, and importing a list from the other apps.

## Questions for the owner

1. ~~Where the data comes from~~: decided, the structure from the three apps as above.
2. Is the order of the three kinds right, and is "Just count my sessions" worth keeping?
3. Should the search box also offer "a track called <what I typed>" when nothing matches, as an easy way to
   make a plain track by its name?
4. Should Sefaria be named in the app (for example in the settings, next to the other apps) or only in the
   data file?
