"""Dejoiy Mail brand, "Letter D": a sealed envelope whose right edge curves into the D, on the pink tile,
with the :D dots (yellow = new mail). Same family as Shine (its D is a chat bubble, its dot is lime).

Writes web/assets/brand/{dmail-logo.svg, dmail-logo.png, dejoiy-mail.svg, dejoiy-mail-on-dark.svg,
d-mail.svg, d-mail-on-dark.svg} and the app icons in web/assets/icons.
Needs: rsvg-convert, fontTools + brotli (pip install fonttools brotli).
Run: python3 tools/brand-letter-d.py"""
import io, os, subprocess, tempfile
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

here = os.path.dirname(os.path.abspath(__file__)); web = os.path.join(here, '..', 'web')
brand, icons = os.path.join(web, 'assets', 'brand'), os.path.join(web, 'assets', 'icons')
PINK, INK, SUN, WHITE = '#FF4FA3', '#121212', '#FFD23F', '#FFFFFF'

# the mark, drawn in a 100 x 100 box
ENVELOPE = 'M30 29H60A21 21 0 0 1 60 71H30Z'
FLAP = 'M31 31L49 48L67 32'
def letter(env=WHITE, flap=PINK, dot1=SUN, dot2=WHITE, stroke=None):
    line = f' stroke="{stroke}" stroke-width="3.2" stroke-linejoin="round"' if stroke else ''
    return (f'<path d="{ENVELOPE}" fill="{env}"{line}/>'
            f'<path d="{FLAP}" fill="none" stroke="{flap}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>'
            f'<circle cx="18.5" cy="40" r="6" fill="{dot1}"{line}/><circle cx="18.5" cy="60" r="6" fill="{dot2}"{line}/>')
def tile(x=0, y=0, size=100, bg=PINK, radius=25, **kw):
    s = size / 100
    return f'<g transform="translate({x} {y}) scale({s})"><rect width="100" height="100" rx="{radius}" fill="{bg}"/>{letter(**kw)}</g>'

# words in Bricolage Grotesque ExtraBold, as outlines so they look the same everywhere
font = TTFont(os.path.join(web, 'assets', 'fonts', 'bricolage-grotesque-latin-wght-normal.woff2'))
font = instancer.instantiateVariableFont(font, {'wght': 800})
glyphs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font['hmtx']
upm = font['head'].unitsPerEm
def words(text, x, baseline, size, fill, spacing=-0.03):
    s = size / upm; pen = SVGPathPen(glyphs); cursor = 0
    for ch in text:
        g = cmap[ord(ch)]
        glyphs[g].draw(TransformPen(pen, (s, 0, 0, -s, x + cursor, baseline)))
        cursor += hmtx[g][0] * s + spacing * size
    return f'<path d="{pen.getCommands()}" fill="{fill}"/>', cursor - spacing * size
def pill(text, x, height, fill=PINK, ink=INK):
    size = height * .62; inner, width = words(text, 0, 0, size, ink, -0.01)
    pad = height * .42; w = width + 2 * pad
    return (f'<g transform="translate({x} {50 - height/2})"><rect width="{w:.1f}" height="{height}" rx="{height/2}" fill="{fill}"/>'
            f'<g transform="translate({pad:.1f} {height*.73:.1f})">{inner}</g></g>'), w

def lockup(word, ink, on_dark=False):
    """tile + word (+ the Mail pill after Dejoiy)"""
    body, x = tile(), 118
    text, w = words(word, x, 78, 86, ink); body += text; x += w
    if word == 'Dejoiy':
        p, pw = pill('Mail', x + 16, 50); body += p; x += 16 + pw
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {x + 4:.0f} 100" role="img" aria-label="{word} Mail"><title>Dejoiy Mail</title>{body}</svg>'

def svg(body, size=100, bg=None, radius=0):
    back = f'<rect width="{size}" height="{size}" rx="{radius}" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}">{back}{body}</svg>'
GUARD = 'M100 8 188 40V106C188 164 150 202 100 222C50 202 12 164 12 106V40Z'
def guard(width, cx, cy):
    """admin: a pink shield on ink with the Letter D inside, so it never looks like the mail app on a phone"""
    s = width / 200
    return (f'<g transform="translate({cx - 100*s} {cy - 115*s}) scale({s})"><path d="{GUARD}" fill="{PINK}" stroke="{PINK}" stroke-width="16" stroke-linejoin="round"/>'
            f'<g transform="translate(34 50) scale(1.32)">{letter(flap=PINK)}</g></g>')

FILES = {
    os.path.join(brand, 'dmail-logo.svg'): svg(tile()),
    os.path.join(brand, 'dejoiy-mail.svg'): lockup('Dejoiy', INK),
    os.path.join(brand, 'dejoiy-mail-on-dark.svg'): lockup('Dejoiy', '#F3F2EE', True),
    os.path.join(brand, 'd-mail.svg'): lockup('Mail', INK),
    os.path.join(brand, 'd-mail-on-dark.svg'): lockup('Mail', '#F3F2EE', True),
}
for path, text in FILES.items():
    open(path, 'w').write(text); print(os.path.relpath(path, os.path.join(here, '..')))

ICONS = {   # name: (svg, sizes)
    'icon-512.png': (svg(tile()), (512, 192)),
    'apple-touch-icon.png': (svg(tile(radius=0)), (180,)),          # iOS rounds the corners itself
    'favicon-32.png': (svg(tile(0, 0, 100, radius=22)), (32,)),
    'maskable-512.png': (svg(tile(56, 56, 400, radius=0), 512, PINK), (512, 192)),     # everything inside the safe circle
    'monochrome-512.png': (svg(f'<defs><mask id="m"><g transform="translate(56 56) scale(4)">{letter(env=WHITE, flap="#000", dot1=WHITE, dot2=WHITE)}</g></mask></defs>'
                               f'<rect width="512" height="512" fill="#FFFFFF" mask="url(#m)"/>', 512), (512,)),   # Android wants shape only: the flap is cut out
    'admin-512.png': (svg(guard(300, 256, 256), 512, INK, 112), (512, 192)),
    'admin-maskable-512.png': (svg(guard(232, 256, 256), 512, INK), (512, 192)),
    'admin-monochrome-512.png': (svg(f'<g transform="translate(106 92) scale(1.5)"><path d="{GUARD}" fill="#FFFFFF"/></g>', 512), (512,)),
}
with tempfile.TemporaryDirectory() as tmp:
    for name, (body, sizes) in ICONS.items():
        src = os.path.join(tmp, name + '.svg'); open(src, 'w').write(body)
        for size in sizes:
            target = os.path.join(icons, name if size == sizes[0] else name.replace('512', str(size)))
            subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size), src, '-o', target], check=True)
            print(os.path.relpath(target, os.path.join(here, '..')))
    # a raster of the mark for mail, where SVG isn't shown (the Joi template's footer)
    subprocess.run(['rsvg-convert', '-w', '128', '-h', '128', os.path.join(brand, 'dmail-logo.svg'), '-o', os.path.join(brand, 'dmail-logo.png')], check=True)
    print('web/assets/brand/dmail-logo.png')
    # favicon.ico at the site root: what bookmarks, search results and pages without an icon link ask for
    from PIL import Image
    big = os.path.join(tmp, 'fav.png')
    subprocess.run(['rsvg-convert', '-w', '256', '-h', '256', os.path.join(tmp, 'favicon-32.png.svg'), '-o', big], check=True)
    Image.open(big).save(os.path.join(web, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
    print('web/favicon.ico')
