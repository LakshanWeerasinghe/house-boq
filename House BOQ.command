#!/bin/zsh
# House BOQ launcher for macOS. Double-click this file in Finder.
# It installs and builds the app when needed, starts the local server and
# opens the app in your browser. Close the Terminal window (or press
# Control-C) to stop the app.
#
# Optional settings, as environment variables: PORT (default 4870),
# BOQ_DATA_DIR (default ~/Library/Application Support/House BOQ), BOQ_NO_OPEN=1
# (do not open the browser).

cd "${0:A:h}" || exit 1

PORT="${PORT:-4870}"
URL="http://127.0.0.1:$PORT"

fail() {
  print -- "\n$1\n"
  [[ -t 0 ]] && read -k1 "?Press any key to close this window."
  exit 1
}

print -- "House BOQ\n"

# Node and pnpm. A window opened by Finder normally has them on the PATH;
# fall back to nvm when it does not.
if ! command -v node >/dev/null 2>&1 && [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  source "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
fi
command -v node >/dev/null 2>&1 || fail "Node.js was not found. Install Node 22.13 or newer from https://nodejs.org and try again."
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' \
  || fail "Node $(node -v) is too old. House BOQ needs Node 22.13 or newer."
command -v pnpm >/dev/null 2>&1 || fail "pnpm was not found. Install it with:  npm install -g pnpm"

# Already running? Then only open the browser.
if curl -sf "$URL/api/health" 2>/dev/null | grep -q '"house-boq"'; then
  print -- "House BOQ is already running at $URL"
  [[ -z "$BOQ_NO_OPEN" ]] && open "$URL"
  exit 0
fi
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  fail "Port $PORT is in use by another program. Close it, or start House BOQ on another port:  PORT=4880 \"$0\""
fi

# First run: install. Later runs: rebuild only when the source is newer than the build.
if [[ ! -d node_modules || ! -d apps/server/node_modules || ! -d apps/web/node_modules ]]; then
  print -- "Installing (first run only, about a minute)…"
  pnpm install || fail "Installing failed. See the messages above."
fi
built=apps/web/dist/index.html
if [[ ! -f $built || -n "$(find apps/web/src apps/web/index.html packages/engine/src -newer $built -print -quit 2>/dev/null)" ]]; then
  print -- "Building…"
  pnpm --silent build || fail "Building failed. See the messages above."
fi

command -v claude >/dev/null 2>&1 \
  || print -- "Note: Claude Code was not found, so \"Read the drawings\" will not work. Everything else will.\n"

# Open the browser once the server answers.
if [[ -z "$BOQ_NO_OPEN" ]]; then
  ( for i in {1..80}; do
      curl -sf "$URL/api/health" >/dev/null 2>&1 && { open "$URL"; break }
      sleep 0.5
    done ) &!
fi

print -- "Starting at $URL"
print -- "Keep this window open while you use the app. Close it or press Control-C to stop.\n"

export PORT NODE_NO_WARNINGS=1
cd apps/server && exec ./node_modules/.bin/tsx src/index.ts
