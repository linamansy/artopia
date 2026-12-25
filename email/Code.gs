/**
 * Artopia booking emails (Google Apps Script).
 *
 * Every minute this script looks for new bookings in Firestore and sends:
 *   1. the owner an email with all the booking details and the InstaPay receipt attached;
 *   2. the customer an email with a copy of their booking (English and Arabic).
 * When the owner confirms a booking in the dashboard, the customer also gets a confirmation email.
 * Every Sunday at 11 PM (Cairo) it moves next week's seat counts into this week's (resetWeek).
 *
 * It runs under the Google account of whoever sets it up. That account must be an owner of the
 * Firebase project, and the emails are sent from it (shown as "Artopia").
 * Setup steps are in email/README.md.
 */

const PROJECT_ID = 'artopia-workshops';
// Who gets the "new booking" email. Leave empty to use the Google account running this script.
const OWNER_EMAIL = '';
const SITE = 'https://artopia-workshops.web.app';
const SENDER_NAME = 'Artopia';

// One-off collaboration evening held somewhere else. Bookings for this slot on this date get its
// name and venue in their emails. Keep in step with EVENT in app.js.
const EVENT = { slot_id: 'sun-1900', date: '2026-12-27', name: 'Artopia x SIP',
  venue: ['SIP Laketown, New Cairo', 'SIP Laketown، القاهرة الجديدة'] };
const VENUE = ['Maran Residence, Cairo', 'ماران ريزيدنس، القاهرة'];

const DESIGNS = {
  tree: ['Tree on Canvas', 'شجرة على لوحة'],
  snowman: ['Snowman on Canvas', 'رجل الثلج على لوحة'],
  'lantern-tree': ['Lantern Tree on Canvas', 'شجرة الفانوس على لوحة']
};
const DAYS = {
  mon: ['Monday', 'الاثنين'], tue: ['Tuesday', 'الثلاثاء'], wed: ['Wednesday', 'الأربعاء'], thu: ['Thursday', 'الخميس'],
  fri: ['Friday', 'الجمعة'], sat: ['Saturday', 'السبت'], sun: ['Sunday', 'الأحد']
};
const MONTHS = [['January', 'يناير'], ['February', 'فبراير'], ['March', 'مارس'], ['April', 'أبريل'], ['May', 'مايو'], ['June', 'يونيو'],
  ['July', 'يوليو'], ['August', 'أغسطس'], ['September', 'سبتمبر'], ['October', 'أكتوبر'], ['November', 'نوفمبر'], ['December', 'ديسمبر']];
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

/** Run this once by hand. It starts the every-minute check and sends you a test email. */
function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('checkBookings').timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger('resetWeek').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(23).nearMinute(5).create();
  const props = PropertiesService.getScriptProperties();
  const now = new Date().toISOString();
  if (!props.getProperty('lastNew')) props.setProperty('lastNew', now);
  if (!props.getProperty('lastConfirmed')) props.setProperty('lastConfirmed', now);
  runQuery_('bookings', 'created_at', now, 1); // fails here if this account cannot read Firestore
  MailApp.sendEmail({ to: ownerEmail_(), name: SENDER_NAME, subject: 'Artopia booking emails are on',
    htmlBody: '<p>Booking emails are set up. From now on you get an email for every new booking, and customers get a copy of theirs.</p>' });
  Logger.log('Done. Emails go to ' + ownerEmail_());
}

/**
 * Runs every Sunday night. Each time slot counts seats for two weeks: "booked" (this week) and
 * "booked_next" (bookings already made for next week). Next week's count becomes this week's,
 * and next week starts empty. A slot reset in the last 12 hours is skipped, so a second run does no harm.
 */
function resetWeek() {
  const now = new Date(), list = api_(`${BASE}/slots?pageSize=300`) || {};
  let done = 0;
  (list.documents || []).forEach(d => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const f = decode_(d.fields || {});
      if (f.week_start && now - new Date(f.week_start) < 12 * 3600e3) return;
      const url = `${d.name.replace(/^projects\/[^/]+\/databases\/\(default\)\/documents/, BASE)}` +
        '?updateMask.fieldPaths=booked&updateMask.fieldPaths=booked_next&updateMask.fieldPaths=week_start' +
        `&currentDocument.updateTime=${encodeURIComponent(d.updateTime)}`;
      try {
        api_(url, { fields: { booked: { integerValue: String(Number(f.booked_next) || 0) }, booked_next: { integerValue: '0' },
          week_start: { timestampValue: now.toISOString() } } }, 'patch');
        done++; return;
      } catch (e) {
        d = api_(`${BASE}/slots/${d.name.split('/').pop()}`); // someone booked at that moment: read it again and retry
        if (!d) return;
      }
    }
  });
  Logger.log('New week started for ' + done + ' time slots');
}

