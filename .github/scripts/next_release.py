#!/usr/bin/env python3
"""Compute the next release version and notes from conventional commits.

Usage: next_release.py [--bump auto|patch|minor|major] [--notes FILE]

Prints the next version (without the leading "v") on stdout and writes the
release notes (Markdown) to --notes.

Releases are tagged on a commit *off* main that only bumps package.json (see
.github/workflows/release.yml), so the latest release is found among all
`vX.Y.Z` tags rather than with `git describe`. `git log vX.Y.Z..HEAD` still
selects exactly the commits since that release, because the parent of the
tagged commit is on main.

Bump rules (https://www.conventionalcommits.org):
  breaking change (`type!:` or a `BREAKING CHANGE:` footer) -> major
      (minor while the version is 0.x)
  feat                                                     -> minor
  fix, perf                                                -> patch
  anything else                                            -> no release
The first release is 0.1.0.
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from dataclasses import dataclass

INITIAL_VERSION = (0, 1, 0)
TAG_RE = re.compile(r'^v(\d+)\.(\d+)\.(\d+)$')
SUBJECT_RE = re.compile(r'^(?P<type>\w+)(?:\((?P<scope>[^)]*)\))?(?P<bang>!)?:\s*(?P<desc>.+)$')
BREAKING_FOOTER_RE = re.compile(r'^BREAKING[ -]CHANGE:', re.MULTILINE)
LEVELS = {'none': 0, 'patch': 1, 'minor': 2, 'major': 3}

SECTIONS = [
    ('breaking', 'Breaking changes'),
    ('feat', 'Features'),
    ('fix', 'Bug fixes'),
    ('perf', 'Performance'),
    ('other', 'Other changes'),
]


@dataclass
class Commit:
    sha: str
    subject: str
    body: str
    type: str | None = None
    scope: str | None = None
    desc: str = ''
    breaking: bool = False

    @classmethod
    def parse(cls, sha: str, subject: str, body: str) -> 'Commit':
        commit = cls(sha, subject.strip(), body)
        match = SUBJECT_RE.match(commit.subject)
        if match:
            commit.type = match['type'].lower()
            commit.scope = match['scope'] or None
            commit.desc = match['desc'].strip()
            commit.breaking = bool(match['bang']) or bool(BREAKING_FOOTER_RE.search(body))
        else:
            commit.desc = commit.subject
        return commit

    @property
    def level(self) -> str:
        if self.breaking:
            return 'major'
        return {'feat': 'minor', 'fix': 'patch', 'perf': 'patch'}.get(self.type or '', 'none')

    @property
    def section(self) -> str:
        if self.breaking:
            return 'breaking'
        return self.type if self.type in ('feat', 'fix', 'perf') else 'other'


def git(*args: str) -> str:
    return subprocess.run(['git', *args], check=True, capture_output=True, text=True).stdout


def latest_release() -> tuple[int, int, int] | None:
    versions = [tuple(map(int, m.groups())) for t in git('tag', '--list', 'v*').split()
                if (m := TAG_RE.match(t))]
    return max(versions) if versions else None


def commits_since(version: tuple[int, int, int] | None) -> list[Commit]:
    rev = f'v{".".join(map(str, version))}..HEAD' if version else 'HEAD'
    log = git('log', '--no-merges', '--format=%H%x1f%s%x1f%b%x1e', rev)
    commits = []
    for record in log.split('\x1e'):
        if record.strip():
            sha, subject, body = record.strip('\n').split('\x1f', 2)
            commits.append(Commit.parse(sha, subject, body))
    commits.reverse()  # oldest first
    return [c for c in commits if not (c.type == 'chore' and c.scope == 'release')]


def bump(version: tuple[int, int, int], level: str) -> tuple[int, int, int]:
    major, minor, patch = version
    if level == 'major' and major == 0:
        level = 'minor'  # 0.x: breaking changes bump the minor version
    if level == 'major':
        return major + 1, 0, 0
    if level == 'minor':
        return major, minor + 1, 0
    return major, minor, patch + 1


def render_notes(commits: list[Commit], repo_url: str | None) -> str:
    lines: list[str] = []
    for key, title in SECTIONS:
        entries = [c for c in commits if c.section == key]
        if not entries:
            continue
        lines += [f'### {title}', '']
        for c in entries:
            scope = f'**{c.scope}:** ' if c.scope else ''
            short = c.sha[:7]
            ref = f'[`{short}`]({repo_url}/commit/{c.sha})' if repo_url else f'`{short}`'
            desc = c.desc[:1].upper() + c.desc[1:]
            lines.append(f'- {scope}{desc} ({ref})')
        lines.append('')
    return '\n'.join(lines).strip() + '\n'


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--bump', choices=['auto', 'patch', 'minor', 'major'], default='auto')
    parser.add_argument('--notes', help='write the release notes to this file')
    parser.add_argument('--repo-url', help='link commits to <repo-url>/commit/<sha>')
    args = parser.parse_args()

    current = latest_release()
    commits = commits_since(current)
    if not commits:
        print('No commits since the last release.', file=sys.stderr)
        return 1

    if current is None:
        version = INITIAL_VERSION
    else:
        level = args.bump
        if level == 'auto':
            level = max((c.level for c in commits), key=LEVELS.__getitem__)
            if level == 'none':
                print(f'No feat, fix, perf or breaking commits since v{".".join(map(str, current))}; '
                      'nothing to release. Choose an explicit bump to release anyway.',
                      file=sys.stderr)
                return 1
        version = bump(current, level)

    if args.notes:
        with open(args.notes, 'w', encoding='utf-8') as f:
            f.write(render_notes(commits, args.repo_url))
    print('.'.join(map(str, version)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
