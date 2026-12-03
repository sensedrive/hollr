#!/bin/bash
REG="$HOME/Library/Application Support/design.recto.app/open.json"
PORT=$(python3 -c 'import json,sys;d=json.load(open(sys.argv[1]));r="/Users/martin/projects/hollr/design";print(d["projects"].get(r,{}).get("port") or list(d["engines"].values())[0]["port"])' "$REG")
curl -s -m 120 "http://127.0.0.1:$PORT/mcp" -H 'content-type: application/json' \
  -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"$1\",\"arguments\":${2:-{\}}}}"