/** Runs every minute. */
function checkBookings() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    const props = PropertiesService.getScriptProperties();
    handle_(props, 'lastNew', 'created_at', b => { sendOwnerEmail_(b); sendCustomerEmail_(b, false); });
    handle_(props, 'lastConfirmed', 'payment_confirmed_at', b => { if (b.booking_status === 'confirmed') sendCustomerEmail_(b, true); });
  } finally {
    lock.releaseLock();
  }
}

function handle_(props, key, field, send) {
  const since = props.getProperty(key) || new Date().toISOString();
  const docs = runQuery_('bookings', field, since, 50);
  docs.forEach(d => {
    const b = decode_(d.fields);
    b.id = d.name.split('/').pop();
    try { send(b); } catch (e) { console.error('Email failed for booking ' + b.id + ': ' + e); }
    props.setProperty(key, b[field]); // move forward even if one email fails, so nothing is sent twice
  });
}

function sendOwnerEmail_(b) {
  const d = details_(b, 0);
  const rows = [
    ['Name', b.customer_name], ['Phone', b.phone], ['Email', b.customer_email || 'not given'],
    ['Design', d.design], ['People', b.participants], ['Day', d.day], ['Time', d.time], ['Venue', d.venue],
    ['Payment', b.payment_plan === 'full' ? 'Paid in full' : '50% deposit'],
    ['Paid by InstaPay', egp_(b.deposit_amount)], ['To pay at the workshop', egp_(b.balance_amount)],
    ['Total', egp_(b.total_amount)], ['Booking ID', b.id]
  ];
  const opts = {
    to: ownerEmail_(), name: SENDER_NAME,
    subject: `New booking: ${b.customer_name}, ${b.participants} ${b.participants > 1 ? 'people' : 'person'}, ${d.day} ${d.time}`,
    htmlBody: wrap_(`<h2 style="margin:0 0 12px">New booking</h2>${table_(rows)}
      <p>The InstaPay receipt is attached. Confirm or cancel it in the <a href="${SITE}/admin">owner dashboard</a>.</p>`)
  };
  if (b.customer_email) opts.replyTo = b.customer_email;
  const receipt = receipt_(b.id);
  if (receipt) opts.attachments = [receipt];
  MailApp.sendEmail(opts);
}

function sendCustomerEmail_(b, confirmed) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.customer_email || '')) return;
  const en = details_(b, 0), ar = details_(b, 1);
  const rowsEn = [['Design', en.design], ['Day', en.day], ['Time', en.time], ['Venue', en.venue], ['People', String(b.participants)],
    ['Paid by InstaPay', egp_(b.deposit_amount)], ['To pay at the workshop', egp_(b.balance_amount)]];
  const rowsAr = [['التصميم', ar.design], ['اليوم', ar.day], ['الوقت', ar.time], ['المكان', ar.venue], ['عدد الأشخاص', String(b.participants)],
    ['المبلغ المحوّل', egp_(b.deposit_amount)], ['المتبقي يوم الورشة', egp_(b.balance_amount)]];
  const introEn = confirmed
    ? `Hi ${esc_(b.customer_name)}, your payment is checked and your booking is confirmed. See you at the workshop!`
    : `Hi ${esc_(b.customer_name)}, thank you for booking with Artopia. Your seat is held. We'll check your InstaPay payment and email you again once your booking is confirmed.`;
  const introAr = confirmed
    ? `أهلاً ${esc_(b.customer_name)}، راجعنا الدفع وتم تأكيد حجزك. نراك في الورشة!`
    : `أهلاً ${esc_(b.customer_name)}، شكراً لحجزك مع أرتوبيا. مكانك محجوز. سنراجع تحويل إنستاباي ونرسل لك رسالة أخرى بعد تأكيد الحجز.`;
  const html = wrap_(`
    <h2 style="margin:0 0 12px">${confirmed ? 'Your booking is confirmed' : 'We received your booking'}</h2>
    <p>${introEn}</p>${table_(rowsEn)}
    <p style="color:#777;font-size:13px">Venue: ${en.venue}. Reply to this email if you have a question.</p>
    <hr style="border:0;border-top:1px solid #eee;margin:24px 0">
    <div dir="rtl" style="text-align:right">
      <h2 style="margin:0 0 12px">${confirmed ? 'تم تأكيد حجزك' : 'استلمنا حجزك'}</h2>
      <p>${introAr}</p>${table_(rowsAr, true)}
      <p style="color:#777;font-size:13px">المكان: ${ar.venue}. للاستفسار رد على هذه الرسالة.</p>
    </div>`);
  MailApp.sendEmail({
    to: b.customer_email, name: SENDER_NAME, replyTo: ownerEmail_(),
    subject: confirmed ? 'Your Artopia booking is confirmed' : 'Your Artopia booking',
    htmlBody: html
  });
}

