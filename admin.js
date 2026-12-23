// Artopia owner dashboard: overview, bookings and schedule, backed by Firestore.
const V = '13.4.0', BASE = `https://www.gstatic.com/firebasejs/${V}/`;
const DEMO = new URLSearchParams(location.search).has('demo') && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const DAYS = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const DAY_ORDER = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };
// Weekly schedule: Monday to Thursday 8 to 10 PM; Friday to Sunday 1 to 3, 4 to 6 and 8 to 10 PM.
const SCHEDULE = { mon: [['20:00', '22:00']], tue: [['20:00', '22:00']], wed: [['20:00', '22:00']], thu: [['20:00', '22:00']],
  fri: [['13:00', '15:00'], ['16:00', '18:00'], ['20:00', '22:00']], sat: [['13:00', '15:00'], ['16:00', '18:00'], ['20:00', '22:00']], sun: [['13:00', '15:00'], ['16:00', '18:00'], ['20:00', '22:00']] };
const slotId = (day, start) => `${day}-${start.slice(0, 2)}`;
const DESIGNS = { tree: 'Tree on Canvas', snowman: 'Snowman on Canvas', 'lantern-tree': 'Lantern Tree on Canvas' };
const STATUS = { pending: 'Waiting', confirmed: 'Confirmed', cancelled: 'Cancelled' };
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const egp = n => `${Number(n || 0).toLocaleString('en-US')} EGP`;
const seats = b => Number(b.participants) || 1;
const paid = b => Number(b.deposit_amount ?? 340 * seats(b));
const due = b => Number(b.balance_amount ?? (Number(b.total_amount || 680 * seats(b)) - paid(b)));
const planText = b => (b.payment_plan === 'full' || (paid(b) && !due(b))) ? 'Paid in full' : '50% deposit';
const t12 = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}`; };
const ampm = t => Number(String(t || '0').split(':')[0]) >= 12 ? 'PM' : 'AM';
const slotTime = s => ampm(s.start_time) === ampm(s.end_time) ? `${t12(s.start_time)} to ${t12(s.end_time)} ${ampm(s.end_time)}` : `${t12(s.start_time)} ${ampm(s.start_time)} to ${t12(s.end_time)} ${ampm(s.end_time)}`;
const dateText = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
// Weeks run Monday to Sunday in Cairo. A slot's "booked" counts the week its last Sunday-night reset
// (week_start) began, and "booked_next" the week after; a booking's event_date says which week it is for.
const cairoDate = (at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
const isoAdd = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mondayOf = iso => isoAdd(iso, -((new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7));
const msOf = ts => ts?.toMillis ? ts.toMillis() : ts ? Number(ts) || 0 : 0;
const counterWeek = slot => msOf(slot.week_start) ? mondayOf(cairoDate(new Date(msOf(slot.week_start) + 3600e3))) : mondayOf(cairoDate());
const longDate = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : '';
const created = b => { const d = b.created_at?.toDate ? b.created_at.toDate() : b.created_at ? new Date(b.created_at) : null; return d ? d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''; };
const mailLink = (b) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.customer_email || '') ? `mailto:${b.customer_email}?subject=${encodeURIComponent('Your Artopia Christmas workshop booking')}` : '';

let fb = null, days = {}, slots = [], bookings = [], view = 'overview', statusFilter = '';

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200); }
function show(id) { ['loading', 'login', 'app'].forEach(x => $('#' + x).hidden = x !== id); }

async function init() {
  if (DEMO) return startDemo();
  try {
    const [appM, fsM, authM] = await Promise.all([import(BASE + 'firebase-app.js'), import(BASE + 'firebase-firestore.js'), import(BASE + 'firebase-auth.js')]);
    const app = appM.initializeApp(window.ARTOPIA_CONFIG.firebase);
    fb = { db: fsM.getFirestore(app), auth: authM.getAuth(app), fs: fsM, au: authM };
    authM.onAuthStateChanged(fb.auth, async user => {
      if (!user) return show('login');
      $('#who').textContent = user.email || '';
      try { await load(); show('app'); }
      catch (e) { console.error(e); await authM.signOut(fb.auth); loginError(e.code === 'permission-denied' ? 'This account does not have owner access.' : e.message); }
    });
  } catch (e) { console.error(e); show('login'); loginError('Could not reach the booking service. Check your connection and reload.'); }
}

function loginError(msg) { const el = $('#login-error'); el.textContent = msg; el.hidden = !msg; }

$('#login-form').addEventListener('submit', async e => {
  e.preventDefault(); loginError('');
  const f = new FormData(e.currentTarget), btn = e.currentTarget.querySelector('button');
  btn.disabled = true; btn.textContent = 'Signing in';
  try { await fb.au.signInWithEmailAndPassword(fb.auth, String(f.get('email')).trim(), String(f.get('password'))); }
  catch (err) { loginError(/invalid|wrong|not-found|credential/.test(err.code || '') ? 'Email or password is not correct.' : err.message); }
  btn.disabled = false; btn.textContent = 'Sign in';
});
$('#logout').onclick = async () => { if (DEMO) return location.reload(); await fb.au.signOut(fb.auth); };
$('#refresh').onclick = async () => { await load(); toast('Updated'); };

async function load() {
  if (DEMO) { render(); return; }
  const { collection, getDocs, query, orderBy } = fb.fs;
  const [daySnap, slotSnap, bookSnap] = await Promise.all([
    getDocs(collection(fb.db, 'days')), getDocs(collection(fb.db, 'slots')),
    getDocs(query(collection(fb.db, 'bookings'), orderBy('created_at', 'desc')))]);
  days = {}; daySnap.forEach(d => days[d.id] = d.data());
  if (!days.mon && await applySchedule(slotSnap)) return load();
  slots = slotSnap.docs.map(d => ({ ...d.data(), id: d.id, booked: Number(d.data().booked) || 0, booked_next: Number(d.data().booked_next) || 0 }))
    .sort((a, b) => (DAY_ORDER[a.day_code] || 9) - (DAY_ORDER[b.day_code] || 9) || String(a.start_time).localeCompare(String(b.start_time)));
  bookings = bookSnap.docs.map(d => ({ ...d.data(), id: d.id }));
  render();
}

// One-time move to the weekly schedule above. It runs on the first owner sign-in after this
// update (when there is no Monday yet): adds the missing days and time slots and closes the old
// slots that are not in the schedule. Bookings and seat counts are kept.
async function applySchedule(slotSnap) {
  const { writeBatch, doc } = fb.fs, batch = writeBatch(fb.db), existing = {};
  slotSnap.forEach(d => existing[d.id] = d.data());
  const wanted = new Set();
  Object.entries(SCHEDULE).forEach(([code, times]) => {
    batch.set(doc(fb.db, 'days', code), days[code] ? { day_name: DAYS[code] } : { day_name: DAYS[code], event_date: null, active: true }, { merge: true });
    times.forEach(([a, b]) => {
      const id = slotId(code, a); wanted.add(id);
      if (!existing[id]) batch.set(doc(fb.db, 'slots', id), { day_code: code, start_time: a, end_time: b, capacity: 12, booked: 0, active: true });
    });
  });
  Object.entries(existing).forEach(([id, s]) => { if (!wanted.has(id) && s.active !== false) batch.update(doc(fb.db, 'slots', id), { active: false }); });
  try { await batch.commit(); toast('Weekly schedule updated'); return true; }
  catch (e) { console.error('Schedule update failed', e); return false; }
}

function render() {
  $('#updated').textContent = 'Updated ' + new Date().toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
  const pending = bookings.filter(b => b.booking_status === 'pending').length;
  $('#pending-badge').textContent = pending; $('#pending-badge').hidden = !pending;
  renderOverview(); renderBookings(); renderSchedule();
}

function bookingWhen(b, s) { return b.event_date && s ? `${longDate(b.event_date)}, ${slotTime(s)}` : slotName(s); }
function slotName(s) { return s ? `${DAYS[s.day_code] || s.day_code}${days[s.day_code]?.event_date ? ' ' + dateText(days[s.day_code].event_date) : ''}, ${slotTime(s)}` : 'Unknown slot'; }

function renderOverview() {
  const live = bookings.filter(b => b.booking_status !== 'cancelled'), conf = bookings.filter(b => b.booking_status === 'confirmed');
  const pend = bookings.filter(b => b.booking_status === 'pending');
  const openSlots = slots.filter(s => s.active !== false && days[s.day_code]?.active !== false);
  const cap = openSlots.reduce((n, s) => n + (Number(s.capacity) || 0), 0), filled = openSlots.reduce((n, s) => n + s.booked, 0);
  const kpi = (label, value, note) => `<div class="kpi"><span>${label}</span><b>${value}</b>${note ? `<small>${note}</small>` : ''}</div>`;
  $('#kpis').innerHTML =
    kpi('Bookings', live.length, `${filled} guests`) +
    kpi('Waiting for review', pend.length, pend.length ? 'Check receipts' : 'All reviewed') +
    kpi('Seats filled this week', `${cap ? Math.round(filled / cap * 100) : 0}%`, `${filled} of ${cap}`) +
    kpi('Paid by InstaPay (confirmed)', egp(conf.reduce((n, b) => n + paid(b), 0)), `${egp(pend.reduce((n, b) => n + paid(b), 0))} waiting`) +
    kpi('To collect at the door', egp(conf.reduce((n, b) => n + due(b), 0)), 'From confirmed guests') +
    kpi('Expected revenue', egp(live.reduce((n, b) => n + Number(b.total_amount || 680 * seats(b)), 0)), 'Not cancelled');
  $('#slot-bars').innerHTML = slots.map(s => {
    const taken = s.booked, c = Number(s.capacity) || 0, pct = c ? Math.min(100, taken / c * 100) : 0;
    const closed = s.active === false || days[s.day_code]?.active === false;
    return `<div class="bar-row${closed ? ' closed' : ''}"><div class="bar-label"><span>${esc(slotName(s))}</span><b>${taken} / ${c}${closed ? ' (closed)' : ''}</b></div><div class="bar"><i style="width:${pct}%" class="${pct >= 100 ? 'full' : pct >= 75 ? 'high' : ''}"></i></div></div>`;
  }).join('') || '<p class="empty">No time slots yet. Add them in Schedule.</p>';
  $('#pending-list').innerHTML = pend.slice(0, 6).map(b => `<div class="mini-row"><div><b>${esc(b.customer_name)}</b><small>${esc(bookingWhen(b, slots.find(s => s.id === b.slot_id)))} · ${seats(b)} ${seats(b) > 1 ? 'people' : 'person'}</small></div><div class="mini-actions"><button class="btn btn-ghost btn-sm" data-receipt="${esc(b.id)}">Receipt</button><button class="btn btn-primary btn-sm" data-set="confirmed" data-id="${esc(b.id)}">Confirm</button></div></div>`).join('') || '<p class="empty">Nothing waiting. New bookings appear here.</p>';
  const byDesign = Object.keys(DESIGNS).map(k => [k, live.filter(b => b.product_id === k).reduce((n, b) => n + seats(b), 0)]), max = Math.max(1, ...byDesign.map(x => x[1]));
  $('#design-bars').innerHTML = byDesign.map(([k, n]) => `<div class="bar-row"><div class="bar-label"><span>${DESIGNS[k]}</span><b>${n}</b></div><div class="bar"><i style="width:${n / max * 100}%"></i></div></div>`).join('');
  bindActions($('#view-overview'));
}

function filtered() {
  const q = $('#search').value.trim().toLowerCase(), day = $('#f-day').value;
  return bookings.filter(b => (!statusFilter || b.booking_status === statusFilter)
    && (!day || slots.find(s => s.id === b.slot_id)?.day_code === day)
    && (!q || String(b.customer_name).toLowerCase().includes(q) || String(b.phone).replace(/\s/g, '').includes(q.replace(/\s/g, '')) || String(b.customer_email || '').toLowerCase().includes(q)));
}

function renderBookings() {
  const list = filtered();
  $('#result-count').textContent = `${list.length} booking${list.length === 1 ? '' : 's'}`;
  $('#rows').innerHTML = list.map(b => {
    const s = slots.find(x => x.id === b.slot_id), st = b.booking_status;
    const mail = mailLink(b);
    return `<tr>
      <td data-label="Customer"><b>${esc(b.customer_name)}</b><small>${esc(b.phone)}</small>${b.customer_email ? `<small>${esc(b.customer_email)}</small>` : ''}</td>
      <td data-label="Slot">${esc(bookingWhen(b, s))}</td>
      <td data-label="Design">${esc(DESIGNS[b.product_id] || b.product_id)}</td>
      <td data-label="People">${seats(b)}</td>
      <td data-label="Paid now">${egp(paid(b))}<small>${planText(b)}${due(b) ? `, ${egp(due(b))} at the door` : ''}</small></td>
      <td data-label="Booked on">${esc(created(b))}</td>
      <td data-label="Status"><span class="pill pill-${esc(st)}">${esc(STATUS[st] || st)}</span></td>
      <td class="row-actions"><button class="btn btn-ghost btn-sm" data-receipt="${esc(b.id)}">Receipt</button>${mail ? `<a class="btn btn-ghost btn-sm" href="${esc(mail)}">Email</a>` : ''}${st !== 'confirmed' ? `<button class="btn btn-primary btn-sm" data-set="confirmed" data-id="${esc(b.id)}">Confirm</button>` : ''}${st !== 'cancelled' ? `<button class="btn btn-danger btn-sm" data-set="cancelled" data-id="${esc(b.id)}">Cancel</button>` : ''}</td>
    </tr>`;
  }).join('') || `<tr class="empty-row"><td colspan="8"><p class="empty">${bookings.length ? 'No bookings match these filters.' : 'No bookings yet. They will appear here as soon as customers book.'}</p></td></tr>`;
  bindActions($('#view-bookings'));
}

function renderSchedule() {
  const used = id => bookings.some(b => b.slot_id === id);
  $('#schedule').innerHTML = Object.keys(DAYS).map(code => {
    const d = days[code] || {}, ds = slots.filter(s => s.day_code === code), open = d.active !== false;
    return `<div class="panel day-panel${open ? '' : ' closed'}">
      <div class="panel-head"><h2>${DAYS[code]}</h2>
        <label class="switch"><input type="checkbox" data-day-active="${code}" ${open ? 'checked' : ''}><span></span>${open ? 'Open' : 'Closed'}</label></div>
      <div class="slot-list">${ds.map(s => `<div class="slot-row">
        <div><b>${slotTime(s)}</b><small>${s.booked} of ${Number(s.capacity) || 0} seats booked this week${s.booked_next ? `, ${s.booked_next} next week` : ''}</small></div>
        <label class="switch"><input type="checkbox" data-slot-active="${esc(s.id)}" ${s.active !== false ? 'checked' : ''}><span></span>${s.active !== false ? 'Open' : 'Closed'}</label>
        <form class="inline-form" data-edit="${esc(s.id)}">
          <label>From<input type="time" name="a" value="${esc(s.start_time)}" required></label>
          <label>To<input type="time" name="b" value="${esc(s.end_time)}" required></label>
          <label>Seats<input type="number" name="c" min="${Math.max(s.booked, s.booked_next)}" max="200" value="${Number(s.capacity) || 0}" required></label>
          <button class="btn btn-ghost btn-sm" type="submit">Save</button>
          ${used(s.id) ? '' : `<button class="btn btn-danger btn-sm" type="button" data-remove="${esc(s.id)}">Remove</button>`}
        </form>
      </div>`).join('') || '<p class="empty">No time slots for this day yet.</p>'}</div>
      <form class="inline-form add-slot" data-add="${code}">
        <b class="add-title">Add a new time</b>
        <label>From<input type="time" name="a" required></label>
        <label>To<input type="time" name="b" required></label>
        <label>Seats<input type="number" name="c" min="1" max="200" value="12" required></label>
        <button class="btn btn-primary btn-sm" type="submit">Add time</button>
      </form>
    </div>`;
  }).join('');
  const times = f => { const v = new FormData(f); return { a: String(v.get('a') || '').slice(0, 5), b: String(v.get('b') || '').slice(0, 5), c: Number(v.get('c')) }; };
  const check = ({ a, b, c }) => !/^\d\d:\d\d$/.test(a) || !/^\d\d:\d\d$/.test(b) ? 'Please enter both times.' : b <= a ? 'The end time must be after the start time.' : !(c >= 1 && c <= 200 && Number.isInteger(c)) ? 'Seats must be a whole number from 1 to 200.' : '';
  $$('[data-day-active]').forEach(i => i.onchange = () => write(() => fb.fs.setDoc(fb.fs.doc(fb.db, 'days', i.dataset.dayActive), { day_name: DAYS[i.dataset.dayActive], active: i.checked }, { merge: true }), i.checked ? 'Day opened' : 'Day closed'));
  $$('[data-slot-active]').forEach(i => i.onchange = () => write(() => fb.fs.updateDoc(fb.fs.doc(fb.db, 'slots', i.dataset.slotActive), { active: i.checked }), i.checked ? 'Time slot opened' : 'Time slot closed'));
  $$('[data-edit]').forEach(f => f.onsubmit = e => {
    e.preventDefault(); const v = times(f), err = check(v); if (err) return toast(err);
    write(() => fb.fs.runTransaction(fb.db, async tx => {
      const ref = fb.fs.doc(fb.db, 'slots', f.dataset.edit), snap = await tx.get(ref), booked = Number(snap.data()?.booked) || 0, most = Math.max(booked, Number(snap.data()?.booked_next) || 0);
      if (v.c < most) throw new Error(`Seats cannot be lower than the ${most} already booked for one week.`);
      tx.update(ref, { start_time: v.a, end_time: v.b, capacity: v.c, booked });
    }), 'Time slot saved');
  });
  $$('[data-add]').forEach(f => f.onsubmit = e => {
    e.preventDefault(); const v = times(f), err = check(v), day = f.dataset.add; if (err) return toast(err);
    if (slots.some(s => s.day_code === day && s.start_time === v.a)) return toast(`${DAYS[day]} already has a time starting at ${t12(v.a)} ${ampm(v.a)}.`);
    const id = `${day}-${v.a.replace(':', '')}`;
    write(async () => {
      if (!days[day]) await fb.fs.setDoc(fb.fs.doc(fb.db, 'days', day), { day_name: DAYS[day], event_date: null, active: true });
      await fb.fs.setDoc(fb.fs.doc(fb.db, 'slots', id), { day_code: day, start_time: v.a, end_time: v.b, capacity: v.c, booked: 0, booked_next: 0, week_start: fb.fs.serverTimestamp(), active: true });
    }, 'Time added');
  });
  $$('[data-remove]').forEach(btn => btn.onclick = () => {
    if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'Tap again'; setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = 'Remove'; } }, 4000); return; }
    write(() => fb.fs.deleteDoc(fb.fs.doc(fb.db, 'slots', btn.dataset.remove)), 'Time removed');
  });
}

async function write(fn, msg) {
  if (DEMO) { toast(msg + ' (demo)'); return; }
  try { await fn(); toast(msg); } catch (e) { toast(e.message); }
  await load();
}

function bindActions(root) {
  root.querySelectorAll('[data-receipt]').forEach(b => b.onclick = () => openReceipt(b.dataset.receipt));
  root.querySelectorAll('[data-set]').forEach(b => b.onclick = async () => {
    const status = b.dataset.set;
    if (status === 'cancelled' && !b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = 'Cancel'; } }, 4000); return; }
    b.disabled = true;
    await write(() => setStatus(b.dataset.id, status), status === 'confirmed' ? 'Booking confirmed' : 'Booking cancelled');
  });
}

async function setStatus(id, status) {
  const { runTransaction, doc, serverTimestamp } = fb.fs;
  await runTransaction(fb.db, async tx => {
    const bRef = doc(fb.db, 'bookings', id), bSnap = await tx.get(bRef);
    if (!bSnap.exists()) throw new Error('Booking not found');
    const b = bSnap.data(), n = seats(b), sRef = doc(fb.db, 'slots', b.slot_id), sSnap = await tx.get(sRef), slot = sSnap.data() || {};
    // Which seat counter this booking uses: this week's, next week's, or none (its week is over).
    let field = null;
    if (b.event_date) { const wk = mondayOf(b.event_date), cw = counterWeek(slot); field = wk === cw ? 'booked' : wk === isoAdd(cw, 7) ? 'booked_next' : null; }
    else if (!msOf(slot.week_start) || msOf(b.created_at) >= msOf(slot.week_start)) field = 'booked';
    const count = field ? Number(slot[field]) || 0 : 0, wasLive = b.booking_status !== 'cancelled', isLive = status !== 'cancelled'; let next = count;
    if (field && wasLive && !isLive) next = Math.max(0, count - n);
    if (field && !wasLive && isLive) { if (count + n > (Number(slot.capacity) || 0)) throw new Error('No seats left in this time slot.'); next = count + n; }
    if (sSnap.exists() && next !== count) tx.update(sRef, { [field]: next });
    tx.update(bRef, { booking_status: status, payment_status: status, payment_confirmed_at: status === 'confirmed' ? serverTimestamp() : null });
  });
}

async function openReceipt(id) {
  try {
    let src = '';
    if (DEMO) src = 'assets/artopia-share.jpg';
    else { const snap = await fb.fs.getDoc(fb.fs.doc(fb.db, 'receipts', id)); if (!snap.exists()) return toast('No receipt found for this booking.'); src = snap.data().data; }
    const lb = $('#lightbox'); lb.querySelector('img').src = src; lb.hidden = false;
  } catch (e) { toast(e.message); }
}
$('#lightbox').onclick = e => { if (e.target.tagName !== 'IMG') $('#lightbox').hidden = true; };
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#lightbox').hidden = true; });

function go(v) {
  view = v;
  $$('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  ['overview', 'bookings', 'schedule'].forEach(x => $('#view-' + x).hidden = x !== v);
  $('#view-title').textContent = { overview: 'Overview', bookings: 'Bookings', schedule: 'Schedule' }[v];
  scrollTo({ top: 0 });
}
$$('[data-view]').forEach(b => b.onclick = () => go(b.dataset.view));
document.addEventListener('click', e => { const g = e.target.closest('[data-goto]'); if (!g) return; setStatusFilter(g.dataset.filter || ''); go(g.dataset.goto); });
function setStatusFilter(v) { statusFilter = v; $$('[data-status-filter]').forEach(c => c.classList.toggle('active', c.dataset.statusFilter === v)); renderBookings(); }
$$('[data-status-filter]').forEach(c => c.onclick = () => setStatusFilter(c.dataset.statusFilter));
$('#search').oninput = renderBookings; $('#f-day').onchange = renderBookings;

$('#export').onclick = () => {
  const head = ['Name', 'Phone', 'Email', 'Day', 'Date', 'Time', 'Design', 'People', 'Total EGP', 'Paid now EGP', 'Due at door EGP', 'Payment', 'Status', 'Booked on'];
  const rows = filtered().map(b => { const s = slots.find(x => x.id === b.slot_id) || {}; return [b.customer_name, b.phone, b.customer_email || '', DAYS[s.day_code] || '', b.event_date || days[s.day_code]?.event_date || '', s.start_time ? slotTime(s) : '', DESIGNS[b.product_id] || b.product_id, seats(b), b.total_amount, paid(b), due(b), planText(b), STATUS[b.booking_status] || b.booking_status, created(b)]; });
  const csv = [head, ...rows].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = `artopia-bookings-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
};

