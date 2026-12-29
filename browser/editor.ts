import { $ } from './dom.js';
type Draft = { value: string; start: number; end: number };
import { render } from './format.js';
import { quoteDraft } from './quote.js';

const box = $('text'),
  thread = $('thread'),
  excerpt = $('excerpt');
const undo: Draft[] = [],
  redo: Draft[] = [];
let composing = false,
  picked: { row: HTMLElement; text: string } | null = null,
  before: Draft | null = null,
  messageTimer: number | undefined;
function note(text: string) {
  clearTimeout(messageTimer);
  $('editStatus').textContent = text;
  messageTimer = setTimeout(() => ($('editStatus').textContent = ''), 3500);
}

function update() {
  $('length').textContent = box.value.length + ' / ' + box.maxLength;
  $('undo').disabled = !undo.length;
  if (!box.hidden) {
    box.style.height = 'auto';
    box.style.height = box.scrollHeight + 'px';
  }
}
function preview(on: boolean) {
  $('showDraft').setAttribute('aria-expanded', String(on));
  $('showDraft').textContent = on ? 'Edit' : 'Preview';
  $('draftPreview').hidden = !on;
  $('draftPreview').replaceChildren();
  if (on) {
    const contents = render(
      box.value || 'Your formatted draft will appear here.',
    );
    addSources(contents);
    $('draftPreview').append(contents);
  }
  box.required = !on;
  box.hidden = on;
  for (const b of $('formatting').querySelectorAll<HTMLButtonElement>(
    '[data-wrap],[data-prefix]',
  ))
    b.disabled = on;
  update();
}
$('showDraft').onclick = () => {
  if (composing) return;
  preview(!box.hidden);
  if (!box.hidden) box.focus();
};
const snapshot = () => ({
  value: box.value,
  start: box.selectionStart,
  end: box.selectionEnd,
});
function remember(state: Draft | null) {
  if (!state || state.value === box.value) return;
  undo.push(state);
  if (undo.length > 100) undo.shift();
  redo.length = 0;
}
function restore({ value, start, end }: Draft) {
  box.value = value;
  preview(false);
  box.focus();
  box.setSelectionRange(start, end);
  if (end === value.length) box.scrollTop = box.scrollHeight;
}
function history(back: boolean) {
  if (composing) return;
  const state = (back ? undo : redo).pop();
  if (!state) return;
  (back ? redo : undo).push(snapshot());
  restore(state);
}
$('undo').onclick = () => history(true);
box.addEventListener('compositionstart', () => {
  before = snapshot();
  composing = true;
});
box.addEventListener('compositionend', () => {
  composing = false;
  remember(before);
  before = null;
  update();
});
box.addEventListener('beforeinput', (e) => {
  if (composing || e.isComposing) return;
  if (e.cancelable && ['historyUndo', 'historyRedo'].includes(e.inputType)) {
    e.preventDefault();
    history(e.inputType === 'historyUndo');
    return;
  }
  before = snapshot();
});
box.addEventListener('input', () => {
  if (!composing) {
    remember(before);
    before = null;
  }
  update();
});
box.addEventListener('paste', (event) => {
  const text = event.clipboardData?.getData('text/plain');
  if (
    text &&
    box.value.length -
      box.selectionEnd +
      box.selectionStart +
      text.replace(/\r\n?/g, '\n').length >
      box.maxLength
  ) {
    event.preventDefault();
    note('Paste too long. Shorten the text first.');
  }
});
function change(value: string, start: number, end = start) {
  if (composing) return;
  if (value.length > box.maxLength) {
    note('Over 2,500 characters. Shorten the selection.');
    return;
  }
  const old = snapshot();
  restore({ value, start, end });
  remember(old);
  update();
}
function format(button: HTMLButtonElement | null) {
  if (!button) return;
  if (composing) return;
  let { value, start, end } = snapshot();
  const { wrap, prefix } = button.dataset;
  if (prefix) {
    start = start ? value.lastIndexOf('\n', start - 1) + 1 : 0;
    const lines = value.slice(start, end).split('\n');
    const remove = lines.every((l) => l.startsWith(prefix));
    const block = lines
      .map((l) => (remove ? l.slice(prefix.length) : prefix + l))
      .join('\n');
    change(
      value.slice(0, start) + block + value.slice(end),
      start + block.length,
    );
  } else if (wrap) {
    const remove =
      start >= wrap.length &&
      value.slice(start - wrap.length, start) === wrap &&
      value.startsWith(wrap, end);
    const middle = value.slice(start, end),
      delta = remove ? -wrap.length : wrap.length;
    change(
      remove
        ? value.slice(0, start - wrap.length) +
            middle +
            value.slice(end + wrap.length)
        : value.slice(0, start) + wrap + middle + wrap + value.slice(end),
      start + delta,
      end + delta,
    );
  }
}
for (const b of $('formatting').querySelectorAll<HTMLButtonElement>(
  '[data-wrap],[data-prefix]',
))
  b.onclick = () => format(b);
