#!/tmp/hollr-recto/venv/bin/python
"""Print the markup of a Recto component instance (AGENTS.md §27).

usage: instance.py <name> ["axis=value, axis=value"] [--text prop=value ...] [--hide prop ...] [--indent N]
       instance.py --list
"""
import re
import sys

import blake3

ROOT = "/Users/martin/projects/hollr/design/design-systems/default/components"
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
TAG = re.compile(r"<(/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>\"']|\"[^\"]*\"|'[^']*')*)>")
MARKERS = re.compile(r'\s+data-recto-(?:text|show|slot|swap)="[^"]*"')


def attr(attrs, name):
    m = re.search(r'\s%s="([^"]*)"' % re.escape(name), attrs)
    return m.group(1) if m else None


def children(src):
    out, depth, start, first = [], 0, None, None
    for m in TAG.finditer(src):
        close, name, attrs = m.group(1), m.group(2).lower(), m.group(3)
        selfclose = attrs.rstrip().endswith("/") or name in VOID
        if close:
            depth -= 1
            if depth == 1 and start is not None:
                out.append((start, m.end(), first))
                start = None
            continue
        if depth == 1 and start is None:
            start, first = m.start(), attrs
            if selfclose:
                out.append((start, m.end(), first))
                start = None
                continue
        if not selfclose:
            depth += 1
    return out


def render(name, variant=None, texts=None, hides=(), indent=0):
    texts = texts or {}
    raw = open(f"{ROOT}/{name}.html", "rb").read()
    src = raw.decode()
    kids = children(src)
    norm = lambda s: ",".join(p.strip() for p in (s or "").split(","))
    pick = [k for k in kids if variant is None or norm(attr(k[2], "data-recto-variant")) == norm(variant)]
    if len(pick) != 1:
        raise SystemExit("variants: " + " | ".join(attr(a, "data-recto-variant") or "(single)" for _, _, a in kids))
    s, e, _ = pick[0]
    frag = src[s:e]
    synced = blake3.blake3(raw).hexdigest()
    out, pos, first = [], 0, True
    for m in TAG.finditer(frag):
        out.append(frag[pos:m.start()])
        pos = m.end()
        close, tag, attrs = m.group(1), m.group(2), m.group(3)
        if close:
            out.append(m.group(0))
            continue
        nid = attr(attrs, "data-node-id")
        text_prop = attr(attrs, "data-recto-text")
        show_prop = attr(attrs, "data-recto-show")
        a = re.sub(r'\s+data-node-id="[^"]*"', "", attrs)
        a = MARKERS.sub("", a)
        tail = ""
        if a.rstrip().endswith("/"):
            a, tail = a.rstrip()[:-1], "/"
        if first:
            a = re.sub(r'\s+data-recto-variant="[^"]*"', "", a)
            extra = f' data-recto-instance="default/{name}"'
            if attr(attrs, "data-recto-variant"):
                extra += f' data-recto-variant="{attr(attrs, "data-recto-variant")}"'
            extra += f' data-recto-synced="{synced}"'
            a = extra + a
            first = False
        elif nid:
            a = f' data-recto-ref="{nid}"' + a
        if show_prop in hides:
            a = " hidden" + a
        out.append(f"<{tag}{a}{tail}>")
        if text_prop in texts:
            nxt = TAG.search(frag, pos)
            out.append(texts[text_prop].replace("&", "&amp;").replace("<", "&lt;"))
            pos = nxt.start() if nxt else len(frag)
    out.append(frag[pos:])
    lines = "".join(out).split("\n")
    lines = [lines[0]] + [l[2:] if l.startswith("  ") else l for l in lines[1:]]
    return "\n".join(" " * indent + l for l in lines)


def main(argv):
    if argv and argv[0] == "--list":
        import glob, os
        for f in sorted(glob.glob(ROOT + "/*.html")):
            vs = [attr(a, "data-recto-variant") or "(single)" for _, _, a in children(open(f).read())]
            print(os.path.basename(f)[:-5] + ": " + " | ".join(vs))
        return
    name, rest = argv[0], argv[1:]
    variant = None
    if rest and not rest[0].startswith("--"):
        variant, rest = rest[0] or None, rest[1:]
    texts, hides, indent, i = {}, set(), 0, 0
    while i < len(rest):
        if rest[i] == "--text":
            k, v = rest[i + 1].split("=", 1)
            texts[k] = v
        elif rest[i] == "--hide":
            hides.add(rest[i + 1])
        elif rest[i] == "--indent":
            indent = int(rest[i + 1])
        else:
            raise SystemExit("unknown argument " + rest[i])
        i += 2
    print(render(name, variant, texts, hides, indent))


if __name__ == "__main__":
    main(sys.argv[1:])
