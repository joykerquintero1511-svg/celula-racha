/* ============================================================================
   eder.js — Capa visual y de animaciones para las pantallas de jóvenes
   ----------------------------------------------------------------------------
   · Mascota "Eder" (ovejita) en SVG animado con estados de ánimo.
   · Confeti, destellos, barras de progreso, toasts y modal de recompensa.
   · Hooks NO invasivos: envuelve funciones ya existentes en tiempo de
     ejecución para celebrar sin tocar app.js, la lógica ni la base de datos.
   · Solo se activa en <body class="youth-page"> (index, panel, tareas,
     tienda y escanear). No afecta admin.html ni kids.html.

   API pública: window.Eder
     Eder.setState('happy'|'excited'|'sad'|'sleepy'|'sleep'|'waking'|'idle', opts)
     Eder.say(texto, opts)        Eder.confetti(opts)
     Eder.toast(texto, opts)      Eder.modal(opts)   -> Promise al cerrar
     Eder.pointsBurst(texto)      Eder.refresh()
   ========================================================================== */
(function () {
  'use strict';

  if (window.Eder && window.Eder.__loaded) return;

  var body = document.body;
  if (!body || !body.classList.contains('youth-page')) return;

  var PAGE = body.getAttribute('data-page') || '';
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var isKids = body.classList.contains('kids-page');
  var idleSeconds = parseInt(body.getAttribute('data-eder-idle-seconds'), 10);
  if (!isFinite(idleSeconds) || idleSeconds <= 0) idleSeconds = 25;
  var uidCounter = 0;
  var mascots = [];
  var activeModal = null;
  var sleeping = false;
  var lastInteraction = Date.now();
  var wakeTimer = null;
  var tiendaSaldo = null;
  var tareasRenderCount = 0;
  var tiendaRenderCount = 0;

  /* ==========================================================================
     SVG de Eder
     ========================================================================== */
  function buildEderSvg() {
    var id = 'eder' + (++uidCounter);
    return '' +
      '<svg class="eder-svg" viewBox="0 0 240 250" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Eder, la ovejita de la célula">' +
        '<defs>' +
          '<radialGradient id="' + id + '-wool" cx="38%" cy="28%" r="85%">' +
            '<stop offset="0%" stop-color="#fffdf8"/>' +
            '<stop offset="55%" stop-color="#fff3dd"/>' +
            '<stop offset="100%" stop-color="#ecd6b6"/>' +
          '</radialGradient>' +
          '<radialGradient id="' + id + '-face" cx="50%" cy="32%" r="80%">' +
            '<stop offset="0%" stop-color="#a06a45"/>' +
            '<stop offset="100%" stop-color="#744a31"/>' +
          '</radialGradient>' +
        '</defs>' +

        '<ellipse class="eder-shadow" cx="120" cy="234" rx="62" ry="9" fill="#05070c" opacity=".35"/>' +

        '<g class="eder-char">' +
          /* Cola */
          '<g class="eder-tail">' +
            '<circle cx="62" cy="160" r="14" fill="url(#' + id + '-wool)"/>' +
            '<circle cx="52" cy="151" r="9" fill="url(#' + id + '-wool)"/>' +
          '</g>' +

          /* Patas */
          '<g class="eder-legs">' +
            '<rect class="eder-leg" x="82" y="188" width="18" height="34" rx="9" fill="#6b4630"/>' +
            '<rect class="eder-hoof" x="80" y="214" width="22" height="12" rx="6" fill="#3a2418"/>' +
            '<rect class="eder-leg" x="106" y="190" width="18" height="32" rx="9" fill="#6b4630"/>' +
            '<rect class="eder-hoof" x="104" y="214" width="22" height="12" rx="6" fill="#3a2418"/>' +
            '<rect class="eder-leg" x="132" y="190" width="18" height="32" rx="9" fill="#6b4630"/>' +
            '<rect class="eder-hoof" x="130" y="214" width="22" height="12" rx="6" fill="#3a2418"/>' +
            '<rect class="eder-leg" x="154" y="188" width="18" height="34" rx="9" fill="#6b4630"/>' +
            '<rect class="eder-hoof" x="152" y="214" width="22" height="12" rx="6" fill="#3a2418"/>' +
          '</g>' +

          /* Cuerpo de lana */
          '<g class="eder-body">' +
            '<ellipse cx="122" cy="166" rx="66" ry="45" fill="url(#' + id + '-wool)"/>' +
            '<circle cx="68" cy="158" r="27" fill="url(#' + id + '-wool)"/>' +
            '<circle cx="92" cy="134" r="30" fill="url(#' + id + '-wool)"/>' +
            '<circle cx="142" cy="132" r="32" fill="url(#' + id + '-wool)"/>' +
            '<circle cx="173" cy="156" r="27" fill="url(#' + id + '-wool)"/>' +
            '<circle cx="120" cy="190" r="32" fill="url(#' + id + '-wool)"/>' +
            '<circle cx="104" cy="152" r="15" fill="#fffaf0" opacity=".65"/>' +
          '</g>' +

          /* Pañuelo rojo */
          '<g class="eder-scarf">' +
            '<path d="M82 124 Q120 142 160 124 L163 141 Q120 162 79 141 Z" fill="#e11d2e"/>' +
            '<path class="eder-scarf-tail" d="M151 139 q15 8 11 24 q-11 -2 -16 -15 Z" fill="#b31322"/>' +
          '</g>' +

          /* Emblema azul con cruz dorada (guiño al logo) */
          '<g class="eder-badge">' +
            '<path d="M120 149 l12 4.5 v9.5 q0 9 -12 14 q-12 -5 -12 -14 v-9.5 z" fill="#2f6fb5" stroke="#f6c343" stroke-width="2.2"/>' +
            '<path d="M120 155 v12 M113.5 160 h13" stroke="#ffd54a" stroke-width="2.6" stroke-linecap="round"/>' +
          '</g>' +

          /* Cabeza */
          '<g class="eder-head">' +
            /* Cuernitos */
            '<path class="eder-horn eder-horn-left" d="M92 76 q-18 -12 -22 4 q-2 12 12 10" fill="none" stroke="#d9a441" stroke-width="7" stroke-linecap="round"/>' +
            '<path class="eder-horn eder-horn-right" d="M148 76 q18 -12 22 4 q2 12 -12 10" fill="none" stroke="#d9a441" stroke-width="7" stroke-linecap="round"/>' +
            /* Orejas */
            '<g class="eder-ear eder-ear-left">' +
              '<ellipse cx="80" cy="97" rx="18" ry="10" transform="rotate(-24 80 97)" fill="#7a4d33"/>' +
              '<ellipse cx="80" cy="98" rx="11" ry="5" transform="rotate(-24 80 98)" fill="#e8a891"/>' +
            '</g>' +
            '<g class="eder-ear eder-ear-right">' +
              '<ellipse cx="160" cy="97" rx="18" ry="10" transform="rotate(24 160 97)" fill="#7a4d33"/>' +
              '<ellipse cx="160" cy="98" rx="11" ry="5" transform="rotate(24 160 98)" fill="#e8a891"/>' +
            '</g>' +
            /* Cara */
            '<ellipse cx="120" cy="98" rx="40" ry="36" fill="url(#' + id + '-face)"/>' +
            /* Copete de lana */
            '<g class="eder-tuft">' +
              '<circle cx="101" cy="68" r="14" fill="url(#' + id + '-wool)"/>' +
              '<circle cx="120" cy="62" r="16" fill="url(#' + id + '-wool)"/>' +
              '<circle cx="139" cy="68" r="14" fill="url(#' + id + '-wool)"/>' +
            '</g>' +
            /* Mejillas */
            '<ellipse class="eder-blush eder-blush-left" cx="92" cy="111" rx="9" ry="6" fill="#f28b82" opacity=".55"/>' +
            '<ellipse class="eder-blush eder-blush-right" cx="148" cy="111" rx="9" ry="6" fill="#f28b82" opacity=".55"/>' +
            /* Ojos abiertos */
            '<g class="eder-eyes-open">' +
              '<g class="eder-eye eder-eye-left">' +
                '<ellipse cx="104" cy="95" rx="9.5" ry="11.5" fill="#fffdf8"/>' +
                '<circle class="eder-pupil" cx="106" cy="97" r="5.6" fill="#2a1a12"/>' +
                '<circle cx="108.4" cy="94.2" r="2.1" fill="#fff"/>' +
              '</g>' +
              '<g class="eder-eye eder-eye-right">' +
                '<ellipse cx="136" cy="95" rx="9.5" ry="11.5" fill="#fffdf8"/>' +
                '<circle class="eder-pupil" cx="134" cy="97" r="5.6" fill="#2a1a12"/>' +
                '<circle cx="136.4" cy="94.2" r="2.1" fill="#fff"/>' +
              '</g>' +
            '</g>' +
            /* Ojos felices (cerrados en arco) */
            '<g class="eder-eyes-happy">' +
              '<path d="M95 97 q9 -10 18 0" fill="none" stroke="#2a1a12" stroke-width="4" stroke-linecap="round"/>' +
              '<path d="M127 97 q9 -10 18 0" fill="none" stroke="#2a1a12" stroke-width="4" stroke-linecap="round"/>' +
            '</g>' +
            /* Ojos dormidos */
            '<g class="eder-eyes-closed">' +
              '<path d="M95 97 q9 6 18 0" fill="none" stroke="#2a1a12" stroke-width="4" stroke-linecap="round"/>' +
              '<path d="M127 97 q9 6 18 0" fill="none" stroke="#2a1a12" stroke-width="4" stroke-linecap="round"/>' +
            '</g>' +
            /* Cejas tristes */
            '<g class="eder-brows">' +
              '<path d="M93 80 q8 -4 16 1" fill="none" stroke="#3a2418" stroke-width="3" stroke-linecap="round"/>' +
              '<path d="M147 80 q-8 -4 -16 1" fill="none" stroke="#3a2418" stroke-width="3" stroke-linecap="round"/>' +
            '</g>' +
            /* Hocico */
            '<ellipse cx="120" cy="114" rx="17" ry="12" fill="#f0d2b4"/>' +
            '<ellipse cx="120" cy="108" rx="5.5" ry="4" fill="#3a2318"/>' +
            '<path class="eder-mouth eder-mouth-smile" d="M112 116 q8 7 16 0" fill="none" stroke="#3a2318" stroke-width="3" stroke-linecap="round"/>' +
            '<path class="eder-mouth eder-mouth-frown" d="M112 120 q8 -7 16 0" fill="none" stroke="#3a2318" stroke-width="3" stroke-linecap="round"/>' +
            '<ellipse class="eder-mouth-open" cx="120" cy="119" rx="5.5" ry="4.5" fill="#5a1f1a"/>' +
          '</g>' +

          /* Destellos */
          '<g class="eder-sparkles">' +
            '<path class="eder-spark eder-spark-1" d="M196 52 l3.4 8.6 l8.6 3.4 l-8.6 3.4 l-3.4 8.6 l-3.4 -8.6 l-8.6 -3.4 l8.6 -3.4 z" fill="#ffd54a"/>' +
            '<path class="eder-spark eder-spark-2" d="M42 44 l2.6 6.6 l6.6 2.6 l-6.6 2.6 l-2.6 6.6 l-2.6 -6.6 l-6.6 -2.6 l6.6 -2.6 z" fill="#ffd54a"/>' +
            '<path class="eder-spark eder-spark-3" d="M206 118 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 z" fill="#8ec5ff"/>' +
            '<circle class="eder-spark eder-spark-4" cx="34" cy="96" r="3" fill="#8ec5ff"/>' +
          '</g>' +

          /* Lágrimas */
          '<g class="eder-tears">' +
            '<path class="eder-tear eder-tear-1" d="M97 110 q-6 9 0 13 q6 -4 0 -13 z" fill="#7ec8ff"/>' +
            '<path class="eder-tear eder-tear-2" d="M143 110 q-6 9 0 13 q6 -4 0 -13 z" fill="#7ec8ff"/>' +
          '</g>' +

          /* Zzz */
          '<g class="eder-zzz">' +
            '<text class="eder-z eder-z1" x="182" y="76" font-size="17" font-weight="700" fill="#9ec5ff" font-family="Segoe UI, sans-serif">z</text>' +
            '<text class="eder-z eder-z2" x="194" y="58" font-size="23" font-weight="700" fill="#9ec5ff" font-family="Segoe UI, sans-serif">z</text>' +
            '<text class="eder-z eder-z3" x="210" y="36" font-size="29" font-weight="700" fill="#9ec5ff" font-family="Segoe UI, sans-serif">Z</text>' +
          '</g>' +
        '</g>' +
      '</svg>';
  }

  /* ==========================================================================
     Utilidades DOM
     ========================================================================== */
  function onReady(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    } else {
      fn();
    }
  }

  function getLayer(id, extraClass) {
    var layer = document.getElementById(id);
    if (!layer) {
      layer = document.createElement('div');
      layer.id = id;
      layer.className = 'eder-layer ' + (extraClass || '');
      layer.setAttribute('aria-hidden', 'true');
      document.body.appendChild(layer);
    }
    return layer;
  }

  function currentUser() {
    try {
      if (typeof window.obtenerUsuarioActual === 'function') {
        return window.obtenerUsuarioActual();
      }
    } catch (e) { /* seguimos con localStorage */ }
    try {
      return JSON.parse(localStorage.getItem('celula_sesion_activa')) || null;
    } catch (e) {
      return null;
    }
  }

  function currentPoints() {
    var u = currentUser();
    return u ? Number(u.puntos) || 0 : 0;
  }

  function currentRacha() {
    var u = currentUser();
    return u ? Number(u.racha_actual) || 0 : 0;
  }

  function baselineKey(id) {
    return 'eder_baseline_' + id;
  }

  function readBaseline(id) {
    try {
      return JSON.parse(localStorage.getItem(baselineKey(id)) || 'null');
    } catch (e) {
      return null;
    }
  }

  function saveBaseline(id, data) {
    try {
      localStorage.setItem(baselineKey(id), JSON.stringify(data));
    } catch (e) { /* almacenamiento lleno o bloqueado */ }
  }

  /* ==========================================================================
     Mascotas
     ========================================================================== */
  function mountMascot(node) {
    if (!node || node.getAttribute('data-eder-mounted') === '1') return;

    node.setAttribute('data-eder-mounted', '1');

    var size = node.getAttribute('data-eder-size');
    if (size) {
      node.style.setProperty('--eder-size', /^[0-9.]+$/.test(size) ? size + 'px' : size);
    }

    var defaultState = node.getAttribute('data-eder-state') || 'idle';
    node._ederDefaultState = defaultState;
    node.setAttribute('data-state', defaultState);

    node.innerHTML = '<div class="eder-svg-wrap">' + buildEderSvg() + '</div>';
    mascots.push(node);
  }

  function mountAll() {
    var nodes = document.querySelectorAll('[data-eder]');
    for (var i = 0; i < nodes.length; i++) mountMascot(nodes[i]);
  }

  function unmountMascot(node) {
    if (!node) return;
    mascots = mascots.filter(function (m) { return m !== node; });
  }

  function setState(state, opts) {
    opts = opts || {};
    var targets = opts.target ? [opts.target] : mascots.slice();
    targets.forEach(function (node) {
      if (!node) return;
      node.setAttribute('data-state', state);
      if (node._ederStateTimer) {
        clearTimeout(node._ederStateTimer);
        node._ederStateTimer = null;
      }
      if (opts.duration) {
        node._ederStateTimer = setTimeout(function () {
          node._ederStateTimer = null;
          var back = node.getAttribute('data-eder-state') || node._ederDefaultState || 'idle';
          node.setAttribute('data-state', back);
        }, opts.duration);
      }
    });
  }

  /* ==========================================================================
     Bocadillos de texto (speech)
     ========================================================================== */
  function showSpeech(speech, text) {
    if (!speech || !text) return;
    speech.textContent = text;
    speech.classList.remove('eder-speech-pop');
    void speech.offsetWidth;
    speech.classList.add('eder-speech-pop');
  }

  function initSpeech() {
    var nodes = document.querySelectorAll('.eder-speech');
    for (var i = 0; i < nodes.length; i++) {
      var speech = nodes[i];
      if (speech._ederSpeechInit) continue;
      speech._ederSpeechInit = true;

      var raw = speech.getAttribute('data-eder-messages') || '';
      var list = raw.split('|').map(function (s) { return s.trim(); }).filter(Boolean);
      if (!list.length) continue;

      speech.textContent = list[0];

      if (list.length > 1) {
        var idx = 0;
        speech._ederRotator = setInterval(function () {
          if (activeModal) return;
          if (Date.now() < (speech._ederLockedUntil || 0)) return;
          idx = (idx + 1) % list.length;
          showSpeech(speech, list[idx]);
        }, 8500);
      }
    }
  }

  function say(text, opts) {
    opts = opts || {};
    if (!text) return;
    var speech = opts.speech || document.querySelector('.eder-speech');
    if (!speech) {
      toast(text, { icon: opts.icon });
      return;
    }
    speech._ederLockedUntil = Date.now() + (opts.duration || 4200);
    showSpeech(speech, text);
  }

  /* ==========================================================================
     Confeti, toasts y estallido de puntos
     ========================================================================== */
  function confetti(opts) {
    if (reduceMotion) return;
    opts = opts || {};

    var layer = getLayer('eder-confetti-layer');
    var burst = document.createElement('div');
    burst.className = 'eder-confetti-burst';

    var colors = isKids
      ? ['#e81c7f', '#00a8e8', '#70cc18', '#f8c907', '#ffffff', '#ff6fb5']
      : ['#f92116', '#ff5a36', '#f8c907', '#2f6fb5', '#60a5fa', '#ffffff', '#22c55e'];
    var total = Math.max(12, Math.min(opts.count || 42, 72));
    var frag = document.createDocumentFragment();

    for (var i = 0; i < total; i++) {
      var p = document.createElement('i');
      p.className = 'eder-confetti';
      p.style.left = (Math.random() * 100).toFixed(1) + '%';
      p.style.background = colors[i % colors.length];
      p.style.width = (6 + Math.random() * 6).toFixed(1) + 'px';
      p.style.height = (8 + Math.random() * 8).toFixed(1) + 'px';
      p.style.animationDelay = (Math.random() * 0.35).toFixed(2) + 's';
      p.style.animationDuration = (1.9 + Math.random() * 1.3).toFixed(2) + 's';
      p.style.setProperty('--eder-drift', (Math.random() * 90 - 45).toFixed(0) + 'px');
      p.style.setProperty('--eder-rot', (Math.random() * 720 - 360).toFixed(0) + 'deg');
      if (Math.random() > 0.65) p.classList.add('eder-confetti--round');
      frag.appendChild(p);
    }

    burst.appendChild(frag);
    layer.appendChild(burst);

    setTimeout(function () {
      if (burst.parentNode) burst.parentNode.removeChild(burst);
    }, 4200);
  }

  function toast(text, opts) {
    if (!text) return;
    opts = opts || {};
    var layer = getLayer('eder-toast-layer');
    var node = document.createElement('div');
    node.className = 'eder-toast';

    if (opts.icon) {
      var icon = document.createElement('span');
      icon.className = 'eder-toast-icon';
      icon.textContent = opts.icon;
      node.appendChild(icon);
    }
    var msg = document.createElement('span');
    msg.textContent = text;
    node.appendChild(msg);

    layer.appendChild(node);
    requestAnimationFrame(function () { node.classList.add('is-visible'); });

    setTimeout(function () {
      node.classList.remove('is-visible');
      setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 350);
    }, opts.duration || 3400);
  }

  function pointsBurst(text) {
    if (!text || reduceMotion) return;
    var node = document.createElement('div');
    node.className = 'eder-points-burst';
    node.textContent = text;
    document.body.appendChild(node);
    setTimeout(function () {
      if (node.parentNode) node.parentNode.removeChild(node);
    }, 1700);
  }

  /* ==========================================================================
     Modal de recompensa / mensaje
     ========================================================================== */
  function openModal(opts) {
    opts = opts || {};

    if (activeModal && activeModal._ederClose) activeModal._ederClose();
    sleeping = false;
    clearTimeout(wakeTimer);
    lastInteraction = Date.now();

    var root = document.createElement('div');
    root.className = 'eder-modal-root';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', opts.title || 'Recompensa');

    root.innerHTML = '' +
      '<div class="eder-modal-glow" aria-hidden="true"></div>' +
      '<div class="eder-modal">' +
        '<button type="button" class="eder-modal-close" aria-label="Cerrar">×</button>' +
        '<div class="eder-modal-mascot eder-mascot" data-eder data-eder-size="150" data-eder-state="' + (opts.state || 'excited') + '" aria-hidden="true"></div>' +
        '<p class="eder-modal-kicker"></p>' +
        '<h3 class="eder-modal-title"></h3>' +
        '<p class="eder-modal-body"></p>' +
        '<div class="eder-modal-reward" hidden>' +
          '<span class="eder-modal-reward-icon" aria-hidden="true"></span>' +
          '<span class="eder-modal-reward-text"></span>' +
        '</div>' +
        '<blockquote class="eder-modal-verse">' +
          '<p class="eder-modal-verse-text"></p>' +
          '<cite class="eder-modal-verse-ref"></cite>' +
        '</blockquote>' +
        '<button type="button" class="btn btn-primary eder-modal-btn"></button>' +
      '</div>';

    root.querySelector('.eder-modal-kicker').textContent = opts.kicker || '¡LO LOGRASTE!';
    root.querySelector('.eder-modal-title').textContent = opts.title || '¡Bien hecho!';

    var bodyEl = root.querySelector('.eder-modal-body');
    if (opts.body) {
      bodyEl.textContent = opts.body;
    } else {
      bodyEl.hidden = true;
    }

    var reward = root.querySelector('.eder-modal-reward');
    if (opts.rewardText) {
      reward.hidden = false;
      root.querySelector('.eder-modal-reward-icon').textContent = opts.icon || '⭐';
      root.querySelector('.eder-modal-reward-text').textContent = opts.rewardText;
    }

    var verse = root.querySelector('.eder-modal-verse');
    if (opts.verse) {
      root.querySelector('.eder-modal-verse-text').textContent = opts.verse;
      root.querySelector('.eder-modal-verse-ref').textContent = opts.verseRef || '';
    } else {
      verse.hidden = true;
    }

    root.querySelector('.eder-modal-btn').textContent = opts.button || '¡Amén!';

    var modalMascot = root.querySelector('.eder-modal-mascot');
    mountMascot(modalMascot);

    document.body.appendChild(root);
    void root.offsetWidth;

    requestAnimationFrame(function () { root.classList.add('is-open'); });

    var wantConfetti = opts.confetti !== false && opts.state !== 'sad';
    if (wantConfetti) {
      setTimeout(function () { confetti({ count: opts.confettiCount || 48 }); }, 80);
    }

    var resolvePromise;
    var closed = false;
    var onKey = function (e) {
      if (e.key === 'Escape' || e.keyCode === 27) close();
    };

    function close() {
      if (closed) return;
      closed = true;
      root.classList.remove('is-open');
      document.removeEventListener('keydown', onKey);
      setTimeout(function () {
        if (root.parentNode) root.parentNode.removeChild(root);
        unmountMascot(modalMascot);
        if (activeModal === root) activeModal = null;
        if (resolvePromise) resolvePromise();
      }, 260);
    }

    root._ederClose = close;
    root.querySelector('.eder-modal-close').addEventListener('click', close);
    root.querySelector('.eder-modal-btn').addEventListener('click', close);
    root.addEventListener('click', function (e) {
      if (e.target === root) close();
    });
    document.addEventListener('keydown', onKey);

    activeModal = root;
    setTimeout(function () {
      var btn = root.querySelector('.eder-modal-btn');
      if (btn) btn.focus();
    }, 360);

    return new Promise(function (resolve) { resolvePromise = resolve; });
  }

  function closeModal() {
    if (activeModal && activeModal._ederClose) activeModal._ederClose();
  }

  /* ==========================================================================
     Barras de progreso
     ========================================================================== */
  var RACHA_TIERS = [
    { min: 0, name: 'Semilla' },
    { min: 1, name: 'Chispa' },
    { min: 2, name: 'Llama' },
    { min: 4, name: 'Antorcha' },
    { min: 8, name: 'Faro' },
    { min: 16, name: 'Estrella' },
    { min: 32, name: 'Fuego Eterno' }
  ];

  function setProgress(fill, ratio) {
    if (!fill) return;
    ratio = Math.max(0, Math.min(1, isFinite(ratio) ? ratio : 0));
    var target = (ratio * 100).toFixed(1) + '%';
    var track = fill.parentElement;
    fill._ederProgressTarget = target;

    if (!fill._ederProgressInit) {
      fill._ederProgressInit = true;
      fill.style.width = '0%';
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { fill.style.width = fill._ederProgressTarget; });
      });
      // Respaldo por si la pestaña está en segundo plano y rAF se pausa.
      setTimeout(function () { fill.style.width = fill._ederProgressTarget; }, 140);
    } else {
      fill.style.width = target;
    }

    if (track) track.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
  }

  function updatePanelProgress(racha) {
    racha = Number(racha) || 0;
    var idx = 0;
    for (var i = 0; i < RACHA_TIERS.length; i++) {
      if (racha >= RACHA_TIERS[i].min) idx = i;
    }
    var cur = RACHA_TIERS[idx];
    var next = RACHA_TIERS[idx + 1];
    var ratio = next
      ? Math.max(0, Math.min(1, racha / next.min))
      : 1;

    var fill = document.getElementById('eder-nivel-fill');
    var label = document.getElementById('eder-nivel-label');
    var hint = document.getElementById('eder-nivel-hint');

    if (label) label.textContent = cur.name;
    if (hint) {
      if (!next) {
        hint.textContent = '¡Nivel máximo! Eres luz para tu célula ✨';
      } else if (racha === 0) {
        hint.textContent = 'Escanea tu QR para encender la primera chispa 🔥';
      } else {
        var falta = next.min - racha;
        hint.textContent = 'Te ' + (falta === 1 ? 'falta 1' : 'faltan ' + falta) + ' para ' + next.name + ' 🔥';
      }
    }
    setProgress(fill, ratio);
  }

  function updateTareasProgress() {
    var cont = document.getElementById('contenedor-tareas');
    var fill = document.getElementById('eder-tareas-fill');
    var label = document.getElementById('eder-tareas-label');
    if (!cont) return;
    var total = cont.querySelectorAll('.tarea-card').length;
    var done = cont.querySelectorAll('.btn-completado').length;
    if (label) label.textContent = done + ' / ' + total;
    setProgress(fill, total ? done / total : 0);
  }

  function updateTiendaProgress() {
    var fill = document.getElementById('eder-tienda-fill');
    var label = document.getElementById('eder-tienda-label');
    var hint = document.getElementById('eder-tienda-hint');
    if (!fill) return;

    var cards = document.querySelectorAll('#contenedor-premios .tarea-card');
    var saldo = (typeof tiendaSaldo === 'number') ? tiendaSaldo : currentPoints();

    if (!cards.length) {
      if (saldo === 0 && tiendaSaldo === null) return;
      if (label) label.textContent = '—';
      if (hint) hint.textContent = 'Pronto habrá premios disponibles.';
      setProgress(fill, 0);
      return;
    }

    var premios = [];
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var costEl = card.querySelector('.puntos-recompensa');
      if (!costEl) continue;
      var cost = parseInt(String(costEl.textContent).replace(/[^0-9]/g, ''), 10);
      if (!isFinite(cost) || cost <= 0) continue;
      var titleEl = card.querySelector('h3');
      var name = titleEl ? titleEl.textContent.trim() : 'tu premio';
      if (name.length > 34) name = name.slice(0, 33) + '…';
      premios.push({ cost: cost, name: name });
    }

    if (!premios.length) {
      if (label) label.textContent = '—';
      if (hint) hint.textContent = 'Pronto habrá premios disponibles.';
      setProgress(fill, 0);
      return;
    }

    premios.sort(function (a, b) { return a.cost - b.cost; });

    var next = null;
    for (var j = 0; j < premios.length; j++) {
      if (premios[j].cost > saldo) { next = premios[j]; break; }
    }

    if (!next) {
      if (label) label.textContent = '¡Todo a tu alcance! 🌟';
      if (hint) hint.textContent = 'Ya puedes canjear todos los premios disponibles.';
      setProgress(fill, 1);
      return;
    }

    var ratio = next.cost > 0 ? saldo / next.cost : 0;

    if (label) label.textContent = saldo + ' / ' + next.cost + ' pts';
    if (hint) hint.textContent = (next.cost - saldo) + ' pts para «' + next.name + '»';
    setProgress(fill, ratio);
  }

  /* ==========================================================================
     Hooks no invasivos sobre la lógica existente
     ========================================================================== */
  function wrapGlobal(name, factory) {
    var orig = window[name];
    if (typeof orig !== 'function' || orig.__ederWrapped) return;

    var wrapped = factory(orig);
    wrapped.__ederWrapped = true;
    wrapped.__ederOriginal = orig;
    window[name] = wrapped;
  }

  function getPoints() {
    return currentPoints();
  }

  function getRacha() {
    return currentRacha();
  }

  /* Ejecuta una función existente guardando sus alert() para decidir después:
     si la acción tuvo éxito la reemplazamos por la celebración visual; si
     falló, reproducimos el aviso original tal cual. La lógica interna no
     cambia: solo se captura el diálogo nativo mientras dura la llamada. */
  async function callWithCapturedAlerts(fn) {
    var originalAlert = window.alert;
    var messages = [];
    window.alert = function (msg) {
      messages.push(msg == null ? '' : String(msg));
    };
    try {
      var result = await fn();
      return { result: result, alerts: messages };
    } finally {
      window.alert = originalAlert;
    }
  }

  function replayAlerts(messages) {
    if (!messages || !messages.length) return;
    var originalAlert = window.alert;
    for (var i = 0; i < messages.length; i++) {
      try {
        originalAlert.call(window, messages[i]);
      } catch (e) { /* navegador bloqueó el diálogo */ }
    }
  }

  function animateNumber(el, from, to, duration) {
    if (!el) return;
    from = Number(from) || 0;
    to = Number(to) || 0;

    el.classList.remove('eder-pop');
    void el.offsetWidth;
    el.classList.add('eder-pop');

    if (reduceMotion || from === to) {
      el.textContent = String(to);
      return;
    }

    var start = null;
    var dur = duration || 900;
    var finished = false;
    // Respaldo por si rAF se pausa (pestaña en segundo plano).
    setTimeout(function () {
      if (!finished) {
        finished = true;
        el.textContent = String(to);
      }
    }, dur + 120);
    el.textContent = String(from);

    function tick(now) {
      if (finished) return;
      if (start === null) start = now;
      var t = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - t, 3);
      el.textContent = String(Math.round(from + (to - from) * eased));
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        finished = true;
        el.textContent = String(to);
      }
    }
    requestAnimationFrame(tick);
  }

  /* --------------------------------------------------------------------------
     LOGIN (index.html)
     -------------------------------------------------------------------------- */
  function hookLogin() {
    ['iniciarSesion', 'registrarNuevoJoven'].forEach(function (name) {
      wrapGlobal(name, function (orig) {
        return function () {
          var esperando = name === 'iniciarSesion'
            ? 'Buscando tu racha… 🔎'
            : 'Registrando tu nombre en la célula… 📖';
          setState('happy', { duration: 8000 });
          say(esperando, { duration: 8000 });

          var result = orig.apply(this, arguments);

          if (result && typeof result.then === 'function') {
            result.then(function (ok) {
              if (ok !== true) {
                setState('happy');
                say('Algo no salió… revisa los datos e inténtalo otra vez.', { duration: 4200 });
              }
            }, function () {
              setState('idle');
            });
          }
          return result;
        };
      });
    });
  }

  /* --------------------------------------------------------------------------
     TAREAS (tareas.html)
     -------------------------------------------------------------------------- */
  function hookTareas() {
    wrapGlobal('verificarRespuesta', function (orig) {
      return async function (idTarea) {
        var before = getPoints();
        var taskTitle = '';
        var self = this;
        var args = arguments;

        try {
          var btn = document.querySelector('[onclick*="verificarRespuesta(' + idTarea + ',"]');
          var card = btn ? btn.closest('.tarea-card') : null;
          var h3 = card ? card.querySelector('h3') : null;
          if (h3) taskTitle = h3.textContent.trim();
        } catch (e) { /* solo es decorativo */ }

        var call = await callWithCapturedAlerts(function () {
          return orig.apply(self, args);
        });
        var after = getPoints();

        if (after > before) {
          celebrateTask({ points: after - before, title: taskTitle });
        } else {
          replayAlerts(call.alerts);
        }
        updateTareasProgress();
        return call.result;
      };
    });

    wrapGlobal('renderizarTareas', function (orig) {
      return async function () {
        var result = await orig.apply(this, arguments);
        var cont = document.getElementById('contenedor-tareas');

        if (cont) {
          if (tareasRenderCount === 0) {
            var cards = cont.querySelectorAll('.tarea-card');
            for (var i = 0; i < cards.length; i++) {
              cards[i].style.setProperty('--eder-delay', Math.min(i, 6) * 70 + 'ms');
            }
          } else {
            cont.classList.add('eder-settled');
          }
        }
        tareasRenderCount++;
        updateTareasProgress();
        return result;
      };
    });
  }

  /* --------------------------------------------------------------------------
     TIENDA (tienda.html)
     -------------------------------------------------------------------------- */
  function hookTienda() {
    wrapGlobal('sincronizarSaldoNube', function (orig) {
      return async function () {
        var beforeText = '0';
        var saldoEl = document.getElementById('saldo-usuario');
        if (saldoEl) beforeText = String(saldoEl.textContent || '0').replace(/[^0-9]/g, '') || '0';

        var result = await orig.apply(this, arguments);
        var after = getPoints();
        tiendaSaldo = after;
        updateTiendaProgress();

        if (saldoEl) {
          animateSaldo(saldoEl, parseInt(beforeText, 10) || 0, after, 800);
        }
        return result;
      };
    });

    wrapGlobal('cargarPremios', function (orig) {
      return async function () {
        var result = await orig.apply(this, arguments);
        var cont = document.getElementById('contenedor-premios');

        if (cont) {
          if (tiendaRenderCount === 0) {
            var cards = cont.querySelectorAll('.tarea-card');
            for (var i = 0; i < cards.length; i++) {
              cards[i].style.setProperty('--eder-delay', Math.min(i, 6) * 70 + 'ms');
            }
          } else {
            cont.classList.add('eder-settled');
          }
        }
        tiendaRenderCount++;
        updateTiendaProgress();
        return result;
      };
    });

    wrapGlobal('canjearPremio', function (orig) {
      return async function (premioId, premioNombre, costoPuntos) {
        var before = getPoints();
        var self = this;
        var args = arguments;

        var call = await callWithCapturedAlerts(function () {
          return orig.apply(self, args);
        });
        var after = getPoints();

        if (after < before) {
          tiendaSaldo = after;
          updateTiendaProgress();
          celebrateCanje({ name: premioNombre, cost: costoPuntos });
        } else {
          replayAlerts(call.alerts);
        }
        return call.result;
      };
    });
  }

  /* El saldo se pinta como "123 pts"; animamos solo el número. */
  function animateSaldo(el, from, to, duration) {
    if (!el) return;
    from = Number(from) || 0;
    to = Number(to) || 0;

    el.classList.remove('eder-pop');
    void el.offsetWidth;
    el.classList.add('eder-pop');

    if (reduceMotion || from === to) {
      el.textContent = to + ' pts';
      return;
    }

    var start = null;
    var dur = duration || 800;
    var finished = false;
    setTimeout(function () {
      if (!finished) {
        finished = true;
        el.textContent = to + ' pts';
      }
    }, dur + 120);
    el.textContent = from + ' pts';

    function tick(now) {
      if (finished) return;
      if (start === null) start = now;
      var t = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - t, 3);
      el.textContent = Math.round(from + (to - from) * eased) + ' pts';
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        finished = true;
        el.textContent = to + ' pts';
      }
    }
    requestAnimationFrame(tick);
  }

  /* --------------------------------------------------------------------------
     ESCANEAR (escanear.html)
     -------------------------------------------------------------------------- */
  function hookEscanear() {
    wrapGlobal('registrarAsistenciaQR', function (orig) {
      return async function () {
        var before = getRacha();
        var beforePoints = getPoints();
        var self = this;
        var args = arguments;
        setState('excited', { duration: 9000 });
        say('¡Escaneo detectado! Registrando tu racha… 🔥', { duration: 9000 });

        var call = await callWithCapturedAlerts(function () {
          return orig.apply(self, args);
        });
        var after = getRacha();

        if (after > before) {
          // Avisamos al panel para que celebre la racha sí o sí, incluso si
          // es la primera vez que se guarda una línea base en este equipo.
          try {
            sessionStorage.setItem('eder_scan_pending', JSON.stringify({
              racha: before,
              puntos: beforePoints,
              ts: Date.now()
            }));
          } catch (e) { /* sessionStorage bloqueado */ }
        } else {
          replayAlerts(call.alerts);
          setState('happy', { duration: 2500 });
          say('Casi… vuelve a intentarlo con el QR oficial de la célula.', { duration: 4200 });
        }
        return call.result;
      };
    });
  }

  /* ==========================================================================
     Panel: detección de cambios de racha / puntos (sin tocar la BD)
     ========================================================================== */
  function checkUserChanges() {
    var user = currentUser();
    if (!user || user.id == null) return;

    var key = baselineKey(user.id);
    var cur = {
      racha: Number(user.racha_actual) || 0,
      puntos: Number(user.puntos) || 0,
      ts: Date.now()
    };
    var prev = readBaseline(user.id);

    // Si venimos de escanear el QR, usamos el estado previo exacto guardado
    // por escanear.html para celebrar aunque no exista línea base.
    try {
      var pendingRaw = sessionStorage.getItem('eder_scan_pending');
      if (pendingRaw) {
        sessionStorage.removeItem('eder_scan_pending');
        var pending = JSON.parse(pendingRaw);
        if (pending && Number(pending.racha) < cur.racha) {
          prev = {
            racha: Number(pending.racha) || 0,
            puntos: Number(pending.puntos) || 0,
            ts: Number(pending.ts) || Date.now()
          };
        }
      }
    } catch (e) { /* sessionStorage bloqueado */ }

    var rachaEl = document.getElementById('num-racha');
    var puntosEl = document.getElementById('num-puntos');
    updatePanelProgress(cur.racha);

    if (!prev) {
      animateNumber(rachaEl, 0, cur.racha, 800);
      animateNumber(puntosEl, 0, cur.puntos, 800);
      saveBaseline(user.id, cur);
      return;
    }

    animateNumber(rachaEl, prev.racha, cur.racha, 900);
    animateNumber(puntosEl, prev.puntos, cur.puntos, 900);

    var changed = prev.racha !== cur.racha || prev.puntos !== cur.puntos;
    var oldTs = Number(prev.ts) || Date.now();
    saveBaseline(user.id, cur);

    if (cur.racha > prev.racha) {
      var gained = Math.max(0, cur.puntos - prev.puntos);
      setTimeout(function () { celebrateRacha(cur.racha, gained); }, 700);
    } else if (cur.racha < prev.racha && prev.racha > 0) {
      setTimeout(function () { celebrateRachaLost(); }, 600);
    } else if (cur.puntos > prev.puntos) {
      var gain = cur.puntos - prev.puntos;
      setTimeout(function () { celebratePoints(gain); }, 600);
    } else if (!changed && Date.now() - oldTs > 20 * 3600 * 1000) {
      enterSleepGreeting();
    }
  }

  /* ==========================================================================
     Celebraciones y estados de ánimo
     ========================================================================== */
  function pulseRachaCard() {
    var card = document.querySelector('.racha-card');
    if (!card) return;
    card.classList.remove('eder-racha-up');
    void card.offsetWidth;
    card.classList.add('eder-racha-up');
    setTimeout(function () { card.classList.remove('eder-racha-up'); }, 2600);
  }

  function celebrateRacha(n, gainedPoints) {
    pulseRachaCard();
    setState('excited', { duration: 7000 });
    say('¡Racha encendida! Llegaste a ' + n + '. ¡Sigue así! 🔥', { duration: 7000 });
    confetti({ count: 54 });

    var reward = '+1 racha';
    if (gainedPoints > 0) reward += '  ·  ⭐ +' + gainedPoints + ' pts';

    openModal({
      state: 'excited',
      kicker: 'RACHA ENCENDIDA',
      title: n === 1 ? '¡Encendiste tu primera chispa!' : '¡Racha encendida! 🔥',
      body: 'Tu racha subió a ' + n + '. ' + (n >= 4 ? '¡Eres luz para tu célula!' : '¡Sigue sin fallar!'),
      rewardText: reward,
      icon: '🔥',
      verse: '«Esfuérzate y sé valiente; no temas ni desmayes, porque Jehová tu Dios estará contigo.»',
      verseRef: 'Josué 1:9',
      button: '¡Amén!',
      confettiCount: 58
    }).then(function () {
      setState('happy');
    });
  }

  function celebrateRachaLost() {
    setState('sad', { duration: 9000 });
    say('Tu racha se apagó… pero hoy podemos volver a encenderla.', { duration: 9000 });

    openModal({
      state: 'sad',
      confetti: false,
      kicker: 'TU RACHA SE APAGÓ',
      title: 'No es el final',
      body: 'Tu racha volvió a 0. Ven a la próxima célula y empieza de nuevo: Eder estará contigo.',
      verse: '«Porque siete veces cae el justo, y vuelve a levantarse.»',
      verseRef: 'Proverbios 24:16',
      button: '¡Voy a volver!'
    }).then(function () {
      setState('happy');
    });
  }

  function celebratePoints(gain) {
    setState('happy', { duration: 3000 });
    say('¡+' + gain + ' puntos! Sigue sumando. ⭐', { duration: 4200 });
    toast('+' + gain + (gain === 1 ? ' punto' : ' puntos') + ' ⭐', { icon: '✨' });
    pointsBurst('+' + gain + ' pts');
  }

  function celebrateTask(data) {
    setState('excited', { duration: 7000 });
    say('¡Reto completado! Ganaste +' + data.points + ' puntos. ⭐', { duration: 7000 });
    pointsBurst('+' + data.points + ' pts');

    openModal({
      state: 'excited',
      kicker: '¡RETO COMPLETADO!',
      title: data.title || '¡Bien hecho!',
      body: 'Ganaste +' + data.points + ' puntos para tu tienda.',
      rewardText: '+' + data.points + ' pts',
      icon: '⭐',
      verse: '«Todo lo puedo en Cristo que me fortalece.»',
      verseRef: 'Filipenses 4:13',
      button: '¡Seguir creciendo!',
      confettiCount: 46
    }).then(function () {
      setState('happy');
    });
  }

  function celebrateCanje(data) {
    setState('excited', { duration: 7000 });
    say('¡Canjeaste «' + data.name + '»! Qué alegría. 🎉', { duration: 7000 });
    confetti({ count: 62 });

    openModal({
      state: 'excited',
      kicker: '¡PREMIO CANJEADO!',
      title: '¡Disfruta ' + data.name + '!',
      body: 'Usaste ' + data.cost + ' puntos. Muéstrale este logro a tu líder para recibirlo.',
      rewardText: data.name,
      icon: '🎁',
      verse: '«Pedid, y se os dará; buscad, y hallaréis; llamad, y se os abrirá.»',
      verseRef: 'Mateo 7:7',
      button: '¡Amén!',
      confettiCount: 64
    }).then(function () {
      setState('happy');
    });
  }

  /* ==========================================================================
     Inactividad: Eder se duerme y se anima al volver
     ========================================================================== */
  function sleepAll() {
    if (sleeping || activeModal || document.hidden) return;
    sleeping = true;
    setState('sleep');
    say('Zzz…', { duration: 6000 });
  }

  function wakeAll(msg) {
    if (!sleeping) return;
    sleeping = false;
    clearTimeout(wakeTimer);
    lastInteraction = Date.now();
    setState('waking', { duration: 900 });
    if (msg) say(msg, { duration: 4200 });
  }

  function enterSleepGreeting() {
    sleeping = true;
    setState('sleep');
    say('Zzz… me quedé dormido esperándote. ¡Qué bueno que volviste!', { duration: 5600 });
    clearTimeout(wakeTimer);
    wakeTimer = setTimeout(function () {
      if (!sleeping) return;
      sleeping = false;
      setState('waking', { duration: 900 });
      say('¡Hey! ¿Encendemos la racha hoy? 🔥', { duration: 4600 });
    }, 3400);
  }

  function initIdle() {
    var onActivity = function () {
      lastInteraction = Date.now();
      if (sleeping) wakeAll('¡Volví! Qué bueno que estás aquí. ¿Seguimos? ✨');
    };
    ['pointerdown', 'touchstart', 'keydown', 'wheel', 'mousemove'].forEach(function (ev) {
      document.addEventListener(ev, onActivity, { passive: true });
    });

    setInterval(function () {
      if (sleeping || activeModal || document.hidden) return;
      if (Date.now() - lastInteraction > idleSeconds * 1000) sleepAll();
    }, 5000);
  }

  /* ==========================================================================
     Respuesta al tacto (ripple en botones)
     ========================================================================== */
  function initRips() {
    document.addEventListener('pointerdown', function (e) {
      if (reduceMotion) return;
      var btn = e.target && e.target.closest ? e.target.closest('.btn, .tab-btn, .eder-tab, .btn-kids-action') : null;
      if (!btn || btn.disabled || btn.classList.contains('btn-completado')) return;

      var rect = btn.getBoundingClientRect();
      var size = Math.max(rect.width, rect.height) * 1.4;
      var ripple = document.createElement('span');
      ripple.className = 'eder-ripple';
      ripple.style.width = size + 'px';
      ripple.style.height = size + 'px';
      ripple.style.left = (e.clientX - rect.left - size / 2) + 'px';
      ripple.style.top = (e.clientY - rect.top - size / 2) + 'px';

      btn.appendChild(ripple);
      setTimeout(function () {
        if (ripple.parentNode) ripple.parentNode.removeChild(ripple);
      }, 650);
    }, { passive: true });
  }

  /* ==========================================================================
     API pública
     ========================================================================== */
  window.Eder = {
    __loaded: true,
    version: '1.0.0',
    mount: mountMascot,
    unmount: unmountMascot,
    mountAll: mountAll,
    setState: setState,
    say: say,
    confetti: confetti,
    toast: toast,
    pointsBurst: pointsBurst,
    modal: openModal,
    closeModal: closeModal,
    refresh: function () {
      if (PAGE === 'panel') checkUserChanges();
      if (PAGE === 'tareas') updateTareasProgress();
      if (PAGE === 'tienda') updateTiendaProgress();
    }
  };

  /* ==========================================================================
     Arranque
     ========================================================================== */
  function boot() {
    mountAll();
    initSpeech();
    initRips();
    initIdle();

    if (PAGE === 'login') hookLogin();
    else if (PAGE === 'tareas') hookTareas();
    else if (PAGE === 'tienda') hookTienda();
    else if (PAGE === 'escanear') hookEscanear();

    if (PAGE === 'panel') {
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) checkUserChanges();
      });
      window.addEventListener('pageshow', function () {
        checkUserChanges();
      });
    }
  }

  // El script se incluye al final del <body>: el DOM ya está listo y los
  // hooks deben quedar instalados antes de DOMContentLoaded.
  boot();

  onReady(function () {
    mountAll();
    if (PAGE === 'panel') checkUserChanges();
    else if (PAGE === 'tareas') updateTareasProgress();
    else if (PAGE === 'tienda') updateTiendaProgress();
  });

})();