box.addEventListener('keydown', (e) => {
  if (composing || e.isComposing || !(e.ctrlKey || e.metaKey) || e.altKey)
    return;
  const key = e.key.toLowerCase();
  if (key === 'z' || key === 'y') {
    e.preventDefault();
    history(key === 'z' && !e.shiftKey);
  } else if (key === 'b' || key === 'i') {
    e.preventDefault();
    format(
      document.querySelector(
        key === 'b' ? '[data-wrap="**"]' : '[data-wrap="*"]',
      ),
    );
  }
});

function dismiss() {
  picked = null;
  excerpt.hidden = true;
  $('source').textContent = '';
}
function insert(row: HTMLElement, text: string) {
  if (composing) return;
  const result = quoteDraft(
    box.value,
    row.dataset.speaker ?? '',
    Number(row.dataset.number),
    text,
    box.maxLength,
  );
  if (result === null) {
    note('Quote too long. Select a shorter passage.');
    return;
  }
  dismiss();
  getSelection()?.removeAllRanges();
  change(result, result.length);
}
function attach(
  row: HTMLElement,
  body: HTMLElement,
  content: HTMLElement,
  number: number,
  name: string,
) {
  row.dataset.number = String(number);
  row.dataset.speaker = name;
  row.tabIndex = -1;
  content.className = 'prose';
  const quote = document.createElement('button');
  quote.className = 'quote';
  quote.type = 'button';
  quote.textContent = '❝ Quote';
  quote.setAttribute('aria-label', 'Quote message ' + number);
  quote.onmousedown = (e) => e.preventDefault();
  quote.onclick = () =>
    insert(row, picked?.row === row ? picked.text : content.innerText);
  body.prepend(quote);
  addSources(content);
}
function addSources(content: HTMLElement) {
  // Source references navigate only among already visible room messages.
  for (const first of content.querySelectorAll(
    'blockquote > p:first-child > strong:first-child',
  )) {
    const n = Number(/ · #(\d+)$/.exec(first.textContent)?.[1]);
    const target = thread.children[n - 1];
    if (!(target instanceof HTMLElement)) continue;
    if (!target || first.textContent !== target.dataset.speaker + ' · #' + n)
      continue;
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'origin';
    link.textContent = first.textContent;
    link.title = 'Go to original message';
    link.onclick = () => {
      target.focus();
      target.scrollIntoView({ block: 'center' });
    };
    first.replaceWith(link);
  }
}
function select() {
  const sel = getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed) {
    if (!excerpt.contains(document.activeElement)) dismiss();
    return;
  }
  const range = sel.getRangeAt(0);
  const parent = range.commonAncestorContainer;
  const content = (
    parent instanceof Element ? parent : parent.parentElement
  )?.closest('#thread .prose');
  const text = sel.toString();
  if (!content || !text.trim()) return dismiss();
  const row = content.closest('article');
  if (!row) return dismiss();
  picked = { row, text };
  $('source').textContent = 'From #' + row.dataset.number;
  excerpt.hidden = false;
}
document.addEventListener('selectionchange', select);
excerpt.onmousedown = (e) => e.preventDefault();
$('quoteText').onclick = () => {
  if (picked) insert(picked.row, picked.text);
};
$('copyText').onclick = async () => {
  if (!picked) return;
  try {
    await navigator.clipboard.writeText(picked.text);
    note('Copied');
  } catch {
    note('Use your device’s Copy command.');
  }
};
$('dismiss').onclick = () => {
  dismiss();
  getSelection()?.removeAllRanges();
  thread.focus();
};
document.addEventListener('keydown', (e) => {
  if (!picked) return;
  if (e.key === 'Escape') $('dismiss').click();
  if (e.altKey && (e.code === 'KeyQ' || e.key.toLowerCase() === 'q')) {
    e.preventDefault();
    $('quoteText').click();
  }
});
function clear() {
  undo.length = redo.length = 0;
  before = null;
  composing = false;
  dismiss();
  box.value = '';
  clearTimeout(messageTimer);
  $('editStatus').textContent = '';
  preview(false);
}
export const editor = {
  attach,
  clear,
  selecting: () => !!picked,
  composing: () => composing,
};
