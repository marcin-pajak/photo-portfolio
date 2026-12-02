#!/usr/bin/env python3
import json, os, sys
h = os.path.dirname(os.path.abspath(__file__))
m = json.load(open(os.path.join(h, "meta.json")))
for s in sorted(os.path.splitext(f)[0] for f in os.listdir(os.path.join(h, "..", "originals"))):
    x = m[s]
    print("== %s\n  A: %s | C: %s | L: %s %s | D: %s | attr: %s\n  %s\n  gps %s | %s" % (s, x["author"][:90], x["credit"][:40], x["license"], x["licenseUrl"], x["date"][:40], x["attribution"][:60], x["desc"][:230], x["gps"], x["source"][-60:]))
