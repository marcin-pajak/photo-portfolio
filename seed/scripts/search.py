#!/usr/bin/env python3
"""Search Wikimedia Commons for candidate files. Usage: search.py [-n N] [-q] "query" ...
-q restricts to Quality images instead of Featured pictures; -a no category restriction."""
import sys, json, time, re, html, urllib.request, urllib.parse
UA = "photo-portfolio-dev-seed/1.0"
API = "https://commons.wikimedia.org/w/api.php"
def get(params):
    url = API + "?" + urllib.parse.urlencode(params)
    for i in range(5):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (429, 503):
                time.sleep(5 * (i + 1)); continue
            raise
    raise SystemExit("too many retries")
def strip(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s or ""))).strip()
def main():
    args = sys.argv[1:]; n = 15; cat = 'incategory:"Featured pictures on Wikimedia Commons" '
    while args and args[0].startswith("-"):
        f = args.pop(0)
        if f == "-n": n = int(args.pop(0))
        elif f == "-q": cat = 'incategory:"Quality images" '
        elif f == "-a": cat = ""
    for q in args:
        print("##", q)
        d = get({"action": "query", "format": "json", "generator": "search", "gsrnamespace": 6,
                 "gsrsearch": cat + "filemime:image/jpeg " + q, "gsrlimit": n,
                 "prop": "imageinfo", "iiprop": "size|extmetadata", "iiextmetadatafilter": "LicenseShortName|Artist|DateTimeOriginal"})
        pages = sorted(d.get("query", {}).get("pages", {}).values(), key=lambda p: p.get("index", 0))
        for p in pages:
            ii = p["imageinfo"][0]; m = ii.get("extmetadata", {})
            g = lambda k: strip(m.get(k, {}).get("value", ""))
            print(f'{p["title"][5:]} | {ii["width"]}x{ii["height"]} | {g("LicenseShortName")} | {g("Artist")[:40]} | {g("DateTimeOriginal")[:10]}')
        time.sleep(0.5)
main()
