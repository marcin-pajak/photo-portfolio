#!/usr/bin/env python3
"""Fetch Commons files listed in a TSV (slug<TAB>File title) into ../originals, record raw metadata in meta.json.
Usage: fetch.py list.tsv"""
import sys, json, time, re, html, os, urllib.request, urllib.parse, urllib.error
UA = "photo-portfolio-dev-seed/1.0"
API = "https://commons.wikimedia.org/w/api.php"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "originals")
META = os.path.join(HERE, "meta.json")
STEPS = [3840, 1920]  # Wikimedia standard thumbnail widths, fallback when arbitrary width refused
def req(url, binary=False):
    for i in range(6):
        try:
            r = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(r, timeout=120) as f:
                data = f.read()
                return data if binary else json.loads(data)
        except urllib.error.HTTPError as e:
            if e.code in (429, 503):
                wait = int(e.headers.get("Retry-After") or 0) or 10 * (i + 1)
                print("  %d, waiting %ds" % (e.code, wait)); time.sleep(min(wait, 90)); continue
            raise
    raise RuntimeError("too many retries: " + url)
def strip(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s or ""))).strip()
def info(title, width):
    d = req(API + "?" + urllib.parse.urlencode({"action": "query", "format": "json", "titles": "File:" + title,
        "prop": "imageinfo", "iiprop": "url|extmetadata|size|mime", "iiurlwidth": width}))
    p = list(d["query"]["pages"].values())[0]
    if "imageinfo" not in p: raise RuntimeError("missing: " + title)
    return p["imageinfo"][0]
def main():
    meta = json.load(open(META)) if os.path.exists(META) else {}
    for line in open(sys.argv[1], encoding="utf-8"):
        line = line.rstrip("\n")
        if not line.strip() or line.startswith("#"): continue
        slug, title = line.split("\t")[:2]
        dest = os.path.join(OUT, slug + ".jpg")
        if slug in meta and os.path.exists(dest): continue
        try:
            ii = info(title, 2800)
            w, h = ii["width"], ii["height"]
            tw = min(w, round(w * 2800 / max(w, h)))
            if tw != 2800: ii = info(title, tw)
            if ii["mime"] != "image/jpeg": raise RuntimeError("not jpeg")
            url = ii["thumburl"] if max(w, h) > 3200 else ii["url"]
            try:
                data = req(url, True)
            except urllib.error.HTTPError as e:
                print("  thumb %s refused (%d), trying standard step" % (tw, e.code))
                data = None
                for s in STEPS:
                    if s * max(w, h) / w <= 3200 and s < w:
                        ii = info(title, s); data = req(ii["thumburl"], True); break
                if data is None: raise
            if data[:3] != b"\xff\xd8\xff": raise RuntimeError("not JPEG data")
            with open(dest, "wb") as f: f.write(data)
            m = ii.get("extmetadata", {})
            g = lambda k: strip(m.get(k, {}).get("value", ""))
            meta[slug] = {"title": title, "source": ii["descriptionurl"], "orig": [w, h],
                "author": g("Artist"), "credit": g("Credit"), "license": g("LicenseShortName"), "licenseUrl": g("LicenseUrl"),
                "date": g("DateTimeOriginal"), "desc": g("ImageDescription")[:400], "cats": g("Categories")[:600],
                "attribution": g("Attribution"), "gps": [g("GPSLatitude"), g("GPSLongitude")]}
            json.dump(meta, open(META, "w"), ensure_ascii=False, indent=1)
            print("ok", slug, len(data) // 1024, "KB", g("LicenseShortName"), "|", g("Artist")[:50], "|", g("DateTimeOriginal")[:30])
        except Exception as e:
            print("FAIL", slug, repr(e))
        time.sleep(1.5)
main()
