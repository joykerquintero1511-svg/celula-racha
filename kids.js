/* ============================================================================
   kids.js — Célula Kids: animaciones, Eder, carnet QR y escáner
   ----------------------------------------------------------------------------
   · Reutiliza la ovejita "Eder" y sus animaciones (eder.js / window.Eder).
   · Envuelve las funciones existentes de kids.html sin cambiar la lógica de
     negocio ni las tablas de Supabase: solo lee el resultado de cargarNinosKids
     para decorar la lista, celebrar cambios y mostrar el podio.
   · Genera un carnet QR imprimible por niño con la librería local
     lib/qrcode.min.js (contenido: "CELULA_KIDS:<id>").
   · Escáner con html5-qrcode (se carga bajo demanda) que sube +1 racha al niño
     escaneado y evita repetir el escaneo el mismo día en este dispositivo.
   · Modo TV: vista grande para proyectar los puntos de los niños.
   ========================================================================== */
(function () {
  'use strict';

  if (window.KidsUI && window.KidsUI.__loaded) return;

  var body = document.body;
  if (!body || !body.classList.contains('kids-page')) return;

  var Eder = window.Eder || null;

  var PREFIX = 'CELULA_KIDS:';
  var SNAP_KEY = 'kids_snapshots_v1';
  var SCAN_DAY_KEY = 'kids_scan_day_v1';
  var MEDALS = ['🥇', '🥈', '🥉'];

  var snapshots = cargarSnapshots();
  var activeOverlay = null;
  var scanner = null;
  var escaneando = false;
  var ultimoIntentoScan = 0;
  var polling = false;
  var modalQueue = Promise.resolve();
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ==========================================================================
     Utilidades
     ========================================================================== */
  function getDb() {
    try {
      if (typeof db !== 'undefined' && db) return db;
    } catch (e) { /* sin conexión */ }
    return null;
  }

  function listaActual() {
    try {
      if (typeof listaNinosGlobal !== 'undefined' && Array.isArray(listaNinosGlobal)) {
        return listaNinosGlobal;
      }
    } catch (e) { /* aún no cargada */ }
    return [];
  }

  function cargarSnapshots() {
    try {
      var raw = localStorage.getItem(SNAP_KEY);
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === 'object' ? obj : {};
    } catch (e) {
      return {};
    }
  }

  function guardarSnapshots() {
    try {
      localStorage.setItem(SNAP_KEY, JSON.stringify(snapshots));
    } catch (e) { /* almacenamiento bloqueado */ }
  }

  function hoyClave() {
    var d = new Date();
    var m = d.getMonth() + 1;
    var dia = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dia < 10 ? '0' : '') + dia;
  }

  function leerDiaScan() {
    try {
      var raw = localStorage.getItem(SCAN_DAY_KEY);
      var obj = raw ? JSON.parse(raw) : null;
      if (obj && obj.date === hoyClave() && obj.ids) return obj;
    } catch (e) { /* datos corruptos */ }
    return { date: hoyClave(), ids: {} };
  }

  function yaEscaneadoHoy(id) {
    var dia = leerDiaScan();
    return !!dia.ids[String(id)];
  }

  function marcarEscaneadoHoy(id) {
    var dia = leerDiaScan();
    dia.ids[String(id)] = true;
    try {
      localStorage.setItem(SCAN_DAY_KEY, JSON.stringify(dia));
    } catch (e) { /* almacenamiento bloqueado */ }
  }

  function codigoVisible(id) {
    var s = String(id);
    while (s.length < 4) s = '0' + s;
    return 'K-' + s;
  }

  function crearPayload(id) {
    return PREFIX + id;
  }

  function parseCarnetId(raw) {
    if (raw === null || typeof raw === 'undefined') return 0;
    var texto = String(raw).trim();
    if (!texto) return 0;

    var resto;
    if (texto.indexOf(PREFIX) === 0) {
      resto = texto.slice(PREFIX.length).trim();
    } else if (/^(k[-\s]?)?#?\s*\d+$/i.test(texto)) {
      resto = texto.replace(/[^0-9]/g, '');
    } else {
      return 0;
    }
    if (!/^\d+$/.test(resto)) return 0;
    var id = parseInt(resto, 10);
    return id > 0 ? id : 0;
  }

  function desmontarMascota(mascota) {
    if (Eder && Eder.unmount && mascota) {
      try { Eder.unmount(mascota); } catch (e) { /* nada */ }
    }
  }

  /* Ejecuta una función existente guardando sus alert() nativos. Si la acción
     tuvo éxito, kids.js muestra su propia celebración; si falló, se reproducen
     los avisos originales tal cual. La lógica interna no cambia. */
  async function capturarAlertas(fn) {
    var originalAlert = window.alert;
    var mensajes = [];
    window.alert = function (msg) {
      mensajes.push(msg == null ? '' : String(msg));
    };
    try {
      var result = await fn();
      return { result: result, alerts: mensajes };
    } finally {
      window.alert = originalAlert;
    }
  }

  function reproducirAlertas(mensajes) {
    if (!mensajes || !mensajes.length) return;
    var originalAlert = window.alert;
    for (var i = 0; i < mensajes.length; i++) {
      try {
        originalAlert.call(window, mensajes[i]);
      } catch (e) { /* el navegador bloqueó el diálogo */ }
    }
  }

  /* ==========================================================================
     QR y carnet imprimible
     ========================================================================== */
  function qrDisponible() {
    return typeof window.qrcode === 'function';
  }

  function crearQRHtml(id, nombre) {
    if (!qrDisponible()) return '';
    try {
      var qr = window.qrcode(0, 'M');
      qr.addData(crearPayload(id));
      qr.make();
      return qr.createSvgTag({
        cellSize: 4,
        margin: 3,
        scalable: true,
        alt: { text: 'Código QR del carnet de ' + (nombre || 'niño') }
      });
    } catch (e) {
      return '';
    }
  }

  function crearCarnet(nino) {
    var card = document.createElement('div');
    card.className = 'kids-carnet';

    var top = document.createElement('div');
    top.className = 'kids-carnet-top';

    var marca = document.createElement('span');
    marca.className = 'kids-carnet-brand';
    marca.textContent = '🧸 CÉLULA KIDS · CARNET DE RACHA';

    var codigo = document.createElement('span');
    codigo.className = 'kids-carnet-code';
    codigo.textContent = codigoVisible(nino.id);

    top.appendChild(marca);
    top.appendChild(codigo);

    var cuerpo = document.createElement('div');
    cuerpo.className = 'kids-carnet-body';

    var info = document.createElement('div');
    info.className = 'kids-carnet-info';

    var kicker = document.createElement('p');
    kicker.className = 'kids-carnet-kicker';
    kicker.textContent = 'Mi carnet de racha';

    var nombre = document.createElement('h3');
    nombre.className = 'kids-carnet-name';
    nombre.textContent = nino.nombre || 'Sin nombre';

    var rep = document.createElement('p');
    rep.className = 'kids-carnet-rep';
    rep.textContent = 'Representante: ' + (nino.representante || 'No especificado');

    var pista = document.createElement('p');
    pista.className = 'kids-carnet-rep kids-carnet-hint';
    pista.textContent = 'Trae este carnet cada célula 📸';

    info.appendChild(kicker);
    info.appendChild(nombre);
    info.appendChild(rep);
    info.appendChild(pista);

    var qrWrap = document.createElement('div');
    qrWrap.className = 'kids-carnet-qr';
    var qrHtml = crearQRHtml(nino.id, nino.nombre);
    if (qrHtml) {
      qrWrap.innerHTML = qrHtml;
    } else {
      qrWrap.textContent = 'QR no disponible';
    }

    cuerpo.appendChild(info);
    cuerpo.appendChild(qrWrap);

    var nota = document.createElement('p');
    nota.className = 'kids-carnet-note';
    nota.textContent = 'Cuida tu carnet: la maestra escaneará este QR para subir tu racha. Si se daña, pide que lo impriman de nuevo.';

    card.appendChild(top);
    card.appendChild(cuerpo);
    card.appendChild(nota);
    return card;
  }

  function getPrintArea() {
    var area = document.getElementById('kids-print-area');
    if (!area) {
      area = document.createElement('div');
      area.id = 'kids-print-area';
      area.className = 'kids-print-area';
      document.body.appendChild(area);
    }
    return area;
  }

  function prepararImpresion(lista) {
    var area = getPrintArea();
    area.innerHTML = '';
    var grid = document.createElement('div');
    grid.className = 'kids-print-grid';
    for (var i = 0; i < lista.length; i++) {
      grid.appendChild(crearCarnet(lista[i]));
    }
    area.appendChild(grid);
  }

  function imprimirCarnet(nino) {
    if (!qrDisponible()) {
      alert('No se pudo cargar el generador de QR. Revisa la conexión y recarga la página.');
      return;
    }
    prepararImpresion([nino]);
    window.print();
  }

  function imprimirTodos() {
    var lista = listaActual().slice().sort(function (a, b) {
      return String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');
    });
    if (!lista.length) {
      if (Eder) Eder.toast('No hay niños registrados para imprimir.', { icon: '🎫' });
      return;
    }
    if (!qrDisponible()) {
      alert('No se pudo cargar el generador de QR. Revisa la conexión y recarga la página.');
      return;
    }
    prepararImpresion(lista);
    window.print();
  }

  /* ==========================================================================
     Overlays (carnet y escáner)
     ========================================================================== */
  function cerrarOverlay() {
    if (!activeOverlay) return;
    var ov = activeOverlay;
    activeOverlay = null;
    if (ov.root && ov.root._kidsOnKey) {
      document.removeEventListener('keydown', ov.root._kidsOnKey);
    }
    try {
      if (ov.cleanup) ov.cleanup();
    } catch (e) { /* nada */ }
    if (ov.root) {
      ov.root.classList.remove('is-open');
      setTimeout(function () {
        if (ov.root && ov.root.parentNode) ov.root.parentNode.removeChild(ov.root);
      }, 260);
    }
  }

  function mostrarOverlay(root, cleanup, tipo) {
    cerrarOverlay();
    document.body.appendChild(root);
    activeOverlay = { root: root, cleanup: cleanup, type: tipo || 'general' };

    requestAnimationFrame(function () { root.classList.add('is-open'); });

    var onKey = function (e) {
      if (e.key === 'Escape' || e.keyCode === 27) cerrarOverlay();
    };
    root._kidsOnKey = onKey;
    document.addEventListener('keydown', onKey);
    root.addEventListener('click', function (e) {
      if (e.target === root) cerrarOverlay();
    });
  }

  /* ---------- Carnet ---------- */
  function abrirCarnet(id) {
    var lista = listaActual();
    var nino = null;
    for (var i = 0; i < lista.length; i++) {
      if (String(lista[i].id) === String(id)) { nino = lista[i]; break; }
    }
    if (nino) {
      abrirCarnetNino(nino);
      return;
    }

    var database = getDb();
    if (!database) {
      if (Eder) Eder.toast('No encontré a ese niño.', { icon: '⚠️' });
      return;
    }
    database.from('ninos_kids').select('*').eq('id', id).maybeSingle().then(function (res) {
      if (res && res.data) abrirCarnetNino(res.data);
      else if (Eder) Eder.toast('No encontré a ese niño.', { icon: '⚠️' });
    }, function () {
      if (Eder) Eder.toast('Error de conexión al buscar el carnet.', { icon: '⚠️' });
    });
  }

  function abrirCarnetNino(nino) {
    cerrarOverlay();

    var root = document.createElement('div');
    root.className = 'eder-modal-root kids-overlay kids-carnet-overlay';
    root.setAttribute('aria-label', 'Carnet QR de ' + (nino.nombre || 'niño'));
    root.innerHTML = '' +
      '<div class="eder-modal kids-carnet-modal">' +
        '<button type="button" class="eder-modal-close" aria-label="Cerrar">×</button>' +
        '<div class="kids-carnet-modal-head">' +
          '<div class="eder-mascot" data-eder data-eder-state="excited" data-eder-size="96" aria-hidden="true"></div>' +
          '<div>' +
            '<p class="eder-modal-kicker">CARNET DE RACHA</p>' +
            '<h3 class="eder-modal-title"></h3>' +
            '<p class="eder-modal-body"></p>' +
          '</div>' +
        '</div>' +
        '<div class="kids-carnet-preview"></div>' +
        '<div class="kids-carnet-actions">' +
          '<button type="button" class="btn btn-primary kids-print-one">🖨️ Imprimir carnet</button>' +
          '<button type="button" class="btn btn-secondary kids-close-one">Cerrar</button>' +
        '</div>' +
      '</div>';

    root.querySelector('.eder-modal-title').textContent = '¡Carnet listo, ' + (nino.nombre || 'pequeño campeón') + '!';
    root.querySelector('.eder-modal-body').textContent = 'Imprime su carnet y entrégalo. La maestra escaneará su QR en cada célula para subir su racha.';
    root.querySelector('.kids-carnet-preview').appendChild(crearCarnet(nino));

    var mascota = root.querySelector('[data-eder]');
    if (Eder && Eder.mount) Eder.mount(mascota);

    mostrarOverlay(root, function () { desmontarMascota(mascota); }, 'carnet');

    var botonesCerrar = root.querySelectorAll('.eder-modal-close, .kids-close-one');
    for (var i = 0; i < botonesCerrar.length; i++) {
      botonesCerrar[i].addEventListener('click', cerrarOverlay);
    }

    var botonImprimir = root.querySelector('.kids-print-one');
    if (botonImprimir) {
      botonImprimir.addEventListener('click', function () { imprimirCarnet(nino); });
    }

    if (Eder) {
      Eder.setState('excited', { duration: 4500 });
      Eder.say('¡Este es el carnet de ' + (nino.nombre || 'nuestro campeón') + '! 🎫', { duration: 5000 });
      Eder.confetti({ count: 34 });
    }
  }

  /* ---------- Escáner ---------- */
  function cargarHtml5Qrcode() {
    if (window.Html5Qrcode) return Promise.resolve(true);
    if (window.__kidsHtml5QrcodePromise) return window.__kidsHtml5QrcodePromise;

    window.__kidsHtml5QrcodePromise = new Promise(function (resolve) {
      var script = document.createElement('script');
      script.src = 'https://unpkg.com/html5-qrcode';
      script.async = true;
      script.onload = function () { resolve(!!window.Html5Qrcode); };
      script.onerror = function () { resolve(false); };
      document.head.appendChild(script);
    });
    return window.__kidsHtml5QrcodePromise;
  }

  function detenerEscaner() {
    var actual = scanner;
    scanner = null;
    if (!actual) return;
    try {
      if (typeof actual.stop === 'function') {
        actual.stop().then(function () {
          try { if (typeof actual.clear === 'function') actual.clear(); } catch (e) { /* nada */ }
        }).catch(function () {
          try { if (typeof actual.clear === 'function') actual.clear(); } catch (e) { /* nada */ }
        });
      } else if (typeof actual.clear === 'function') {
        actual.clear();
      }
    } catch (e) { /* nada */ }
  }

  function iniciarEscaner(root) {
    var statusEl = root.querySelector('#kids-scan-status');
    function setStatus(t) {
      if (statusEl && statusEl.isConnected) statusEl.textContent = t;
    }

    cargarHtml5Qrcode().then(function (ok) {
      if (!activeOverlay || activeOverlay.root !== root || activeOverlay.type !== 'scan') return;
      if (!ok) {
        setStatus('No se pudo cargar el lector de cámara. Escribe el código del carnet aquí abajo.');
        return;
      }

      setStatus('Preparando cámara…');
      var config = { fps: 10, qrbox: { width: 210, height: 210 } };
      function onSuccess(texto) { alEscanear(texto, root); }
      function onError() { /* ignorar frames sin lectura */ }

      function montarCamara(facingMode) {
        try {
          if (scanner) {
            try { scanner.clear(); } catch (e) { /* nada */ }
          }
          scanner = new window.Html5Qrcode('kids-qr-reader', { verbose: false });
          return scanner.start({ facingMode: facingMode }, config, onSuccess, onError);
        } catch (e) {
          return Promise.reject(e);
        }
      }

      montarCamara('environment').then(function () {
        if (!activeOverlay || activeOverlay.root !== root || activeOverlay.type !== 'scan') {
          detenerEscaner();
          return;
        }
        setStatus('Apunta el QR del carnet a la cámara.');
      }).catch(function () {
        if (!activeOverlay || activeOverlay.root !== root || activeOverlay.type !== 'scan') {
          return Promise.reject(new Error('overlay-cerrado'));
        }
        return montarCamara('user').then(function () {
          if (!activeOverlay || activeOverlay.root !== root || activeOverlay.type !== 'scan') {
            detenerEscaner();
            return;
          }
          setStatus('Apunta el QR del carnet a la cámara.');
        });
      }).catch(function () {
        if (activeOverlay && activeOverlay.root === root && activeOverlay.type === 'scan') {
          setStatus('No se pudo abrir la cámara. Escribe el código del carnet aquí abajo.');
        }
      });
    });
  }

  function abrirEscaner() {
    cerrarOverlay();

    var root = document.createElement('div');
    root.className = 'eder-modal-root kids-overlay kids-scan-overlay';
    root.setAttribute('aria-label', 'Escanear carnet QR');
    root.innerHTML = '' +
      '<div class="eder-modal kids-scan-modal">' +
        '<button type="button" class="eder-modal-close" aria-label="Cerrar">×</button>' +
        '<div class="kids-scan-head">' +
          '<div class="eder-mascot" data-eder data-eder-state="excited" data-eder-size="92" aria-hidden="true"></div>' +
          '<div>' +
            '<p class="eder-modal-kicker">ASISTENCIA KIDS</p>' +
            '<h3 class="eder-modal-title">Escanea el carnet QR</h3>' +
          '</div>' +
        '</div>' +
        '<p class="eder-modal-body">Apunta la cámara al QR del carnet. La racha del niño subirá automáticamente.</p>' +
        '<div class="scan-frame kids-scan-frame">' +
          '<div id="kids-qr-reader"></div>' +
          '<div class="scan-frame-line" aria-hidden="true"></div>' +
        '</div>' +
        '<p class="kids-scan-status" id="kids-scan-status">Preparando cámara…</p>' +
        '<div class="kids-scan-manual">' +
          '<input type="text" id="kids-scan-code" inputmode="numeric" autocomplete="off" placeholder="O escribe el código (Ej: K-0008)">' +
          '<button type="button" class="btn btn-primary kids-scan-manual-btn">Registrar código</button>' +
        '</div>' +
      '</div>';

    var mascota = root.querySelector('[data-eder]');
    if (Eder && Eder.mount) Eder.mount(mascota);

    mostrarOverlay(root, function () {
      desmontarMascota(mascota);
      detenerEscaner();
    }, 'scan');

    root.querySelector('.eder-modal-close').addEventListener('click', cerrarOverlay);

    var botonManual = root.querySelector('.kids-scan-manual-btn');
    if (botonManual) botonManual.addEventListener('click', kidsRegistrarPorCodigo);
    var input = root.querySelector('#kids-scan-code');
    if (input) {
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.keyCode === 13) {
          e.preventDefault();
          kidsRegistrarPorCodigo();
        }
      });
    }

    iniciarEscaner(root);
  }

  async function intentarRegistrarNino(id) {
    var database = getDb();
    if (!database) return { ok: false, msg: 'Sin conexión con la base de datos.' };

    if (yaEscaneadoHoy(id)) {
      var lista = listaActual();
      var actual = null;
      for (var i = 0; i < lista.length; i++) {
        if (String(lista[i].id) === String(id)) { actual = lista[i]; break; }
      }
      return {
        ok: false,
        msg: (actual ? 'La racha de ' + actual.nombre : 'Este carnet') + ' ya se registró hoy. Si necesitas corregir, usa el botón +1 Racha.'
      };
    }

    var res = await database.from('ninos_kids').select('*').eq('id', id).maybeSingle();
    if (res.error) return { ok: false, msg: 'Error al verificar el carnet: ' + res.error.message };
    if (!res.data) return { ok: false, msg: 'Este carnet no está registrado en Célula Kids.' };

    var nino = res.data;
    var nuevaRacha = (Number(nino.racha_actual) || 0) + 1;
    var upd = await database.from('ninos_kids').update({ racha_actual: nuevaRacha }).eq('id', id);
    if (upd.error) return { ok: false, msg: 'No se pudo subir la racha: ' + upd.error.message };

    marcarEscaneadoHoy(id);
    return { ok: true, nino: nino, nuevaRacha: nuevaRacha, msg: '¡La racha de ' + nino.nombre + ' subió a ' + nuevaRacha + '!' };
  }

  function prepararDeteccionRacha(ninoViejo) {
    if (!ninoViejo || ninoViejo.id == null) return;
    snapshots[String(ninoViejo.id)] = {
      puntos: Number(ninoViejo.puntos) || 0,
      racha: Number(ninoViejo.racha_actual) || 0
    };
    guardarSnapshots();
  }

  function alEscanear(texto, root) {
    if (!activeOverlay || activeOverlay.root !== root || activeOverlay.type !== 'scan') return;
    var statusEl = root.querySelector('#kids-scan-status');
    function setStatus(t) {
      if (statusEl) statusEl.textContent = t;
    }

    var ahora = Date.now();
    if (escaneando || ahora - ultimoIntentoScan < 1200) return;
    ultimoIntentoScan = ahora;

    var id = parseCarnetId(texto);
    if (!id) {
      setStatus('Ese QR no es un carnet de Célula Kids.');
      return;
    }

    escaneando = true;
    setStatus('Verificando carnet…');
    intentarRegistrarNino(id).then(function (res) {
      escaneando = false;
      if (!res.ok) {
        if (activeOverlay && activeOverlay.root === root) setStatus(res.msg);
        return;
      }
      prepararDeteccionRacha(res.nino);
      cerrarOverlay();
      try {
        if (typeof window.cargarNinosKids === 'function') window.cargarNinosKids();
      } catch (e) { /* nada */ }
    }, function () {
      escaneando = false;
      if (activeOverlay && activeOverlay.root === root) {
        setStatus('Error de conexión. Inténtalo de nuevo.');
      }
    });
  }

  async function kidsRegistrarPorCodigo() {
    if (!activeOverlay || activeOverlay.type !== 'scan') return;
    var root = activeOverlay.root;
    var input = root.querySelector('#kids-scan-code');
    var statusEl = root.querySelector('#kids-scan-status');
    function setStatus(t) {
      if (statusEl) statusEl.textContent = t;
    }

    var id = parseCarnetId(input ? input.value : '');
    if (!id) {
      setStatus('Escribe un código válido del carnet (Ej: K-0008 o CELULA_KIDS:8).');
      if (input) input.focus();
      return;
    }
    if (escaneando) return;

    escaneando = true;
    setStatus('Verificando carnet…');
    try {
      var res = await intentarRegistrarNino(id);
      escaneando = false;
      if (!res.ok) {
        if (activeOverlay && activeOverlay.root === root) setStatus(res.msg);
        return;
      }
      prepararDeteccionRacha(res.nino);
      cerrarOverlay();
      if (typeof window.cargarNinosKids === 'function') {
        try { await window.cargarNinosKids(); } catch (e) { /* nada */ }
      }
    } catch (e) {
      escaneando = false;
      if (activeOverlay && activeOverlay.root === root) setStatus('Error de conexión. Inténtalo de nuevo.');
    }
  }

  /* ==========================================================================
     Lista, podio, animaciones y celebraciones
     ========================================================================== */
  function animarBadge(el, prefijo, sufijo, desde, hasta, conPop) {
    if (!el) return;
    desde = Number(desde) || 0;
    hasta = Number(hasta) || 0;

    if (conPop) {
      el.classList.remove('kids-badge-pop');
      void el.offsetWidth;
      el.classList.add('kids-badge-pop');
    }

    if (reduceMotion || desde === hasta) {
      el.textContent = prefijo + hasta + sufijo;
      return;
    }

    var inicio = null;
    var dur = 850;
    var terminado = false;

    function paso(now) {
      if (terminado) return;
      if (inicio === null) inicio = now;
      var t = Math.min(1, (now - inicio) / dur);
      var eased = 1 - Math.pow(1 - t, 3);
      el.textContent = prefijo + Math.round(desde + (hasta - desde) * eased) + sufijo;
      if (t < 1) {
        requestAnimationFrame(paso);
      } else {
        terminado = true;
        el.textContent = prefijo + hasta + sufijo;
      }
    }

    el.textContent = prefijo + desde + sufijo;
    setTimeout(function () {
      if (!terminado) {
        terminado = true;
        el.textContent = prefijo + hasta + sufijo;
      }
    }, dur + 130);
    requestAnimationFrame(paso);
  }

  function decorarTarjetas(lista, previos) {
    var cont = document.getElementById('lista-ninos-container');
    if (!cont) return;

    var tarjetas = cont.querySelectorAll('.kid-card');
    var mapa = {};
    for (var i = 0; i < tarjetas.length; i++) {
      var id = tarjetas[i].getAttribute('data-kid-id');
      if (id !== null) mapa[String(id)] = tarjetas[i];
    }

    lista.forEach(function (nino, indice) {
      var card = mapa[String(nino.id)] || tarjetas[indice];
      if (!card) return;

      card.style.setProperty('--kids-delay', Math.min(indice, 8) * 60 + 'ms');

      if (indice < 3 && !card.querySelector('.kids-rank-medal')) {
        var h4 = card.querySelector('h4');
        if (h4) {
          var medalla = document.createElement('span');
          medalla.className = 'kids-rank-medal';
          medalla.textContent = MEDALS[indice] + ' ';
          h4.insertBefore(medalla, h4.firstChild);
        }
        card.classList.add('kids-rank-' + (indice + 1));
      }

      var k = String(nino.id);
      var prev = previos[k] || { puntos: 0, racha: 0 };
      animarBadge(card.querySelector('.badge-kids-pts'), '⭐ ', ' pts', Number(prev.puntos) || 0, Number(nino.puntos) || 0, true);
      animarBadge(card.querySelector('.badge-kids-racha'), '🔥 ', ' sem', Number(prev.racha) || 0, Number(nino.racha_actual) || 0, false);
    });
  }

  function renderPodium(lista) {
    var cont = document.getElementById('kids-podio');
    if (!cont) return;

    cont.innerHTML = '';

    var titulo = document.createElement('div');
    titulo.className = 'kids-podio-title';
    titulo.textContent = '🏆 Podio de Campeones';
    cont.appendChild(titulo);

    if (!lista.length) {
      var vacio = document.createElement('p');
      vacio.className = 'kids-podio-empty';
      vacio.textContent = 'Aún no hay niños registrados. ¡Agrega al primero!';
      cont.appendChild(vacio);
      return;
    }

    var top = lista.slice(0, 3);
    var maxPuntos = 0;
    top.forEach(function (n) {
      var p = Number(n.puntos) || 0;
      if (p > maxPuntos) maxPuntos = p;
    });

    var fila = document.createElement('div');
    fila.className = 'kids-podio-row';
    var barras = [];

    top.forEach(function (nino, indice) {
      var item = document.createElement('div');
      item.className = 'kids-podio-item kids-podio-' + (indice + 1) + ' kids-podio-order-' + (indice + 1);

      var medalla = document.createElement('div');
      medalla.className = 'kids-podio-medal';
      medalla.textContent = MEDALS[indice];

      var nombre = document.createElement('p');
      nombre.className = 'kids-podio-name';
      nombre.textContent = nino.nombre || 'Sin nombre';

      var sub = document.createElement('p');
      sub.className = 'kids-podio-sub';
      sub.textContent = '⭐ ' + (Number(nino.puntos) || 0) + ' pts · 🔥 ' + (Number(nino.racha_actual) || 0) + ' sem';

      var barra = document.createElement('div');
      barra.className = 'kids-podio-bar';
      var relleno = document.createElement('span');
      barra.appendChild(relleno);

      item.appendChild(medalla);
      item.appendChild(nombre);
      item.appendChild(sub);
      item.appendChild(barra);
      fila.appendChild(item);

      var pct = maxPuntos > 0 ? Math.round(((Number(nino.puntos) || 0) / maxPuntos) * 100) : 0;
      barras.push({ relleno: relleno, pct: pct });
    });

    cont.appendChild(fila);

    if (reduceMotion) {
      barras.forEach(function (b) { b.relleno.style.width = b.pct + '%'; });
    } else {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          barras.forEach(function (b) { b.relleno.style.width = b.pct + '%'; });
        });
      });
    }
  }

  function celebrarRacha(cambio) {
    if (!Eder) return Promise.resolve();
    var nino = cambio.nino;
    var nueva = Number(nino.racha_actual) || 0;
    var delta = Number(cambio.deltaR) || 1;

    Eder.setState('excited', { duration: 6500 });
    Eder.say('¡' + nino.nombre + ' encendió su racha! Llegó a ' + nueva + '. 🔥', { duration: 6500 });

    return Eder.modal({
      state: 'excited',
      kicker: '¡RACHA ENCENDIDA!',
      title: '¡' + nino.nombre + ' llegó a ' + nueva + '!',
      body: 'Su racha subió. ¡Sigue así, pequeño campeón!',
      rewardText: '+' + delta + ' racha' + (delta === 1 ? '' : 's') + '  ·  ' + nueva + ' en total',
      icon: '🔥',
      verse: '«Todo lo puedo en Cristo que me fortalece.»',
      verseRef: 'Filipenses 4:13',
      button: '¡Amén!',
      confettiCount: 64
    });
  }

  function celebrarPuntos(cambio) {
    if (!Eder) return;
    var nino = cambio.nino;
    var delta = Number(cambio.deltaP) || 0;
    if (delta <= 0) return;

    Eder.setState('excited', { duration: 3500 });
    Eder.say('¡' + nino.nombre + ' ganó +' + delta + ' puntos! ⭐', { duration: 4500 });
    Eder.toast('+' + delta + ' pts · ' + nino.nombre, { icon: '⭐' });
    Eder.pointsBurst('+' + delta + ' pts');
    Eder.confetti({ count: 24 });
  }

  function celebrarCanjeKids(nino, premio) {
    if (!Eder) return;
    var nombreNino = nino && nino.nombre ? nino.nombre : 'Un campeón';
    var nombrePremio = premio && premio.nombre ? premio.nombre : 'su premio';

    Eder.setState('excited', { duration: 6500 });
    Eder.say('¡' + nombreNino + ' canjeó ' + nombrePremio + '! 🎁', { duration: 6500 });

    Eder.modal({
      state: 'excited',
      kicker: '¡PREMIO CANJEADO!',
      title: '¡' + nombreNino + ' recibió su premio!',
      body: 'Premio: ' + nombrePremio + '. Sus puntos volvieron a 0.',
      rewardText: nombrePremio,
      icon: (premio && premio.icono) ? premio.icono : '🎁',
      verse: '«Dejad a los niños venir a mí, y no se lo impidáis; porque de los tales es el reino de Dios.»',
      verseRef: 'Marcos 10:14',
      button: '¡Amén!',
      confettiCount: 56
    });
  }

  function procesarCambios(cambios) {
    if (!cambios.length) return;

    var conRacha = cambios.filter(function (c) { return c.tipo === 'racha'; });
    var soloPuntos = cambios.filter(function (c) { return c.tipo === 'puntos'; });

    conRacha.forEach(function (cambio) {
      modalQueue = modalQueue.then(function () {
        return celebrarRacha(cambio);
      }, function () {
        return celebrarRacha(cambio);
      });
    });

    soloPuntos.slice(0, 2).forEach(celebrarPuntos);
    if (soloPuntos.length > 2 && Eder) {
      Eder.toast('Se actualizaron los puntos de varios niños.', { icon: '⭐' });
    }
  }

  function afterKidsLoaded() {
    var lista = listaActual();
    var previos = {};
    Object.keys(snapshots).forEach(function (k) { previos[k] = snapshots[k]; });

    var cambios = [];
    var vistos = {};

    lista.forEach(function (nino) {
      var k = String(nino.id);
      vistos[k] = true;

      var antes = Object.prototype.hasOwnProperty.call(previos, k) ? previos[k] : null;
      var ahora = {
        puntos: Number(nino.puntos) || 0,
        racha: Number(nino.racha_actual) || 0
      };

      if (antes) {
        var dR = ahora.racha - (Number(antes.racha) || 0);
        var dP = ahora.puntos - (Number(antes.puntos) || 0);
        if (dR > 0) {
          cambios.push({ tipo: 'racha', nino: nino, deltaR: dR, deltaP: dP });
        } else if (dP > 0) {
          cambios.push({ tipo: 'puntos', nino: nino, deltaP: dP });
        }
      }

      snapshots[k] = ahora;
    });

    Object.keys(snapshots).forEach(function (k) {
      if (!vistos[k]) delete snapshots[k];
    });
    guardarSnapshots();

    decorarTarjetas(lista, previos);
    renderPodium(lista);
    procesarCambios(cambios);
  }

  /* ==========================================================================
     Hooks sobre las funciones existentes de kids.html
     ========================================================================== */
  function envolver(nombre, fabrica) {
    var original = window[nombre];
    if (typeof original !== 'function' || original.__kidsWrapped) return;

    var envuelta = fabrica(original);
    envuelta.__kidsWrapped = true;
    envuelta.__kidsOriginal = original;
    window[nombre] = envuelta;
  }

  async function obtenerIdsNinos() {
    var database = getDb();
    if (!database) return null;
    try {
      var res = await database.from('ninos_kids').select('id');
      if (res.error || !res.data) return null;
      return res.data.map(function (k) { return String(k.id); });
    } catch (e) {
      return null;
    }
  }

  function instalarHooks() {
    envolver('procesarCanjeKids', function (original) {
      return async function () {
        var self = this;
        var args = arguments;
        var ninoId = 0;
        var premioId = 0;
        try {
          ninoId = parseInt(document.getElementById('select-nino-canje').value, 10);
          premioId = parseInt(document.getElementById('select-premio-kids').value, 10);
        } catch (e) { /* nada */ }

        var call = await capturarAlertas(function () {
          return original.apply(self, args);
        });

        var exito = call.alerts.some(function (m) { return /canjead[oa] con éxito/i.test(m); });
        if (exito) {
          var nino = null;
          var premio = null;
          try {
            var ninos = (typeof listaNinosGlobal !== 'undefined' && Array.isArray(listaNinosGlobal)) ? listaNinosGlobal : [];
            var premios = (typeof listaPremiosKidsGlobal !== 'undefined' && Array.isArray(listaPremiosKidsGlobal)) ? listaPremiosKidsGlobal : [];
            for (var i = 0; i < ninos.length; i++) {
              if (Number(ninos[i].id) === ninoId) { nino = ninos[i]; break; }
            }
            for (var j = 0; j < premios.length; j++) {
              if (Number(premios[j].id) === premioId) { premio = premios[j]; break; }
            }
          } catch (e) { /* nada */ }
          celebrarCanjeKids(nino, premio);
        } else {
          reproducirAlertas(call.alerts);
        }
        return call.result;
      };
    });

    envolver('cargarNinosKids', function (original) {
      return async function () {
        var res = await original.apply(this, arguments);
        try {
          afterKidsLoaded();
        } catch (e) {
          if (window.console && console.error) console.error('KidsUI:', e);
        }
        return res;
      };
    });

    envolver('registrarNinoManual', function (original) {
      return async function () {
        var idsAntes = await obtenerIdsNinos();
        var self = this;
        var args = arguments;
        var call = await capturarAlertas(function () {
          return original.apply(self, args);
        });

        try {
          if (typeof window.cargarNinosKids === 'function') await window.cargarNinosKids();
          var lista = listaActual();
          var nuevo = null;
          if (idsAntes) {
            for (var i = 0; i < lista.length; i++) {
              if (idsAntes.indexOf(String(lista[i].id)) === -1) {
                nuevo = lista[i];
                break;
              }
            }
          }
          if (nuevo) {
            if (Eder) {
              Eder.setState('excited', { duration: 6000 });
              Eder.say('¡' + nuevo.nombre + ' ya tiene su carnet QR! 🎫', { duration: 6000 });
              Eder.confetti({ count: 42 });
            }
            abrirCarnetNino(nuevo);
          } else {
            reproducirAlertas(call.alerts);
          }
        } catch (e) {
          if (window.console && console.error) console.error('KidsUI:', e);
          reproducirAlertas(call.alerts);
        }
        return call.result;
      };
    });
  }

  /* ==========================================================================
     Modo TV y refresco automático
     ========================================================================== */
  function toggleTV() {
    var activar = !body.classList.contains('kids-tv-mode');

    if (activar) {
      try {
        if (typeof window.cambiarTabKids === 'function') window.cambiarTabKids('ninos');
      } catch (e) { /* nada */ }

      body.classList.add('kids-tv-mode');
      var btn = document.getElementById('kids-tv-btn');
      if (btn) btn.textContent = '✏️ Salir del Modo TV';

      if (Eder) {
        Eder.setState('happy');
        Eder.say('¡Modo TV activado! Ahora todos pueden ver sus puntos. 🌟', { duration: 5000 });
        Eder.confetti({ count: 24 });
      }

      try {
        var el = document.documentElement;
        if (el.requestFullscreen) {
          var p = el.requestFullscreen();
          if (p && p.catch) p.catch(function () {});
        }
      } catch (e) { /* pantalla completa no disponible */ }
    } else {
      body.classList.remove('kids-tv-mode');
      var btn2 = document.getElementById('kids-tv-btn');
      if (btn2) btn2.textContent = '📺 Modo TV';

      if (document.fullscreenElement && document.exitFullscreen) {
        try {
          var pr = document.exitFullscreen();
          if (pr && pr.catch) pr.catch(function () {});
        } catch (e) { /* nada */ }
      }

      if (Eder) Eder.say('Modo edición activado. ¡Sigamos!', { duration: 3500 });
    }
  }

  function firmaLista(lista) {
    return lista.map(function (k) {
      return [
        k.id,
        k.nombre,
        k.representante,
        k.puntos,
        k.racha_actual,
        k.retos_completados
      ].join('|');
    }).sort().join('#');
  }

  function iniciarPollTV() {
    setInterval(function () {
      if (!body.classList.contains('kids-tv-mode')) return;
      if (document.hidden || polling || activeOverlay) return;
      if (document.querySelector('.eder-modal-root.is-open')) return;

      var database = getDb();
      if (!database) return;

      polling = true;
      (async function () {
        try {
          var res = await database.from('ninos_kids').select('*').order('puntos', { ascending: false });
          if (res && !res.error && res.data) {
            if (firmaLista(res.data) !== firmaLista(listaActual())) {
              if (typeof window.cargarNinosKids === 'function') await window.cargarNinosKids();
            }
          }
        } catch (e) {
          /* reintentará en el siguiente ciclo */
        } finally {
          polling = false;
        }
      })();
    }, 12000);
  }

  /* ==========================================================================
     API pública y arranque
     ========================================================================== */
  window.KidsUI = {
    __loaded: true,
    version: '1.0.0',
    abrirCarnet: abrirCarnet,
    abrirEscaner: abrirEscaner,
    cerrarOverlay: cerrarOverlay,
    toggleTV: toggleTV,
    imprimirTodos: imprimirTodos,
    registrarPorId: intentarRegistrarNino,
    parseCarnetId: parseCarnetId,
    generarQR: crearQRHtml,
    crearCarnet: crearCarnet,
    celebrarCanje: celebrarCanjeKids,
    celebrarCambios: function () { afterKidsLoaded(); }
  };

  window.kidsAbrirCarnet = abrirCarnet;
  window.kidsAbrirEscaner = abrirEscaner;
  window.kidsToggleTV = toggleTV;
  window.kidsImprimirTodos = imprimirTodos;
  window.kidsRegistrarPorCodigo = kidsRegistrarPorCodigo;

  window.addEventListener('afterprint', function () {
    var area = document.getElementById('kids-print-area');
    if (area) area.innerHTML = '';
  });

  instalarHooks();
  iniciarPollTV();

})();
