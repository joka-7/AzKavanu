#!/usr/bin/env python3
"""Collect GitHub PRs and issues, deploys and errors into one data.json for the session board."""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

Item = dict[str, Any]
Search = Callable[[str, int], dict[str, Any]]

PAGE = 100
SEARCH_CAP = 1000  # GitHub search never returns more than this many results per query
FIRST_DAY = date(2008, 1, 1)
RETRIES = 4
WORKERS = 4

# Conventional Commits prefix, or label, to the board's type.
TYPES = {
    "feat": "feature", "feature": "feature", "enhancement": "feature", "idea": "request",
    "request": "request", "fix": "bug", "bug": "bug", "hotfix": "bug", "docs": "docs",
    "documentation": "docs", "deps": "deps", "dependencies": "deps",
}
MAINTENANCE = {"chore", "build", "ci", "refactor", "test", "style", "perf", "revert"}
FAILED = {"ERROR", "FAILED", "BUILD_FAILED", "UPDATE_FAILED", "PRE_DEPLOY_FAILED"}
SKIPPED = {"CANCELED", "CANCELLED", "BLOCKED"}
SESSION_STATES = {"waiting", "working", "review", "done"}
SESSION = re.compile(r"\bsession_[A-Za-z0-9]+")
SUCCEEDED = {"READY", "LIVE", "DEACTIVATED"}  # Render marks a superseded deploy "deactivated"


class CollectError(Exception):
    """The board's data could not be collected completely."""


def classify(title: str, labels: list[str], bot: bool) -> str:
    """Return the board type for a PR or issue, from its title prefix, then its labels."""
    if bot:
        return "deps"
    prefix = re.match(r"\s*([A-Za-z]+)(?:\(([^)]*)\))?!?:", title)
    if prefix and (prefix.group(2) or "").lower().startswith("deps"):
        return "deps"
    tags = re.match(r"\s*(?:\[[^\]]*\]\s*)+", title)
    words = ([prefix.group(1)] if prefix
             else re.findall(r"\[([^\]]*)\]", tags.group()) if tags else [])
    for word in words:
        if word.lower() in TYPES:
            return TYPES[word.lower()]
        if word.lower() in MAINTENANCE:
            return "chore"
    for label in labels:
        if label.lower() in TYPES:
            return TYPES[label.lower()]
    first = title.strip().split(" ", 1)[0].lower()
    if first in {"fix", "fixes"}:
        return "bug"
    if first in {"add", "adds", "support"}:
        return "feature"
    if first in {"bump", "group", "update"}:
        return "chore"
    return "other"


def github_item(raw: dict[str, Any]) -> Item:
    """Turn one GitHub search result into a board item."""
    app = raw["repository_url"].rsplit("/", 1)[1]
    pull = raw.get("pull_request")
    login = (raw.get("user") or {}).get("login", "")
    bot = login.endswith("[bot]")
    merged = (pull or {}).get("merged_at")
    if raw["state"] == "open":
        state = "draft" if raw.get("draft") else "open"
    elif merged or (not pull and raw.get("state_reason") in (None, "completed")):
        state = "done"
    else:
        state = "dropped"
    linked = re.findall(r"claude\.ai/code/(session_[A-Za-z0-9]+)", raw.get("body") or "")
    return {
        "id": f"gh-{app}-{raw['number']}",
        "kind": "pr" if pull else "issue",
        "type": classify(raw["title"], [label["name"] for label in raw.get("labels", [])], bot),
        "app": app,
        "title": raw["title"],
        "number": raw["number"],
        "url": raw["html_url"],
        "state": state,
        "created": raw["created_at"],
        "ended": merged or raw.get("closed_at"),
        "bot": bot,
        "session": linked[-1] if linked else "",
    }


def gh_search(query: str, page: int) -> dict[str, Any]:
    """Run one page of GitHub's issue search through the gh CLI, waiting out rate limits."""
    command = ["gh", "api", "-X", "GET", "search/issues", "-f", f"q={query}",
               "-f", "sort=created", "-F", f"per_page={PAGE}", "-F", f"page={page}"]
    error = ""
    for attempt in range(RETRIES):
        run = subprocess.run(command, capture_output=True, text=True, check=False)
        if run.returncode == 0:
            answer: dict[str, Any] = json.loads(run.stdout)
            return answer
        error = run.stderr.strip()
        if attempt + 1 < RETRIES and re.search(r"rate limit|HTTP (403|429|5\d\d)", error):
            print(f"GitHub asked to slow down, waiting ({error[:80]})", file=sys.stderr)
            time.sleep(20)
            continue
        break
    raise CollectError(f"GitHub search failed for {query!r}: {error}")


