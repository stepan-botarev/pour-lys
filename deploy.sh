#!/bin/sh
# usage: ./deploy.sh "commit message"
# Bumps the ?v= cache-buster on css/js, commits, pushes to GitHub Pages and deploys to Firebase Hosting.
cd "$(dirname "$0")" || exit 1
v=$(date +%s)
sed -i '' -E "s/((styles\.css|config\.js|app\.js|gate\.js|favicon\.svg))\?v=[0-9]+/\1?v=$v/g" index.html
git add -A
git commit -q -m "${1:-Update}

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
GIT_TERMINAL_PROMPT=0 git push
# Also publish to Firebase Hosting (https://pour-lys.web.app); skipped quietly if not logged in.
if command -v npx >/dev/null 2>&1; then
  [ -d "$HOME/.firebase-pourlys" ] && export XDG_CONFIG_HOME="$HOME/.firebase-pourlys"
  npx --yes firebase-tools deploy --only hosting 2>&1 | tail -3 || echo "Firebase deploy skipped"
fi
