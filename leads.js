/* Leads: possible bugs found in the news or in our own research (table public.leads). They are not bugs yet.
 * A reporter goes to the place and either files a real bug from the spot ("Verify here", which links the bug to
 * the lead and marks it verified on the server) or says nothing is there ("Not found", rpc lead_not_found).
 * Summaries are our own words with links to the source. Women's safety leads reach the admin only (RLS). */
const LD = { rows: [], filter: 'near' };
const LSRC = { doc: 'Our research', news: 'From the news' };
const LSTAT = { open: 'To check', verified: 'Verified', not_found: 'Not found', dismissed: 'Dropped' };
const LLOC = { exact: 'Exact spot', approx: 'Close to the spot', area: 'An area or a road', none: 'Not placed yet' };

async function openLeads() {
  show('scrLeads');
  $('#ldList').innerHTML = loaderHtml('Loading leads...');
  const { data, error } = await sb.from('leads').select('*').order('status').order('published_on', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).limit(300);
  if (error) { $('#ldList').innerHTML = `<div class="empty">${esc(error.message)}</div>`; return; }
  LD.rows = data || [];
  renderLeads();
}

function leadNear(l) {
  const p = typeof here !== 'undefined' && here ? here : (pin ? pin.getLatLng() : null);
  if (!p) return true;
  const ac = typeof acAt === 'function' ? acAt(p.lat, p.lng) : null;
  if (l.lat != null && l.lng != null) {
    const d = map.distance([p.lat, p.lng], [l.lat, l.lng]);
    if (d < 8000) return true;
    if (ac && typeof acAt === 'function' && acAt(l.lat, l.lng) === ac) return true;
    return false;
  }
  return !!(ac && (l.ac_nos || []).includes(ac));
}
function leadDist(l) {
  const p = typeof here !== 'undefined' && here ? here : null;
  if (!p || l.lat == null) return '';
  const d = map.distance([p.lat, p.lng], [l.lat, l.lng]);
  return d < 1000 ? `${Math.round(d / 10) * 10} m away` : `${(d / 1000).toFixed(1)} km away`;
}

function renderLeads() {
  const f = LD.filter;
  const list = LD.rows.filter(l => f === 'done' ? l.status !== 'open' : l.status === 'open' && (f === 'all' || leadNear(l)));
  const open = LD.rows.filter(l => l.status === 'open').length;
  $('#ldHead').innerHTML = `<p class="muted small">Possible bugs we found in the news or in our own research. None is confirmed on the ground. Go in daylight, with someone, and never confront anyone. If the problem is there, file a bug from the spot. ${open} open.</p>`;
  $('#ldList').innerHTML = list.length ? list.map(leadCard).join('') : `<div class="empty">${f === 'near' ? 'No open leads near you. Try All.' : 'Nothing here yet.'}</div>`;
  $('#ldList').querySelectorAll('[data-go]').forEach(b => b.onclick = () => leadVerify(b.dataset.go));
  $('#ldList').querySelectorAll('[data-nf]').forEach(b => b.onclick = () => leadNotFound(b.dataset.nf));
  $('#ldList').querySelectorAll('[data-map]').forEach(b => b.onclick = () => { const l = LD.rows.find(x => x.id === b.dataset.map); if (l && window.focusPlace) focusPlace(l.lat, l.lng, l.loc_quality === 'area' ? 15 : 17); });
}

function leadCard(l) {
  const cat = CATS.find(c => c.id === l.category) || CATS[CATS.length - 1];
  const src = (l.sources || []).map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(' · ');
  const when = l.checked_at ? new Date(l.checked_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';
  const dist = leadDist(l);
  return `<div class="card vcard lead">
    <div class="vtop"><span class="vkind">${cat.icon} ${esc(cat.name)} · ${LSRC[l.source] || l.source}</span><span class="vstat ${l.status === 'open' ? '' : l.status === 'verified' ? 'verified' : 'disputed'}">${LSTAT[l.status]}</span></div>
    <b class="vname">${esc(l.title)}</b>
    ${l.place ? `<div class="muted small">${esc(l.place)}</div>` : ''}
    <div class="muted small">${LLOC[l.loc_quality] || ''}${dist ? ' · ' + dist : ''}${l.ward_note ? ' · ' + esc(l.ward_note) : ''}</div>
    ${l.summary ? `<p class="small" style="margin:8px 0">${esc(l.summary)}</p>` : ''}
    ${l.report_status ? `<div class="small"><b>Source check:</b> ${esc(l.report_status)}</div>` : ''}
    ${l.office ? `<div class="small" style="margin-top:4px"><b>Office:</b> ${esc(l.office)}</div>` : ''}
    ${l.check_hint ? `<div class="ld-check small"><b>On the visit:</b> ${esc(l.check_hint)}</div>` : ''}
    ${l.caution ? `<div class="ld-caution small"><b>Careful:</b> ${esc(l.caution)}</div>` : ''}
    ${src ? `<div class="muted small" style="margin-top:6px">${src}</div>` : ''}
    ${l.status === 'open' ? `<div class="vacts">${l.lat != null ? `<button data-map="${l.id}">Map</button>` : ''}<button data-go="${l.id}" class="ld-go">It's there: file bug</button><button data-nf="${l.id}">Not found</button></div>`
      : `<div class="muted small" style="margin-top:8px">${LSTAT[l.status]}${when ? ' on ' + when : ''}${l.check_note ? ': ' + esc(l.check_note) : ''}${l.report_id ? ' · bug ' + esc(l.report_id) : ''}</div>`}
  </div>`;
}

// File a real bug from the spot, linked to this lead. The reporter writes what they see today, in their own words.
function leadVerify(id) {
  const l = LD.rows.find(x => x.id === id); if (!l) return;
  if (typeof reportBlocked === 'function' && reportBlocked()) return;
  if (pinShown) hidePin(); // the bug is filed from where the reporter stands, not from a pin
  newDraft({ gps: true });
  draft.leadId = l.id; draft.leadTitle = l.title;
  if (l.category) { draft.cat = l.category; draft.catManual = true; renderCats(); }
  show('scrForm');
  if (draft.mode === 'map' && !draft.placed) setTimeout(() => openPicker(), 150);
  renderLeadBanner();
}
function renderLeadBanner() {
  const b = $('#leadBanner'); if (!b) return;
  if (!draft || !draft.leadId) { b.hidden = true; b.innerHTML = ''; return; }
  b.hidden = false;
  b.innerHTML = `<b>Checking a lead:</b> ${esc(draft.leadTitle || '')}<br><span class="muted">Stand at the spot so the pin is exact. Describe what you see today, in your own words, and add a photo with a landmark in it.</span>`;
}

async function leadNotFound(id) {
  const l = LD.rows.find(x => x.id === id); if (!l) return;
  const v = await form('Not found there', [{ key: 'note', label: 'What did you see? (one line)', type: 'area', hint: 'For example: road relaid, drain cleared, could not find the spot' }], 'Save');
  if (!v || !v.note) return;
  const { error } = await sb.rpc('lead_not_found', { p_id: id, p_note: v.note });
  if (error) { toast(error.message); return; }
  toast('Saved. Thank you for checking.');
  openLeads();
}

(function () {
  const chip = $('#btnLeads'); if (chip) chip.onclick = () => openLeads();
  document.querySelectorAll('#ldTabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('#ldTabs button').forEach(x => x.classList.toggle('on', x === b));
    LD.filter = b.dataset.f; renderLeads();
  });
})();
window.openLeads = openLeads;
window.renderLeadBanner = renderLeadBanner;