function startDemo() {
  days = Object.fromEntries(Object.keys(DAYS).map(d => [d, { day_name: DAYS[d], event_date: null, active: true }]));
  slots = Object.entries(SCHEDULE).flatMap(([d, times]) => times.map(([a, b]) => ({ id: slotId(d, a), day_code: d, start_time: a, end_time: b, capacity: 12, booked: 0, active: true })));
  const names = ['Mariam Adel', 'Nour Hassan', 'Salma Youssef', 'Omar Khaled', 'Farida Samir', 'Hana Mostafa', 'Youssef Ali'];
  bookings = names.map((n, i) => { const p = (i % 3) + 1; return { id: 'demo' + i, customer_name: n, phone: '0100' + (1234560 + i), customer_email: n.split(' ')[0].toLowerCase() + '@example.com', product_id: Object.keys(DESIGNS)[i % 3], slot_id: slots[(i * 2) % slots.length].id, participants: p, total_amount: 680 * p, payment_plan: i % 2 ? 'full' : 'deposit', deposit_amount: (i % 2 ? 680 : 340) * p, balance_amount: (i % 2 ? 0 : 340) * p, booking_status: ['pending', 'confirmed', 'confirmed', 'pending', 'cancelled', 'confirmed', 'pending'][i], created_at: new Date(Date.now() - i * 3600e3 * 5) }; });
  $('#who').textContent = 'demo@artopia'; render(); show('app');
}

init();
