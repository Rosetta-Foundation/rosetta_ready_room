import { $ } from './dom.js';

/** Store the visitor's choice, never the palette inferred from the device. */
function bindAppearance(
  menu: HTMLSelectElement,
  key: string,
  apply: (theme: string) => void,
) {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const valid = (value: string | null) =>
    Array.from(menu.options).some((option) => option.value === value);
  try {
    const saved = localStorage.getItem(key);
    if (saved && valid(saved)) menu.value = saved;
  } catch {
    /* Storage is optional. */
  }
  function refresh() {
    const system = menu.value === 'system';
    const resolved = system
      ? media.matches
        ? 'midnight'
        : 'daylight'
      : menu.value;
    apply(resolved);
    menu.title = system
      ? 'Following device · ' + (media.matches ? 'Dark' : 'Light')
      : 'Appearance override · Choose System to follow your device';
  }
  menu.addEventListener('change', () => {
    refresh();
    try {
      if (menu.value === 'system') localStorage.removeItem(key);
      else localStorage.setItem(key, menu.value);
    } catch {
      /* Keep the choice for this page. */
    }
  });
  media.addEventListener('change', () => {
    if (menu.value === 'system') refresh();
  });
  refresh();
}

bindAppearance($('theme'), 'ri-theme', (theme) => {
  document.documentElement.dataset.riTheme = theme;
});

function showDetails(open: boolean) {
  $('sidebar').hidden = !open;
  $('details').setAttribute('aria-expanded', String(open));
}
export function setRoom(active: boolean) {
  document.body.classList.toggle('active', active);
  $('details').hidden = $('hideDetails').hidden = !active;
  showDetails(!active || matchMedia('(min-width: 1000px)').matches);
}
function toggle() {
  const open = !!$('sidebar').hidden;
  showDetails(open);
  if (!open) $('details').focus();
  else if (matchMedia('(max-width: 999px)').matches) $('hideDetails').focus();
}
$('details').onclick = toggle;
$('hideDetails').onclick = toggle;
$('sidebar').addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('details').hidden) toggle();
});
$('jump').onclick = () => {
  showDetails(true);
  $('context').tabIndex = -1;
  $('context').focus();
  $('context').scrollIntoView({ block: 'nearest' });
};
