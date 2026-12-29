// Quote visible words as literal text. A passage may contain Markdown syntax
// or leading indentation that would otherwise create a new block.
function literal(text: string) {
  return (
    text
      .replace(/[\\`*_[\]<>#|~&]/g, '\\$&')
      .replace(
        /^([-+=]|\d+[.)])/gm,
        (token) => token.slice(0, -1) + '\\' + token.at(-1),
      )
      // GFM also auto-links bare URLs, even inside escaped link syntax.
      .replace(/((?:https?|ftp)):\/\//gi, '$1&#58;//')
      .replace(/www\./gi, (match) => match.slice(0, -1) + '&#46;')
      .replace(/@/g, '&#64;')
      .replace(/^[ \t]+/gm, (spaces) => '&#32;'.repeat(spaces.length))
  );
}
export function quoteDraft(
  draft: string,
  author: string,
  number: number,
  selected: string,
  max = 2500,
) {
  const text = selected.replace(/\r\n?/g, '\n').trim();
  if (!text) return null;
  const gap =
    !draft || draft.endsWith('\n\n')
      ? ''
      : draft.endsWith('\n')
        ? '\n'
        : '\n\n';
  const lines = literal(text)
    .split('\n')
    .map((line) => '> ' + line)
    .join('\n');
  const result =
    draft +
    gap +
    '> **' +
    literal(author.replace(/[\r\n]+/g, ' ')) +
    ' · #' +
    number +
    '**\n' +
    lines +
    '\n\n';
  return result.length <= max ? result : null;
}
