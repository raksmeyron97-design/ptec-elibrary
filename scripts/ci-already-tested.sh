#!/usr/bin/env bash
# Has CI already passed on exactly the code of this merge commit?
#
# A pull request is tested as "main + the branch". When the branch already
# contained everything on main, merging it adds a commit but changes no file,
# so the suite that just passed on the pull request would run a second time on
# the same bytes. docker-publish.yml asks this script first and skips the
# repeat.
#
# Prints `tested=true` only when ALL of these hold, and `tested=false` for
# anything else, including any error. A wrong "false" costs time; a wrong
# "true" would ship untested code.
#   1. HEAD is a merge of two parents (main, then the pull request's branch).
#   2. Main was already part of the branch, and the merge changed no file.
#   3. Every check in REQUIRED passed on the branch's last commit.
#
# Needs: full git history, GH_TOKEN with `checks: read`, GITHUB_REPOSITORY.
set -uo pipefail

REQUIRED="test e2e seo-check"

no() {
  echo "tested=false"
  echo "Running the full suite: $1" >&2
  exit 0
}

parents=$(git rev-list --parents -n 1 HEAD 2>/dev/null) || no "cannot read the history"
[ "$(wc -w <<<"$parents")" -eq 3 ] || no "this is not a merge commit"

main_before=$(git rev-parse 'HEAD^1')
branch=$(git rev-parse 'HEAD^2')
git merge-base --is-ancestor "$main_before" "$branch" || no "main had moved on since the pull request was tested"
git diff --quiet "$branch" HEAD || no "the merge changed files"

# `filter=latest` answers with the newest run of each check, so a check that
# passed after a retry counts and one that failed after a retry does not.
passed=$(gh api "repos/$GITHUB_REPOSITORY/commits/$branch/check-runs?filter=latest&per_page=100" \
  --jq '.check_runs[] | select(.app.slug == "github-actions") | "\(.name)=\(.conclusion)"') || no "cannot read the checks"

for check in $REQUIRED; do
  results=$(grep "^$check=" <<<"$passed") || no "'$check' did not run on the pull request"
  if grep -qv "=success$" <<<"$results"; then no "'$check' did not pass on the pull request"; fi
done

echo "tested=true"
echo "Commit $branch passed ($REQUIRED) and this merge changes nothing. Not repeating it." >&2
