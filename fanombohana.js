// Daomy Gasy (web) - the start page: loading, the Hilalao button, offline support.
// (A file, not inline: the page's Content-Security-Policy allows no inline script.)
// The skin the player chose ("daomy.bika", saved by the game: 1 = drawn by hand).
try {
  if (window.localStorage.getItem('daomy.bika') === '1') document.documentElement.classList.add('tanana');
} catch (e) {}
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

// Tap to start: on phones, go full screen (held either way: the game has a layout for each).
hilalao.addEventListener('click', function () {
  var el = document.documentElement;
  var telefaonina = window.matchMedia('(pointer: coarse)').matches;
  if (telefaonina && el.requestFullscreen) {
    el.requestFullscreen().catch(function () {});
  }
  document.getElementById('fanombohana').style.display = 'none';
  Module.canvas.focus();
});

// Offline play once loaded (network first, so updates are always picked up).
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(function () {});
}

Module.canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
