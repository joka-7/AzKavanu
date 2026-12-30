---
name: ui-check
description: Drive a web app's main flows in a real browser, at phone and desktop widths, in every language it ships including right-to-left, and fix or report what is broken with screenshots. Use after a change to a screen, or when asked to "check the UI", "test it on mobile", "check it in Hebrew / RTL", "does it look right", "test the user flow". Do NOT use for a code-only accessibility review (the frontend role) or for unit tests (/test).
---

# UI Check

Reading a component does not show what the user sees. Run the app, use it, and look at the
pictures.

## Steps

1. **Choose what to check.** After a change: the screens it touches and one flow through them. For a
   whole app: the three to five things people come to do. Write each flow as steps with the expected
   result, before opening the browser.
2. **Set up.** Start the app the way the README or CI does, with test data. Use the project's browser
   tool if it has one; otherwise Playwright. Never sign in with, or change, a real user's data.
3. **Cover this grid** for each flow. If time is short, drop cells from the bottom and say which.

   | Axis | Values |
   |---|---|
   | Width | 360, 1280, then 768 |
   | Language | every one the app ships, right-to-left first if there is one |
   | Theme | light and dark, if both exist |

4. **At each step, check by script:**
   - no console error and no failed request;
   - no sideways scroll: `document.documentElement.scrollWidth <= clientWidth`;
   - controls can be reached and used with the keyboard, and focus is visible;
   - tap targets are at least 24px in both directions, and 44px for main actions on a phone.
5. **Take a screenshot and look at it.** Scripts miss overlaps, cut-off text, bad contrast and a
   layout that is simply ugly. Look at every one you take.
6. **Force the states people hit in real use**: nothing to show yet, slow loading, a failed request,
   no connection, very long text, and a wrong value in a form.
7. **Fix or report.** Fix what the current change broke, then run the same step again. Report older
   problems instead of widening the diff.

## Right-to-left

- `dir="rtl"` and `lang` are on `<html>` and change with the language.
- Layout uses logical properties (`margin-inline-start`, `inset-inline-end`, `text-align: start`).
  Search the CSS for `left` and `right`: each one is a suspect.
- Arrows, back buttons, progress and swipe directions flip. Logos, media controls, phone numbers and
  code do not.
- Mixed text keeps its order: a number, a Latin name or a link inside a right-to-left sentence, with
  its punctuation. Isolate user text with `<bdi>` or `dir="auto"`.
- No text in the other language is left on the screen, including dates, errors and `aria-label`s.

## Keep it from coming back

When a flow matters and the project already has browser tests, add this one: find elements by role and
name, wait for a state and never for a time, and use no real network. If it has none, propose one test
for the most important flow. Do not add a framework without asking.

## Rules

- Do not say a screen works if you did not open it. List the cells you skipped.
- Never change a test or a snapshot only to make it pass.
- An emulated phone is not a phone. Say so when the change depends on touch, the on-screen keyboard,
  installing, or a specific browser.

## Output

A table of flow by width and language with pass or fail, then each problem: where, the steps, what was
expected, what happened, and its screenshot. Then what was fixed and what was not checked. Keep the
screenshots outside the repository.
