#!/bin/bash
ARGS="{\"project\":\"/Users/martin/projects/hollr/design\",\"file\":\"$1\""
[ -n "$2" ] && ARGS="$ARGS,\"node\":\"$2\""
ARGS="$ARGS}"
OUT=${3:-/tmp/hollr-recto/pic-$(basename "$1" .html)${2:+-$2}.png}
/tmp/hollr-recto/mcp.sh get_picture "$ARGS" | python3 -c '
import json,sys,base64
d=json.load(sys.stdin)["result"]
for c in d["content"]:
    if c["type"]=="image": open(sys.argv[1],"wb").write(base64.b64decode(c["data"])); print("saved", sys.argv[1])
    else: print(c["text"][:800])
' "$OUT"
