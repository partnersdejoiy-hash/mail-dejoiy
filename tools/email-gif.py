"""Joins the frames from email-art.cjs into small looping GIFs in web/assets/mail."""
import glob, os
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)); frames = os.path.join(here, '..', '.email-frames')
for key in sorted({os.path.basename(f).rsplit('_', 1)[0] for f in glob.glob(os.path.join(frames, '*_*.png'))}):
    shots = [Image.open(f).convert('RGB').resize((900, 225), Image.LANCZOS) for f in sorted(glob.glob(os.path.join(frames, key + '_*.png')))]
    # the brand colours are tiny in the frame (the yellow :D dot), so they're added to the palette on purpose
    sample = shots[0].copy(); sample.paste(Image.new('RGB', (900, 40)), (0, 0))
    for i, c in enumerate(('#FFD23F', '#FF4FA3', '#FFFFFF', '#121212')): sample.paste(Image.new('RGB', (225, 40), c), (i * 225, 0))
    palette = Image.new('RGB', (900, 265)); palette.paste(shots[0], (0, 0)); palette.paste(sample.crop((0, 0, 900, 40)), (0, 225))
    palette = palette.quantize(colors=64, method=Image.Quantize.MEDIANCUT)
    gif = [s.quantize(palette=palette, dither=Image.Dither.NONE) for s in shots]
    target = os.path.join(here, '..', 'web', 'assets', 'mail', f'banner-{key}.gif')
    gif[0].save(target, save_all=True, append_images=gif[1:], duration=80, loop=0, optimize=True, disposal=1)
    print(key, os.path.getsize(target)//1024, 'KB')
