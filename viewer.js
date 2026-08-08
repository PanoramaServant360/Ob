(function VIEWER_MAIN() {
  var M = window.Marzipano, data = window.APP_DATA, equirect = !!data.__equirect;
  var SVGNS = 'http://www.w3.org/2000/svg';
  var panoEl = document.getElementById('pano');
  var viewer = new M.Viewer(panoEl, { controls: { mouseViewMode: (data.settings && data.settings.mouseViewMode) || 'drag' } });

// ===== ГИРОСКОП (исправленный) =====
var gyroBtn = document.getElementById('gyroBtn');
var gyroEnabled = data.settings && data.settings.gyroscope !== false;
var gyroActive = false;
var gyroAlpha = 0, gyroBeta = 0, gyroGamma = 0;
var gyroInitialAlpha = null;
var gyroInitialYaw = null;
var gyroInitialPitch = null;
var gyroAnimationId = null;
var isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

// Сглаживание (фильтр низких частот)
var gyroSmoothAlpha = 0;
var gyroSmoothBeta = 0;
var gyroSmoothGamma = 0;
var gyroSmoothFactor = 0.15; // ← уменьшил для плавности

// Проверка поддержки
var gyroSupported = typeof DeviceOrientationEvent !== 'undefined';

function gyroUpdate() {
  if (!gyroActive || !current) return;
  
  // Применяем сглаживание
  var alpha = gyroAlpha;
  var beta = gyroBeta;
  var gamma = gyroGamma;
  
  // Сглаживание
  gyroSmoothAlpha = gyroSmoothAlpha * (1 - gyroSmoothFactor) + alpha * gyroSmoothFactor;
  gyroSmoothBeta = gyroSmoothBeta * (1 - gyroSmoothFactor) + beta * gyroSmoothFactor;
  gyroSmoothGamma = gyroSmoothGamma * (1 - gyroSmoothFactor) + gamma * gyroSmoothFactor;
  
  alpha = gyroSmoothAlpha;
  beta = gyroSmoothBeta;
  gamma = gyroSmoothGamma;
  
  // Инициализация
  if (gyroInitialAlpha === null) {
    gyroInitialAlpha = alpha;
    gyroInitialYaw = current.view.yaw();
    gyroInitialPitch = current.view.pitch();
  }
  
  // YAW (поворот влево-вправо)
  var deltaYaw = alpha - gyroInitialAlpha;
  var targetYaw = gyroInitialYaw - deltaYaw;
  current.view.setYaw(targetYaw);
  
  // PITCH (наклон вверх-вниз) - ИСПРАВЛЕНО
  var rawPitch = beta - 90;
  var targetPitch = rawPitch * 0.008; // ← УМЕНЬШИЛ ЧУВСТВИТЕЛЬНОСТЬ
  targetPitch = -targetPitch; // ← ИЗМЕНИЛ НАПРАВЛЕНИЕ (вверх = вверх)
  targetPitch = Math.max(-Math.PI/2.2, Math.min(Math.PI/2.2, targetPitch));
  current.view.setPitch(targetPitch);
  
  gyroAnimationId = requestAnimationFrame(gyroUpdate);
}

  function gyroStart() {
    if (gyroActive) return;
    if (!gyroSupported) {
      alert('Гироскоп не поддерживается на этом устройстве.');
      return;
    }
    
    function handlePermission(state) {
      if (state === 'granted' || state === true) {
        window.addEventListener('deviceorientation', gyroHandle);
        gyroActive = true;
        gyroBtn.classList.add('active');
        gyroBtn.textContent = '📱✓';
        pauseAutorotate();
        if (current) {
          gyroInitialAlpha = null;
          gyroInitialYaw = current.view.yaw();
          gyroInitialPitch = current.view.pitch();
          // Сброс сглаживания
          gyroSmoothAlpha = 0;
          gyroSmoothBeta = 0;
          gyroSmoothGamma = 0;
        }
        gyroUpdate();
      } else {
        alert('Для использования гироскопа нужно разрешение.');
      }
    }
    
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then(handlePermission).catch(function() {
        alert('Ошибка доступа к датчикам.');
      });
    } else {
      handlePermission(true);
    }
  }

  function gyroStop() {
    gyroActive = false;
    gyroBtn.classList.remove('active');
    gyroBtn.textContent = '📱';
    if (gyroAnimationId) {
      cancelAnimationFrame(gyroAnimationId);
      gyroAnimationId = null;
    }
    window.removeEventListener('deviceorientation', gyroHandle);
    if (autorotateEnabled && current) {
      setTimeout(startAutorotate, 500);
    }
  }

  function gyroToggle() {
    gyroActive ? gyroStop() : gyroStart();
  }

  function gyroHandle(event) {
    // Используем абсолютные значения для лучшей совместимости
    gyroAlpha = event.alpha || 0;
    gyroBeta = event.beta || 0;
    gyroGamma = event.gamma || 0;
  }

  // Показываем кнопку только если гироскоп включён в настройках
  if (gyroEnabled && isMobile) {
    gyroBtn.style.display = 'block';
  } else if (gyroEnabled) {
    gyroBtn.style.display = 'block';
    gyroBtn.title = 'Гироскоп (только на телефонах)';
  } else {
    gyroBtn.style.display = 'none';
  }

  gyroBtn.addEventListener('click', gyroToggle);

  // ===== АВТОВРАЩЕНИЕ =====
  var autorotateEnabled = data.settings && data.settings.autorotate !== false;
  var autorotateSpeed = (data.settings && data.settings.autorotateSpeed) || 50;
  var autorotateRunning = false;
  var autorotateTimeout = null;
  var autorotateStartYaw = 0;
  var autorotateTargetYaw = 0;
  var autorotateStartTime = 0;
  var autorotateDuration = autorotateSpeed * 1000;

  function startAutorotate() {
    if (!autorotateEnabled || !current || autorotateRunning || gyroActive) return;
    autorotateRunning = true;
    autorotateStartYaw = current.view.yaw();
    autorotateTargetYaw = autorotateStartYaw + 2 * Math.PI;
    autorotateStartTime = performance.now();
    stepAutorotate();
  }

  function stepAutorotate() {
    if (!autorotateRunning || !current || gyroActive) { autorotateRunning = false; return; }
    var elapsed = performance.now() - autorotateStartTime;
    var progress = Math.min(elapsed / autorotateDuration, 1);
    var eased = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
    var yaw = autorotateStartYaw + (autorotateTargetYaw - autorotateStartYaw) * eased;
    current.view.setYaw(yaw);
    if (progress < 1) { requestAnimationFrame(stepAutorotate); } else { if (autorotateRunning && !gyroActive) startAutorotate(); }
  }

  function pauseAutorotate() {
    if (autorotateRunning) {
      autorotateRunning = false;
      if (autorotateTimeout) clearTimeout(autorotateTimeout);
      autorotateTimeout = setTimeout(function() {
        autorotateTimeout = null;
        if (autorotateEnabled && current && !gyroActive) startAutorotate();
      }, 5000);
    }
  }

  function restartAutorotate() {
    autorotateRunning = false;
    if (autorotateTimeout) { clearTimeout(autorotateTimeout); autorotateTimeout = null; }
    setTimeout(function() { if (autorotateEnabled && current && !gyroActive) startAutorotate(); }, 600);
  }

  function ce(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function idealText(hex) { if (!hex) return '#fff'; var n = parseInt(hex.replace('#', ''), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#15202b' : '#fff'; }
  function stopProp(el) { ['touchstart', 'touchmove', 'touchend', 'wheel', 'mousewheel'].forEach(function (ev) { el.addEventListener(ev, function (e) { e.stopPropagation(); }); }); }
  function thumbUrl(d) { return d.thumb ? d.thumb : 'tiles/' + d.id + '/thumb.jpg'; }

  // ОЗВУЧКА ТЕКСТА
  var speechSynth = window.speechSynthesis;
  var speechUtterance = null;
  var speechActive = false;

  function speakText(text, lang) {
    if (!speechSynth) return;
    stopSpeech();
    if (!text) return;
    speechUtterance = new SpeechSynthesisUtterance(text);
    speechUtterance.lang = lang || 'ru-RU';
    speechUtterance.rate = 0.9;
    speechUtterance.pitch = 1;
    speechUtterance.volume = 1;
    speechUtterance.onend = function() { speechActive = false; };
    speechUtterance.onerror = function() { speechActive = false; };
    speechActive = true;
    speechSynth.speak(speechUtterance);
  }

  function stopSpeech() {
    if (speechSynth) { speechSynth.cancel(); }
    speechActive = false;
    speechUtterance = null;
  }

  function videoEmbed(url) {
    if (!url) return null;
    var yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
    var vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (yt || vm) {
      var src = yt ? 'https://www.youtube.com/embed/' + yt[1] : 'https://player.vimeo.com/video/' + vm[1];
      var wrap = ce('div', 'ip-video'); var f = document.createElement('iframe');
      f.src = src; f.setAttribute('frameborder', '0'); f.setAttribute('allow', 'autoplay; fullscreen; picture-in-picture'); f.setAttribute('allowfullscreen', '');
      wrap.appendChild(f); return wrap;
    }
    if (/\.(mp4|webm|ogg)(\?|$)/i.test(url)) { var v = document.createElement('video'); v.src = url; v.controls = true; v.className = 'ip-videofile'; return v; }
    var a = document.createElement('a'); a.href = url; a.target = '_blank'; a.className = 'ip-vlink'; a.textContent = '▶ Открыть видео'; return a;
  }

  var scenes = data.scenes.map(function (d) {
    var source, geometry;
    if (equirect) { source = M.ImageUrlSource.fromString(d.image); geometry = new M.EquirectGeometry([{ width: d.width }]); }
    else { source = M.ImageUrlSource.fromString('tiles/' + d.id + '/{z}/{f}/{y}/{x}.jpg', { cubeMapPreviewUrl: 'tiles/' + d.id + '/preview.jpg' }); geometry = new M.CubeGeometry(d.levels); }
    var limiter = M.RectilinearView.limit.traditional(d.faceSize, 100 * Math.PI / 180, 120 * Math.PI / 180);
    var view = new M.RectilinearView(d.initialViewParameters, limiter);
    var scene = viewer.createScene({ source: source, geometry: geometry, view: view, pinFirstLevel: true });
    return { data: d, scene: scene, view: view };
  });
  function findScene(id) { for (var i = 0; i < scenes.length; i++) if (scenes[i].data.id === id) return scenes[i]; return null; }
  var current = scenes[0];

  // AUDIO
  var allAudio = [];
  function stopAllAudio() { allAudio.forEach(function (o) { try { o.au.pause(); o.au.currentTime = 0; } catch (e) {} o.reset(); }); }
  function audioControl(url) {
    var wrap = ce('div', 'aud-ctl'); var btn = ce('button', 'aud-btn'); btn.innerHTML = '▶ Воспроизвести';
    var au = new Audio(url); au.preload = 'none';
    function reset() { btn.innerHTML = '▶ Воспроизвести'; btn.classList.remove('playing'); }
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (au.paused) { allAudio.forEach(function (o) { if (o.au !== au) { o.au.pause(); o.au.currentTime = 0; o.reset(); } }); au.play(); btn.innerHTML = '⏹ Стоп'; btn.classList.add('playing'); }
      else { au.pause(); au.currentTime = 0; reset(); }
    });
    au.addEventListener('ended', reset);
    allAudio.push({ au: au, reset: reset });
    return wrap.appendChild(btn), wrap;
  }

  function makeButton(btn, cls) {
    if (!btn || !btn.url) return null;
    var el = document.createElement('a');
    el.className = cls || 'ip-btn';
    el.textContent = btn.text || 'Перейти';
    el.href = btn.url;
    el.target = '_blank';
    el.style.background = btn.color || '#ff7a18';
    el.style.color = idealText(btn.color || '#ff7a18');
    el.addEventListener('click', function(e) { e.stopPropagation(); });
    return el;
  }

  var transAudio = (data.settings && data.settings.transitionSound) ? new Audio(data.settings.transitionSound) : null;
  function playTransition() { if (transAudio) { try { transAudio.currentTime = 0; transAudio.play(); } catch (e) {} } }

  function closeInfoPopups() { 
    var l = document.querySelectorAll('.info-popup.open'); 
    for (var i = 0; i < l.length; i++) l[i].classList.remove('open'); 
    stopAllAudio(); 
    stopSpeech();
  }
  var arrowImg = data.settings && data.settings.arrowImage;
  
  function makeLink(hs) {
    var col = hs.color || '#27c93f';
    var w = ce('div', 'hotspot link-hotspot'); var a;
    if (arrowImg) { a = ce('div', 'link-arrow link-arrow-img'); var im = document.createElement('img'); im.src = arrowImg; im.style.transform = 'rotate(' + (hs.rotation || 0) + 'rad)'; a.appendChild(im); }
    else { a = ce('div', 'link-arrow'); a.textContent = '↑'; a.style.transform = 'rotate(' + (hs.rotation || 0) + 'rad)'; a.style.background = col; a.style.color = idealText(col); }
    a.style.opacity = (hs.opacity == null ? 1 : hs.opacity);
    var sz = hs.size || 1;
    if (sz !== 1) { var base = arrowImg ? 50 : 38, d = base * sz; a.style.width = a.style.height = d + 'px'; a.style.fontSize = (20 * sz) + 'px'; }
    w.appendChild(a);
    var tgt = findScene(hs.target);
    var prev = ce('div', 'link-preview'); var pim = ce('img'); if (tgt) pim.src = thumbUrl(tgt.data); prev.appendChild(pim);
    var cap = ce('div', 'lp-cap'); cap.textContent = hs.label || (tgt ? tgt.data.name : ''); prev.appendChild(cap);
    w.appendChild(prev);
    w.addEventListener('click', function () { var s = findScene(hs.target); if (s) warpToScene(s, hs); });
    w.addEventListener('mouseenter', pauseAutorotate);
    w.addEventListener('touchstart', pauseAutorotate);
    stopProp(w); return w;
  }
  
  function makeInfo(hs) {
    var col = hs.color || '#ff7a18', txt = idealText(col);
    var w = ce('div', 'hotspot info-hotspot'); var ic = ce('div', 'info-icon'); ic.textContent = 'i'; ic.style.background = col; ic.style.color = txt;
    var p = ce('div', 'info-popup'); var h = ce('div', 'ip-head'); h.style.background = col; h.style.color = txt;
    var ti = ce('span', 'ip-title'); ti.textContent = hs.title || ''; var cl = ce('span', 'ip-close'); cl.textContent = '✕'; cl.style.color = txt; h.appendChild(ti); h.appendChild(cl);
    var b = ce('div', 'ip-body');
    if (hs.image) { var im = ce('img', 'ip-img'); im.src = hs.image; b.appendChild(im); }
    var vid = videoEmbed(hs.video); if (vid) b.appendChild(vid);
    if (hs.audio) b.appendChild(audioControl(hs.audio));
    if (hs.text) { var tx = ce('div', 'ip-text'); tx.textContent = hs.text; b.appendChild(tx); }
    var btn = makeButton(hs.button);
    if (btn) b.appendChild(btn);
    if (hs.text) {
      var speakBtn = ce('button', 'aud-btn');
      speakBtn.innerHTML = '🔊 Озвучить';
      speakBtn.style.marginTop = '6px';
      speakBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        if (speechActive) { stopSpeech(); speakBtn.innerHTML = '🔊 Озвучить'; }
        else { speakText(hs.text, 'ru-RU'); speakBtn.innerHTML = '⏹ Остановить'; }
      });
      b.appendChild(speakBtn);
    }
    p.appendChild(h); p.appendChild(b);
    ic.addEventListener('click', function (e) { e.stopPropagation(); var open = p.classList.contains('open'); closeInfoPopups(); if (!open) p.classList.add('open'); pauseAutorotate(); });
    cl.addEventListener('click', function (e) { e.stopPropagation(); p.classList.remove('open'); stopSpeech(); });
    w.appendChild(ic); w.appendChild(p); stopProp(w); return w;
  }
  
  scenes.forEach(function (s) {
    var c = s.scene.hotspotContainer();
    (s.data.linkHotspots || []).forEach(function (hs) { c.createHotspot(makeLink(hs), { yaw: hs.yaw, pitch: hs.pitch }); });
    (s.data.infoHotspots || []).forEach(function (hs) { c.createHotspot(makeInfo(hs), { yaw: hs.yaw, pitch: hs.pitch }); });
  });

  // REGION LAYER
  var regionLayer = document.createElementNS(SVGNS, 'svg');
  regionLayer.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:8';
  panoEl.appendChild(regionLayer);
  regionLayer._regs = [];
  var regPopup = ce('div', 'region-popup'); regPopup.style.display = 'none'; document.body.appendChild(regPopup);
  
  function openRegionPopup(hs) {
    regPopup.innerHTML = '';
    var col = hs.color || '#a371f7', txt = idealText(col);
    var head = ce('div', 'rp-head'); head.style.background = col; head.style.color = txt;
    var ti = ce('span', 'rp-title'); ti.textContent = hs.title || ''; var cl = ce('span', 'rp-close'); cl.textContent = '✕'; cl.style.color = txt; head.appendChild(ti); head.appendChild(cl);
    var body = ce('div', 'rp-body');
    if (hs.image) { var im = ce('img', 'rp-img'); im.src = hs.image; body.appendChild(im); }
    var vid = videoEmbed(hs.video); if (vid) body.appendChild(vid);
    if (hs.audio) body.appendChild(audioControl(hs.audio));
    if (hs.text) { var tx = ce('div', 'rp-text'); tx.textContent = hs.text; body.appendChild(tx); }
    var btn = makeButton(hs.button, 'rp-btn');
    if (btn) body.appendChild(btn);
    if (hs.text) {
      var speakBtn2 = ce('button', 'aud-btn');
      speakBtn2.innerHTML = '🔊 Озвучить';
      speakBtn2.style.marginTop = '6px';
      speakBtn2.addEventListener('click', function(e) {
        e.stopPropagation();
        if (speechActive) { stopSpeech(); speakBtn2.innerHTML = '🔊 Озвучить'; }
        else { speakText(hs.text, 'ru-RU'); speakBtn2.innerHTML = '⏹ Остановить'; }
      });
      body.appendChild(speakBtn2);
    }
    regPopup.appendChild(head); regPopup.appendChild(body); regPopup.style.display = 'block';
    cl.addEventListener('click', function () { regPopup.style.display = 'none'; stopAllAudio(); stopSpeech(); });
    pauseAutorotate();
  }
  
  function projectPoints(view, points) { var out = []; for (var i = 0; i < points.length; i++) { var s = view.coordinatesToScreen({ yaw: points[i].yaw, pitch: points[i].pitch }); if (!s) return null; out.push(s); } return out; }
  function buildRegionsFor(s) {
    while (regionLayer.firstChild) regionLayer.removeChild(regionLayer.firstChild);
    regionLayer._regs = [];
    (s.data.regionHotspots || []).forEach(function (hs) {
      var col = hs.color || '#a371f7';
      var poly = document.createElementNS(SVGNS, 'polygon');
      poly.setAttribute('fill', col); poly.setAttribute('stroke', 'none');
      poly.setAttribute('class', 'reg-glow'); poly.style.color = col;
      poly.addEventListener('click', function (e) { e.stopPropagation(); openRegionPopup(hs); });
      regionLayer.appendChild(poly);
      regionLayer._regs.push({ poly: poly, hs: hs });
    });
  }
  function tick() {
    if (current) {
      regionLayer._regs.forEach(function (r) {
        var pts = projectPoints(current.view, r.hs.points);
        if (!pts) { r.poly.style.display = 'none'; }
        else { r.poly.style.display = ''; r.poly.setAttribute('points', pts.map(function (p) { return p.x + ',' + p.y; }).join(' ')); }
      });
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // SIDEBAR
  var sidebar = ce('div', 'vsidebar', '<div class="vside-head">' + (data.name || 'Сцены') + '</div><div id="vsceneList"></div>');
  document.body.appendChild(sidebar);
  var toggle = ce('button', 'vside-toggle'); toggle.textContent = '☰'; document.body.appendChild(toggle);
  toggle.addEventListener('click', function () { sidebar.classList.toggle('hidden'); });
  var listEl = sidebar.querySelector('#vsceneList');
  function sceneRow(s) {
    var row = ce('div', 'vscene-row'); row.setAttribute('data-id', s.data.id);
    var im = ce('img'); im.src = thumbUrl(s.data); var sp = ce('span'); sp.textContent = s.data.name;
    row.appendChild(im); row.appendChild(sp); row.addEventListener('click', function () { switchScene(s); });
    row.addEventListener('click', pauseAutorotate);
    return row;
  }
  (function buildSidebar() {
    listEl.innerHTML = '';
    (data.groups || []).forEach(function (g) {
      var inG = scenes.filter(function (s) { return s.data.groupId === g.id && !s.data.hidden; });
      if (!inG.length) return;
      var box = ce('div', 'vgroup'); var head = ce('div', 'vgroup-head', '<span class="vcaret">▼</span>📁 ' + g.name);
      var body = ce('div', 'vgroup-body'); inG.forEach(function (s) { body.appendChild(sceneRow(s)); });
      head.addEventListener('click', function () { box.classList.toggle('collapsed'); });
      box.appendChild(head); box.appendChild(body); listEl.appendChild(box);
    });
    scenes.filter(function (s) { return !s.data.groupId && !s.data.hidden; }).forEach(function (s) { listEl.appendChild(sceneRow(s)); });
  })();
  function updateSidebar() { var rows = document.querySelectorAll('.vscene-row'); for (var i = 0; i < rows.length; i++) rows[i].classList.toggle('current', rows[i].getAttribute('data-id') === current.data.id); }

  // MINIMAP
  var maps = data.maps || (data.map ? [data.map] : []);
  var allPins = [], fullPins = [], miniIdx = 0, mini = null, fullOverlay = null, stage = null, fstage = null, zApi = null, fApi = null;
  
  function makeZoomable(stageEl, getZoom) {
    var scale = 1, tx = 0, ty = 0;
    function clamp() {
      var z = getZoom(); if (!z) return;
      var sw = stageEl.clientWidth, sh = stageEl.clientHeight, zw = z.offsetWidth * scale, zh = z.offsetHeight * scale;
      tx = zw <= sw ? (sw - zw) / 2 : Math.min(0, Math.max(sw - zw, tx));
      ty = zh <= sh ? (sh - zh) / 2 : Math.min(0, Math.max(sh - zh, ty));
    }
    function apply() {
      var z = getZoom(); if (!z) return; clamp();
      z.style.transformOrigin = '0 0'; z.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
      var pins = z.querySelectorAll('.vmini-pin'); 
      for (var i = 0; i < pins.length; i++) { 
        pins[i].style.transform = 'translate(-50%,-50%) scale(' + (1 / scale) + ')'; 
      }
      var tables = z.querySelectorAll('.vmini-table');
      for (var i = 0; i < tables.length; i++) {
        tables[i].style.transform = 'scale(' + (1 / scale) + ')';
        tables[i].style.transformOrigin = 'center center';
      }
    }
    function setScale(ns, cx, cy) { 
      ns = Math.max(1, Math.min(8, ns)); 
      if (cx == null) { var r = stageEl.getBoundingClientRect(); cx = r.width / 2; cy = r.height / 2; } 
      tx = cx - (cx - tx) * (ns / scale); 
      ty = cy - (cy - ty) * (ns / scale); 
      scale = ns; apply(); 
    }
    stageEl.addEventListener('wheel', function (e) { 
      e.preventDefault(); 
      var r = stageEl.getBoundingClientRect(); 
      setScale(scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX - r.left, e.clientY - r.top); 
    }, { passive: false });
    function down(cx, cy) {
      var otx = tx, oty = ty, moved = false;
      function mv(ex, ey) { if (!moved && (Math.abs(ex - cx) > 3 || Math.abs(ey - cy) > 3)) moved = true; if (!moved) return; tx = otx + (ex - cx); ty = oty + (ey - cy); apply(); }
      return mv;
    }
    stageEl.addEventListener('mousedown', function (e) {
      if (e.target.classList.contains('vmini-pin') || e.target.classList.contains('vmini-table')) return; 
      e.preventDefault();
      var mv = down(e.clientX, e.clientY);
      function m(ev) { mv(ev.clientX, ev.clientY); } 
      function u() { document.removeEventListener('mousemove', m); document.removeEventListener('mouseup', u); }
      document.addEventListener('mousemove', m); document.addEventListener('mouseup', u);
    });
    stageEl.addEventListener('touchstart', function (e) {
      if (e.target.classList.contains('vmini-pin') || e.target.classList.contains('vmini-table') || e.touches.length !== 1) return;
      var mv = down(e.touches[0].clientX, e.touches[0].clientY);
      function m(ev) { if (ev.touches.length === 1) { ev.preventDefault(); mv(ev.touches[0].clientX, ev.touches[0].clientY); } }
      function u() { stageEl.removeEventListener('touchmove', m); stageEl.removeEventListener('touchend', u); }
      stageEl.addEventListener('touchmove', m, { passive: false }); stageEl.addEventListener('touchend', u);
    }, { passive: true });
    return { apply: apply, setScale: setScale, get scale() { return scale; }, reset: function () { scale = 1; tx = 0; ty = 0; apply(); } };
  }
  
  function buildMapDom(map, pinClass, arr) {
    var zoom = ce('div', 'vmap-zoom'); var img = ce('img', 'vmap-img'); img.src = map.image; zoom.appendChild(img);
    (map.pins || []).forEach(function (p) {
      var el = ce('div', 'vmini-pin ' + pinClass); 
      el.style.left = p.xPct + '%'; el.style.top = p.yPct + '%'; 
      el.title = p.label || ''; el.setAttribute('data-target', p.target);
      el.addEventListener('click', function (ev) { ev.stopPropagation(); var s = findScene(p.target); if (s) { switchScene(s); if (fullOverlay) fullOverlay.style.display = 'none'; } });
      zoom.appendChild(el); arr.push(el);
    });
    (map.tables || []).forEach(function (t) {
      var el = ce('div', 'vmini-table');
      el.className = 'vmini-table';
      el.style.position = 'absolute';
      el.style.left = (t.xPct - t.width/2) + '%';
      el.style.top = (t.yPct - t.height/2) + '%';
      el.style.width = t.width + '%';
      el.style.height = t.height + '%';
      el.style.background = t.color || '#4a8fe0';
      el.style.border = '2px solid rgba(255,255,255,0.6)';
      el.style.borderRadius = '4px';
      el.style.cursor = 'pointer';
      el.style.zIndex = 5;
      el.style.boxSizing = 'border-box';
      el.style.display = 'flex';
      el.style.alignItems = 'center';
      el.style.justifyContent = 'center';
      el.style.fontSize = '9px';
      el.style.color = '#fff';
      el.style.fontWeight = '600';
      el.style.textShadow = '0 1px 3px rgba(0,0,0,0.5)';
      el.style.transition = 'transform 0.15s';
      el.textContent = t.label || 'Стол';
      el.setAttribute('data-target', t.target);
      el.addEventListener('mouseenter', function() { this.style.transform = 'scale(1.2)'; this.style.zIndex = 10; });
      el.addEventListener('mouseleave', function() { this.style.transform = 'scale(1)'; this.style.zIndex = 5; });
      el.addEventListener('click', function (ev) { 
        ev.stopPropagation(); 
        var s = findScene(t.target); 
        if (s) { switchScene(s); if (fullOverlay) fullOverlay.style.display = 'none'; } 
      });
      zoom.appendChild(el); 
    });
    return { zoom: zoom, img: img };
  }
  
  function mapSelectorHtml(cls) {
    if (maps.length < 2) return '<span class="' + cls + '-name">🗺 ' + (maps[0] ? maps[0].name : 'Карта') + '</span>';
    return '<select class="' + cls + '-sel">' + maps.map(function (m, i) { return '<option value="' + i + '">🗺 ' + m.name + '</option>'; }).join('') + '</select>';
  }
  function highlightPins() { 
    allPins.concat(fullPins).forEach(function (el) { 
      el.classList.toggle('current', current && el.getAttribute('data-target') === current.data.id); 
    }); 
  }
  
  function showMini(idx) {
    miniIdx = idx; stage.innerHTML = ''; allPins = [];
    var md = buildMapDom(maps[idx], 'mini', allPins); stage.appendChild(md.zoom);
    md.img.addEventListener('load', function () { zApi.reset(); });
    zApi.reset();
    var sel = mini.querySelector('.vmini-sel'); if (sel) sel.value = idx;
    highlightPins();
  }
  function showFull(idx) {
    fstage.innerHTML = ''; fullPins = [];
    var md = buildMapDom(maps[idx], 'full', fullPins); fstage.appendChild(md.zoom);
    md.img.addEventListener('load', function () { fApi.reset(); });
    fApi.reset();
    var sel = fullOverlay.querySelector('.vmf-sel'); if (sel) sel.value = idx;
    highlightPins();
  }
  function mapIdxForScene(id) { for (var i = 0; i < maps.length; i++) if ((maps[i].pins || []).some(function (p) { return p.target === id; }) || (maps[i].tables || []).some(function (t) { return t.target === id; })) return i; return -1; }

  if (maps.length) {
    mini = ce('div', 'vmini', '<div class="vmini-head">' + mapSelectorHtml('vmini') + '<span class="vmini-tools"><button class="vmini-bt" data-a="x2" title="2×">2×</button><button class="vmini-bt" data-a="full" title="Во весь экран">⛶</button><button class="vmini-bt vmini-close" title="Свернуть">✕</button></span></div><div class="vmini-stage"></div>');
    document.body.appendChild(mini);
    var miniBtn = ce('button', 'vmini-btn'); miniBtn.textContent = '🗺'; miniBtn.style.display = 'none'; document.body.appendChild(miniBtn);
    stage = mini.querySelector('.vmini-stage');
    zApi = makeZoomable(stage, function () { return stage.querySelector('.vmap-zoom'); });
    showMini(0);
    var msel = mini.querySelector('.vmini-sel'); if (msel) msel.addEventListener('change', function () { showMini(+msel.value); });
    mini.querySelector('[data-a="x2"]').addEventListener('click', function () { zApi.setScale(zApi.scale > 1.5 ? 1 : 2); });
    mini.querySelector('.vmini-close').addEventListener('click', function () { mini.style.display = 'none'; miniBtn.style.display = ''; });
    miniBtn.addEventListener('click', function () { mini.style.display = ''; miniBtn.style.display = 'none'; });

    fullOverlay = ce('div', 'vmap-full'); fullOverlay.style.display = 'none';
    fullOverlay.innerHTML = '<div class="vmap-full-bar">' + mapSelectorHtml('vmf') + '<span class="vmf-hint">колесо / щипок — зум · перетаскивание — двигать</span><button class="vmf-close">✕</button></div><div class="vmap-full-stage"></div>';
    document.body.appendChild(fullOverlay);
    fstage = fullOverlay.querySelector('.vmap-full-stage');
    fApi = makeZoomable(fstage, function () { return fstage.querySelector('.vmap-zoom'); });
    var fsel = fullOverlay.querySelector('.vmf-sel'); if (fsel) fsel.addEventListener('change', function () { showFull(+fsel.value); });
    mini.querySelector('[data-a="full"]').addEventListener('click', function () { fullOverlay.style.display = 'flex'; showFull(miniIdx); });
    fullOverlay.querySelector('.vmf-close').addEventListener('click', function () { fullOverlay.style.display = 'none'; });
  }
  function updateMini() {
    if (current && maps.length > 1 && mini) { var idx = mapIdxForScene(current.data.id); if (idx >= 0 && idx !== miniIdx) { showMini(idx); return; } }
    highlightPins();
  }

  function entryView(d, fromId) { return (fromId && d.entryViews && d.entryViews[fromId]) ? d.entryViews[fromId] : d.initialViewParameters; }
  function switchScene(s) { 
    closeInfoPopups(); 
    regPopup.style.display = 'none'; 
    if (current !== s) playTransition(); 
    buildRegionsFor(s); 
    s.view.setParameters(s.data.initialViewParameters); 
    s.scene.switchTo({ transitionDuration: 600 }); 
    current = s; 
    updateSidebar(); 
    updateMini(); 
    restartAutorotate();
  }

  function shortAngle(a, b) { var d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; }
  function warpToScene(s, fromHs) {
    if (!current) { switchScene(s); return; }
    var fromId = current.data.id;
    closeInfoPopups(); regPopup.style.display = 'none'; playTransition();
    var v = current.view, sy = v.yaw(), sp = v.pitch(), sf = v.fov();
    var ty = (fromHs && fromHs.yaw != null) ? fromHs.yaw : sy, tp = (fromHs && fromHs.pitch != null) ? fromHs.pitch : sp;
    var tf = sf * 0.35, dur = 420, t0 = performance.now();
    try { viewer.controls().disable(); } catch (e) {}
    function step(now) {
      var k = Math.min(1, (now - t0) / dur), e = k * k;
      v.setYaw(sy + shortAngle(sy, ty) * e); v.setPitch(sp + (tp - sp) * e); v.setFov(sf + (tf - sf) * e);
      if (k < 1) requestAnimationFrame(step); else emerge();
    }
    function emerge() {
      buildRegionsFor(s);
      var ip = entryView(s.data, fromId);
      s.view.setParameters({ yaw: ip.yaw, pitch: ip.pitch, fov: ip.fov * 0.45 });
      s.scene.switchTo({ transitionDuration: 480 });
      current = s; updateSidebar(); updateMini();
      var nv = s.view, n0 = performance.now(), nsf = nv.fov(), ntf = ip.fov;
      function step2(now2) {
        var k2 = Math.min(1, (now2 - n0) / 520), e2 = 1 - (1 - k2) * (1 - k2);
        nv.setFov(nsf + (ntf - nsf) * e2);
        if (k2 < 1) requestAnimationFrame(step2); else { try { viewer.controls().enable(); } catch (e) {} }
      }
      requestAnimationFrame(step2);
    }
    requestAnimationFrame(step);
  }

  var vboot = document.getElementById('vboot');
  (function () {
    if (!vboot) return;
    var f = vboot.querySelector('.vboot-fill'); if (f) setTimeout(function () { f.style.width = '78%'; }, 60);
    var hidden = false;
    function hide() {
      if (hidden) return; hidden = true;
      if (f) f.style.width = '100%';
      vboot.style.opacity = '0'; setTimeout(function () { vboot.style.display = 'none'; }, 450);
    }
    if (equirect && scenes[0]) { var pre = new Image(); pre.onload = function () { setTimeout(hide, 250); }; pre.onerror = hide; pre.src = scenes[0].data.image; }
    setTimeout(hide, 1800);
  })();

  switchScene(scenes[0]);
  setTimeout(startAutorotate, 1000);
  document.addEventListener('pointerdown', pauseAutorotate);
  document.addEventListener('wheel', pauseAutorotate);
  if (viewer.controls) {
    viewer.controls.addEventListener('active', pauseAutorotate);
  }
})();