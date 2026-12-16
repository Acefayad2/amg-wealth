// The private server renders fresh saved data. No guest data is stored here.
const period = 60000;
function refresh() {
  if (document.visibilityState !== 'visible' || !document.querySelector('.month-filter')) return;
  if (document.activeElement?.matches('input,select')) return;
  window.location.reload();
}
setInterval(refresh, period);
document.addEventListener('visibilitychange', refresh);
window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
