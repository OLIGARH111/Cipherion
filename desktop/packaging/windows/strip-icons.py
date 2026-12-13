"""Оставляет в material-icons-extended только иконки, которые использует приложение (вместо ~38 МБ — несколько сотен КБ).

python3 strip-icons.py <папка с jar>
"""
import re, sys, zipfile, pathlib, os

app = pathlib.Path(sys.argv[1])
icons = next(app.glob("material-icons-extended-*.jar"), None)
if icons is None:
    sys.exit(0)
pat = re.compile(rb"androidx/compose/material/icons/[a-z]+(?:/[a-z]+)?/[A-Za-z0-9_]+Kt")
used = set()
for jar in app.glob("*.jar"):
    if jar == icons:
        continue
    with zipfile.ZipFile(jar) as z:
        for n in z.namelist():
            if n.endswith(".class"):
                used.update(m.decode() for m in pat.findall(z.read(n)))
tmp = icons.with_suffix(".tmp")
kept = 0
with zipfile.ZipFile(icons) as src, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as dst:
    for info in src.infolist():
        n = info.filename
        if n.endswith(".class"):
            base = n[:-6].split("$")[0]
            if base not in used:
                continue
            kept += 1
        dst.writestr(info, src.read(n))
os.replace(tmp, icons)
print(f"иконок оставлено: {kept} классов, {icons.stat().st_size // 1024} КБ")
