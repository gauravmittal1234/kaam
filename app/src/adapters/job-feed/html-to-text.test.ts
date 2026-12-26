import { describe, expect, it } from 'vitest';
import { htmlToText } from './html-to-text';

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
});
