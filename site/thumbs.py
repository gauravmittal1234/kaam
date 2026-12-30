"""One small drawing for each guide and tool, in one hand: white paper, indigo, and marigold for the page a
candidate sends. A new page with a card needs a drawing here, or the build stops. 360 by 200, colours by class."""
def _r(c, x, y, w, h, r=0): return f'<rect class="{c}" x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}"/>'
def _l(c, x, y, w): return _r(c, x, y, w, 6, 3)
def _t(words, x, y, c='k', size=16, at='start'): return f'<text class="{c}" x="{x}" y="{y}" font-size="{size}" text-anchor="{at}">{words}</text>'
def _p(c, d): return f'<path class="{c}" d="{d}"/>'
def _o(c, x, y, r): return f'<circle class="{c}" cx="{x}" cy="{y}" r="{r}"/>'
def _doc(x, y, w, h, c='w', lines=4, first='k'):
    """A page: a name, and lines of two lengths."""
    out = _r('sh', x + 3, y + 5, w, h, 6) + _r(c, x, y, w, h, 6) + _l(first, x + 14, y + 16, w * .42)
    return out + ''.join(_l('y2' if c == 'y' else 'g', x + 14, y + 36 + i * 15, (w - 28) * (1, .82, .93, .6, .88, .7)[i % 6]) for i in range(lines))
def _env(x, y, w, h, c='w', flap='l'):
    return _r('sh', x + 3, y + 5, w, h, 8) + _r(c, x, y, w, h, 8) + _p('st ' + flap, f'M{x + 6} {y + 8}L{x + w / 2} {y + h * .56}L{x + w - 6} {y + 8}')
