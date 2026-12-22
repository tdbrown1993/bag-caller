#!/bin/sh
# Runs the tests with the JavaScript engine built into macOS, or with Node if you have it.
cd "$(dirname "$0")/.." || exit 1
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
REPORT='results.forEach(r=>LOG((r.ok?"ok   ":"FAIL ")+r.name+(r.ok?"":" - "+r.error)));
const bad=results.filter(r=>!r.ok).length; LOG((results.length-bad)+" passed, "+bad+" failed");'
if [ -x "$JSC" ]; then
  out=$("$JSC" -e "load('app.js'); load('tests/tests.js'); const LOG=print; $REPORT")
elif command -v node >/dev/null; then
  out=$(node -e "const fs=require('fs'); const LOG=console.log; eval(fs.readFileSync('app.js','utf8')+fs.readFileSync('tests/tests.js','utf8')+process.argv[1])" "$REPORT")
else
  echo "No JavaScript engine found. Open tests/index.html in a browser instead."; exit 1
fi
status=$?
echo "$out"
[ $status -eq 0 ] && echo "$out" | grep -q ', 0 failed'
