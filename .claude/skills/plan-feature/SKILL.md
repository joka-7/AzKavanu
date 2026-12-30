---
name: plan-feature
description: Turn a rough idea into GitHub issues that are ready to build - settle the goal, scope and acceptance criteria, split the work into small slices, and file them in the repo's own issue form after the user approves. Use when the user has an idea, a wish or a vague request ("I want users to be able to...", "plan this feature", "break this down", "write issues for this"). Do NOT use to build issues that exist (work-issues) or to write a full technical design (write-design-doc).
---

# Plan a Feature

The output is issues that someone who was not in this conversation can build and check. This is
the step before `work-issues`.

## Steps

1. **Look before asking.** Read the code the idea touches, the README, and the open and closed issues.
   Part of it may exist, be queued, or have been rejected before. Say so if it was.
2. **State the goal in one line**: who can do what that they cannot do now, and why it matters. If the
   idea is a solution ("add a button"), name the problem behind it.
3. **Ask only what changes the plan**, in one message, at most three questions, each with the answer
   you would pick. Decide the rest yourself and list it as assumptions.
4. **Draw the line.** Name the smallest version that is useful on its own, and what is left out of it.
   What is out of scope matters as much as what is in.
5. **Slice it.** Each issue gives one result a user could see and fits in one reviewable pull request.
   Split by result, not by layer: "a visitor can save a page", not "backend" and "frontend". Put the
   riskiest unknown first, and state dependencies.
6. **Write each issue** in the repo's own form (`.github/ISSUE_TEMPLATE/`). Without one, use *Goal*,
   *Context*, *Acceptance criteria*, *Constraints*, *Out of scope*.
7. **Show the list and wait for approval.** Titles and acceptance criteria are enough to decide on.
8. **File them** once approved, and link the dependencies. Issues filed through the API do not get
   the form's labels, so set them. Add `ready` only to those the user approved for building; if the
   label does not exist, ask before creating it.

## Acceptance criteria

Each one can be checked by someone who did not write it, with a yes or a no.

- Weak: "search is fast", "handles errors", "works on mobile".
- Good: "results for a two-word search show within 1 second on the sample data", "with no connection,
  the saved list still opens and says it is offline", "at 360px wide nothing scrolls sideways".

Cover, where they apply: the main path, nothing to show, a failure, no permission, phone width, each
language the app ships, and what happens to data that users already have.

## When a design is needed first

A new service, a storage or data-model change, or a choice that is hard to undo needs a decision
before slices: use `write-design-doc`, and `threat-model` if it touches sign-in, personal data or
payments. Then come back and slice.

## Rules

- Do not build. This skill ends with issues.
- Do not invent requirements, users or numbers. Mark each assumption as one.
- An issue in a public repository is public: no secrets, no private project names, and no
  exploitable detail of an open security problem.
- If the idea is one small change, write one issue. If it is not worth doing, say why.

## Output

The issues with their links in build order, the assumptions made, and what was left out.
