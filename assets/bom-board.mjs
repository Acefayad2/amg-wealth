// The private server renders fresh saved data. No guest data is stored here.
const period = 60000;
function refresh() {
  if (document.visibilityState !== 'visible' || !document.querySelector('.month-filter')) return;
  if (document.activeElement?.matches('input,select,button')) return;
  window.location.reload();
}
setInterval(refresh, period);
