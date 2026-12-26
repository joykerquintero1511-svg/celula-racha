/* ============================================================================
   loader.js — Pantalla de carga animada con el ícono del sitio.
   Se incluye en el <head> de cada página:
       <script src="loader.js?v=..." data-brand="juvenil|kids|admin"></script>
   Crea la capa de carga al instante (antes de pintar el body), muestra la
   animación y la retira cuando la página terminó de cargar.
   ========================================================================== */
(function () {
  'use strict';

  if (window.__celulaLoader) return;
  window.__celulaLoader = true;

  var docEl = document.documentElement;
  var current = document.currentScript;
  var brandKey = (current && current.getAttribute('data-brand')) || 'juvenil';

  var BRANDS = {
    juvenil: { title: 'Célula Juvenil', tagline: 'Mantén encendido el fuego de la Palabra', foot: 'Iglesia de Dios en Casa' },
    kids: { title: 'Célula Kids', tagline: '¡Pequeños campeones en acción!', foot: 'Iglesia de Dios en Casa' },
    admin: { title: 'Célula Juvenil', tagline: 'Panel de Líder', foot: 'Iglesia de Dios en Casa' }
  };
  var brand = BRANDS[brandKey] || BRANDS.juvenil;
  var theme = brandKey === 'kids' ? 'kids' : 'juvenil';
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Primera carga de la sesión: secuencia completa. Cargas siguientes: más rápida.
  var firstVisit = true;
  try {
    if (sessionStorage.getItem('celula_loader_seen')) firstVisit = false;
    sessionStorage.setItem('celula_loader_seen', '1');
  } catch (e) {
    firstVisit = !(document.referrer && document.referrer.indexOf(location.origin) === 0);
  }

  var minTime = reduceMotion ? 300 : (firstVisit ? 1900 : 550);
  var maxTime = 5000;
  var start = Date.now();
  var pageLoaded = document.readyState === 'complete';
  var finished = false;
  var built = false;

  var overlay = document.createElement('div');
  overlay.id = 'pantalla-carga';
  overlay.setAttribute('data-brand', theme);
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');
  overlay.setAttribute('aria-label', 'Cargando ' + brand.title);
  overlay.style.setProperty('--pc-min', minTime + 'ms');

  // Estilo crítico: cubre la pantalla antes de que cargue loader.css.
  var critical = document.createElement('style');
  critical.id = 'pc-critical-style';
  critical.textContent = 'html.pc-loading,html.pc-loading body{overflow:hidden!important}#pantalla-carga{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483000;background:#0a1428;background-image:radial-gradient(900px 600px at 50% 38%,#1d3a6e 0%,#0b1830 55%,#060d1a 100%)}';
  document.head.appendChild(critical);
  docEl.classList.add('pc-loading');
  docEl.appendChild(overlay);

  var link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'loader.css?v=20261227a';
  link.setAttribute('data-pc-css', '1');
  document.head.appendChild(link);

  function build() {
    if (built) return;
    built = true;

    var stars = '';
    for (var i = 0; i < 18; i++) {
      var x = (i * 37 + 9) % 100;
      var y = (i * 53 + 13) % 100;
      var size = 2 + (i % 3);
      var delay = ((i * 7) % 11) * 0.35;
      var dur = 2.2 + ((i * 3) % 5) * 0.55;
      stars += '<span class="pc-star" style="--x:' + x + '%;--y:' + y + '%;--s:' + size + 'px;--d:' + delay.toFixed(2) + 's;--t:' + dur.toFixed(2) + 's"></span>';
    }

    var letters = '';
    for (var j = 0; j < brand.title.length; j++) {
      var ch = brand.title.charAt(j);
      letters += '<span class="pc-letter" style="--i:' + j + '">' + (ch === ' ' ? '&nbsp;' : ch) + '</span>';
    }

    overlay.innerHTML = '' +
      '<div class="pc-bg" aria-hidden="true">' +
        '<span class="pc-glow pc-glow-a"></span>' +
        '<span class="pc-glow pc-glow-b"></span>' +
        '<span class="pc-glow pc-glow-c"></span>' +
        stars +
      '</div>' +
      '<div class="pc-center">' +
        '<div class="pc-stage">' +
          '<span class="pc-ring pc-ring-a"></span>' +
          '<span class="pc-ring pc-ring-b"></span>' +
          '<span class="pc-ring pc-ring-c"></span>' +
          '<span class="pc-ring pc-ring-d"></span>' +
          '<span class="pc-orbit pc-orbit-a"><i>✦</i></span>' +
          '<span class="pc-orbit pc-orbit-b"><i>✦</i></span>' +
          '<span class="pc-orbit pc-orbit-c"><i>✦</i></span>' +
          '<div class="pc-icon-float">' +
            '<div class="pc-icon-pop">' +
              '<img class="pc-icon" src="icono.svg" alt="" draggable="false">' +
              '<span class="pc-sheen" aria-hidden="true"></span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<h1 class="pc-title" aria-label="' + brand.title + '">' + letters + '</h1>' +
        '<p class="pc-tagline">' + brand.tagline + '</p>' +
        '<div class="pc-progress" role="progressbar" aria-label="Cargando"><span class="pc-progress-fill"></span></div>' +
        '<p class="pc-status">Cargando<span class="pc-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></p>' +
        '<p class="pc-foot">' + brand.foot + '</p>' +
      '</div>' +
      '<span class="pc-flash" aria-hidden="true"></span>';

    var img = overlay.querySelector('.pc-icon');
    if (img) {
      img.addEventListener('error', function () {
        img.src = 'icono.png';
      });
    }
  }

  function finish() {
    if (finished) return;
    finished = true;
    if (!built) build();
    docEl.classList.remove('pc-loading');
    overlay.classList.add('is-out');
    window.setTimeout(function () {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }, 950);
  }

  function checkFinish() {
    if (finished) return;
    if (!pageLoaded) return;
    var elapsed = Date.now() - start;
    if (elapsed < minTime) {
      window.setTimeout(checkFinish, minTime - elapsed + 20);
      return;
    }
    finish();
  }

  link.addEventListener('load', build);
  link.addEventListener('error', finish);
  window.setTimeout(build, 800); // por si el CSS tarda en avisar

  window.addEventListener('load', function () {
    pageLoaded = true;
    checkFinish();
  });
  if (pageLoaded) checkFinish();

  // Red de seguridad: nunca dejar la pantalla bloqueada.
  window.setTimeout(finish, maxTime);

})();
