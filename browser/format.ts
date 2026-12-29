import { Marked } from 'marked';
import DOMPurify from 'dompurify';
const literal = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const parser = new Marked({
  breaks: true,
  renderer: {
    html: ({ text }) => literal(text),
    image: ({ text }) => literal(text),
  },
});
export function render(text: string) {
  const box = document.createElement('div');
  try {
    const content = DOMPurify.sanitize(parser.parse(text, { async: false }), {
      RETURN_DOM_FRAGMENT: true,
      ALLOWED_TAGS:
        'p strong em del br hr ol ul li a h1 h2 h3 h4 h5 h6 pre code blockquote table thead tbody tr th td'.split(
          ' ',
        ),
      ALLOWED_ATTR: ['href', 'start'],
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
    });
    for (const link of content.querySelectorAll('a')) {
      const url = link.getAttribute('href');
      if (!url || !/^https?:\/\//i.test(url) || !URL.canParse(url)) {
        link.replaceWith(...link.childNodes);
        continue;
      }
      link.rel = 'noopener noreferrer';
      link.target = '_blank';
    }
    box.append(content);
  } catch {
    box.textContent = text;
  }
  return box;
}
