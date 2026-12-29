import { $ } from './dom.js';
import type { Discussion } from '../src/discussion.js';
import type { Participant } from './types.js';
import { parseDiscussion } from '../src/discussion.js';

const file = $('discussionFile'),
  consent = $('shareDiscussion');
const note = $('fileNote'),
  hint = note.textContent;
const topics = $('topics'),
  menu = topics.querySelector('details')!;
const stars = Array.from($('north').children);
const original = $('category').textContent;
let draft: Discussion | undefined;

function clearFile() {
  file.value = '';
  draft = undefined;
  consent.checked = false;
  $('shareLabel').hidden = $('clearFile').hidden = true;
  $('filePreview').replaceChildren();
  note.textContent = hint;
  $('discussionSetup').open = false;
}

file.onchange = async () => {
  const selected = file.files?.[0];
  if (!selected) return clearFile();
  draft = undefined;
  consent.checked = false;
  $('shareLabel').hidden = true;
  $('clearFile').hidden = false;
  $('filePreview').replaceChildren();
  note.textContent = 'Checking discussion…';
  let parsed;
  try {
    if (selected.size <= 20000)
      parsed = parseDiscussion(JSON.parse(await selected.text()));
  } catch {
    // No raw file content in diagnostics.
  }
  if (selected !== file.files?.[0]) return;
  if (!parsed) {
    note.textContent =
      'Choose a valid discussion JSON file with a title, two names and seven questions, or remove the file.';
    return;
  }
  draft = parsed;
  note.textContent =
    draft.title +
    ' · ' +
    draft.hostName +
    ' (host) · ' +
    draft.guestName +
    ' (guest)';
  for (const question of draft.questions) {
    const li = document.createElement('li');
    li.textContent = question;
    $('filePreview').append(li);
  }
  $('shareLabel').hidden = false;
};
$('clearFile').onclick = clearFile;

function selection() {
  if (!file.files?.length) return {};
  if (draft && consent.checked) return { discussion: draft };
  $('discussionSetup').open = true;
  (draft ? consent : file).focus();
  return null;
}

// Only the rendered controls and stars know which question is marked.
function mark(index: number) {
  const buttons = Array.from($('questions').querySelectorAll('button'));
  stars.forEach((star, i) => {
    star.classList.toggle('lit', i === index);
    buttons[i]?.setAttribute('aria-pressed', String(i === index));
  });
  $('topicLabel').textContent =
    index < 0
      ? 'Seven questions · Choose a bookmark'
      : 'Seven questions · Bookmark ' + (index + 1) + ' of 7';
  $('mark').hidden = index < 0;
  $('mark').querySelector('span')!.textContent =
    buttons[index]?.textContent ?? '';
  menu.open = false;
}
$('clearMark').onclick = () => {
  mark(-1);
  menu.querySelector('summary')!.focus();
};
function show(book: Discussion, role: Participant) {
  $('heading').textContent = book.title;
  $('category').textContent = 'ROSETTA  /  BOOK DISCUSSION';
  $('identity').textContent =
    book.hostName +
    ' · ' +
    book.guestName +
    ' · ' +
    (role === 'host' ? 'Hosting' : 'Guest');
  document.querySelector('.hero')!.classList.add('book');
  $('questions').replaceChildren();
  book.questions.forEach((q, i) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = q;
    button.onclick = () => {
      mark(i);
      $('clearMark').focus({ preventScroll: true });
      const hero = document.querySelector('.hero')!;
      if (hero.getBoundingClientRect().top < 0)
        hero.scrollIntoView({ block: 'start' });
    };
    li.append(button);
    $('questions').append(li);
  });
  mark(-1);
  topics.hidden = false;
}
function reset() {
  clearFile();
  mark(-1);
  $('questions').replaceChildren();
  topics.hidden = true;
  document.querySelector('.hero')!.classList.remove('book');
  $('heading').textContent = 'Ready Room';
  $('category').textContent = original;
}
export const discussion = { clearFile, selection, show, reset };
