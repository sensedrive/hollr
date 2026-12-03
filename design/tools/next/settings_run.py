import re, subprocess, json
P = "/Users/martin/projects/hollr/design/pages/"
pages = ["next-settings.html", "next-settings-2.html", "next-settings-3.html", "next-settings-4.html"]
old = {p: dict(re.findall(r'<main data-artboard="([^"]*)"[^>]*?data-node-id="([^"]*)"', open(P + p).read())) for p in pages}
subprocess.run(["python3", "/tmp/hollr-next/settings_gen.py"], check=True)
subprocess.run(["python3", "/tmp/hollr-next/settings4_gen.py"], check=True)
for p in pages:
    s = open(P + p).read()
    def sub(m):
        t = m.group(1)
        i = old[p].get(t)
        return m.group(0) + (f' data-node-id="{i}"' if i else "")
    s = re.sub(r'<main data-artboard="([^"]*)"', sub, s)
    open(P + p, "w").write(s)
    print(p, len(s), sum(1 for t in re.findall(r'<main data-artboard="([^"]*)"', s) if t in old[p]), "kept")
