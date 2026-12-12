#!/usr/bin/env python3
"""Gera icon-512.png e icon-192.png (proposta 3 corrigida em 2026-12-12):
fundo preto, glow laranja atras do robo e faixa laranja em pilula com o nome,
tudo dentro da zona segura circular (80%) para o recorte circular/squircle
do Android nao cortar o texto. Usa o robo original ja presente no repo;
nao altera as telas internas."""
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import os

S = 512
ORANGE = (245, 158, 11, 255)
BLACK = (10, 10, 12, 255)
ROBOT = "logo-agencia-modo-claro.png"
LABEL = "AGÊNCIA"
FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
]

def load_robot(path):
    im = Image.open(path).convert("RGBA")
    return im.crop(im.getchannel("A").getbbox())

def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    robot = load_robot(os.path.join(root, ROBOT))
    c = Image.new("RGBA", (S, S), BLACK)
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    r = int(S * 0.30)
    gd.ellipse([S/2 - r, S*0.40 - r, S/2 + r, S*0.40 + r], fill=(245, 158, 11, 190))
    c.alpha_composite(glow.filter(ImageFilter.GaussianBlur(50)))
    h = int(S * 0.58); w = int(robot.width * h / robot.height)
    c.alpha_composite(robot.resize((w, h), Image.LANCZOS),
                      ((S - w) // 2, int(S * 0.395 - h / 2)))
    d = ImageDraw.Draw(c)
    band_w, band_h = 264, 50
    x0, y0 = (S - band_w) // 2, 356
    d.rounded_rectangle([x0, y0, x0 + band_w, y0 + band_h],
                        radius=band_h // 2, fill=ORANGE)
    font_path = next(p for p in FONT_CANDIDATES if os.path.exists(p))
    font = ImageFont.truetype(font_path, 32)
    tw = d.textlength(LABEL, font=font)
    bbox = d.textbbox((0, 0), LABEL, font=font)
    th = bbox[3] - bbox[1]
    d.text(((S - tw) / 2, y0 + (band_h - th) / 2 - bbox[1]), LABEL,
           font=font, fill=(20, 12, 0, 255))
    c.save(os.path.join(root, "icon-512.png"))
    c.resize((192, 192), Image.LANCZOS).save(os.path.join(root, "icon-192.png"))
    print("icon-512.png e icon-192.png gerados")

if __name__ == "__main__":
    main()
