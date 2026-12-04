/* Government buildings on the map, shared by the app and the public site (deviantfoundation.com).
   Source: OpenStreetMap via Overpass, for the area on screen. Unverified: OSM is volunteer data, so every pin says where it came from.
   GOVMAP.TYPES     catalogue of office types by level, with which ones every district, taluk or neighbourhood should have
   GOVMAP.classify  tags -> type key (or null)
   GOVMAP.layer(map, opts)  -> { on(), off(), places() }  pins load at zoom >= opts.minZoom (default 14)
   No dependencies except Leaflet. Plain ES5 so the public site needs no build step. */
(function () {
  var LEVELS = [
    { k: 'state', n: 'State', d: 'Government of Tamil Nadu: the Secretariat at Fort St George and each department\'s head office in Chennai.' },
    { k: 'district', n: 'District', d: 'One of these in every district. Chromepet and Tambaram are in Chengalpattu district.' },
    { k: 'taluk', n: 'Revenue division and taluk', d: 'A district splits into revenue divisions, then taluks. Land records, certificates and registration happen here.' },
    { k: 'local', n: 'Local body', d: 'Corporation, municipality or panchayat, down to zones and wards. Roads, streetlights, drains, water and garbage.' },
    { k: 'service', n: 'Neighbourhood services', d: 'What every neighbourhood should have within reach.' }
  ];
  var TYPES = {
    collectorate: { n: 'District Collectorate', lv: 'district', c: '#f2c14e', l: 'C', d: 'The District Collector: the head of the district administration.' },
    policehq: { n: 'Police commissionerate or district police office', lv: 'district', c: '#3b82f6', l: 'P', d: 'Commissioner of Police in cities (Tambaram has its own), Superintendent of Police elsewhere.' },
    court: { n: 'Court', lv: 'district', c: '#a78bfa', l: 'J', d: 'District court in the headquarters; magistrate and munsif courts in the taluks.' },
    rto: { n: 'Regional Transport Office', lv: 'district', c: '#22d3ee', l: 'T', d: 'Driving licences, vehicle registration and permits.' },
    ghq: { n: 'Government hospital', lv: 'district', c: '#ef4444', l: 'H', d: 'A government headquarters hospital in every district; taluk hospitals below it.' },
    rdo: { n: 'Revenue Divisional Office', lv: 'taluk', c: '#f59e0b', l: 'R', d: 'The RDO: the revenue officer above the taluks.' },
    taluk: { n: 'Taluk office (Tahsildar)', lv: 'taluk', c: '#f59e0b', l: 'Tk', d: 'Certificates (community, income, nativity), land records, patta.' },
    registrar: { n: 'Registration office', lv: 'taluk', c: '#a3e635', l: 'Rg', d: 'Sub-Registrar: property deeds, marriages, encumbrance certificates.' },
    localbody: { n: 'Corporation, municipality or panchayat office', lv: 'local', c: '#ff6b4a', l: 'L', d: 'The local body\'s main, zone or ward office.' },
    vao: { n: 'Village Administrative Officer', lv: 'local', c: '#fb923c', l: 'V', d: 'The VAO: the first step for revenue certificates and land matters.' },
    police: { n: 'Police station', lv: 'service', c: '#3b82f6', l: 'P', d: 'Complaints and FIRs. Emergency: 112.' },
    fire: { n: 'Fire station', lv: 'service', c: '#f97316', l: 'F', d: 'Fire and rescue. Emergency: 101 or 112.' },
    post: { n: 'Post office', lv: 'service', c: '#e11d48', l: 'Po', d: 'India Post: mail, savings, Aadhaar updates at some branches.' },
    eb: { n: 'Electricity office (TNPDCL)', lv: 'service', c: '#facc15', l: 'E', d: 'Section office for power supply. Helpline: 94987 94987.' },
    ration: { n: 'Ration shop', lv: 'service', c: '#84cc16', l: 'Rs', d: 'Fair price shop under the public distribution system.' },
    health: { n: 'Government health centre', lv: 'service', c: '#ef4444', l: '+', d: 'Primary or urban health centre, or a government clinic.' },
    school: { n: 'Government school', lv: 'service', c: '#38bdf8', l: 'S', d: 'Government, corporation, municipal or panchayat union school.' },
    anganwadi: { n: 'Anganwadi', lv: 'service', c: '#f472b6', l: 'A', d: 'Child care and nutrition centre (ICDS).' },
    govt: { n: 'Other government office', lv: 'service', c: '#9a958c', l: 'G', d: 'Tagged as a government office on the map, type not known yet.' }
  };
  // which types we expect inside a neighbourhood (used to show what's not mapped yet)
  var EVERY_AREA = ['ration', 'vao', 'police', 'post', 'eb', 'health', 'school', 'anganwadi', 'localbody'];

  function rx(s) { return new RegExp(s, 'i'); }
  var NAME_RULES = [
    ['collectorate', rx('collector(ate)?\\b|collectorate')],
    ['rto', rx('\\brto\\b|regional transport|unit office.*transport')],
    ['rdo', rx('revenue divisional|\\brdo\\b')],
    ['taluk', rx('taluk office|tahsildar|tahsil|thasildar|taluk\\b')],
    ['registrar', rx('registrar|registration office|sub[- ]?reg')],
    ['vao', rx('\\bvao\\b|village administrative')],
    ['ration', rx('ration|fair price|\\bpds\\b|co-?op.*(store|society)|tncsc')],
    ['eb', rx('\\btneb\\b|tangedco|tnpdcl|electricity|\\beb office|\\beb section|assistant engineer.*o ?& ?m|power house|sub ?station')],
    ['policehq', rx('commissioner(ate)? of police|police commissioner|superintendent of police|\\bsp office')],
    ['anganwadi', rx('anganwadi|anganvadi|\\bicds\\b')],
    ['localbody', rx('corporation office|municipal office|municipality|zonal office|zone office|ward office|panchayat (union )?office|town panchayat|\\bpanchayat\\b')]
  ];
  var GOVT_NAME = rx('government|govt\\.?|\\bghs\\b|\\bghss\\b|\\bgh\\b|\\bphc\\b|\\buphc\\b|corporation|municipal|panchayat union|\\bpums\\b|\\bpups\\b|adi ?dravidar|primary health|urban health|esi\\b|chief minister');

  function classify(t) {
    t = t || {};
    var name = [t.name, t['name:en'], t.official_name, t.operator].filter(Boolean).join(' ');
    var a = t.amenity, g = t.government, off = t.office;
    if (a === 'police') return rx('commissioner|superintendent').test(name) ? 'policehq' : 'police';
    if (a === 'fire_station') return 'fire';
    if (a === 'post_office') return 'post';
    if (a === 'courthouse') return 'court';
    if (a === 'townhall') {
      for (var i = 0; i < NAME_RULES.length; i++) if (NAME_RULES[i][1].test(name) && /collectorate|taluk|rdo|vao|registrar/.test(NAME_RULES[i][0])) return NAME_RULES[i][0];
      return 'localbody';
    }
    if (a === 'hospital' || a === 'clinic' || a === 'doctors') return GOVT_NAME.test(name) || /government|state|public/i.test(t['operator:type'] || '') ? (a === 'hospital' && rx('headquarters|district|taluk|general hospital|\\bgh\\b').test(name) ? 'ghq' : 'health') : null;
    if (a === 'school') return GOVT_NAME.test(name) || /government|public/i.test(t['operator:type'] || '') ? 'school' : null;
    if (a === 'kindergarten') return rx('anganwadi|icds').test(name) ? 'anganwadi' : null;
    for (var j = 0; j < NAME_RULES.length; j++) if (NAME_RULES[j][1].test(name)) return NAME_RULES[j][0];
    if (g === 'register_office') return 'registrar';
    if (g === 'transportation') return 'rto';
    if (off === 'government' || g) return 'govt';
    return null;
  }

  var cache = {};
  // The main Overpass server is often overloaded (502/504); fall back to public mirrors. Only a JSON answer with elements counts.
  var ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  var good = 0;
  function post(q) {
    var order = ENDPOINTS.slice(good).concat(ENDPOINTS.slice(0, good)), i = 0;
    function next() {
      if (i >= order.length) return Promise.reject(new Error('overpass unavailable'));
      var u = order[i++];
      var ctl = window.AbortController ? new AbortController() : null, tm = ctl ? setTimeout(function () { ctl.abort(); }, 12000) : null;
      return fetch(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl ? ctl.signal : undefined })
        .then(function (r) { clearTimeout(tm); if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (j) { if (!j || !j.elements) throw new Error('no elements'); good = ENDPOINTS.indexOf(u); return j; })
        .catch(next);
    }
    return next();
  }
  function query(bounds) {
    var b = bounds.pad(0.15), bb = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(function (n) { return n.toFixed(3); }).join(',');
    if (cache[bb]) return cache[bb];
    // Kept light: name searches only run on objects that already carry a shop, office or building tag.
    var nameRx = 'ration|fair price|PDS|TNEB|TANGEDCO|TNPDCL|Electricity|VAO|Village Administrative|Taluk|Tahsildar|Collector|Registrar|RTO|Regional Transport|Anganwadi|Corporation|Zonal Office|Ward Office|Panchayat';
    var q = '[out:json][timeout:25];(' +
      'nwr["amenity"~"^(townhall|police|post_office|courthouse|fire_station)$"](' + bb + ');' +
      'nwr["office"="government"](' + bb + ');' +
      'nwr["government"](' + bb + ');' +
      'nwr["amenity"~"^(hospital|clinic|school|kindergarten)$"]["name"~"Government|Govt|GHS|GHSS|PHC|UPHC|Corporation|Municipal|Panchayat|Anganwadi|ICDS|Primary Health|Urban Health",i](' + bb + ');' +
      'nwr["shop"]["name"~"' + nameRx + '",i](' + bb + ');' +
      'nwr["office"]["name"~"' + nameRx + '",i](' + bb + ');' +
      'nwr["building"]["name"~"' + nameRx + '",i](' + bb + ');' +
      ');out center tags 500;';
    var p = post(q)
      .then(function (j) {
        var out = [];
        (j.elements || []).forEach(function (e) {
          var t = e.tags || {}, la = e.lat != null ? e.lat : e.center && e.center.lat, ln = e.lon != null ? e.lon : e.center && e.center.lon;
          if (la == null) return;
          var k = classify(t); if (!k) return;
          out.push({ id: e.type + '/' + e.id, type: k, la: la, ln: ln, name: t.name || t['name:en'] || TYPES[k].n, ta: t['name:ta'] || '',
            addr: [t['addr:housenumber'], t['addr:street'], t['addr:suburb'] || t['addr:city']].filter(Boolean).join(', '), phone: (t.phone || t['contact:phone'] || '').split(';')[0].trim() });
        });
        return out;
      });
    p.catch(function () { delete cache[bb]; });
    cache[bb] = p;
    return p;
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function icon(k) {
    var T = TYPES[k];
    return L.divIcon({ className: 'gov-pin', iconSize: [24, 24], iconAnchor: [12, 12], popupAnchor: [0, -12],
      html: '<span style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:' + T.c + ';color:#111;font:700 10px/1 Arial,sans-serif;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.5)">' + esc(T.l) + '</span>' });
  }
  function popup(x) {
    var T = TYPES[x.type];
    return '<div style="min-width:180px"><b>' + esc(x.name) + '</b>' + (x.ta && x.ta !== x.name ? '<div style="opacity:.75;font-size:12px">' + esc(x.ta) + '</div>' : '') +
      '<div style="font-size:12px;margin-top:4px">' + esc(T.n) + ' &middot; ' + esc(LEVELS.filter(function (l) { return l.k === T.lv; })[0].n) + '</div>' +
      (x.addr ? '<div style="font-size:12px">' + esc(x.addr) + '</div>' : '') +
      (x.phone ? '<div style="font-size:12px"><a href="tel:' + esc(x.phone.replace(/[^\d+]/g, '')) + '">' + esc(x.phone) + '</a> <span style="opacity:.7">from OpenStreetMap, unverified</span></div>' : '') +
      '<div style="font-size:11px;opacity:.7;margin-top:4px">From OpenStreetMap, not yet checked by us.</div>' +
      '<div style="margin-top:6px;font-size:12px"><a href="https://www.google.com/maps/dir/?api=1&destination=' + x.la + ',' + x.ln + '" target="_blank" rel="noopener">Directions</a></div></div>';
  }

  function layer(map, opts) {
    opts = opts || {};
    var minZoom = opts.minZoom || 14, group = L.layerGroup(), seen = {}, all = [], active = false, timer = null, filter = opts.filter || null, state = 'idle';
    function load() {
      if (!active) return;
      if (map.getZoom() < minZoom) { state = 'zoom'; if (opts.onStatus) opts.onStatus('zoom'); return; }
      state = 'loading'; if (opts.onStatus) opts.onStatus('loading');
      query(map.getBounds()).then(function (list) {
        list.forEach(function (x) {
          if (seen[x.id]) return;
          seen[x.id] = L.marker([x.la, x.ln], { icon: icon(x.type), title: x.name }).bindPopup(function () { return popup(x); }, { maxWidth: 260 });
          all.push(x);
          if (!filter || filter[x.type]) group.addLayer(seen[x.id]);
        });
        state = 'ok'; if (opts.onStatus) opts.onStatus('ok', all);
        if (opts.onPlaces) opts.onPlaces(all);
      }).catch(function () { state = 'error'; if (opts.onStatus) opts.onStatus('error'); if (opts.onPlaces) opts.onPlaces(all); });
    }
    function moved() { clearTimeout(timer); timer = setTimeout(load, 500); }
    return {
      on: function () { if (active) return; active = true; group.addTo(map); map.on('moveend', moved); load(); },
      off: function () { active = false; map.removeLayer(group); map.off('moveend', moved); },
      places: function () { return all.slice(); },
      setFilter: function (f) { filter = f; group.clearLayers(); all.forEach(function (x) { if (!filter || filter[x.type]) group.addLayer(seen[x.id]); }); },
      active: function () { return active; },
      state: function () { return state; },
      reload: load
    };
  }

  window.GOVMAP = { LEVELS: LEVELS, TYPES: TYPES, EVERY_AREA: EVERY_AREA, classify: classify, query: query, layer: layer };
})();
