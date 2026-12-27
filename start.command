#!/bin/zsh -l
# Sets BrainMirror up the first time, then starts it in the browser.
cd "$(dirname "$0")"
url=http://localhost:5178
show() { open -a "Google Chrome" $url 2>/dev/null || open $url; }
if nc -z 127.0.0.1 5178 2>/dev/null; then show; exit; fi
if ! command -v npm >/dev/null; then
  echo "BrainMirror needs Node.js. Install the LTS version from https://nodejs.org, then open this file again."
  read -k1 "?Press any key to close."; exit 1
fi
if [[ ! -d node_modules/three || ! -d node_modules/@mediapipe/tasks-vision || ! -f public/models/face_landmarker.task ]]; then
  echo "First-time setup…"
  npm install || { read -k1 "?Setup failed. Press any key to close."; exit 1; }
fi
(sleep 1; show) &
exec node server.mjs