def _tick(x, y, c='i'): return _o(c, x, y, 11) + _p('st w-s', f'M{x - 5} {y}l3.500 4 6.500-8')
def _cal(x, y, w, h, on=(), ring=None, cols=7, rows=4):
    out = _r('sh', x + 3, y + 5, w, h, 10) + _r('w', x, y, w, h, 10) + _p('i', f'M{x} {y + 26}v-16a10 10 0 0 1 10-10h{w - 20}a10 10 0 0 1 10 10v16z')
    dx, dy = (w - 24) / cols, (h - 42) / rows
    for i in range(cols * rows):
        cx, cy = x + 12 + dx * (i % cols), y + 34 + dy * (i // cols)
        out += _r('y' if i == ring else 'l' if i in on else 'g3', round(cx + 2, 1), round(cy + 2, 1), round(dx - 4, 1), round(dy - 4, 1), 4)
    return out
_cap = lambda x, y: _p('k', f'M{x} {y}l34-15 34 15-34 15z') + _p('i', f'M{x + 14} {y + 9}v15c8 9 32 9 40 0v-15l-20 9z') + _p('st y-s', f'M{x + 62} {y + 3}v22')

DRAWN = {
 '/guides/email-hiring-manager/': ('b', _doc(112, 18, 136, 120, 'y', 4) + _p('w', 'M84 96l96 58 96-58v78a10 10 0 0 1-10 10H94a10 10 0 0 1-10-10z') + _p('st l', 'M88 180l70-40M272 180l-70-40') + _tick(272, 92)),
 '/guides/mail-to-hr-for-job/': ('a', _r('sh', 73, 29, 220, 150, 10) + _r('w', 70, 24, 220, 150, 10) + _t('To', 86, 50, 'm') + _r('l', 118, 36, 74, 20, 10) + _p('st g-s', 'M86 64h188') + _t('Subject', 86, 86, 'm') + _l('k', 150, 78, 92) + _p('st g-s', 'M86 98h188') + _l('g', 86, 112, 170) + _l('g', 86, 126, 140) + _r('i', 214, 142, 60, 22, 7) + _p('st w-s', 'M236 153h16m-6-6 6 6-6 6')),
 '/guides/resume-format-for-freshers/': ('b', _doc(118, 34, 124, 150, 'w', 6, 'i') + _r('y', 132, 158, 44, 12, 4) + _cap(204, 44)),
 '/guides/current-and-expected-ctc/': ('a', _r('w', 96, 104, 68, 70, 8) + _r('i', 196, 48, 68, 126, 8) + _t('₹', 130, 148, 'k', 26, 'middle') + _t('₹', 230, 122, 'w', 32, 'middle') + _t('Now', 130, 94, 'm', 16, 'middle') + _t('Next', 230, 38, 'k', 16, 'middle') + _p('st y-s', 'M150 74c14-22 24-26 36-28m-9-6 10 6-7 9')),
 '/guides/notice-period-mail/': ('a', _cal(70, 26, 150, 126, range(9, 19), 19) + _env(196, 104, 104, 70, 'y', 'y2-s')),
 '/guides/resume-with-career-gap/': ('b', _r('i', 40, 86, 96, 30, 8) + _r('i', 226, 86, 94, 30, 8) + '<rect class="dash" x="146" y="86" width="70" height="30" rx="8"/>' + _t('A year', 181, 72, 'k', 16, 'middle') + _l('l', 40, 130, 62) + _l('l', 226, 130, 74) + _o('y', 181, 101, 6) + _p('st k-s', 'M40 160h280')),
 '/guides/job-sites-in-india/': ('a', _r('w', 60, 26, 240, 38, 19) + _p('st i-s', 'M90 51l-6-6') + '<circle class="ring" cx="80" cy="41" r="7"/>' + _l('g', 102, 42, 110) + _r('i', 246, 32, 48, 26, 13) + ''.join(_r('w', 60 + i * 84, 80, 72, 92, 10) + _r(('i', 'y', 'l')[i], 72 + i * 84, 92, 24, 24, 7) + _l('k', 72 + i * 84, 128, 44) + _l('g', 72 + i * 84, 142, 34) for i in range(3))),
 '/guides/direct-outreach-tools/': ('b', _p('st l', 'M112 100h64M112 100l70-56M112 100l70 56') + _o('i', 94, 100, 30) + _o('w', 94, 92, 9) + _p('w', 'M78 116a16 13 0 0 1 32 0z') + _env(188, 18, 72, 48) + _r('y', 188, 78, 72, 46, 8) + _t('in', 224, 108, 'k', 22, 'middle') + _r('w', 188, 136, 72, 46, 8) + _t('@', 224, 166, 'i', 22, 'middle')),
 '/guides/job-description-format/': ('a', _r('sh', 103, 23, 160, 160, 8) + _r('w', 100, 18, 160, 160, 8) + _l('k', 118, 36, 84) + _r('l', 118, 52, 46, 16, 8) + _r('mar', 170, 52, 58, 16, 8) + ''.join(_tick(130, 94 + i * 30) + _l('g', 150, 91 + i * 30, 90 - i * 14) for i in range(3))),
 '/guides/mails-to-candidates/': ('b', _env(44, 72, 84, 58) + _env(138, 48, 84, 58, 'y', 'y2-s') + _env(232, 72, 84, 58) + _tick(120, 72) + _o('k', 316, 72, 11) + _p('st w-s', 'M311 72h10') + _p('i', 'M222 32l4.500 9 10 1.500-7.200 7 1.700 10-9-4.700-9 4.700 1.700-10-7.200-7 10-1.500z') + _l('l', 58, 146, 56) + _l('l', 152, 122, 56) + _l('l', 246, 146, 56)),
 '/tools/resume-checker/': ('a', _doc(92, 22, 150, 156, 'w', 7) + _r('y', 102, 84, 130, 20, 5) + _l('k', 110, 91, 48) + '<rect class="dash" x="166" y="87" width="42" height="14" rx="4"/>' + '<circle class="lens" cx="246" cy="112" r="34"/>' + _t('?', 246, 122, 'i', 28, 'middle') + _p('st i-t', 'M271 137l22 22')),
 '/tools/job-search-chart/': ('b', _r('i', 52, 38, 12, 124, 4) + _p('l', 'M64 38c60 0 60 0 100 0v38c-40 0-40 0-100 0z') + _p('g2', 'M64 80c50 0 60 16 100 16v66c-40 0-50 0-100 0z') + _r('i', 164, 38, 12, 38, 4) + _r('g', 164, 96, 12, 66, 4) + _p('mar', 'M176 38c50 0 60 0 100 0v14c-40 0-50 0-100 0z') + _r('y', 276, 32, 26, 26, 6) + _p('l', 'M176 56c50 0 50 26 100 26v18c-50 0-50-24-100-24z') + _r('g', 276, 82, 12, 18, 4)),
 '/tools/interview-questions/': ('a', _p('w', 'M66 34h166a14 14 0 0 1 14 14v52a14 14 0 0 1-14 14H112l-22 20v-20H66a14 14 0 0 1-14-14V48a14 14 0 0 1 14-14z') + _l('k', 74, 58, 128) + _l('g', 74, 76, 96) + _t('?', 224, 96, 'i', 30, 'middle') + _p('y', 'M190 130h104a12 12 0 0 1 12 12v24a12 12 0 0 1-12 12H190a12 12 0 0 1-12-12v-24a12 12 0 0 1 12-12z') + ''.join(_r('k', 194 + i * 10, 154 - h / 2, 4, h, 2) for i, h in enumerate((8, 18, 26, 14, 30, 20, 10, 24, 16, 8)))),
 '/tools/follow-up-email/': ('b', _env(76, 58, 140, 94) + _o('sh', 233, 66, 36) + _o('i', 230, 62, 36) + _p('st w-s', 'M230 40v23l14 9') + _p('st i-s dot', 'M76 172h180m-8-7 9 7-9 7')),
 '/tools/before-you-resign/': ('a', _r('k', 82, 24, 92, 154, 6) + _p('y', 'M92 34l62 14v134l-62-14z') + _o('k', 144, 114, 4) + _r('w', 198, 40, 104, 122, 8) + ''.join(_tick(218, 64 + i * 36) + _l('g', 238, 61 + i * 36, 48 - i * 8) for i in range(3))),
 '/tools/notice-period-calculator/': ('b', _cal(92, 22, 176, 156, range(3, 24), 24)),
 '/tools/in-hand-salary-calculator/': ('a', _r('l', 84, 30, 64, 34, 6) + _r('mar', 84, 68, 64, 22, 6) + _r('i', 84, 94, 64, 80, 6) + _p('st i-s', 'M164 134h34m-8-7 9 7-9 7') + _r('y', 212, 104, 86, 60, 10) + _t('₹', 255, 144, 'k', 30, 'middle')),
 '/resume-templates/': ('b', '<g transform="rotate(-9 120 110)">' + _doc(66, 38, 104, 136, 'w', 6, 'i') + '</g><g transform="rotate(9 240 110)">' + _doc(190, 38, 104, 136, 'w', 6, 'i') + '</g>' + _doc(126, 26, 108, 144, 'y', 6)),
}
def thumb(address):
    if address not in DRAWN: raise SystemExit(f'The site was not built. {address} has a card and no drawing: add one to site/thumbs.py.')
    ground, art = DRAWN[address]
    return f'<svg class="th th-{ground}" viewBox="0 0 360 200" aria-hidden="true">{art}</svg>'
