/* PEPITO TV: guía de canales y reproductor, manejados con el control remoto. */
(function () {
  'use strict';

  // De dónde sale la lista: internet, la última que anduvo, o la que vino con la app.
  var LISTA_INTERNET = window.PEPITO_LISTA || '';
  var ESPERA_HLS = 20000;
  var ESPERA_YT = 75000; // YouTube puede pasar publicidad antes de empezar
  var ESPERA_YT2 = 12000;

  var $ = function (id) { return document.getElementById(id); };
  var guia = $('guia'), rail = $('categorias'), grilla = $('grilla'), repro = $('reproductor'), caja = $('video');
  var datos = null, categorias = [], categoria = '', lista = [];
  var caidos = {};
  var favoritos = leer('pepito.favoritos', []);

  function leer(clave, defecto) { try { return JSON.parse(localStorage.getItem(clave)) || defecto; } catch (e) { return defecto; } }
  function guardar(clave, valor) { try { localStorage.setItem(clave, JSON.stringify(valor)); } catch (e) { /* sin espacio: seguimos */ } }
  function crear(tag, clase, texto) { var e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }

  /* ---------- Lista de canales ---------- */
  function cargarLista() {
    function traer(url) {
      var tarde = new Promise(function (_, mal) { setTimeout(function () { mal(new Error('tardó demasiado')); }, 6000); });
      var pedido = fetch(url, { cache: 'no-cache' })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (d) {
          if (!d.canales || !d.canales.length || !d.categorias || !d.apps) throw new Error('lista incompleta');
          return d;
        });
      return Promise.race([pedido, tarde]);
    }
    function incluida() { return traer('canales.json').catch(function () { return leer('pepito.lista', null); }); }
    if (!LISTA_INTERNET) return incluida();
    return traer(LISTA_INTERNET)
      .then(function (d) { guardar('pepito.lista', d); return d; })
      .catch(function () { return leer('pepito.lista', null) || incluida(); });
  }

  /* ---------- Guía ---------- */
  function esFavorito(c) { return favoritos.indexOf(c.num) >= 0; }
  function alternarFavorito(c) {
    var i = favoritos.indexOf(c.num);
    if (i >= 0) favoritos.splice(i, 1); else favoritos.push(c.num);
    guardar('pepito.favoritos', favoritos);
    avisar(i >= 0 ? c.nombre + ' salió de Favoritos' : '★ ' + c.nombre + ' quedó en Favoritos');
  }

  function canalesDe(id) {
    if (id === 'favoritos') return datos.canales.filter(esFavorito);
    return datos.canales.filter(function (c) { return c.cat === id; });
  }

  function pintarCategorias() {
    categorias = [{ id: 'favoritos', nombre: '★ Favoritos' }].concat(datos.categorias, [{ id: 'apps', nombre: 'Más apps' }]);
    rail.textContent = '';
    categorias.forEach(function (k) {
      var b = crear('button', '', k.nombre);
      b.dataset.id = k.id;
      b.addEventListener('focus', function () { mostrarCategoria(k.id); });
      b.addEventListener('click', function () { enfocar(b); });
      rail.appendChild(b);
    });
  }

  function mostrarCategoria(id, forzar) {
    if (id === categoria && !forzar) return;
    categoria = id;
    [].forEach.call(rail.children, function (b) { b.classList.toggle('activa', b.dataset.id === id); });
    grilla.textContent = '';
    grilla.scrollTop = 0;
    if (id === 'apps') { lista = []; datos.apps.forEach(function (a) { grilla.appendChild(fichaApp(a)); }); return; }
    lista = canalesDe(id);
    if (!lista.length) {
      var v = crear('p', 'vacio');
      v.innerHTML = 'Todavía no guardaste favoritos. Parate sobre un canal y <b>mantené apretado OK</b>: va a aparecer acá.';
      grilla.appendChild(v);
    }
    lista.forEach(function (c) { grilla.appendChild(fichaCanal(c)); });
  }

  function fichaCanal(c) {
    var f = crear('button', 'canal' + (caidos[c.num] ? ' caido' : ''));
    f.dataset.num = c.num;
    var p = crear('span', 'placa' + (c.tipo === 'hls' ? '' : ' avatar') + (c.fondo === 'claro' ? ' clara' : ''));
    function iniciales() { p.textContent = ''; p.appendChild(crear('span', 'iniciales', c.nombre)); }
    if (c.logo) {
      var img = crear('img');
      img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      img.onerror = iniciales; img.src = c.logo;
      p.appendChild(img);
    } else iniciales();
    f.appendChild(p);
    if (esFavorito(c)) f.appendChild(crear('span', 'estrella', '★'));
    var pie = crear('span', 'pie');
    pie.appendChild(crear('span', 'num', c.num));
    pie.appendChild(crear('span', 'nombre', c.nombre));
    f.appendChild(pie);
    return f;
  }

  function fichaApp(a) {
    var f = crear('button', 'canal app');
    var s = crear('span', 'insignia', a.nombre); s.style.background = a.color;
    var t = crear('span'); t.appendChild(crear('b', '', 'Abrir ' + a.nombre)); t.appendChild(crear('small', '', a.nota));
    f.appendChild(s); f.appendChild(t);
    f.abrir = function () {
      if (window.PepitoNativo) window.PepitoNativo.abrirApp(a.paquete, a.nombre);
      else avisar('En el decodificador, este botón abre ' + a.nombre + '.');
    };
    return f;
  }

  function marcar(c, caido) {
    if (caido) caidos[c.num] = true; else delete caidos[c.num];
    var f = grilla.querySelector('[data-num="' + c.num + '"]');
    if (f) f.classList.toggle('caido', !!caido);
  }

  function fichas() { return [].slice.call(grilla.querySelectorAll('.canal')); }
  function enfocar(e) {
    if (!e) return;
    e.focus({ preventScroll: true });
    e.scrollIntoView({ block: 'nearest' });
    if (rail.contains(e)) mostrarCategoria(e.dataset.id); // no depender del evento focus
  }
  function enfocarCategoria() { enfocar(rail.querySelector('.activa') || rail.firstChild); }

  function moverGuia(dir) {
    var foco = document.activeElement;
    if (rail.contains(foco)) {
      if (dir === 'arriba') enfocar(foco.previousSibling);
      if (dir === 'abajo') enfocar(foco.nextSibling);
      if (dir === 'derecha') enfocar(fichas()[0]);
      return;
    }
    var fs = fichas(), i = fs.indexOf(foco);
    if (i < 0) return enfocarCategoria();
    var cols = fs.filter(function (f) { return f.offsetTop === fs[0].offsetTop; }).length;
    if (dir === 'izquierda') return i % cols === 0 ? enfocarCategoria() : enfocar(fs[i - 1]);
    if (dir === 'derecha') { if (i % cols < cols - 1) enfocar(fs[i + 1]); return; }
    if (dir === 'arriba') return enfocar(fs[i - cols]);
    if (dir === 'abajo') {
      var filaFinal = Math.floor((fs.length - 1) / cols);
      if (Math.floor(i / cols) < filaFinal) enfocar(fs[Math.min(i + cols, fs.length - 1)]);
    }
  }

  function canalDe(ficha) { var n = ficha && +ficha.dataset.num; return lista.filter(function (c) { return c.num === n; })[0]; }
  function elegir(e) {
    if (!e) return;
    if (e.abrir) return e.abrir();
    if (rail.contains(e)) return enfocar(fichas()[0]);
    var c = canalDe(e);
    if (c) sintonizar(c);
  }
  function favoritoEnGuia(e) {
    var c = canalDe(e);
    if (!c) return;
    var i = fichas().indexOf(e);
    alternarFavorito(c);
    mostrarCategoria(categoria, true);
    var fs = fichas();
    if (fs.length) enfocar(fs[Math.min(i, fs.length - 1)]); else enfocarCategoria();
  }

  /* ---------- Reproductor ---------- */
  var actual = null, turno = 0, hls = null, yt = null, reloj = 0, relojBanda = 0, apiYT = null;

  function limpiar() {
    turno++;
    clearTimeout(reloj);
    if (hls) { hls.destroy(); hls = null; }
    if (yt) { try { yt.destroy(); } catch (e) { /* ya no estaba */ } yt = null; }
    var v = caja.querySelector('video');
    if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
    caja.textContent = '';
  }

  function sintonizar(c) {
    limpiar();
    actual = c;
    var mio = turno;
    repro.hidden = false; guia.hidden = true;
    $('cargando').hidden = false; $('sin-senal').hidden = true;
    $('cargando-nombre').textContent = c.nombre;
    if (document.activeElement) document.activeElement.blur();
    mostrarBanda(false);

    var control = {
      vigente: function () { return mio === turno; },
      listo: function () { // ya se ve algo (aunque sea publicidad)
        if (mio === turno) $('cargando').hidden = true;
      },
      anda: function () {
        if (mio !== turno) return;
        clearTimeout(reloj); $('cargando').hidden = true; $('sin-senal').hidden = true; marcar(c, false);
      },
      esperar: function (ms) {
        clearTimeout(reloj);
        reloj = setTimeout(function () { control.falla('No respondió a tiempo.'); }, ms);
      },
      falla: function (texto) {
        if (mio !== turno) return;
        limpiar();
        if (!c.nota) marcar(c, true); // los canales con nota transmiten solo a veces
        $('cargando').hidden = true; ocultarBanda();
        $('sin-senal-texto').textContent = c.nombre + ': ' + (c.nota || texto);
        $('sin-senal').hidden = false;
        $('sin-senal').querySelector('button').focus();
      }
    };
    if (c.tipo === 'hls') verHls(c, control); else verYouTube(c, control);
  }

  function verHls(c, control) {
    var v = crear('video');
    v.autoplay = true; v.playsInline = true;
    caja.appendChild(v);
    control.esperar(ESPERA_HLS);
    v.addEventListener('playing', control.anda);
    v.addEventListener('waiting', function () { if (control.vigente()) control.esperar(ESPERA_HLS); });
    if (window.Hls && Hls.isSupported()) {
      var intentos = 0;
      hls = new Hls({ maxBufferLength: 20, backBufferLength: 10, capLevelToPlayerSize: true });
      var propio = hls;
      propio.on(Hls.Events.ERROR, function (_, e) {
        if (!e.fatal || !control.vigente()) return;
        if (intentos++ < 2) {
          if (e.type === Hls.ErrorTypes.MEDIA_ERROR) return propio.recoverMediaError();
          if (e.type === Hls.ErrorTypes.NETWORK_ERROR) return setTimeout(function () { if (control.vigente()) propio.loadSource(c.url); }, 1500);
        }
        control.falla('el canal no está transmitiendo en este momento.');
      });
      propio.loadSource(c.url);
      propio.attachMedia(v);
    } else {
      v.addEventListener('error', function () { control.falla('el canal no está transmitiendo en este momento.'); });
      v.src = c.url;
    }
    var p = v.play(); if (p) p.catch(function () { /* arranca solo cuando llega la imagen */ });
  }

  function cargarApiYouTube() {
    if (!apiYT) apiYT = new Promise(function (bien, mal) {
      window.onYouTubeIframeAPIReady = function () { bien(); };
      var s = crear('script'); s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = function () { apiYT = null; mal(); };
      document.head.appendChild(s);
    });
    return apiYT;
  }

  function verYouTube(c, control) {
    control.esperar(ESPERA_YT);
    cargarApiYouTube().then(function () { if (control.vigente()) intentar(!c.video); })
      .catch(function () { control.falla('no hay conexión con YouTube.'); });

    // Primero el último vivo conocido; si ya no existe, el vivo actual de ese canal.
    function intentar(porCanal) {
      var m = crear('iframe');
      var opciones = 'autoplay=1&controls=0&rel=0&playsinline=1&iv_load_policy=3&fs=0&disablekb=1&enablejsapi=1&origin=' + encodeURIComponent(location.origin);
      m.allow = 'autoplay; encrypted-media';
      m.tabIndex = -1;
      m.src = 'https://www.youtube.com/embed/' + (porCanal ? 'live_stream?channel=' + c.canal + '&' : c.video + '?') + opciones;
      caja.textContent = ''; caja.appendChild(m);
      var propio = yt = new YT.Player(m, {
        events: {
          onReady: function () {
            if (!control.vigente() || yt !== propio) return;
            if (!porCanal) {
              control.listo();
              if (c.nota) clearTimeout(reloj); // puede ser el cartel de un partido que todavía no empezó
            }
            propio.playVideo();
          },
          onStateChange: function (e) {
            if (!control.vigente() || yt !== propio) return;
            if (e.data === 0) return segundo('terminó la transmisión.');
            if (e.data !== 1) return;
            var d = propio.getVideoData ? propio.getVideoData() : {};
            if (d.isLive === false) return segundo('no está transmitiendo en vivo ahora.');
            control.anda();
          },
          onError: function () { if (control.vigente() && yt === propio) segundo('no está transmitiendo en vivo ahora.'); }
        }
      });
      function segundo(texto) {
        if (porCanal) return control.falla(texto);
        try { propio.destroy(); } catch (e) { /* nada */ }
        $('cargando').hidden = false;
        control.esperar(ESPERA_YT2); // si el canal no está en vivo, YouTube no avisa
        intentar(true);
      }
    }
  }

  function zapear(paso) {
    if (!lista.length) return;
    var i = lista.indexOf(actual);
    sintonizar(lista[(i + paso + lista.length) % lista.length]);
  }

  function volver() {
    limpiar();
    ocultarBanda();
    repro.hidden = true; guia.hidden = false;
    mostrarCategoria(categoria, true);
    var f = actual && grilla.querySelector('[data-num="' + actual.num + '"]');
    if (f) enfocar(f); else enfocarCategoria();
  }

  function mostrarBanda(conMenu) {
    $('banda-num').textContent = actual.num;
    $('banda-nombre').textContent = actual.nombre;
    $('banda-fav').textContent = esFavorito(actual) ? '★ Quitar de favoritos' : '☆ Favorito';
    $('banda').hidden = false;
    if (conMenu) $('banda-fav').focus();
    clearTimeout(relojBanda);
    relojBanda = setTimeout(ocultarBanda, conMenu ? 8000 : 5000);
  }
  function ocultarBanda() {
    clearTimeout(relojBanda);
    if ($('banda').contains(document.activeElement)) document.activeElement.blur();
    $('banda').hidden = true;
  }

  function accion(nombre) {
    if (nombre === 'siguiente') zapear(1);
    if (nombre === 'reintentar') sintonizar(actual);
    if (nombre === 'volver') volver();
    if (nombre === 'favorito') { alternarFavorito(actual); mostrarBanda(true); }
  }

  /* ---------- Números del control ---------- */
  var numeros = '', relojNum = 0;
  function marcarNumero(n) {
    numeros = (numeros + n).slice(-3);
    $('marcado').textContent = numeros; $('marcado').hidden = false;
    clearTimeout(relojNum);
    relojNum = setTimeout(function () {
      var c = datos.canales.filter(function (x) { return x.num === +numeros; })[0];
      if (c) { if (categoria !== c.cat) mostrarCategoria(c.cat); sintonizar(c); }
      else avisar('No hay canal ' + numeros);
      numeros = ''; $('marcado').hidden = true;
    }, 1400);
  }

  var relojAviso = 0;
  function avisar(texto) {
    $('aviso').textContent = texto; $('aviso').hidden = false;
    clearTimeout(relojAviso);
    relojAviso = setTimeout(function () { $('aviso').hidden = true; }, 3000);
  }

  /* ---------- Teclas ---------- */
  var DIR = { ArrowUp: 'arriba', ArrowDown: 'abajo', ArrowLeft: 'izquierda', ArrowRight: 'derecha' };
  var okDesde = null, relojOk = 0;

  function atras() {
    if (!repro.hidden) {
      if ($('banda').contains(document.activeElement)) ocultarBanda(); else volver();
      return true;
    }
    if (grilla.contains(document.activeElement)) { enfocarCategoria(); return true; }
    return false; // en las categorías, Atrás sale de la app
  }
  // Lo que llama la app Android
  window.pepitoAtras = atras;
  window.pepitoTecla = function (tipo, tecla, repetida) {
    document.dispatchEvent(new KeyboardEvent(tipo, { key: tecla, repeat: !!repetida, bubbles: true, cancelable: true }));
  };
  var pausado = null;
  window.pepitoPausa = function () { // se abrió otra app: cortar el video
    clearTimeout(relojOk); okDesde = null;
    if (!repro.hidden && $('sin-senal').hidden) { pausado = actual; limpiar(); }
  };
  window.pepitoSeguir = function () {
    if (pausado && !repro.hidden) sintonizar(pausado);
    pausado = null;
  };

  document.addEventListener('keydown', function (e) {
    if (!datos || e.ctrlKey || e.altKey || e.metaKey) return;
    var dir = DIR[e.key];
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); return marcarNumero(e.key); }
    if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack' || e.key === 'BrowserBack') { e.preventDefault(); atras(); return; }
    if (e.key === 'ChannelUp' || e.key === 'PageUp') { e.preventDefault(); if (!repro.hidden) zapear(1); return; }
    if (e.key === 'ChannelDown' || e.key === 'PageDown') { e.preventDefault(); if (!repro.hidden) zapear(-1); return; }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.repeat || okDesde) return;
      okDesde = document.activeElement;
      relojOk = setTimeout(function () {
        if (repro.hidden && canalDe(okDesde)) { favoritoEnGuia(okDesde); okDesde = 'usado'; }
      }, 600);
      return;
    }
    if (!dir) return;
    e.preventDefault();
    if (repro.hidden) return moverGuia(dir);
    if (dir === 'arriba') return zapear(1);
    if (dir === 'abajo') return zapear(-1);
    var b = document.activeElement;
    if (b && b.dataset && b.dataset.accion) {
      var otro = dir === 'derecha' ? b.nextElementSibling : b.previousElementSibling;
      if (otro) otro.focus();
      if (!$('banda').hidden) mostrarBandaOtroRato();
    } else mostrarBanda(true);
  });
  function mostrarBandaOtroRato() { clearTimeout(relojBanda); relojBanda = setTimeout(ocultarBanda, 8000); }

  document.addEventListener('keyup', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    clearTimeout(relojOk);
    var d = okDesde; okDesde = null;
    if (!d || d === 'usado') return;
    if (repro.hidden) return elegir(d);
    if (d.dataset && d.dataset.accion) return accion(d.dataset.accion);
    if ($('sin-senal').hidden) mostrarBanda(true);
  });

  /* ---------- Mouse (para probar en la computadora) ---------- */
  grilla.addEventListener('click', function (e) { var f = e.target.closest('.canal'); if (f) elegir(f); });
  grilla.addEventListener('contextmenu', function (e) { var f = e.target.closest('.canal'); if (f) { e.preventDefault(); favoritoEnGuia(f); } });
  repro.addEventListener('click', function (e) {
    var b = e.target.closest('[data-accion]');
    if (b) accion(b.dataset.accion); else if ($('sin-senal').hidden) mostrarBanda(true);
  });

  /* ---------- Revisión silenciosa: marca los canales directos caídos ---------- */
  function revisar() {
    var cola = datos.canales.filter(function (c) { return c.tipo === 'hls'; });
    function uno() {
      var c = cola.shift();
      if (!c) return;
      var corte = window.AbortController ? new AbortController() : null;
      var t = setTimeout(function () { if (corte) corte.abort(); }, 12000);
      fetch(c.url, corte ? { signal: corte.signal } : {})
        .then(function (r) { marcar(c, !r.ok); }, function () { marcar(c, true); })
        .then(function () { clearTimeout(t); uno(); });
    }
    uno(); uno(); uno();
  }

  function hora() { $('reloj').textContent = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }); }

  hora(); setInterval(hora, 10000);
  cargarLista().then(function (d) {
    if (!d) {
      grilla.innerHTML = '<p class="vacio"><b>No pude cargar los canales.</b><br>Revisá la conexión a internet y volvé a abrir PEPITO TV.</p>';
      return;
    }
    datos = d;
    pintarCategorias();
    mostrarCategoria(canalesDe('favoritos').length ? 'favoritos' : datos.categorias[0].id);
    enfocarCategoria();
    revisar();
  });
})();
