"""녹화 그림(tools/record_demo.mjs)을 README 첫 화면 GIF로 묶는다: python make_gif.py <녹화 폴더> <출력 gif>

초당 20장(50ms)으로 간격을 맞추고, 화면이 그대로인 동안은 한 장으로 길게 둔다. 등록이 도는 구간은 marks의 speed만큼 빨리 감는다.
"""
import json, sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFont

src, out = Path(sys.argv[1]), Path(sys.argv[2])
W, BAR, STEP = 880, 46, 0.05
font = ImageFont.truetype(str(Path.home() / 'Library/Fonts/Pretendard-SemiBold.otf'), 21)
rec = json.loads((src / 'frames.json').read_text())
fs, marks, end = rec['frames'], rec['marks'], rec['end']

# 녹화 시각을 50ms 간격으로 훑어 (그림 번호, 자막) 목록을 만든다
seq, t, i, m = [], marks[0]['t'], 0, 0
while t < end:
    while m + 1 < len(marks) and marks[m + 1]['t'] <= t: m += 1
    while i + 1 < len(fs) and fs[i + 1]['t'] <= t: i += 1
    seq.append((i, marks[m]['caption'])); t += STEP * marks[m]['speed']


def compose(i, caption):
    im = Image.open(src / fs[i]['f']).convert('RGB')
    im = im.resize((W, round(im.height * W / im.width)), Image.LANCZOS)
    c = Image.new('RGB', (W, im.height + BAR), '#1A1A1A'); c.paste(im, (0, 0))
    ImageDraw.Draw(c).text((W / 2, im.height + BAR / 2), caption, font=font, fill='#FFFFFF', anchor='mm')
    return c


imgs, ms, prev = [], [], None
for key in seq:
    if key != prev:
        c = compose(*key)
        if not imgs or ImageChops.difference(c, imgs[-1]).getbbox():
            imgs.append(c); ms.append(0)
        prev = key
    ms[-1] += round(STEP * 1000)
pick = imgs[::max(1, len(imgs) // 8)]
KEY = ['#F2A900', '#8A4F00', '#FFF7E6', '#E6C48A', '#006B3C', '#2E8B57']      # 넓이가 작아 팔레트에서 밀려나는 색
sheet = Image.new('RGB', (W, sum(p.height for p in pick) + 90 * len(KEY))); y = 0
for p in pick: sheet.paste(p, (0, y)); y += p.height
for k in KEY: sheet.paste(Image.new('RGB', (W, 90), k), (0, y)); y += 90
pal = sheet.quantize(160, method=Image.Quantize.MEDIANCUT)
q = [im.quantize(palette=pal, dither=Image.Dither.NONE) for im in imgs]
q[0].save(out, save_all=True, append_images=q[1:], duration=ms, loop=0, optimize=True, disposal=1)
move = [x for x in ms if x <= 100]
print(f'{out} · {len(q)}장 · {sum(ms)/1000:.1f}초 · 움직이는 구간 간격 중앙값 {sorted(move)[len(move)//2]}ms · {out.stat().st_size/1e6:.2f}MB')
