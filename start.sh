#!/bin/sh
# Sets BrainMirror up the first time, then starts it in the browser.
cd "$(dirname "$0")" || exit 1
command -v npm >/dev/null || { echo "BrainMirror needs Node.js 18 or later: https://nodejs.org"; exit 1; }
[ -d node_modules/three ] && [ -f public/models/face_landmarker.task ] || npm install || exit 1
exec node server.mjs --open
