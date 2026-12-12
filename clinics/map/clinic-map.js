/* Clinic Network 3D map (Strep A Connect, App 1).
 * Needs window.THREE (vendor/three.min.js) and window.AUSTRALIA_LAND (australia.js).
 * Usage: var map = ClinicMap.mount(element, { data: window.CLINIC_DATA, month: '2025-11' });
 * Synthetic data only. A clinic is compared with its own usual, never ranked against others. */
(function () {
  'use strict';

  var STATUS = {
    busier: { colour: '#E3A73B', word: 'Busier than usual' },
    usual: { colour: '#4E8F6A', word: 'As usual' },
    quieter: { colour: '#6C8CA3', word: 'Quieter than usual' },
    small: { colour: '#B5A892', word: 'Too few to say' },
    none: { colour: '#CFC4B2', word: 'No data yet' }
  };
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var TEAL = '#1F6F6B', TERRACOTTA = '#C8643B', SAND = '#EADFCF';
  var LON0 = 134.5, LAT0 = -27, KX = 0.9, TOP = 0.55, COL_R = 0.3;

  // What a column can show. The first four use the 1 or 3 month window; heart outcomes use the 12 months up to the month shown.
  var METRICS = [
    { id: 'visits', label: 'Visits', unit: 'visits' },
    { id: 'sores', label: 'Skin sores', unit: 'visits with skin sores' },
    { id: 'throat', label: 'Sore throat', unit: 'visits with sore throat' },
    { id: 'positives', label: 'Strep A positive', unit: 'Strep A positive swabs' },
    { id: 'arf', label: 'ARF', unit: 'rheumatic fever (ARF) episodes', y12: true },
    { id: 'rhd', label: 'RHD', unit: 'new rheumatic heart disease (RHD) diagnoses', y12: true },
    { id: 'surgery', label: 'Valve surgery', unit: 'heart valve operations', y12: true }
  ];
  var METRIC = {}; METRICS.forEach(function (m) { METRIC[m.id] = m; });
  function px(lon) { return (lon - LON0) * KX; }
  function pz(lat) { return -(lat - LAT0); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function monthLabel(m) { return MONTHS[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4); }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var CSS = [
    '.cmap{position:relative;width:100%;height:100%;min-height:320px;overflow:hidden;border-radius:inherit;font:13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;color:#2B2A27;user-select:none;-webkit-user-select:none}',
    '.cmap--day{background:radial-gradient(ellipse at 50% 40%,#FDFAF4 0%,#FAF6EF 50%,#EFE3CF 100%)}',
    '.cmap--night{background:radial-gradient(ellipse at 50% 36%,#237B76 0%,#185956 48%,#0D3836 100%)}',
    '.cmap canvas{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:grab;outline:none}',
    '.cmap canvas.is-hot{cursor:pointer}',
    '.cmap-labels{position:absolute;inset:0;pointer-events:none;overflow:hidden}',
    '.cmap-label{position:absolute;left:0;top:0;white-space:nowrap;will-change:transform;transition:opacity .35s}',
    '.cmap-label.is-off{opacity:0;pointer-events:none}',
    '.cmap-rlabel{pointer-events:auto;cursor:pointer;border:1px solid #EADFCF;background:rgba(255,255,255,.94);color:#1F6F6B;font:600 12px/1 ui-rounded,"SF Pro Rounded",system-ui,sans-serif;padding:6px 10px;border-radius:999px;box-shadow:0 2px 10px rgba(60,40,20,.14)}',
    '.cmap-rlabel:hover{background:#1F6F6B;color:#fff;border-color:#1F6F6B}',
    '.cmap-clabel{background:#fff;border:1px solid #EADFCF;border-radius:12px;padding:7px 10px 8px;box-shadow:0 6px 20px rgba(60,40,20,.18);text-align:left}',
    '.cmap-clabel b{display:block;font:700 13px/1.2 ui-rounded,"SF Pro Rounded",system-ui,sans-serif;color:#2B2A27}',
    '.cmap-clabel .st{display:inline-flex;align-items:center;gap:5px;font-weight:600;font-size:12px;margin-top:3px}',
    '.cmap-clabel .dot,.cmap-legend .dot,.cmap-tip .dot{width:9px;height:9px;border-radius:50%;display:inline-block;flex:none}',
    '.cmap-clabel .n{display:block;font-size:11.5px;color:#6B655C;margin-top:2px}',
    '.cmap-clabel .me{display:inline-block;background:#C8643B;color:#fff;font:700 10px/1 system-ui;letter-spacing:.04em;text-transform:uppercase;padding:3px 6px;border-radius:999px;margin-bottom:4px}',
    '.cmap-lead{height:0;border-top:2px solid #1F6F6B;transform-origin:0 0;opacity:.85}',
    '.cmap-lead:after{content:"";position:absolute;right:-4px;top:-5px;width:8px;height:8px;border-radius:50%;background:#1F6F6B;box-shadow:0 0 0 2px #fff}',
    '.cmap--night .cmap-lead{border-top-color:#fff}',
    '.cmap--night .cmap-lead:after{background:#fff;box-shadow:0 0 0 2px #1F6F6B}',
    '.cmap-top{position:absolute;left:16px;top:14px;display:flex;flex-direction:column;gap:8px;align-items:flex-start;pointer-events:none}',
    '.cmap-top>*{pointer-events:auto}',
    '.cmap-title{font:700 20px/1.15 ui-rounded,"SF Pro Rounded",system-ui,sans-serif;color:#1F6F6B;letter-spacing:-.01em}',
    '.cmap--night .cmap-title{color:#fff}',
    '.cmap-sub{font-size:12.5px;color:#6B655C;margin-top:2px}',
    '.cmap--night .cmap-sub{color:#CDE6E3}',
    '.cmap-chip{display:inline-flex;align-items:center;gap:8px;background:#fff;border:1px solid #EADFCF;border-radius:999px;padding:6px 12px 6px 6px;font:600 13px/1 ui-rounded,system-ui,sans-serif;color:#1F6F6B;box-shadow:0 2px 10px rgba(60,40,20,.12)}',
    '.cmap-btn{appearance:none;border:1px solid #EADFCF;background:#fff;color:#1F6F6B;font:600 12.5px/1 ui-rounded,"SF Pro Rounded",system-ui,sans-serif;padding:7px 11px;border-radius:999px;cursor:pointer}',
    '.cmap-btn:hover{background:#E3EFEE}',
    '.cmap-btn:focus-visible,.cmap-rlabel:focus-visible,.cmap-range:focus-visible{outline:3px solid #C8643B;outline-offset:2px}',
    '.cmap-btn--solid{background:#1F6F6B;border-color:#1F6F6B;color:#fff}',
    '.cmap-metrics{display:flex;flex-wrap:wrap;gap:6px;max-width:520px;align-items:center}',
    '.cmap-metrics span{font:700 11px/1 system-ui;letter-spacing:.05em;text-transform:uppercase;color:#6B655C;margin-right:2px}',
    '.cmap--night .cmap-metrics span{color:#CDE6E3}',
    '.cmap-btn.is-on{background:#C8643B;border-color:#C8643B;color:#fff}',
    '.cmap-clabel .n.cmap-ind{display:grid;grid-template-columns:auto auto;gap:2px 12px;margin-top:6px;padding-top:6px;border-top:1px solid #EADFCF}',
    '.cmap-ind em{font-style:normal;font-weight:700;color:#2B2A27}',
    '.cmap-ind .on{color:#C8643B;font-weight:700}',
    '.cmap-ind .on em{color:#C8643B}',
    '.cmap-btn--solid:hover{background:#185956}',
    '.cmap-legend{position:absolute;right:16px;top:14px;background:rgba(255,255,255,.95);border:1px solid #EADFCF;border-radius:16px;padding:12px 14px;box-shadow:0 6px 22px rgba(60,40,20,.14);max-width:250px;font-size:12.5px}',
    '.cmap-legend h4{margin:0 0 7px;font:700 12px/1 ui-rounded,system-ui,sans-serif;letter-spacing:.05em;text-transform:uppercase;color:#6B655C}',
    '.cmap-legend .row{display:flex;align-items:center;gap:8px;margin:5px 0}',
    '.cmap-legend .note{color:#6B655C;font-size:11.5px;margin-top:8px;line-height:1.4}',
    '.cmap-legend .foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px}',
    '.cmap-syn{display:inline-block;background:#F8E9E1;color:#9C4625;font:700 11px/1 system-ui;letter-spacing:.04em;text-transform:uppercase;padding:5px 8px;border-radius:999px}',
    '.cmap-banner{position:absolute;left:50%;top:18px;transform:translate(-50%,-12px);background:#1F6F6B;color:#fff;font:600 14px/1.25 ui-rounded,"SF Pro Rounded",system-ui,sans-serif;padding:10px 16px;border-radius:999px;box-shadow:0 8px 26px rgba(20,60,58,.35);opacity:0;transition:opacity .35s,transform .35s;pointer-events:none;max-width:52%;text-align:center}',
    '.cmap-banner.is-on{opacity:1;transform:translate(-50%,0)}',
    '.cmap-banner.is-help{background:#C8643B;box-shadow:0 8px 26px rgba(160,70,30,.4)}',
    '.cmap-tip{position:absolute;left:0;top:0;background:#2B2A27;color:#fff;border-radius:10px;padding:7px 10px;font-size:12px;pointer-events:none;opacity:0;transition:opacity .15s;white-space:nowrap;z-index:3}',
    '.cmap-tip b{display:block;font:700 12.5px/1.2 ui-rounded,system-ui,sans-serif}',
    '.cmap-tip .st{display:inline-flex;align-items:center;gap:5px;margin-top:3px}',
    '.cmap-timeline{position:absolute;left:16px;right:16px;bottom:14px;display:flex;align-items:center;gap:14px;background:rgba(255,255,255,.96);border:1px solid #EADFCF;border-radius:16px;padding:10px 16px 10px 12px;box-shadow:0 8px 26px rgba(60,40,20,.16)}',
    '.cmap-play{appearance:none;border:0;width:44px;height:44px;border-radius:50%;background:#1F6F6B;color:#fff;cursor:pointer;display:grid;place-items:center;flex:none}',
    '.cmap-play:hover{background:#185956}',
    '.cmap-play:focus-visible{outline:3px solid #C8643B;outline-offset:2px}',
    '.cmap-play svg{width:18px;height:18px;fill:currentColor}',
    '.cmap-when{flex:none;min-width:150px}',
    '.cmap-when b{display:block;font:700 19px/1.1 ui-rounded,"SF Pro Rounded",system-ui,sans-serif;color:#2B2A27;font-variant-numeric:tabular-nums}',
    '.cmap-when span{font-size:11.5px;color:#6B655C}',
    '.cmap-track{position:relative;flex:1;height:54px;min-width:120px}',
    '.cmap-track canvas{position:absolute;inset:0;width:100%;height:100%;cursor:default}',
    '.cmap-range{position:absolute;left:0;right:0;bottom:12px;width:100%;margin:0;height:42px;opacity:0;cursor:pointer}',
    '.cmap-poct{flex:none;text-align:right;font-size:11.5px;color:#6B655C;min-width:118px}',
    '.cmap-poct b{display:block;font:700 19px/1.1 ui-rounded,system-ui,sans-serif;color:#1F6F6B;font-variant-numeric:tabular-nums}',
    '.cmap--short .cmap-legend .note{display:none}',
    '@media (max-width:820px){.cmap-legend{display:none}.cmap-poct{display:none}.cmap-when{min-width:112px}.cmap-when b{font-size:15px}}'
  ].join('\n');

  function injectCss() {
    if (document.getElementById('cmap-css')) return;
    var s = document.createElement('style'); s.id = 'cmap-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  function radialTexture(THREE, inner, outer) {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, inner); gr.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.45)')); gr.addColorStop(1, outer);
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  function dotTexture(THREE) {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(150,105,60,0.22)'; g.beginPath(); g.arc(32, 32, 4.2, 0, 6.3); g.fill();
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1.7, 1.7); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    return t;
  }

  /* Approximate state borders, [lon, lat] polylines (straight survey lines plus a rough Murray). */
  var BORDERS = [
    [[129, -14.9], [129, -31.6]],
    [[129, -26], [141, -26]],
    [[138, -16.6], [138, -26]],
    [[141, -26], [141, -38.05]],
    [[141, -29], [149, -29], [151.3, -29.1], [152.2, -28.4], [153.5, -28.17]],
    [[141, -34.05], [142.4, -34.6], [143.9, -35.6], [145.4, -35.9], [147, -36.05], [148.2, -36.8], [149.95, -37.5]]
  ];

  function mount(host, opts) {
    var THREE = window.THREE;
    if (!THREE) throw new Error('ClinicMap: load vendor/three.min.js first');
    if (!window.AUSTRALIA_LAND) throw new Error('ClinicMap: load australia.js first');
    opts = opts || {};
    var data = opts.data || window.CLINIC_DATA;
    if (!data) throw new Error('ClinicMap: no data (window.CLINIC_DATA)');
    injectCss();

    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var still = opts.still != null ? !!opts.still : reduce;
    var months = data.months, nMonths = months.length;
    var win = String(opts.window || '1');
    var metric = METRIC[opts.metric] ? opts.metric : 'visits';
    var theme = opts.theme === 'night' ? 'night' : 'day';
    var showControls = opts.controls !== false;
    var monthIdx = Math.max(0, months.indexOf(opts.month || months[nMonths - 1]));
    if (months.indexOf(opts.month) < 0) monthIdx = nMonths - 1;
    var myClinicId = opts.myClinicId || null;
    var canSeeCounts = typeof opts.canSeeCounts === 'function' ? opts.canSeeCounts : function () { return true; };
    var destroyed = false, playing = false, playTimer = null, focusRegionId = null, selectedId = null, hoverId = null;

    /* ---------- DOM ---------- */
    var root = el('div', 'cmap cmap--' + theme);
    root.setAttribute('role', 'region'); root.setAttribute('aria-label', 'Clinic Network map of Australia, synthetic data');
    var canvas = el('canvas'); canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', '3D map: one column per clinic, height is visits in the month, colour and label show activity against the clinic’s own usual');
    var labelLayer = el('div', 'cmap-labels');
    var topBox = el('div', 'cmap-top');
    var banner = el('div', 'cmap-banner'); banner.setAttribute('role', 'status'); banner.setAttribute('aria-live', 'polite');
    var tip = el('div', 'cmap-tip');
    root.appendChild(canvas); root.appendChild(labelLayer); root.appendChild(topBox);
    if (opts.title !== false) {
      topBox.appendChild(el('div', '', '<div class="cmap-title">' + esc(opts.title || 'Clinic Network') + '</div><div class="cmap-sub">' + data.clinics.length + ' clinics, each compared with its own usual</div>'));
    }
    var chip = el('div', 'cmap-chip'); chip.style.display = 'none';
    var backBtn = el('button', 'cmap-btn cmap-btn--solid', '← Whole network'); backBtn.type = 'button';
    var chipName = el('span');
    chip.appendChild(backBtn); chip.appendChild(chipName); topBox.appendChild(chip);
    var mbar = el('div', 'cmap-metrics', '<span>Column shows</span>' + METRICS.map(function (m) {
      return '<button type="button" class="cmap-btn' + (m.id === metric ? ' is-on' : '') + '" data-metric="' + m.id + '" title="' + esc(m.unit) + (m.y12 ? ', last 12 months' : '') + '">' + esc(m.label) + '</button>';
    }).join(''));
    mbar.addEventListener('click', function (e) { var b = e.target.closest('[data-metric]'); if (b) api.setMetric(b.getAttribute('data-metric')); });
    topBox.appendChild(mbar);

    var legend = el('div', 'cmap-legend');
    legend.innerHTML = '<h4>Activity this month</h4>' +
      ['busier', 'usual', 'quieter', 'small'].map(function (k) {
        return '<div class="row"><span class="dot" style="background:' + STATUS[k].colour + '"></span>' + STATUS[k].word + '</div>';
      }).join('') +
      '<div class="note"><span data-height-note>Column height is visits in the month.</span> Each clinic is compared only with its own usual for the time of year. Columns glow once point-of-care testing has started. Counts under 5 show as &lt;5.</div>' +
      '<div class="foot"><span class="cmap-syn">Synthetic data</span><button type="button" class="cmap-btn" data-act="theme"></button></div>';
    if (opts.legend !== false) root.appendChild(legend);
    var themeBtn = legend.querySelector('[data-act=theme]');
    root.appendChild(banner); root.appendChild(tip);

    var timeline = el('div', 'cmap-timeline');
    timeline.innerHTML = '<button type="button" class="cmap-play" aria-label="Play timeline"></button>' +
      '<div class="cmap-when"><b></b><span></span></div>' +
      '<div class="cmap-track"><canvas></canvas><input class="cmap-range" type="range" min="0" max="' + (nMonths - 1) + '" step="1" aria-label="Month"></div>' +
      '<div class="cmap-poct"><b></b>clinics with point-of-care testing</div>';
    if (showControls) root.appendChild(timeline);
    var playBtn = timeline.querySelector('.cmap-play'), whenB = timeline.querySelector('.cmap-when b'), whenS = timeline.querySelector('.cmap-when span');
    var spark = timeline.querySelector('.cmap-track canvas'), range = timeline.querySelector('.cmap-range'), poctB = timeline.querySelector('.cmap-poct b');
    host.appendChild(root);

    /* ---------- Scene ---------- */
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(35, 1.6, 0.5, 400);
    var hemi = new THREE.HemisphereLight(0xffffff, 0xE8D4B8, 0.78); scene.add(hemi);
    var sun = new THREE.DirectionalLight(0xFFF0DC, 0.8); sun.position.set(-20, 34, 16); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.left = -30; sun.shadow.camera.right = 30; sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 110; sun.shadow.bias = -0.0006; sun.shadow.radius = 4; scene.add(sun);

    // Landmass
    var shapes = window.AUSTRALIA_LAND.map(function (ring) {
      var s = new THREE.Shape();
      ring.forEach(function (p, i) { var x = px(p[0]), y = p[1] - LAT0; if (i) s.lineTo(x, y); else s.moveTo(x, y); });
      return s;
    });
    var landGeo = new THREE.ExtrudeGeometry(shapes, { depth: TOP, bevelEnabled: false, curveSegments: 1 });
    landGeo.rotateX(-Math.PI / 2);
    var landTop = new THREE.MeshStandardMaterial({ color: SAND, roughness: 0.95, metalness: 0, map: dotTexture(THREE) });
    var landSide = new THREE.MeshStandardMaterial({ color: TERRACOTTA, roughness: 0.8, metalness: 0 });
    var land = new THREE.Mesh(landGeo, [landTop, landSide]); land.castShadow = true; land.receiveShadow = true; scene.add(land);
    var ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.ShadowMaterial({ opacity: 0.16 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; scene.add(ground);

    var seaCanvas = document.createElement('canvas'); seaCanvas.width = seaCanvas.height = 256;
    (function () {
      var g = seaCanvas.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    })();
    var seaMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(seaCanvas), color: '#CFE5E1', transparent: true, opacity: 0.9, depthWrite: false });
    var sea = new THREE.Mesh(new THREE.PlaneGeometry(96, 96), seaMat); sea.rotation.x = -Math.PI / 2; sea.position.set(-0.6, -0.05, 0.4); sea.renderOrder = -1; scene.add(sea);
    // Sea ripples: the mainland outline, scaled outwards
    var main = window.AUSTRALIA_LAND[0], cx = 0, cz = 0;
    main.forEach(function (p) { cx += px(p[0]); cz += pz(p[1]); }); cx /= main.length; cz /= main.length;
    var rippleMat = [];
    [1.035, 1.075, 1.125].forEach(function (k, i) {
      var pts = main.map(function (p) { return new THREE.Vector3(cx + (px(p[0]) - cx) * k, 0, cz + (pz(p[1]) - cz) * k); });
      var m = new THREE.LineBasicMaterial({ color: TEAL, transparent: true, opacity: 0.26 - i * 0.07 });
      rippleMat.push(m); scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), m));
    });
    // Coast highlight and state borders
    var coastMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 });
    window.AUSTRALIA_LAND.forEach(function (ring) {
      var pts = ring.map(function (p) { return new THREE.Vector3(px(p[0]), TOP + 0.005, pz(p[1])); });
      scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), coastMat));
    });
    var borderMat = new THREE.LineDashedMaterial({ color: TERRACOTTA, transparent: true, opacity: 0.38, dashSize: 0.35, gapSize: 0.28 });
    BORDERS.forEach(function (line) {
      var pts = line.map(function (p) { return new THREE.Vector3(px(p[0]), TOP + 0.012, pz(p[1])); });
      var l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), borderMat); l.computeLineDistances(); scene.add(l);
    });

    /* ---------- Clinics and regions ---------- */
    var maxVisits = { '1': 1, '3': 1 };
    data.clinics.forEach(function (c) {
      ['1', '3'].forEach(function (w) { (c.w[w].visits || []).forEach(function (v) { if (v > maxVisits[w]) maxVisits[w] = v; }); });
    });
    function seriesOf(c, m) { var M = METRIC[m]; return M.y12 ? (c.y12 ? c.y12[m] : null) : c.w[win][m]; }
    function mval(k, i, m) { var sr = seriesOf(k.d, m || metric); return sr ? sr[i] : null; }
    var maxCache = {};
    function maxFor() {
      var key = metric + '|' + win;
      if (!maxCache[key]) { var mx = 5; data.clinics.forEach(function (c) { (seriesOf(c, metric) || []).forEach(function (v) { if (v > mx) mx = v; }); }); maxCache[key] = mx; }
      return maxCache[key];
    }
    function heightFor(v) { if (v == null) return 0.06; if (v < 0) return 0.32; return 0.4 + v * (8.2 / maxFor()); }
    function metricCaption() { var M = METRIC[metric]; return M.y12 ? M.label + ', last 12 months' : (win === '3' ? M.label + ', 3-month window' : M.label + ' in the month'); }

    var colGeo = new THREE.CylinderGeometry(1, 1, 1, 32, 1, false); colGeo.translate(0, 0.5, 0);
    var capGeo = new THREE.CylinderGeometry(1.22, 1.22, 0.16, 32);
    var hitGeo = new THREE.CylinderGeometry(2.2, 2.2, 1, 12); hitGeo.translate(0, 0.5, 0);
    var ringGeo = new THREE.RingGeometry(0.86, 1, 64); ringGeo.rotateX(-Math.PI / 2);
    var discGeo = new THREE.CircleGeometry(1, 64); discGeo.rotateX(-Math.PI / 2);
    var haloGeo = new THREE.PlaneGeometry(2, 2); haloGeo.rotateX(-Math.PI / 2);
    var haloTex = radialTexture(THREE, 'rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');
    var isletGeo = new THREE.CylinderGeometry(0.42, 0.5, TOP - 0.004, 40); isletGeo.translate(0, (TOP - 0.004) / 2, 0);
    var isletMat = [null, null, null];
    var sandCol = new THREE.Color('#D9CDB9'), tmpCol = new THREE.Color(), tmpV = new THREE.Vector3();
    isletMat[0] = landSide; isletMat[1] = landTop; isletMat[2] = landSide;
    var clinicGroup = new THREE.Group(); scene.add(clinicGroup);
    var clinics = [], byId = {}, hitMeshes = [];

    data.clinics.forEach(function (c) {
      var g = new THREE.Group(); g.position.set(px(c.lon), TOP, pz(c.lat));
      var mat = new THREE.MeshStandardMaterial({ color: STATUS.usual.colour, roughness: 0.42, metalness: 0.05, emissive: 0x000000 });
      var col = new THREE.Mesh(colGeo, mat); col.castShadow = true; col.scale.set(COL_R, 0.01, COL_R); g.add(col);
      var capMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.3 });
      var cap = new THREE.Mesh(capGeo, capMat); cap.scale.set(COL_R, COL_R, COL_R); g.add(cap);
      var haloMat = new THREE.MeshBasicMaterial({ map: haloTex, color: STATUS.usual.colour, transparent: true, opacity: 0, depthWrite: false });
      var halo = new THREE.Mesh(haloGeo, haloMat); halo.position.y = 0.02; halo.scale.setScalar(1.5); g.add(halo);
      var pulseMat = new THREE.MeshBasicMaterial({ color: STATUS.busier.colour, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      var pulse = new THREE.Mesh(ringGeo, pulseMat); pulse.position.y = 0.035; g.add(pulse);
      var hit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      hit.scale.set(COL_R, 1, COL_R); hit.userData.clinicId = c.id; g.add(hit); hitMeshes.push(hit);
      var meRing = null;
      clinicGroup.add(g);
      // A small sand islet under every clinic, so coastal and island clinics never float over the sea
      var islet = new THREE.Mesh(isletGeo, isletMat); islet.position.set(g.position.x, 0, g.position.z); islet.castShadow = true; islet.receiveShadow = true; scene.add(islet);
      var lead = el('div', 'cmap-label cmap-lead is-off'); labelLayer.appendChild(lead);
      var label = el('div', 'cmap-label cmap-clabel is-off'); labelLayer.appendChild(label);
      var rec = { d: c, g: g, col: col, mat: mat, cap: cap, capMat: capMat, halo: halo, haloMat: haloMat, pulse: pulse, pulseMat: pulseMat, hit: hit, meRing: meRing, label: label, lead: lead,
        h: 0.01, hT: 0.01, live: 0, liveT: 0, busy: 0, colT: new THREE.Color(STATUS.usual.colour), phase: Math.random() * 6.28, status: 'usual', labelW: 0, labelH: 0 };
      clinics.push(rec); byId[c.id] = rec;
    });

    var regions = [], regionById = {}, padMeshes = [];
    data.regions.forEach(function (r) {
      var list = clinics.filter(function (k) { return k.d.region === r.id; });
      if (!list.length) return;
      var x = 0, z = 0; list.forEach(function (k) { x += k.g.position.x; z += k.g.position.z; }); x /= list.length; z /= list.length;
      var rad = 0; list.forEach(function (k) { rad = Math.max(rad, Math.hypot(k.g.position.x - x, k.g.position.z - z)); });
      var padMat = new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.1, depthWrite: false });
      var pad = new THREE.Mesh(discGeo, padMat); pad.position.set(x, TOP + 0.016, z); pad.scale.setScalar(rad + 0.95); pad.userData.regionId = r.id; scene.add(pad); padMeshes.push(pad);
      var edgeMat = new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
      var edge = new THREE.Mesh(new THREE.RingGeometry(0.975, 1, 96).rotateX(-Math.PI / 2), edgeMat); edge.position.copy(pad.position); edge.position.y += 0.004; edge.scale.copy(pad.scale); scene.add(edge);
      var label = el('button', 'cmap-label cmap-rlabel is-off', esc(r.name)); label.type = 'button'; label.title = 'Focus on ' + r.name;
      label.addEventListener('click', function () { api.focusRegion(r.id); });
      labelLayer.appendChild(label);
      var rec = { d: r, clinics: list, x: x, z: z, rad: rad, pad: pad, padMat: padMat, edge: edge, edgeMat: edgeMat, label: label, labelW: 0, labelH: 0 };
      regions.push(rec); regionById[r.id] = rec;
    });

    /* ---------- Effects, arcs ---------- */
    var fxGroup = new THREE.Group(); scene.add(fxGroup);
    var arcGroup = new THREE.Group(); scene.add(arcGroup);
    var fx = [], neighbourArcs = [], helpArcs = [];
    var dotGeo = new THREE.SphereGeometry(1, 16, 12), beamGeo = new THREE.CylinderGeometry(0.5, 1, 1, 20, 1, true); beamGeo.translate(0, 0.5, 0);

    function addRing(x, z, colour, maxR, dur, delay) {
      var m = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      var mesh = new THREE.Mesh(ringGeo, m); mesh.position.set(x, TOP + 0.05, z); fxGroup.add(mesh);
      fx.push({ type: 'ring', mesh: mesh, mat: m, t: -(delay || 0), dur: dur, maxR: maxR });
    }
    function addBeam(x, z, colour) {
      var m = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: theme === 'night' ? THREE.AdditiveBlending : THREE.NormalBlending });
      var mesh = new THREE.Mesh(beamGeo, m); mesh.position.set(x, TOP, z); fxGroup.add(mesh);
      fx.push({ type: 'beam', mesh: mesh, mat: m, t: 0, dur: 1.7 });
    }
    function zoomScale(dist) { return clamp(dist / overviewDist(), 0.26, 1); }
    function topOf(k, s) { return new THREE.Vector3(k.g.position.x, TOP + (k.hT + 0.25) * s, k.g.position.z); }
    function arcCurve(a, b, s, lift) {
      var A = topOf(a, s), B = topOf(b, s), d = A.distanceTo(B);
      var M = A.clone().add(B).multiplyScalar(0.5); M.y = Math.max(A.y, B.y) + d * lift + 0.6 * s;
      return new THREE.QuadraticBezierCurve3(A, M, B);
    }
    function clearNeighbourArcs() {
      neighbourArcs.forEach(function (a) { arcGroup.remove(a.tube); arcGroup.remove(a.dot); a.tube.geometry.dispose(); }); neighbourArcs = [];
    }
    function buildNeighbourArcs() {
      clearNeighbourArcs();
      var r = regionById[focusRegionId]; if (!r) return;
      var s = zoomScale(goal.dist), col = theme === 'night' ? '#BFEDE8' : TEAL;
      for (var i = 0; i < r.clinics.length; i++) for (var j = i + 1; j < r.clinics.length; j++) {
        var curve = arcCurve(r.clinics[i], r.clinics[j], s, 0.22);
        var tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.05 * s, 6, false), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5, depthWrite: false }));
        var dot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: col })); dot.scale.setScalar(0.16 * s);
        arcGroup.add(tube); arcGroup.add(dot);
        neighbourArcs.push({ curve: curve, tube: tube, dot: dot, t: Math.random(), dir: (i + j) % 2 ? 1 : -1 });
      }
    }
    function buildHelpGeometry(a) {
      var s = zoomScale(goal.dist);
      a.curve = arcCurve(a.from, a.to, s, 0.85);
      if (a.tube.geometry) a.tube.geometry.dispose();
      a.tube.geometry = new THREE.TubeGeometry(a.curve, 96, 0.17 * s, 10, false);
      a.count = a.tube.geometry.index.count; a.s = s;
      a.head.scale.setScalar(0.42 * s); a.glow.scale.setScalar((theme === 'night' ? 3.6 : 2.2) * s);
    }
    function refreshArcs() { if (focusRegionId) buildNeighbourArcs(); helpArcs.forEach(buildHelpGeometry); }

    /* ---------- Camera ---------- */
    function overviewDist() { var a = camera.aspect || 1.6; return Math.max(51, 66 / a); }
    function overviewView() { return { x: -0.6, y: 0, z: showControls ? 2.4 : 0.8, dist: overviewDist(), phi: 0.84, theta: 0 }; }
    var goal = overviewView(), mid = null, view = null;
    function setGoal(g) { for (var k in g) goal[k] = g[k]; refreshArcs(); }
    function placeCamera(time) {
      var driftT = still ? 0 : Math.sin(time * 0.17) * (focusRegionId ? 0.2 : 0.085);
      var driftP = still ? 0 : Math.sin(time * 0.11 + 1) * 0.02;
      var th = view.theta + driftT, ph = clamp(view.phi + driftP, 0.08, 1.38);
      camera.position.set(view.x + view.dist * Math.sin(ph) * Math.sin(th), view.y + view.dist * Math.cos(ph), view.z + view.dist * Math.sin(ph) * Math.cos(th));
      camera.lookAt(view.x, view.y, view.z);
    }

    /* ---------- Month state ---------- */
    function cell(k, i) {
      var w = k.d.w[win], v = w.visits[i], st = w.status[i];
      if (v == null) st = 'none'; else if (!STATUS[st]) st = 'small';
      return { visits: v, usual: w.usual[i], status: st };
    }
    function isLive(k, i) { return !!k.d.poct_start && k.d.poct_start.slice(0, 7) <= months[i]; }
    function countText(v) { return v == null ? 'no data' : v < 0 ? '&lt;5' : String(v); }
    function clinicHtml(k, withMe) {
      var c = cell(k, monthIdx), st = STATUS[c.status];
      var n = '';
      if (c.status !== 'none' && canSeeCounts(k.d)) n = '<span class="n">' + countText(c.visits) + ' visits' + (win === '3' ? ' (3 months)' : '') + ' · usual ' + countText(c.usual) + '</span>' +
        '<span class="n cmap-ind">' + METRICS.slice(1).map(function (M) {
          return '<span class="' + (M.id === metric ? 'on' : '') + '">' + M.label + (M.y12 ? ' (12 mo)' : '') + ' <em>' + countText(mval(k, monthIdx, M.id)) + '</em></span>';
        }).join('') + '</span>';
      return (withMe && k.d.id === myClinicId ? '<span class="me">Your clinic</span>' : '') + '<b>' + esc(k.d.clinic) + '</b><span class="st"><span class="dot" style="background:' + st.colour + '"></span>' + st.word + '</span>' + n +
        (isLive(k, monthIdx) ? '' : '<span class="n">Point-of-care testing not started yet</span>');
    }
    function applyMonth(prevIdx) {
      var liveCount = 0, started = [];
      clinics.forEach(function (k) {
        var c = cell(k, monthIdx), live = isLive(k, monthIdx);
        k.status = c.status; k.hT = heightFor(mval(k, monthIdx)); k.liveT = live ? 1 : 0; k.busyT = c.status === 'busier' ? 1 : 0;
        k.colT.set(STATUS[c.status].colour);
        if (live) liveCount++;
        if (prevIdx != null && monthIdx === prevIdx + 1 && live && !isLive(k, prevIdx)) started.push(k);
        k.label.innerHTML = clinicHtml(k, true); k.labelW = 0;
      });
      if (started.length && !still) {
        started.forEach(function (k, i) {
          addBeam(k.g.position.x, k.g.position.z, theme === 'night' ? '#D8FFF9' : TEAL);
          addRing(k.g.position.x, k.g.position.z, theme === 'night' ? '#D8FFF9' : TEAL, 2.6, 1.4, i * 0.05);
        });
      }
      if (started.length) showBanner('Point-of-care testing starts at ' + (started.length === 1 ? esc(started[0].d.clinic) : started.length + ' clinics'), 1500);
      whenB.textContent = monthLabel(months[monthIdx]);
      var mm = +months[monthIdx].slice(5, 7);
      whenS.textContent = mm >= 7 && mm <= 9 ? 'July to September: usually quieter' : metricCaption();
      poctB.textContent = liveCount + ' of ' + clinics.length;
      range.value = monthIdx; range.setAttribute('aria-valuetext', monthLabel(months[monthIdx]));
      drawSpark(); refreshArcs();
      if (hoverId) showTip(byId[hoverId]);
    }

    // Timeline sparkline: network activity per month (counts under 5 drawn as a small fixed amount)
    var totals = [];
    function computeTotals() {
      totals = months.map(function (_, i) { var t = 0; clinics.forEach(function (k) { var v = mval(k, i); t += v == null ? 0 : v < 0 ? 2 : v; }); return t; });
    }
    function drawSpark() {
      var w = spark.clientWidth, h = spark.clientHeight; if (!w) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2); spark.width = w * dpr; spark.height = h * dpr;
      var g = spark.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      var max = Math.max.apply(null, totals) || 1, step = w / nMonths, base = h - 14, bw = Math.max(3, step - 4);
      for (var i = 0; i < nMonths; i++) {
        var mm = +months[i].slice(5, 7), x = i * step + (step - bw) / 2, bh = Math.max(2, (totals[i] / max) * (base - 4));
        if (mm >= 7 && mm <= 9) { g.fillStyle = 'rgba(108,140,163,0.13)'; g.fillRect(i * step, 0, step, base); }
        g.fillStyle = i === monthIdx ? TERRACOTTA : i < monthIdx ? TEAL : '#D9CDB9';
        g.beginPath(); if (g.roundRect) g.roundRect(x, base - bh, bw, bh, 2); else g.rect(x, base - bh, bw, bh); g.fill();
        if (mm === 1) { g.fillStyle = '#6B655C'; g.font = '600 10.5px system-ui'; g.fillText(months[i].slice(0, 4), i * step + 1, h - 2); }
        if (mm === 8) { g.fillStyle = '#6C8CA3'; g.font = '10px system-ui'; g.textAlign = 'center'; g.fillText('Jul–Sep', i * step + step / 2, h - 2); g.textAlign = 'left'; }
      }
    }

    /* ---------- Banner, tooltip ---------- */
    var bannerTimer = null, bannerHold = 0;
    function showBanner(html, ms, cls) {
      // A help message is never overwritten by a routine timeline message
      if (!cls && Date.now() < bannerHold) return;
      bannerHold = cls ? Date.now() + (ms || 2500) : 0;
      banner.innerHTML = html; banner.className = 'cmap-banner is-on' + (cls ? ' ' + cls : '');
      clearTimeout(bannerTimer); bannerTimer = setTimeout(function () { banner.classList.remove('is-on'); }, ms || 2500);
    }
    function showTip(k) {
      if (!k) { tip.style.opacity = 0; return; }
      tip.innerHTML = clinicHtml(k, false).replace(/class="n"/g, 'style="display:block;opacity:.75;margin-top:2px"'); tip.style.opacity = 1;
    }

    /* ---------- Pointer ---------- */
    var ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), drag = null;
    function pick(ev) {
      var r = canvas.getBoundingClientRect();
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      var h = ray.intersectObjects(hitMeshes, false);
      if (h.length) return { clinic: byId[h[0].object.userData.clinicId] };
      h = ray.intersectObjects(padMeshes, false);
      if (h.length) return { region: regionById[h[0].object.userData.regionId] };
      return null;
    }
    function onDown(ev) { drag = { x: ev.clientX, y: ev.clientY, moved: false, theta: goal.theta, phi: goal.phi }; canvas.setPointerCapture && canvas.setPointerCapture(ev.pointerId); }
    function onMove(ev) {
      if (drag) {
        var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
        if (drag.moved) { goal.theta = drag.theta - dx * 0.005; goal.phi = clamp(drag.phi - dy * 0.004, 0.15, 1.32); }
        return;
      }
      var p = pick(ev), id = p && p.clinic ? p.clinic.d.id : null;
      canvas.classList.toggle('is-hot', !!p);
      if (id !== hoverId) { hoverId = id; showTip(id && !(focusRegionId && byId[id].d.region === focusRegionId) ? byId[id] : null); }
      if (id) { var r = root.getBoundingClientRect(); tip.style.transform = 'translate(' + Math.round(ev.clientX - r.left + 14) + 'px,' + Math.round(ev.clientY - r.top + 14) + 'px)'; }
    }
    function onUp(ev) {
      var d = drag; drag = null; if (!d || d.moved) return;
      var p = pick(ev);
      if (p && p.clinic) { api.flyToClinic(p.clinic.d.id); if (opts.onSelect) opts.onSelect(p.clinic.d); }
      else if (p && p.region) api.focusRegion(p.region.d.id);
    }
    function onWheel(ev) { ev.preventDefault(); goal.dist = clamp(goal.dist * Math.exp(ev.deltaY * 0.0012), 7, overviewDist() * 1.35); refreshArcs(); }
    function onLeave() { hoverId = null; showTip(null); canvas.classList.remove('is-hot'); }
    canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointerleave', onLeave); canvas.addEventListener('wheel', onWheel, { passive: false });

    /* ---------- Keys ---------- */
    function onKey(ev) {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      var t = ev.target && ev.target.tagName; if (t === 'INPUT' && ev.target !== range || t === 'TEXTAREA' || t === 'SELECT') return;
      var k = ev.key;
      if (k === ' ') { ev.preventDefault(); api.toggle(); }
      else if (k === 'ArrowRight') { ev.preventDefault(); api.pause(); api.setMonth(Math.min(nMonths - 1, monthIdx + 1)); }
      else if (k === 'ArrowLeft') { ev.preventDefault(); api.pause(); api.setMonth(Math.max(0, monthIdx - 1)); }
      else if (k === 'h' || k === 'H') api.demoHelp();
      else if (k === 'n' || k === 'N') api.setTheme(theme === 'night' ? 'day' : 'night');
      else if (k === 'w' || k === 'W') api.setWindow(win === '1' ? '3' : '1');
      else if (k === 'r' || k === 'R') { var i = regions.indexOf(regionById[focusRegionId]); api.focusRegion(regions[(i + 1) % regions.length].d.id); }
      else if (k === 'Escape' || k === '0') api.overview();
    }
    if (opts.keys) window.addEventListener('keydown', onKey);
    else canvas.addEventListener('keydown', onKey);

    /* ---------- Controls ---------- */
    var ICON_PLAY = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.5v13l11-6.5z"/></svg>', ICON_PAUSE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3h4v14H5zM11 3h4v14h-4z"/></svg>';
    function syncPlay() { playBtn.innerHTML = playing ? ICON_PAUSE : ICON_PLAY; playBtn.setAttribute('aria-label', playing ? 'Pause timeline' : 'Play timeline'); }
    playBtn.addEventListener('click', function () { api.toggle(); });
    range.addEventListener('input', function () { api.pause(); api.setMonth(+range.value); });
    backBtn.addEventListener('click', function () { api.overview(); });
    themeBtn.addEventListener('click', function () { api.setTheme(theme === 'night' ? 'day' : 'night'); });

    function applyTheme() {
      root.className = 'cmap cmap--' + theme + (h && h < 600 ? ' cmap--short' : '');
      var night = theme === 'night';
      themeBtn.textContent = night ? 'Day view' : 'Night view';
      hemi.intensity = night ? 0.5 : 0.56; sun.intensity = night ? 0.62 : 0.58; sun.color.set(night ? '#FFE2BD' : '#FFF0DC');
      hemi.groundColor.set(night ? '#1F6F6B' : '#E8D4B8');
      landTop.color.set(night ? '#F2E2C8' : '#E7D8C0'); landSide.color.set(night ? '#D9724A' : TERRACOTTA);
      ground.material.opacity = night ? 0.34 : 0.24;
      seaMat.color.set(night ? '#3FA39C' : '#CFE5E1'); seaMat.opacity = night ? 0.28 : 0.9;
      helpArcs.forEach(function (a) { a.glow.material.blending = night ? THREE.AdditiveBlending : THREE.NormalBlending; a.glow.material.opacity = night ? 0.95 : 0.55; });
      rippleMat.forEach(function (m, i) { m.color.set(night ? '#9FE0D9' : TEAL); m.opacity = (night ? 0.42 : 0.26) - i * (night ? 0.11 : 0.07); });
      coastMat.opacity = night ? 0.9 : 0.7;
      refreshArcs();
    }

    /* ---------- Frame loop ---------- */
    var clock = new THREE.Clock(), time = 0, raf = 0, w = 0, h = 0, intro = still ? 1 : 0;
    function resize() {
      var cw = root.clientWidth, ch = root.clientHeight; if (!cw || !ch) return;
      if (cw === w && ch === h) return; w = cw; h = ch;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      root.classList.toggle('cmap--short', h < 600);
      if (!focusRegionId) { var o = overviewView(); goal.dist = o.dist; }
      drawSpark();
    }
    var ro = window.ResizeObserver ? new ResizeObserver(resize) : null; if (ro) ro.observe(root); else window.addEventListener('resize', resize);

    function project(x, y, z) { tmpV.set(x, y, z).project(camera); return { x: (tmpV.x * 0.5 + 0.5) * w, y: (-tmpV.y * 0.5 + 0.5) * h, ok: tmpV.z < 1 && tmpV.z > -1 }; }
    function placeLabels(s) {
      var placed = [];
      function put(rec, x, y, z, on, gap) {
        var e = rec.label; e.classList.toggle('is-off', !on); if (!on) return;
        if (!rec.labelW) { rec.labelW = e.offsetWidth; rec.labelH = e.offsetHeight; }
        var p = project(x, y, z); if (!p.ok) { e.classList.add('is-off'); return; }
        var lx = p.x - rec.labelW / 2, ly = p.y - rec.labelH - gap, tries = 0, hit = true;
        while (hit && tries++ < 6) {
          hit = false;
          for (var i = 0; i < placed.length; i++) { var q = placed[i]; if (lx < q.x + q.w + 4 && lx + rec.labelW + 4 > q.x && ly < q.y + q.h + 4 && ly + rec.labelH + 4 > q.y) { ly = q.y - rec.labelH - 6; hit = true; break; } }
        }
        placed.push({ x: lx, y: ly, w: rec.labelW, h: rec.labelH });
        e.style.transform = 'translate(' + Math.round(lx) + 'px,' + Math.round(ly) + 'px)';
      }
      // Clinic labels sit to the side of their column with a leader line, so they never cover the columns or arcs
      var shown = [];
      clinics.forEach(function (k) {
        var on = intro > 0.9 && (focusRegionId ? k.d.region === focusRegionId : k.d.id === myClinicId);
        k.label.classList.toggle('is-off', !on); k.lead.classList.toggle('is-off', !on);
        if (!on) return;
        if (!k.labelW) { k.labelW = k.label.offsetWidth; k.labelH = k.label.offsetHeight; }
        var p = project(k.g.position.x, TOP + (k.h + 0.2) * s, k.g.position.z);
        if (!p.ok) { k.label.classList.add('is-off'); k.lead.classList.add('is-off'); return; }
        shown.push({ k: k, p: p });
      });
      shown.sort(function (a, b) { return a.p.x - b.p.x; });
      var half = Math.ceil(shown.length / 2), reach = clamp(w * 0.085, 54, 130);
      [shown.slice(0, half), shown.slice(half)].forEach(function (side, si) {
        var left = si === 0, minX = Infinity, maxX = -Infinity, lastBottom = -Infinity;
        side.forEach(function (o) { minX = Math.min(minX, o.p.x); maxX = Math.max(maxX, o.p.x); });
        side.sort(function (a, b) { return a.p.y - b.p.y; });
        side.forEach(function (o) {
          var k = o.k, lx = left ? minX - reach - k.labelW : maxX + reach;
          lx = clamp(lx, 10, w - k.labelW - 10);
          var ly = Math.max(o.p.y - k.labelH / 2 - 14, lastBottom + 8); ly = clamp(ly, 64 + mbar.offsetHeight + 8, h - k.labelH - (showControls ? 100 : 10));
          if (legend.parentNode && lx + k.labelW > w - legend.offsetWidth - 28 && ly < legend.offsetHeight + 24) lx = Math.max(10, w - legend.offsetWidth - 30 - k.labelW);
          lastBottom = ly + k.labelH;
          placed.push({ x: lx, y: ly, w: k.labelW, h: k.labelH });
          k.label.style.transform = 'translate(' + Math.round(lx) + 'px,' + Math.round(ly) + 'px)';
          var ax = left ? lx + k.labelW : lx, ay = ly + k.labelH / 2, dx = o.p.x - ax, dy = o.p.y - ay;
          k.lead.style.width = Math.round(Math.hypot(dx, dy)) + 'px';
          k.lead.style.transform = 'translate(' + ax.toFixed(1) + 'px,' + ay.toFixed(1) + 'px) rotate(' + Math.atan2(dy, dx).toFixed(4) + 'rad)';
        });
      });
      var myRegion = myClinicId && byId[myClinicId] ? byId[myClinicId].d.region : null;
      regions.forEach(function (r) { put(r, r.x, TOP + 0.1, r.z + r.rad + 1.1, intro > 0.9 && !focusRegionId && r.d.id !== myRegion, -6); });
    }

    function frame() {
      if (destroyed) return;
      raf = requestAnimationFrame(frame);
      var dt = Math.min(clock.getDelta(), 0.1); time += dt;
      if (!w) { resize(); if (!w) return; }
      var a = still ? 1 : 1 - Math.exp(-dt * 4.2), b = still ? 1 : 1 - Math.exp(-dt * 6.5);
      if (!view) {
        if (still) { view = clone(goal); mid = clone(goal); }
        else { view = clone(goal); view.dist = goal.dist * 1.9; view.phi = 0.16; view.theta = -0.55; mid = clone(view); }
      }
      ['x', 'y', 'z', 'dist', 'phi', 'theta'].forEach(function (k) { mid[k] += (goal[k] - mid[k]) * a; view[k] += (mid[k] - view[k]) * a; });
      intro = Math.min(1, intro + dt / 2.2);
      placeCamera(time);
      var s = zoomScale(view.dist);
      clinics.forEach(function (k, i) {
        var gate = still ? 1 : clamp(intro * 2.2 - (k.g.position.x + 20) / 60, 0, 1);
        k.h += (k.hT * gate - k.h) * b; k.live += (k.liveT - k.live) * b; k.busy += ((k.busyT || 0) - k.busy) * b;
        k.g.scale.setScalar(s);
        k.col.scale.set(COL_R, Math.max(0.01, k.h), COL_R);
        tmpCol.copy(sandCol).lerp(k.colT, 0.42 + 0.58 * k.live); k.mat.color.lerp(tmpCol, b);
        k.mat.emissive.copy(k.colT).multiplyScalar((theme === 'night' ? 0.34 : 0.16) * k.live);
        k.cap.position.y = k.h + 0.08 * COL_R; k.cap.visible = k.live > 0.05; k.cap.scale.set(COL_R, COL_R * k.live, COL_R);
        k.capMat.emissive.copy(k.colT).lerp(tmpCol.set(0xffffff), 0.55);
        k.haloMat.color.copy(k.colT); k.haloMat.opacity = k.live * (theme === 'night' ? 0.75 : 0.5); k.halo.scale.setScalar(1.25 + 0.5 * k.live + (still ? 0 : 0.08 * Math.sin(time * 1.6 + k.phase)));
        var ph = still ? 0.5 : (time * 0.55 + k.phase) % 1;
        k.pulse.scale.setScalar(0.5 + ph * 1.9); k.pulseMat.opacity = k.busy * (still ? 0.5 : (1 - ph) * 0.8);
        k.hit.scale.set(COL_R, Math.max(1.2, k.h + 0.6), COL_R);
        if (k.meRing) k.meRing.rotation.y = still ? 0 : time * 0.6;
      });
      regions.forEach(function (r) {
        var f = !focusRegionId ? 1 : r.d.id === focusRegionId ? 1.6 : 0.25;
        r.padMat.opacity += (0.1 * f - r.padMat.opacity) * b; r.edgeMat.opacity += (0.5 * Math.min(f, 1.3) - r.edgeMat.opacity) * b;
      });
      for (var i = fx.length - 1; i >= 0; i--) {
        var e = fx[i]; e.t += dt; var p = e.t / e.dur;
        if (p >= 1) { fxGroup.remove(e.mesh); e.mat.dispose(); fx.splice(i, 1); continue; }
        if (p < 0) continue;
        if (e.type === 'ring') { e.mesh.scale.setScalar((0.3 + p * e.maxR) * s * 1.4); e.mat.opacity = (1 - p) * 0.85; }
        else { e.mesh.scale.set(0.34 * s, (3 + 7 * p) * s, 0.34 * s); e.mat.opacity = Math.sin(Math.PI * Math.min(1, p * 1.15)) * 0.5; }
      }
      neighbourArcs.forEach(function (n) {
        if (still) { n.dot.visible = false; return; }
        n.t = (n.t + dt * 0.28) % 1; var u = n.dir > 0 ? n.t : 1 - n.t; n.dot.position.copy(n.curve.getPoint(u));
      });
      helpArcs.forEach(function (h2) {
        if (h2.t < 1) {
          h2.t = still ? 1 : Math.min(1, h2.t + dt / 2.1);
          if (h2.t >= 1 && !h2.done) { h2.done = true; arrive(h2); }
        }
        var e2 = h2.t < 0.5 ? 2 * h2.t * h2.t : 1 - Math.pow(-2 * h2.t + 2, 2) / 2;
        h2.tube.geometry.setDrawRange(0, Math.floor(h2.count * e2 / 60) * 60);
        var hp = h2.done && !still ? (time * 0.35 + h2.seed) % 1 : e2;
        h2.curve.getPoint(hp, h2.head.position); h2.glow.position.copy(h2.head.position);
        h2.tubeMat.opacity = h2.done ? 0.78 + (still ? 0 : 0.18 * Math.sin(time * 3)) : 0.95;
      });
      placeLabels(s);
      renderer.render(scene, camera);
    }
    function clone(o) { var r = {}; for (var k in o) r[k] = o[k]; return r; }
    function arrive(a) {
      var x = a.to.g.position.x, z = a.to.g.position.z;
      if (!still) { addRing(x, z, TERRACOTTA, 2.4, 1.3, 0); addRing(x, z, TERRACOTTA, 2.4, 1.3, 0.3); addRing(x, z, '#FFFFFF', 2.4, 1.3, 0.6); }
      showBanner('<span style="opacity:.85">' + esc(a.arrivedLabel) + '</span> · ' + esc(a.from.d.clinic) + ' → ' + esc(a.to.d.clinic), 5200, 'is-help');
    }

    /* ---------- API ---------- */
    var api = {
      setMetric: function (m) {
        if (!METRIC[m]) return api;
        metric = m;
        Array.prototype.forEach.call(mbar.querySelectorAll('[data-metric]'), function (b) { b.classList.toggle('is-on', b.getAttribute('data-metric') === m); });
        var note = legend.querySelector('[data-height-note]'); if (note) note.textContent = 'Column height is ' + METRIC[m].unit + (METRIC[m].y12 ? ' over the last 12 months.' : win === '3' ? ' over 3 months.' : ' in the month.');
        canvas.setAttribute('aria-label', '3D map: one column per clinic, height is ' + METRIC[m].unit + ', colour and label show activity against the clinic’s own usual');
        computeTotals(); applyMonth(null);
        if (opts.onMetricChange) opts.onMetricChange(m);
        return api;
      },
      setMonth: function (m) {
        var i = typeof m === 'number' ? m : months.indexOf(m); if (i < 0 || i >= nMonths) return api;
        var prev = monthIdx; monthIdx = i; applyMonth(prev);
        if (i !== prev && opts.onMonthChange) opts.onMonthChange(months[i]);
        return api;
      },
      getMonth: function () { return months[monthIdx]; },
      setWindow: function (wv) { win = String(wv) === '3' ? '3' : '1'; computeTotals(); applyMonth(null); return api; },
      setMyClinic: function (id) { myClinicId = id || null; markMine(); applyMonth(null); return api; },
      play: function () {
        if (playing) return api; playing = true; syncPlay();
        if (monthIdx >= nMonths - 1) api.setMonth(0);
        playTimer = setInterval(function () { if (monthIdx >= nMonths - 1) { api.pause(); return; } api.setMonth(monthIdx + 1); }, opts.playMs || 620);
        return api;
      },
      pause: function () { if (!playing) return api; playing = false; clearInterval(playTimer); syncPlay(); return api; },
      toggle: function () { return playing ? api.pause() : api.play(); },
      overview: function () {
        focusRegionId = null; selectedId = null; clearNeighbourArcs(); chip.style.display = 'none';
        setGoal(overviewView()); if (opts.onRegionFocus) opts.onRegionFocus(null); return api;
      },
      focusRegion: function (id) {
        var r = regionById[id]; if (!r) return api.overview();
        focusRegionId = id; selectedId = null; chip.style.display = ''; chipName.textContent = r.d.name;
        showTip(null);
        var dist = clamp(r.rad * 3.3 + 6.5, 9, 24) * Math.max(1, 1.45 / (camera.aspect || 1.6));
        setGoal({ x: r.x, y: 0.9, z: r.z + (showControls ? dist * 0.03 : 0), dist: dist, phi: 1.0, theta: 0.28 });
        if (opts.onRegionFocus) opts.onRegionFocus(r.d);
        return api;
      },
      flyToClinic: function (id) {
        var k = byId[id]; if (!k) return api;
        if (focusRegionId !== k.d.region) api.focusRegion(k.d.region);
        selectedId = id; addRing(k.g.position.x, k.g.position.z, theme === 'night' ? '#FFFFFF' : TEAL, 1.6, 1.1, 0);
        return api;
      },
      showHelpArc: function (fromId, toId, o) {
        var from = byId[fromId], to = byId[toId]; if (!from || !to || from === to) return api;
        o = o || {};
        if (from.d.region === to.d.region) { if (focusRegionId !== to.d.region) api.focusRegion(to.d.region); }
        else api.overview();
        helpArcs = helpArcs.filter(function (a) { if (a.from === from && a.to === to) { removeHelp(a); return false; } return true; });
        var tubeMat = new THREE.MeshBasicMaterial({ color: TERRACOTTA, transparent: true, opacity: 0.95 });
        var tube = new THREE.Mesh(new THREE.BufferGeometry(), tubeMat);
        var head = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
        var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: '#FFB08A', transparent: true, opacity: theme === 'night' ? 0.95 : 0.55, depthWrite: false, blending: theme === 'night' ? THREE.AdditiveBlending : THREE.NormalBlending }));
        var a = { from: from, to: to, tube: tube, tubeMat: tubeMat, head: head, glow: glow, t: 0, done: false, seed: Math.random(), arrivedLabel: o.arrivedLabel || 'Help arranged' };
        buildHelpGeometry(a); tube.geometry.setDrawRange(0, 0);
        arcGroup.add(tube); arcGroup.add(head); arcGroup.add(glow); helpArcs.push(a);
        showBanner((o.label ? esc(o.label) : 'Help on the way') + ' · ' + esc(from.d.clinic) + ' → ' + esc(to.d.clinic), 2400, 'is-help');
        return api;
      },
      clearHelpArcs: function () { helpArcs.forEach(removeHelp); helpArcs = []; return api; },
      demoHelp: function () {
        api.pause();
        var d = opts.demoHelp;
        if (d && byId[d.from] && byId[d.to] && (!focusRegionId || focusRegionId === byId[d.to].d.region)) return api.showHelpArc(d.from, d.to);
        var r = regionById[focusRegionId] || (myClinicId && regionById[byId[myClinicId].d.region]) || regions[0];
        var names = r.clinics.slice().sort(function (x, y) { return x.d.clinic < y.d.clinic ? -1 : 1; });
        var to = names.filter(function (k) { return k.status === 'busier'; })[0] || names[0];
        var from = names.filter(function (k) { return k !== to && k.status === 'quieter'; })[0] || names.filter(function (k) { return k !== to; })[0];
        return from ? api.showHelpArc(from.d.id, to.d.id) : api;
      },
      setTheme: function (t) { theme = t === 'night' ? 'night' : 'day'; applyTheme(); return api; },
      getTheme: function () { return theme; },
      resize: function () { w = 0; resize(); return api; },
      destroy: function () {
        destroyed = true; cancelAnimationFrame(raf); clearInterval(playTimer); clearTimeout(bannerTimer);
        if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
        window.removeEventListener('keydown', onKey);
        renderer.dispose(); if (root.parentNode) root.parentNode.removeChild(root);
      },
      element: root
    };
    function removeHelp(a) { arcGroup.remove(a.tube); arcGroup.remove(a.head); arcGroup.remove(a.glow); a.tube.geometry.dispose(); }
    function markMine() {
      clinics.forEach(function (k) {
        if (k.meRing) { k.g.remove(k.meRing); k.meRing = null; }
        if (k.d.id === myClinicId) {
          var m = new THREE.Mesh(new THREE.TorusGeometry(COL_R * 2.3, COL_R * 0.22, 10, 48, Math.PI * 1.7).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: TERRACOTTA, emissive: TERRACOTTA, emissiveIntensity: 0.35, roughness: 0.4 }));
          m.position.y = 0.09; k.g.add(m); k.meRing = m;
        }
      });
    }

    computeTotals(); markMine(); applyTheme(); syncPlay(); applyMonth(null);
    resize();
    if (opts.region) api.focusRegion(opts.region);
    else if (myClinicId && byId[myClinicId] && opts.startFocused !== false) api.focusRegion(byId[myClinicId].d.region);
    raf = requestAnimationFrame(frame);
    return api;
  }

  window.ClinicMap = { mount: mount, STATUS: STATUS };
})();
