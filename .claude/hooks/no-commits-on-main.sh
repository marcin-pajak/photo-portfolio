#!/bin/sh
# Claude Code PreToolUse hook: stops `git commit` and `git push` when they
# would put changes on main. Every change goes through a pull request
# (see AGENTS.md). Exit code 2 blocks the command and shows the message.
#
# This is a local convenience, not the real control: the real one is the
# branch protection on GitHub.
input=$(cat)
command=$(printf '%s' "$input" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("tool_input", {}).get("command", ""))' 2>/dev/null)

case "$command" in
  *"git commit"*|*"git push"*|*"git merge"*|*"git cherry-pick"*) ;;
  *) exit 0 ;;
esac

dir="${CLAUDE_PROJECT_DIR:-.}"
branch=$(git -C "$dir" branch --show-current 2>/dev/null)

# Naming main as the push target counts wherever HEAD is.
case "$command" in
  *"git push"*" main"*|*"git push"*":main"*)
    echo "Blocked: pushing to main. Push a branch and open a pull request instead (see AGENTS.md)." >&2
    exit 2 ;;
esac

if [ "$branch" = "main" ]; then
  # Switching away from main first, in the same command, is fine.
  case "$command" in
    *"git checkout -b"*|*"git switch -c"*|*"git checkout -q -b"*) exit 0 ;;
  esac
  echo "Blocked: on main. Create a branch first (git checkout -b <topic>), then commit, push and open a pull request (see AGENTS.md)." >&2
  exit 2
fi
exit 0
