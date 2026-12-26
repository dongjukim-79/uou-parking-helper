"""녹화 그림(tools/record_demo.mjs)을 README 첫 화면 GIF로 묶는다: python make_gif.py <녹화 폴더> <출력 gif>"""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

src, out = Path(sys.argv[1]), Path(sys.argv[2])
W, BAR = 880, 46
font = ImageFont.truetype(str(Path.home() / 'Library/Fonts/Pretendard-SemiBold.otf'), 21)
frames = json.loads((src / 'frames.json').read_text())
imgs, ms = [], []
for f in frames:
    im = Image.open(src / f['f']).convert('RGB')
    im = im.resize((W, round(im.height * W / im.width)), Image.LANCZOS)
    c = Image.new('RGB', (W, im.height + BAR), '#1A1A1A')
    c.paste(im, (0, 0))
    ImageDraw.Draw(c).text((W / 2, im.height + BAR / 2), f['caption'], font=font, fill='#FFFFFF', anchor='mm')
    imgs.append(c); ms.append(f['ms'])
pick = [imgs[i] for i in range(0, len(imgs), max(1, len(imgs) // 8))]
sheet = Image.new('RGB', (W, sum(p.height for p in pick)))
y = 0
for p in pick:
    sheet.paste(p, (0, y)); y += p.height
pal = sheet.quantize(128, method=Image.Quantize.MEDIANCUT)
q = [i.quantize(palette=pal, dither=Image.Dither.NONE) for i in imgs]
q[0].save(out, save_all=True, append_images=q[1:], duration=ms, loop=0, optimize=True, disposal=1)
print(f'{out} · {len(q)}장 · {sum(ms)/1000:.1f}초 · {out.stat().st_size/1e6:.2f}MB')
