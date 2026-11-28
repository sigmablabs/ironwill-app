/* Toasts and the in-page confirm dialog (the artifact viewer blocks window.confirm). */
import { $, esc } from '../util';
import { actions } from './actions';

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 2200);
}

let confirmCb: (() => void) | null = null;
export function ask(title: string, body: string, okLabel: string, cb: () => void, danger = true) {
  $('#confirmBox').innerHTML = `<b>${esc(title)}</b><div class="muted">${esc(body)}</div>
    <div class="acts"><button class="btn plain" data-act="confirm-no">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-act="confirm-yes">${esc(okLabel)}</button></div>`;
  confirmCb = cb;
  $('#confirm').classList.add('on');
}

actions({
  'confirm-no': () => $('#confirm').classList.remove('on'),
  'confirm-yes': () => { $('#confirm').classList.remove('on'); confirmCb?.(); },
});
