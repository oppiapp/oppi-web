"""Arma un único HTML con CSS, JS e imágenes adentro, para mandar por WhatsApp.

Uso: python3 scripts/build_share.py  ->  compartir/oppi.html
La tipografía Satoshi se carga desde Fontshare (si no hay internet, usa la del sistema).
"""
import base64
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "compartir" / "oppi.html"


def data_uri(path: str) -> str:
    f = ROOT / path.lstrip("/")
    return "data:image/png;base64," + base64.b64encode(f.read_bytes()).decode()


html = (ROOT / "index.html").read_text()
css = (ROOT / "styles.css").read_text()
js = (ROOT / "main.js").read_text()

html = html.replace('<link rel="stylesheet" href="/styles.css">', f"<style>\n{css}\n</style>")
html = html.replace('<script src="/main.js" defer></script>', f"<script>\n{js}\n</script>")
# Links del menú: anclas, funcionan igual. Imágenes y favicons: embebidas.
# El archivo se abre fuera del sitio: el panel va con su dirección completa.
html = html.replace('href="/panel/"', 'href="https://oppiapp.com/panel/"')
html = re.sub(r'(src|href)="(/assets/[^"]+\.png)"', lambda m: f'{m.group(1)}="{data_uri(m.group(2))}"', html)
assert "/assets/" not in html.split("og:image")[1].split("\n", 1)[1], "quedó una imagen sin embeber"

OUT.parent.mkdir(exist_ok=True)
OUT.write_text(html)
print(f"{OUT.relative_to(ROOT)}  ({OUT.stat().st_size / 1024:.0f} KB)")
