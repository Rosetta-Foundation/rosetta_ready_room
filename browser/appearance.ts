import { $ } from './dom.js';

const theme = $('theme');
function apply() {
  document.documentElement.dataset.riTheme = theme.value;
}
try {
  const value = localStorage.getItem('ri-theme');
  if (value && [...theme.options].some((o) => o.value === value))
    theme.value = value;
} catch {
  /* Storage may be blocked in a private window. */
}
apply();
theme.onchange = () => {
  apply();
  try {
    localStorage.setItem('ri-theme', theme.value);
  } catch {
    /* Keep the choice in this tab. */
  }
};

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
