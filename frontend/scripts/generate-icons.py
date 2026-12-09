"""
Generuje ikony PWA z logo SplitNoVEX (to samo co BrandMark w auth-shell.tsx)
bez zewnętrznych bibliotek: rysujemy geometrię z nadpróbkowaniem (antyaliasing)
i zapisujemy PNG ręcznie (zlib + nagłówki chunków).

Użycie: python3 scripts/generate-icons.py   (zapisuje do public/icons/)
"""

import math
import pathlib
import struct
import zlib

BG = (9, 9, 11)  # --bg-canvas (dark)
FG = (250, 250, 250)  # --text-primary (dark)
SS = 4  # nadpróbkowanie: 4x4 próbek na piksel

# Logo w układzie 24x24 (jak SVG w BrandMark): obrys kwadratu 2..22, rx=4, linie
STROKE = 1.75


def _in_logo(x: float, y: float) -> bool:
    """Czy punkt (w jednostkach 24x24) leży na kresce logo."""
    h = STROKE / 2
    # obrys zaokrąglonego kwadratu: odległość od krawędzi prostokąta 2..22 z promieniem 4
    cx, cy = min(max(x, 6), 18), min(max(y, 6), 18)  # środek łuku dla narożników
    d = math.hypot(x - cx, y - cy) - 4  # signed distance do krzywej (rx=4)
    if abs(d) <= h:
        return True
    # linia pionowa x=12, y 2..22
    if abs(x - 12) <= h and 2 - h <= y <= 22 + h:
        return True
    # linia pozioma y=13, x 12..22
    if abs(y - 13) <= h and 12 <= x <= 22 + h:
        return True
    return False


def render(size: int, logo_frac: float, rounded_bg: bool = False) -> bytes:
    """
    size: bok ikony w px; logo_frac: jaką część boku zajmuje logo (24 jednostki).
    rounded_bg: tło jako zaokrąglony kwadrat z przezroczystymi rogami (favicon).
    """
    scale = size * logo_frac / 20  # logo realnie zajmuje 2..22 = 20 jednostek
    off = size / 2 - 12 * scale
    rows = []
    for py in range(size):
        row = bytearray([0])  # filtr PNG: none
        for px in range(size):
            hits = bg_hits = 0
            for sy in range(SS):
                for sx in range(SS):
                    X = px + (sx + 0.5) / SS
                    Y = py + (sy + 0.5) / SS
                    if rounded_bg:
                        r = size * 0.22
                        cx, cy = min(max(X, r), size - r), min(max(Y, r), size - r)
                        if math.hypot(X - cx, Y - cy) > r:
                            continue
                    bg_hits += 1
                    if _in_logo((X - off) / scale, (Y - off) / scale):
                        hits += 1
            n = SS * SS
            if bg_hits == 0:
                row += bytes((0, 0, 0, 0))
                continue
            t = hits / bg_hits
            rgb = [round(BG[i] + (FG[i] - BG[i]) * t) for i in range(3)]
            row += bytes((*rgb, round(255 * bg_hits / n)))
        rows.append(bytes(row))

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)  # 8 bit, RGBA
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(b"".join(rows), 9))
        + chunk(b"IEND", b"")
    )


if __name__ == "__main__":
    out = pathlib.Path(__file__).resolve().parent.parent / "public" / "icons"
    out.mkdir(parents=True, exist_ok=True)
    icons = {
        # "any": system pokazuje ikonę jak jest — logo duże
        "icon-192.png": (192, 0.62, False),
        "icon-512.png": (512, 0.62, False),
        # "maskable": Android przycina do koła/squircle; bezpieczna strefa to 80% średnicy
        "maskable-512.png": (512, 0.46, False),
        # iOS sam zaokrągla rogi, tło musi być pełne (bez przezroczystości)
        "apple-touch-icon.png": (180, 0.58, False),
        # favicon w karcie przeglądarki
        "favicon-32.png": (32, 0.7, True),
    }
    for name, (size, frac, rounded) in icons.items():
        (out / name).write_bytes(render(size, frac, rounded))
        print(f"{name}: {size}x{size}")