def search_all(query: str, start: date, end: date, search: Search) -> list[dict[str, Any]]:
    """Return every result created in [start, end], halving the range past the search cap."""
    ranged = f"{query} created:{start}..{end}"
    first = search(ranged, 1)
    total = first["total_count"]
    if total > SEARCH_CAP:
        if start == end:
            raise CollectError(f"More than {SEARCH_CAP} results on {start}; cannot split further")
        middle = start + (end - start) // 2
        return (search_all(query, start, middle, search)
                + search_all(query, middle + timedelta(days=1), end, search))
    if first.get("incomplete_results"):
        raise CollectError(f"GitHub returned incomplete results for {ranged!r}; try again")
    pages = range(2, (total + PAGE - 1) // PAGE + 1)
    with ThreadPoolExecutor(WORKERS) as pool:
        rest = pool.map(lambda page: search(ranged, page)["items"], pages)
        found: list[dict[str, Any]] = list(first["items"])
        for items in rest:
            found += items
        return found


def iso(value: Any) -> str:
    """Return an ISO timestamp for epoch milliseconds or an ISO string."""
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value / 1000, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return str(value)


def deploy_title(message: str) -> str:
    """Return the line of a commit message that says what changed."""
    lines = [line.strip() for line in message.splitlines() if line.strip()]
    if len(lines) > 1 and lines[0].startswith("Merge pull request"):
        return lines[1]
    return lines[0] if lines else "Deploy"


def deploy_item(host: str, raw: dict[str, Any]) -> Item:
    """Build a board item from the fields every deploy shares, whatever its host."""
    status = str(raw["status"]).upper()
    state = ("failed" if status in FAILED else "dropped" if status in SKIPPED
             else "done" if status in SUCCEEDED else "open")
    return {
        "id": f"{host}-{raw['id']}", "kind": "deploy", "type": "deploy", "host": host,
        "app": raw["app"], "service": raw["service"], "title": deploy_title(raw["message"]),
        "url": raw.get("url", ""), "site": raw.get("site", ""), "state": state,
        "production": raw["production"], "created": iso(raw["created"]),
        "ended": iso(raw["created"]), "bot": False,
    }


def vercel_items(payload: Any) -> list[Item]:
    """Read the saved answer of Vercel's list-deployments tool or REST endpoint."""
    found = payload
    while isinstance(found, dict):
        found = found.get("result", found.get("deployments"))
    if not isinstance(found, list):
        raise CollectError("No deployments list in the Vercel file")
    items = []
    for raw in found:
        meta = raw.get("meta") or {}
        items.append(deploy_item("vercel", {
            "id": raw.get("id") or raw["uid"], "service": raw["name"],
            "app": meta.get("githubRepo") or raw["name"],
            "message": meta.get("githubCommitMessage", ""),
            "url": raw.get("inspectorUrl", ""),
            "site": f"https://{raw['url']}" if raw.get("url") else "",
            "status": raw.get("state") or raw.get("readyState", ""),
            "created": raw["created"], "production": raw.get("target") == "production",
        }))
    return items


def render_items(payload: list[dict[str, Any]]) -> list[Item]:
    """Read [{service, repo, url, dashboard, deploys: [...]}], deploys as Render returns them."""
    items = []
    for service in payload:
        app = service.get("repo", "").rstrip("/").rsplit("/", 1)[-1] or service["service"]
        for raw in service["deploys"]:
            items.append(deploy_item("render", {
                "id": raw["id"], "service": service["service"], "app": app,
                "message": (raw.get("commit") or {}).get("message", ""),
                "url": service.get("dashboard", ""), "site": service.get("url", ""),
                "status": raw["status"], "created": raw["createdAt"], "production": True,
            }))
    return items


def error_items(payload: list[dict[str, Any]]) -> list[Item]:
    """Read [{app, title, count, first, last, url}], one entry per distinct logged error."""
    return [{
        "id": "log-" + re.sub(r"[^A-Za-z0-9]+", "-", f"{raw['app']}-{raw['title']}")[:90].strip("-"),
        "kind": "error", "type": "bug", "app": raw["app"], "title": raw["title"],
        "count": raw.get("count", 1), "url": raw.get("url", ""), "state": "open",
        "created": raw.get("first", raw["last"]), "ended": raw["last"], "bot": False,
    } for raw in payload]


def link_sessions(items: list[Item], sessions: list[Item], owners: list[str],
                  search: Search) -> list[Item]:
    """Mark each PR with the session whose branch it came from; return the sessions to show.

    A session link written in the PR itself wins over a branch match.
    """
    pulls = {item["url"]: item for item in items if item["kind"] == "pr"}
    lookups = [(session["id"], f"user:{owner} is:pr head:{branch}")
               for session in sessions for branch in session.get("branches", [])
               for owner in owners if branch not in {"main", "master", "dev"}]
    with ThreadPoolExecutor(WORKERS) as pool:
        answers = list(pool.map(lambda lookup: search(lookup[1], 1)["items"], lookups))
    for (session_id, _), found in zip(lookups, answers):
        for raw in found:
            pull = pulls.get(raw["html_url"])
            if pull and not pull["session"]:
                pull["session"] = session_id
    names = {item["app"].lower(): item["app"] for item in items}
    shown = []
    for session in sessions:
        if not SESSION.fullmatch(session["id"]):
            raise CollectError(f"Not a session id: {session['id']!r}")
        if session["state"] not in SESSION_STATES:
            raise CollectError(f"Unknown session state: {session['state']!r}")
        apps = [names.get(app.lower(), app) for app in session.get("apps", [])]
        apps += [item["app"] for item in items if item.get("session") == session["id"]]
        shown.append({"id": session["id"], "title": session["title"],
                      "updated": session["updated"], "state": session["state"],
                      "note": session.get("note", "")[:400], "apps": list(dict.fromkeys(apps))})
    return sorted(shown, key=lambda session: str(session["updated"]), reverse=True)


def load(path: str) -> Any:
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise CollectError(f"Cannot read {path}: {error}") from error


def collect(args: argparse.Namespace, search: Search = gh_search) -> list[Item]:
    """Gather every source named on the command line, newest first, without duplicates."""
    items: list[Item] = []
    today = datetime.now(timezone.utc).date() + timedelta(days=1)
    for owner in args.owner:
        for kind in ("pr", "issue"):
            raw = search_all(f"user:{owner} is:{kind}", args.since, today, search)
            items += [github_item(entry) for entry in raw]
    readers = ((args.vercel, vercel_items), (args.render, render_items), (args.errors, error_items))
    for paths, reader in readers:
        for path in paths:
            items += reader(load(path))
    unique = {item["id"]: item for item in items}
    return sorted(unique.values(), key=lambda item: item["ended"] or item["created"], reverse=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--owner", action="append", default=[], help="GitHub user or organization")
    parser.add_argument("--since", type=date.fromisoformat, default=FIRST_DAY,
                        help="only PRs and issues created from this day (YYYY-MM-DD)")
    parser.add_argument("--vercel", action="append", default=[], help="saved Vercel deployments")
    parser.add_argument("--render", action="append", default=[], help="saved Render deploys")
    parser.add_argument("--errors", action="append", default=[], help="saved list of logged errors")
    parser.add_argument("--sessions", help="saved list of the user's Claude sessions")
    parser.add_argument("--output", required=True, help="where to write data.json")
    args = parser.parse_args(argv)
    try:
        items = collect(args)
        sessions = (link_sessions(items, load(args.sessions), args.owner, gh_search)
                    if args.sessions else [])
    except CollectError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    # The first record carries the sync time and which sources were read, so that the board
    # can say "not connected" instead of showing an empty list as good news.
    header = {"id": "_sync", "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
              "sources": [name for name in ("owner", "vercel", "render", "errors")
                          if getattr(args, name)], "sessions": sessions}
    lines = ",\n".join(json.dumps(entry, ensure_ascii=False) for entry in [header, *items])
    Path(args.output).write_text(f"[\n{lines}\n]\n", encoding="utf-8")
    counts: dict[str, int] = {}
    for item in items:
        key = f"{item['kind']}:{item['state']}"
        counts[key] = counts.get(key, 0) + 1
    print(json.dumps(counts, indent=1, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
