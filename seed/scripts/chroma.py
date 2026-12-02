#!/usr/bin/env python3
"""Print mean/max channel spread for small BMPs (B&W check). Usage: chroma.py dir"""
import sys, os, struct
d = sys.argv[1]
for n in sorted(os.listdir(d)):
    if not n.endswith(".bmp"): continue
    b = open(os.path.join(d, n), "rb").read()
    off = struct.unpack_from("<I", b, 10)[0]; w, h = struct.unpack_from("<ii", b, 18); bpp = struct.unpack_from("<H", b, 28)[0] // 8
    h = abs(h); row = (w * bpp + 3) // 4 * 4; tot = 0; mx = 0; c = 0
    for y in range(h):
        for x in range(w):
            i = off + y * row + x * bpp; px = b[i:i + 3]
            s = max(px) - min(px); tot += s; mx = max(mx, s); c += 1
    print("%-45s mean %.1f max %d %s" % (n[:-4], tot / c, mx, "BW" if tot / c < 2 else ("toned?" if tot / c < 8 else "")))
