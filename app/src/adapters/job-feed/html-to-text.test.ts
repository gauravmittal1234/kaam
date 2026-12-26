import { describe, expect, it } from 'vitest';
import { htmlToText, MAX_HTML_CHARS } from './html-to-text';

describe('htmlToText', () => {
  it('keeps paragraphs as blank-line separated blocks', () => {
    expect(htmlToText('<p>First   one.</p><p>Second<br>line.</p>')).toBe(
      'First one.\n\nSecond\nline.',
    );
  });

  it('turns list items into bullet lines', () => {
    expect(
      htmlToText('<h3>You will</h3><ul><li>Ship <b>things</b></li><li>Measure</li></ul>'),
    ).toBe('You will\n\n• Ship things\n• Measure');
  });

  it('keeps the bullet when a list item wraps its text in a paragraph', () => {
    expect(htmlToText('<ul><li><p>One</p></li><li><p>Two</p></li></ul><p>After</p>')).toBe(
      '• One\n• Two\n\nAfter',
    );
  });

  it('drops scripts, styles and comments with their contents', () => {
    const html =
      '<p>Hello</p><script>alert("x")</script><style>p{color:red}</style><!-- note --><p>World</p>';
    expect(htmlToText(html)).toBe('Hello\n\nWorld');
  });

  it('decodes entities once, so escaped markup shows as text and is never markup', () => {
    expect(
      htmlToText('<p>Fish &amp; chips &lt;script&gt;x&lt;/script&gt; &#8377;5 &nbsp;L &#x41;</p>'),
    ).toBe('Fish & chips <script>x</script> ₹5 L A');
  });

  it('reads HTML that arrives entity-escaped when told to', () => {
    expect(
      htmlToText('&lt;p&gt;About &amp;amp; us&lt;/p&gt;&lt;script&gt;bad()&lt;/script&gt;', {
        escaped: true,
      }),
    ).toBe('About & us');
  });

  it('removes control characters and caps the length', () => {
    expect(htmlToText('<p>a\u0000b\u0007c</p>')).toBe('abc');
    expect(htmlToText(`<p>${'x'.repeat(50)}</p>`, { maxChars: 10 })).toHaveLength(10);
  });

  it('handles unclosed tags and plain text', () => {
    expect(htmlToText('Just text <b>bold')).toBe('Just text bold');
    expect(htmlToText('')).toBe('');
  });

  it('keeps the old answers for odd but ordinary markup', () => {
    expect(
      htmlToText('<P CLASS="x">One</P><BR/><br ><Li data-x="1">Two</LI><td>a</td><td>b</td>'),
    ).toBe('One\n\n• Two\na b');
    expect(htmlToText('a < b and c > d, <3')).toBe('a < b and c > d, <3');
    expect(htmlToText('<p>kept</p><script>never closed <p>gone</p>')).toBe('kept');
    // A comment that never closes is dropped up to the next ">". (Before, its opening
    // words were shown as text.)
    expect(htmlToText('<p>kept</p><!-- never closed <p>shown</p>')).toBe('kept\nshown');
    expect(htmlToText('<scripty>kept</scripty><SCRIPT type="x">gone</SCRIPT >!')).toBe('kept !');
    expect(htmlToText('text <a href="x')).toBe('text');
    expect(htmlToText('<head><title>T</title></head><body>Body</body>')).toBe('Body');
  });

  // Each of these made the old patterns rescan to the end from every opening: about a
  // megabyte took minutes. The time limit is generous; the point is "not quadratic".
  it.each([
    ['unclosed scripts', '<script '],
    ['unclosed comments', '<!-- '],
    ['unclosed list items', '<li '],
    ['unclosed blocks', '<div '],
    ['unclosed tags', '<a '],
    ['closers that are not closers', '<script></scriptx '],
    ['stray angle brackets', '< '],
    ['unclosed styles after text', 'x<style '],
  ])('cleans a megabyte of %s in well under a second', (_name, piece) => {
    const html = piece.repeat(Math.ceil(1_000_000 / piece.length));
    const started = performance.now();
    const text = htmlToText(html);
    expect(performance.now() - started).toBeLessThan(1500);
    expect(text.length).toBeLessThanOrEqual(30_000);
  });

  it('reads no more than a fixed length of input, however much it is given', () => {
    const html = `${'<p>a</p>'.repeat(400_000)}<p>THE END</p>`;
    expect(html.length).toBeGreaterThan(MAX_HTML_CHARS);
    const started = performance.now();
    expect(htmlToText(html, { maxChars: 10_000_000 })).not.toContain('THE END');
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