/* ---------- helpers ---------- */

function ownerEmail_() { return OWNER_EMAIL || Session.getEffectiveUser().getEmail(); }

function details_(b, lang) {
  const slot = getDoc_('slots/' + b.slot_id) || {};
  const dayName = (DAYS[slot.day_code] || [slot.day_code || '', slot.day_code || ''])[lang];
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(b.event_date || '');
  const isEvent = b.slot_id === EVENT.slot_id && b.event_date === EVENT.date;
  return {
    venue: isEvent ? `${EVENT.name}, ${EVENT.venue[lang]}` : VENUE[lang],
    design: (DESIGNS[b.product_id] || [b.product_id, b.product_id])[lang],
    day: m ? `${dayName} ${Number(m[3])} ${MONTHS[Number(m[2]) - 1][lang]}` : dayName,
    time: slot.start_time ? `${t12_(slot.start_time)} to ${t12_(slot.end_time)}` : ''
  };
}

function t12_(t) { const [h, m] = String(t).split(':').map(Number); return `${h % 12 || 12}:${String(m || 0).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; }
function egp_(n) { return `${Number(n || 0).toLocaleString('en-US')} EGP`; }
function esc_(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function table_(rows, rtl) {
  return `<table style="border-collapse:collapse;margin:12px 0;font-size:15px">${rows.map(([k, v]) =>
    `<tr><td style="padding:6px 0;color:#777;${rtl ? 'padding-left' : 'padding-right'}:24px">${esc_(k)}</td><td style="padding:6px 0"><b>${esc_(v)}</b></td></tr>`).join('')}</table>`;
}
function wrap_(inner) {
  return `<div style="font-family:Georgia,'Times New Roman',serif;color:#2b2420;max-width:560px;margin:0 auto;padding:24px;line-height:1.55">
    <div style="letter-spacing:.2em;font-size:12px;color:#9a7b4f;margin-bottom:16px">ARTOPIA</div>${inner}</div>`;
}

function receipt_(id) {
  try {
    const r = getDoc_('receipts/' + id);
    const m = r && String(r.data).match(/^data:(image\/(jpeg|png|webp));base64,(.+)$/);
    if (!m) return null;
    return Utilities.newBlob(Utilities.base64Decode(m[3]), m[1], `instapay-receipt-${id}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`);
  } catch (e) { console.error('Receipt not attached: ' + e); return null; }
}

function api_(url, payload, method) {
  const res = UrlFetchApp.fetch(url, {
    method: method || (payload ? 'post' : 'get'), contentType: 'application/json', muteHttpExceptions: true,
    payload: payload ? JSON.stringify(payload) : undefined,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROJECT_ID }
  });
  const code = res.getResponseCode();
  if (code === 404) return null;
  if (code >= 300) throw new Error(`Firestore ${code}: ${res.getContentText().slice(0, 300)}`);
  return JSON.parse(res.getContentText());
}

function getDoc_(path) { const d = api_(`${BASE}/${path}`); return d ? decode_(d.fields) : null; }

function runQuery_(collection, field, sinceIso, limit) {
  const out = api_(`${BASE}:runQuery`, { structuredQuery: {
    from: [{ collectionId: collection }],
    where: { fieldFilter: { field: { fieldPath: field }, op: 'GREATER_THAN', value: { timestampValue: sinceIso } } },
    orderBy: [{ field: { fieldPath: field }, direction: 'ASCENDING' }],
    limit
  } }) || [];
  return out.filter(r => r.document).map(r => r.document);
}

function decode_(fields) {
  const o = {};
  Object.keys(fields || {}).forEach(k => o[k] = value_(fields[k]));
  return o;
}
function value_(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('mapValue' in v) return decode_(v.mapValue.fields);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(value_);
  return null;
}
