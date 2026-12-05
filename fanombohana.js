// Daomy Gasy (web) - the start page: loading, the Hilalao button, offline support.
// (A file, not inline: the page's Content-Security-Policy allows no inline script.)
var toetra = document.getElementById('toetra');
var hilalao = document.getElementById('hilalao');
var Module = {
  canvas: document.getElementById('canvas'),
  print: function () {},
  printErr: function (t) { console.warn(t); },
  setStatus: function (t) { if (t) toetra.textContent = 'Miandry kely, mampiditra ny lalao...'; },
  onRuntimeInitialized: function () {
    toetra.textContent = 'Vonona !';
    hilalao.disabled = false;
  }
};
window.addEventListener('error', function () {
  toetra.textContent = 'Misy olana : avereno alaina ny pejy, na ampiasao Chrome / Edge / Firefox vaovao.';
});

// Tap to start: on phones, go full screen and keep the screen sideways.
hilalao.addEventListener('click', function () {
  var el = document.documentElement;
  var telefaonina = window.matchMedia('(pointer: coarse)').matches;
  if (telefaonina && el.requestFullscreen) {
    el.requestFullscreen().then(function () {
      if (screen.orientation && screen.orientation.lock) return screen.orientation.lock('landscape');
    }).catch(function () {});
  }
  document.getElementById('fanombohana').style.display = 'none';
  Module.canvas.focus();
});

// Offline play once loaded (network first, so updates are always picked up).
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(function () {});
}

Module.canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
