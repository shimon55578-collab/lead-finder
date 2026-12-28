"""Rebuild data.json from the latest Overture Maps release. Needs: pip install pyarrow"""
import json, os, re, urllib.request
from concurrent.futures import ThreadPoolExecutor
import pyarrow as pa, pyarrow.parquet as pq, pyarrow.compute as pc

BUCKET = "https://overturemaps-us-west-2.s3.amazonaws.com/"
WEST, SOUTH, EAST, NORTH = 34.2, 29.45, 35.9, 33.4
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
MIN_CONFIDENCE = 0.5

class Remote:
    """Read-only file over HTTP range requests."""
    closed = False
    def __init__(self, url, size): self.url, self.n, self.pos = url, size, 0
    def readable(self): return True
    def seekable(self): return True
    def writable(self): return False
    def tell(self): return self.pos
    def seek(self, off, whence=0):
        self.pos = off + (0, self.pos, self.n)[whence]; return self.pos
    def read(self, n=-1):
        end = self.n if n is None or n < 0 else min(self.n, self.pos + n)
        if end <= self.pos: return b""
        req = urllib.request.Request(self.url, headers={"Range": f"bytes={self.pos}-{end - 1}"})
        for attempt in range(4):
            try: data = urllib.request.urlopen(req, timeout=60).read(); break
            except OSError:
                if attempt == 3: raise
        self.pos = end; return data
    def flush(self): pass
    def close(self): self.closed = True

def listing(prefix, extra=""):
    return urllib.request.urlopen(f"{BUCKET}?list-type=2&prefix={prefix}{extra}", timeout=60).read().decode()

def fetch(release, theme, columns):
    found = re.findall(r"<Key>([^<]+\.parquet)</Key>.*?<Size>(\d+)", listing(f"{release}{theme}/"))
    def part(item):
        f = pq.ParquetFile(pa.PythonFile(Remote(BUCKET + item[0], int(item[1])), mode="r"), pre_buffer=True)
        md, names = f.metadata, {}
        for i in range(md.num_columns): names[md.schema.column(i).path] = i
        def rng(g, c):
            s = md.row_group(g).column(names["bbox." + c]).statistics; return s.min, s.max
        groups = [g for g in range(md.num_row_groups)
                  if rng(g, "xmin")[0] <= EAST and rng(g, "xmax")[1] >= WEST and rng(g, "ymin")[0] <= NORTH and rng(g, "ymax")[1] >= SOUTH]
        if not groups: return None
        t = f.read_row_groups(groups, columns=columns)
        x, y = pc.struct_field(t["bbox"], "xmin"), pc.struct_field(t["bbox"], "ymin")
        keep = pc.and_(pc.and_(pc.greater(x, WEST), pc.less(x, EAST)), pc.and_(pc.greater(y, SOUTH), pc.less(y, NORTH)))
        return t.filter(keep)
    with ThreadPoolExecutor(8) as pool: tables = [t for t in pool.map(part, found) if t is not None]
    return pa.concat_tables(tables)

def phone(raw):
    d = re.sub(r"[^\d+*]", "", raw)
    d = re.sub(r"^(00|\+)?972\(?0?", "0", d)
    return d if re.fullmatch(r"\*\d{3,6}|0\d{8,9}|1[78]00\d{6}", d) else ""

hebrew = re.compile("[א-ת]")
release = sorted(re.findall(r"<Prefix>(release/\d[^<]*)</Prefix>", listing("release/", "&delimiter=/")))[-1]
page = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
block = page[page.index("const KINDS"):page.index("const STATUSES")]
cats = sorted({c for group in re.findall(r'", "([a-z_|]+)"[],]', block) for c in group.split("|")})
index = {c: i for i, c in enumerate(cats)}

items, seen = [], set()
for p in fetch(release, "theme=places/type=place", ["id", "names", "taxonomy", "basic_category", "confidence", "addresses", "phones", "websites", "socials", "operating_status", "bbox"]).to_pylist():
    name, addr = (p["names"] or {}).get("primary"), (p["addresses"] or [{}])[0]
    cat = next((c for c in ((p["taxonomy"] or {}).get("primary"), p["basic_category"]) if c in index), None)
    if not name or not cat or (p["confidence"] or 0) < MIN_CONFIDENCE or p["operating_status"] == "permanently_closed": continue
    if addr.get("country") != "IL" and not (addr.get("country") in ("PS", "XW") and hebrew.search(name)): continue
    phones = list(dict.fromkeys(filter(None, map(phone, p["phones"] or []))))
    if (name, tuple(phones)) in seen and phones: continue
    seen.add((name, tuple(phones)))
    fb = next((m[1] for m in (re.search(r"facebook\.com/([\w.]+)/?$", x) for x in p["socials"] or []) if m), "")
    sites = [w for w in p["websites"] or [] if not re.search(r"facebook\.com|instagram\.com", w)]
    items.append([p["id"].replace("-", "")[:14], name.strip(), index[cat], round(p["bbox"]["ymin"], 4), round(p["bbox"]["xmin"], 4), ";".join(phones),
                  addr.get("freeform") or "", addr.get("locality") or "", sites[0] if sites else "", fb])

places = []
for d in fetch(release, "theme=divisions/type=division", ["names", "subtype", "class", "country", "population", "bbox"]).to_pylist():
    name = dict(d["names"]["common"] or []).get("he") or d["names"]["primary"]
    if d["subtype"] == "locality" and d["country"] in ("IL", "PS", "XW") and hebrew.search(name):
        size = d["population"] or {"city": 9000, "town": 5000, "village": 500}.get(d["class"], 0)
        places.append((-size, [name, round(d["bbox"]["ymin"], 4), round(d["bbox"]["xmin"], 4), int(d["class"] == "hamlet")]))
places = [p for _, p in sorted(places)]
date = release.split("/")[1][:10]
with open(os.path.join(ROOT, "data.json"), "w", encoding="utf-8") as f:
    json.dump({"date": date, "cats": cats, "places": places, "items": items}, f, ensure_ascii=False, separators=(",", ":"))
count = {c: 0 for c in cats}
for i in items: count[cats[i[2]]] += 1
print(date, len(places), "places,", len(items), "businesses,", sum(bool(i[5]) for i in items), "with phone")
print("empty categories:", [c for c in cats if not count[c]])
