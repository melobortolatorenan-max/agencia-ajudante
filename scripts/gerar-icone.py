#!/usr/bin/env python3
"""Gera icon-512.png e icon-192.png (proposta 3 aprovada em 2026-12-11):
fundo preto, glow laranja atras do robo e faixa laranja na base com o nome.
Usa o robo original ja presente no repo; nao altera as telas internas."""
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
    r = int(S * 0.34)
    gd.ellipse([S/2 - r, S*0.44 - r, S/2 + r, S*0.44 + r], fill=(245, 158, 11, 190))
    c.alpha_composite(glow.filter(ImageFilter.GaussianBlur(55)))
    h = int(S * 0.80); w = int(robot.width * h / robot.height)
    c.alpha_composite(robot.resize((w, h), Image.LANCZOS),
                      ((S - w) // 2, int(S * 0.44 - h / 2)))
    d = ImageDraw.Draw(c)
    band_h = int(S * 0.135)
    d.rectangle([0, S - band_h, S, S], fill=ORANGE)
    font_path = next(p for p in FONT_CANDIDATES if os.path.exists(p))
    font = ImageFont.truetype(font_path, 44)
    tw = d.textlength(LABEL, font=font)
    d.text(((S - tw) / 2, S - band_h + (band_h - 52) / 2), LABEL,
           font=font, fill=(20, 12, 0, 255))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1],
                                           radius=int(S * 0.225), fill=255)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(c, (0, 0), mask)
    out.save(os.path.join(root, "icon-512.png"))
    out.resize((192, 192), Image.LANCZOS).save(os.path.join(root, "icon-192.png"))
    print("icon-512.png e icon-192.png gerados")

if __name__ == "__main__":
    main()
