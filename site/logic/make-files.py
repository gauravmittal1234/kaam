#!/usr/bin/env python3
"""Makes the Word files of the sample resumes from resumes.json, into content/files.
Run: python3 site/logic/make-files.py   Then make the PDFs from the same words: node site/logic/make-pdf.mjs
One column, real headings and lists, no table, no text box, nothing in the header: so software can read it."""
import json, os, zipfile
from xml.sax.saxutils import escape
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'content', 'files')
W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
def run(text, bold=False): return f'<w:r>{"<w:rPr><w:b/></w:rPr>" if bold else ""}<w:t xml:space="preserve">{escape(text)}</w:t></w:r>'
def para(style, *runs): return f'<w:p><w:pPr><w:pStyle w:val="{style}"/></w:pPr>{"".join(runs)}</w:p>'
TAB = '<w:r><w:tab/></w:r>'
def style(name, label, ppr, rpr, based='Normal'):
    return f'<w:style w:type="paragraph" w:styleId="{name}"><w:name w:val="{label}"/><w:basedOn w:val="{based}"/><w:qFormat/><w:pPr>{ppr}</w:pPr><w:rPr>{rpr}</w:rPr></w:style>'
STYLES = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles {W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:lang w:val="en-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="40" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>{style("Title", "Title", '<w:spacing w:after="20"/>', '<w:b/><w:sz w:val="36"/>')}{style("Heading1", "heading 1", '<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="2" w:color="9A9DAE"/></w:pBdr><w:spacing w:before="220" w:after="80"/><w:outlineLvl w:val="0"/>', '<w:b/><w:sz w:val="23"/>')}{style("Entry", "Entry", '<w:keepNext/><w:tabs><w:tab w:val="right" w:pos="9638"/></w:tabs><w:spacing w:before="80" w:after="0"/>', '')}{style("ListBullet", "List Bullet", '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:ind w:left="284" w:hanging="227"/>', '')}</w:styles>'''
NUMBERING = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering {W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>'
TYPES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + ''.join(f'<Override PartName="/word/{n}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.{t}+xml"/>' for n, t in [('document', 'document.main'), ('styles', 'styles'), ('numbering', 'numbering')]) + '</Types>'
REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
def rels(items): return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + ''.join(f'<Relationship Id="rId{i}" Type="{REL}{t}" Target="{to}"/>' for i, (t, to) in enumerate(items, 1)) + '</Relationships>'

with open(os.path.join(HERE, 'resumes.json'), encoding='utf-8') as f: resumes = json.load(f)
os.makedirs(OUT, exist_ok=True)
for key, r in resumes.items():
    body = [para('Title', run(r['name'])), para('Normal', run(r['contact']))]
    for s in r['sections']:
        body.append(para('Heading1', run(s['title'])))
        for item in s['items']:
            if isinstance(item, str): body.append(para('ListBullet' if len(s['items']) > 1 else 'Normal', run(item))); continue
            body.append(para('Entry', run(item['what'], True), *([TAB, run(item['when'])] if item.get('when') else [])))
            if item.get('where'): body.append(para('Normal', run(item['where'])))
            body += [para('ListBullet', run(line)) for line in item.get('lines', [])]
    page = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1020" w:right="1134" w:bottom="1020" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>'
    with zipfile.ZipFile(os.path.join(OUT, key + '.docx'), 'w', zipfile.ZIP_DEFLATED) as z:
        for name, words in [('[Content_Types].xml', TYPES), ('_rels/.rels', rels([('officeDocument', 'word/document.xml')])), ('word/_rels/document.xml.rels', rels([('styles', 'styles.xml'), ('numbering', 'numbering.xml')])),
                            ('word/document.xml', f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document {W}><w:body>{"".join(body)}{page}</w:body></w:document>'), ('word/styles.xml', STYLES), ('word/numbering.xml', NUMBERING)]:
            z.writestr(zipfile.ZipInfo(name, (2026, 12, 29, 0, 0, 0)), words, zipfile.ZIP_DEFLATED)
print('made', len(resumes), 'Word files')
