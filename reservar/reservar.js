// Reservar desde el link del profesional o negocio, con una cuenta de oppi.
// oppiapp.com/reservar/?p=usuario | ?pid=id | ?n=slug | ?nid=id — ?mis=1: mis reservas
// ?api=staging usa el backend de pruebas (en localhost, siempre).
(() => {
  const q = new URLSearchParams(location.search);
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const staging = q.get('api') === 'staging' || local;
  const API = staging
    ? 'https://solve-backend-staging-staging.up.railway.app/api'
    : 'https://solve-backend-production-4b92.up.railway.app/api';
  // Cliente web de Google (el mismo que valida el backend en /auth/google)
  const GOOGLE_CLIENT_ID = '301438091463-fir8ir3vagdg9rd76m4k27jv57ds2ipi.apps.googleusercontent.com';
  const KEY = staging ? 'oppi.web.session.staging' : 'oppi.web.session';
  const apiParam = q.get('api') === 'staging' ? 'api=staging&' : '';
  const app = document.getElementById('app');
  const MIN_LEAD_MIN = 30;
  const DAYS = 21;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const gs = (n) => n == null ? '' : 'Gs. ' + Math.round(n).toLocaleString('es-PY').replace(/,/g, '.');
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dayName = (d) => d.toLocaleDateString('es-PY', { weekday: 'short' }).replace('.', '');
  const longDate = (d) => d.toLocaleDateString('es-PY', { weekday: 'long', day: 'numeric', month: 'long' });
  const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const first = (name) => String(name || '').trim().split(/\s+/)[0];

  // ---------- Sesión ----------

  let session = null;
  try { session = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { /* modo privado */ }
  function saveSession(auth) {
    session = { token: auth.token, name: auth.fullName, email: auth.email };
    try { localStorage.setItem(KEY, JSON.stringify(session)); } catch (_) { /* modo privado */ }
  }
  function logout() {
    session = null;
    try { localStorage.removeItem(KEY); } catch (_) { /* modo privado */ }
  }

  async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (opts.auth && session) headers.Authorization = `Bearer ${session.token}`;
    const res = await fetch(API + path, { ...opts, headers });
    let body = null;
    try { body = await res.json(); } catch (_) { /* sin cuerpo */ }
    if (!res.ok) {
      if (opts.auth && res.status === 401) logout();
      const msg = body && (body.message || body.error);
      const generic = /^(Bad Request|Unauthorized|Conflict|Forbidden|Not Found|Internal Server Error)?$/;
      const err = new Error(msg && !generic.test(msg) ? msg
        : res.status === 401 && opts.auth ? 'Tu sesión venció. Volvé a entrar.'
        : 'No pudimos completar la acción. Probá de nuevo.');
      err.status = res.status;
      err.body = body;
      throw err;
    }
    return body;
  }

  const avatar = (url, name, square) => url
    ? `<img class="bk-avatar${square ? ' sq' : ''}" src="${esc(url)}" alt="">`
    : `<div class="bk-avatar${square ? ' sq' : ''}">${esc((name || '?').charAt(0).toUpperCase())}</div>`;

  function fatal(title, text) {
    app.innerHTML = `<div class="bk-card center"><h2 style="justify-content:center">${esc(title)}</h2>
      <p class="muted">${esc(text)}</p><a class="btn ghost" href="/">Ir a oppiapp.com</a></div>`;
  }

  // Medios de pago (mismos códigos que el backend). CARD agrupa crédito y débito.
  const PAY = { CARD: 'Tarjeta', QR: 'QR', CASH: 'Efectivo', TRANSFER: 'Transferencia', CARD_POS: 'Tarjeta en el local' };
  const PAY_SUB = {
    CARD: 'Crédito o débito, desde acá', QR: 'Desde la app de tu banco',
    CASH: 'En el lugar', TRANSFER: 'Te pasan los datos al confirmar', CARD_POS: 'Con el POS, el día del servicio',
  };
  const ALL_METHODS = ['CARD_CREDIT', 'CARD_DEBIT', 'QR', 'TRANSFER', 'CASH'];
  const OFFLINE = ['CASH', 'TRANSFER', 'CARD_POS'];
  const isCard = (m) => m === 'CARD_CREDIT' || m === 'CARD_DEBIT';

  // Tarjetas guardadas de la cuenta y el formulario para sumar una
  const wallet = { cards: null, loading: false, cardId: null, form: null, testMode: true };

  /** Opciones para elegir según lo que acepta quien atiende. Con "Al finalizar" no hay QR (no se cobra solo). */
  function payOptions(accepted, after) {
    const list = accepted && accepted.length ? accepted : ALL_METHODS;
    const out = [];
    if (list.some(isCard)) out.push('CARD');
    if (list.includes('QR') && !after) out.push('QR');
    OFFLINE.forEach((m) => { if (list.includes(m)) out.push(m); });
    return out;
  }

  async function loadCards() {
    if (!session || wallet.loading || wallet.cards) return;
    wallet.loading = true;
    // /config pide sesión: con MOCK los pagos se aprueban sin mover dinero real
    api('/config', { auth: true }).then((c) => { wallet.testMode = (c?.payments?.provider || 'MOCK') === 'MOCK'; rerender(); }).catch(() => {});
    try {
      wallet.cards = await api('/payments/cards', { auth: true });
      const def = wallet.cards.find((c) => c.isDefault) || wallet.cards[0];
      if (def && wallet.cardId == null) wallet.cardId = def.id;
    } catch (_) { wallet.cards = []; }
    wallet.loading = false;
    rerender();
  }

  const brandOf = (n) => /^4/.test(n) ? 'VISA' : /^(5[1-5]|2[2-7])/.test(n) ? 'MASTERCARD' : /^3[47]/.test(n) ? 'AMEX' : 'OTHER';
  const BRAND = { VISA: 'Visa', MASTERCARD: 'Mastercard', AMEX: 'Amex', OTHER: 'Tarjeta' };
  function luhn(n) {
    let sum = 0;
    for (let i = 0; i < n.length; i++) {
      let d = Number(n[n.length - 1 - i]);
      if (i % 2) { d *= 2; if (d > 9) d -= 9; }
      sum += d;
    }
    return n.length >= 13 && sum % 10 === 0;
  }

  /** Lista de tarjetas guardadas + "Agregar tarjeta". El número completo nunca sale del navegador. */
  function cardPicker(accepted) {
    if (!wallet.cards) return '<p class="muted">Cargando tus tarjetas…</p>';
    const list = accepted && accepted.length ? accepted : ALL_METHODS;
    const usable = wallet.cards.filter((c) => list.includes(c.kind));
    const f = wallet.form;
    const cards = usable.map((c) => `<button class="opt${wallet.cardId === c.id ? ' on' : ''}" data-card="${c.id}">
        <span><b>${esc(BRAND[c.brand] || 'Tarjeta')} •••• ${esc(c.last4)}</b>
        <small>${c.kind === 'CARD_DEBIT' ? 'Débito' : 'Crédito'}${c.expMonth ? ` · vence ${pad(c.expMonth)}/${String(c.expYear).slice(-2)}` : ''}</small></span></button>`).join('');
    const form = f ? `<div class="card-form">
        <label for="c-number">Número de tarjeta</label>
        <input id="c-number" inputmode="numeric" autocomplete="cc-number" placeholder="1234 5678 9012 3456" value="${esc(f.number)}">
        <div class="two"><div><label for="c-exp">Vencimiento</label>
        <input id="c-exp" inputmode="numeric" autocomplete="cc-exp" placeholder="MM/AA" value="${esc(f.exp)}"></div>
        <div><label for="c-cvc">CVC</label><input id="c-cvc" inputmode="numeric" autocomplete="cc-csc" placeholder="123" maxlength="4" value="${esc(f.cvc)}"></div></div>
        <label for="c-name">Nombre en la tarjeta</label>
        <input id="c-name" autocomplete="cc-name" value="${esc(f.name)}">
        <div class="chips">${['CARD_CREDIT', 'CARD_DEBIT'].filter((k) => list.includes(k)).map((k) =>
          `<button class="chip${f.kind === k ? ' on' : ''}" data-kind="${k}">${k === 'CARD_DEBIT' ? 'Débito' : 'Crédito'}</button>`).join('')}</div>
        ${f.error ? `<p class="err">${esc(f.error)}</p>` : ''}
        <button class="btn ghost" id="save-card"${f.busy ? ' disabled' : ''}>${f.busy ? 'Guardando…' : 'Guardar tarjeta'}</button>
        </div>` : `<button class="link add" id="add-card">+ Agregar tarjeta</button>`;
    const note = wallet.testMode
      ? '<p class="note">Modo de prueba: los pagos con tarjeta y QR se aprueban sin mover dinero real.</p>' : '';
    return cards + form + note;
  }

  async function saveCard() {
    const f = wallet.form;
    const number = f.number.replace(/\D/g, '');
    const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(f.exp.trim());
    const now = new Date();
    f.error = !luhn(number) ? 'Revisá el número de la tarjeta.'
      : !m || +m[1] < 1 || +m[1] > 12 ? 'Poné el vencimiento como MM/AA.'
      : (2000 + +m[2]) * 12 + +m[1] < now.getFullYear() * 12 + now.getMonth() + 1 ? 'La tarjeta está vencida.'
      : !/^\d{3,4}$/.test(f.cvc) ? 'Revisá el código de seguridad.'
      : f.name.trim().length < 3 ? 'Poné el nombre como figura en la tarjeta.' : null;
    if (f.error) return rerender();
    f.busy = true; rerender();
    try {
      // Con Bancard la tarjeta se carga en su formulario seguro y acá llega solo el token
      const card = await api('/payments/cards', { method: 'POST', auth: true, body: JSON.stringify({
        brand: brandOf(number), last4: number.slice(-4), kind: f.kind, holderName: f.name.trim(),
        expMonth: +m[1], expYear: 2000 + +m[2], makeDefault: true }) });
      wallet.cards = [card, ...(wallet.cards || []).map((c) => ({ ...c, isDefault: false }))];
      wallet.cardId = card.id;
      wallet.form = null;
    } catch (e) { f.error = e.message; f.busy = false; }
    rerender();
  }

  const selectedCard = () => wallet.cards?.find((c) => c.id === wallet.cardId);

  // ---------- Estado ----------

  const state = {
    kind: null, title: '', subtitle: '', image: null, back: null,
    services: [], location: 'EN_LOCAL', proAddress: null,
    service: null, offer: null, date: null, time: null,
    where: 'EN_LOCAL', slots: null, loadingSlots: false,
    pay: null, timing: 'NOW', debt: false, sending: false, error: null,
    form: { address: '', notes: '' },
    // Cuenta: LOGIN, SIGNUP, CODE (código del email), GOOGLE_NEW (completar el alta con Google)
    auth: { mode: 'SIGNUP', name: '', email: '', phone: '', password: '', code: '', emailToken: null,
      signupToken: null, picture: null, busy: false, error: null },
  };

  async function loadPro() {
    const pid = q.get('pid');
    const pro = pid ? await api(`/professionals/${encodeURIComponent(pid)}`)
      : await api(`/professionals/username/${encodeURIComponent(q.get('p'))}`);
    const services = await api(`/professionals/${pro.id}/services`);
    state.kind = 'PRO';
    state.title = pro.fullName;
    state.subtitle = [(pro.subcategories || []).slice(0, 2).join(' · ') || pro.category, pro.city].filter(Boolean).join(' · ');
    state.image = pro.profileImageUrl;
    state.location = pro.serviceLocation || 'EN_LOCAL';
    state.where = state.location === 'A_DOMICILIO' ? 'A_DOMICILIO' : 'EN_LOCAL';
    state.proAddress = pro.exactAddressHidden ? null : pro.address;
    state.services = services
      .filter((s) => s.active !== false && !s.businessName)
      .map((s) => ({
        id: s.id, name: s.name, price: s.price, durationMinutes: s.durationMinutes,
        offers: [{ professionalId: pro.id, serviceId: s.id, name: pro.fullName, image: pro.profileImageUrl,
          payments: pro.acceptedPaymentMethods }],
      }));
  }

  async function loadBusiness() {
    const nid = q.get('nid');
    const d = nid ? await api(`/businesses/${encodeURIComponent(nid)}`)
      : await api(`/businesses/by-slug/${encodeURIComponent(q.get('n'))}`);
    const team = Object.fromEntries((d.team || []).map((t) => [t.id, t]));
    state.kind = 'BUSINESS';
    state.title = d.card.name;
    state.subtitle = [d.card.categoryLabel, d.card.neighborhood].filter(Boolean).join(' · ');
    state.image = d.card.logoUrl;
    state.services = (d.services || []).map((s) => ({
      id: s.id, name: s.name, price: s.price, durationMinutes: s.durationMinutes,
      group: s.subcategoryLabel || 'Otros servicios',
      offers: (s.offers || []).filter((o) => team[o.professionalId]).map((o) => ({
        ...o, name: team[o.professionalId].fullName, image: team[o.professionalId].profileImageUrl,
        payments: team[o.professionalId].acceptedPaymentMethods,
      })),
    })).filter((s) => s.offers.length);
  }

  /** "Sin preferencia": cualquiera del equipo que haga el servicio. */
  const ANY = { any: true, name: 'Sin preferencia' };
  /** Quién atiende de verdad: con "sin preferencia", el que se sorteó para el horario. */
  const realOffer = () => (state.offer?.any ? state.assigned : state.offer);
  const offerKey = () => (state.offer?.any ? `any:${state.service?.id}` : state.offer?.serviceId);

  async function freeSlots(offer, service, date) {
    const r = await api(`/professionals/${offer.professionalId}/available-slots?date=${date}`
      + `&duration=${service.durationMinutes || 60}&serviceId=${offer.serviceId}`);
    const booked = new Set(r.bookedSlots || []);
    const min = new Date(Date.now() + MIN_LEAD_MIN * 60000);
    return (r.availableSlots || []).filter((t) => !booked.has(t))
      .filter((t) => new Date(`${date}T${t}:00`) >= min);
  }

  async function loadSlots() {
    const { offer, service, date } = state;
    if (!offer || !date) return;
    state.loadingSlots = true; state.slots = null; state.slotOffers = null; render();
    const key = `${offerKey()}|${date}`;
    try {
      if (offer.any) {
        // Horarios de todo el equipo; por cada horario, quiénes están libres
        const lists = await Promise.all(service.offers.map((o) => freeSlots(o, service, date).catch(() => [])));
        if (`${offerKey()}|${state.date}` !== key) return; // cambió mientras cargaba
        const byTime = {};
        lists.forEach((times, i) => times.forEach((t) => (byTime[t] = byTime[t] || []).push(service.offers[i])));
        state.slotOffers = byTime;
        state.slots = Object.keys(byTime).sort();
      } else {
        const slots = await freeSlots(offer, service, date);
        if (`${offerKey()}|${state.date}` !== key) return; // cambió mientras cargaba
        state.slots = slots;
      }
    } catch (e) {
      state.slots = [];
      state.error = e.message;
    }
    state.loadingSlots = false;
    render();
  }

  const bookingPays = () => payOptions(payments(), state.timing === 'AFTER');
  /** En un negocio todos cobran con los medios del negocio; si no, los de quien atiende. */
  const payments = () => (state.offer?.any ? state.service.offers[0].payments : state.offer?.payments);
  const currentPay = () => { const o = bookingPays(); return o.includes(state.pay) ? state.pay : o[0]; };
  const isOnline = (k) => k === 'CARD' || k === 'QR';

  function pickService(id) {
    state.service = state.services.find((s) => s.id === id);
    state.offer = state.service.offers.length === 1 ? state.service.offers[0] : null;
    state.time = null; state.slots = null; state.error = null;
    if (!state.date) state.date = ymd(new Date());
    render(); loadSlots();
    scrollTo(state.offer ? 'step-day' : 'step-who');
  }

  function pickOffer(i) {
    state.offer = i === 'any' ? ANY : state.service.offers[Number(i)];
    state.assigned = null;
    state.time = null; state.error = null; state.pay = null;
    render(); loadSlots(); scrollTo('step-day');
  }

  function pickDay(date) { state.date = date; state.time = null; state.error = null; render(); loadSlots(); }
  function pickTime(t) {
    state.time = t; state.error = null;
    if (state.offer?.any) {
      // Al azar entre los que están libres a esa hora
      const free = state.slotOffers?.[t] || [];
      state.assigned = free[Math.floor(Math.random() * free.length)] || null;
    }
    render(); scrollTo('step-you');
  }

  function scrollTo(id) {
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  function canSend() {
    const k = currentPay();
    return session && realOffer() && state.time && !state.sending && k
      && (k !== 'CARD' || selectedCard())
      && (state.where !== 'A_DOMICILIO' || state.form.address.trim().length >= 5);
  }

  async function send() {
    if (!canSend()) return;
    state.sending = true; state.error = null; state.debt = false; render();
    const k = currentPay();
    const card = k === 'CARD' ? selectedCard() : null;
    const method = card ? card.kind : k;
    // Efectivo, transferencia y POS se pagan en el lugar, al terminar
    const timing = isOnline(k) ? state.timing : 'AFTER';
    let b;
    try {
      b = await api('/bookings', {
        method: 'POST', auth: true,
        body: JSON.stringify({
          professionalId: realOffer().professionalId,
          serviceId: realOffer().serviceId,
          scheduledAt: `${state.date}T${state.time}:00`,
          notes: state.form.notes || null,
          channel: 'LINK',
          source: 'WEB',
          serviceLocation: state.kind === 'PRO' ? state.where : null,
          clientAddress: state.where === 'A_DOMICILIO' ? state.form.address : null,
          paymentMethod: method,
          paymentTiming: timing,
          // Al finalizar con tarjeta: esta tarjeta se cobra sola al terminar el servicio
          cardId: timing === 'AFTER' && card ? card.id : null,
        }),
      });
    } catch (e) {
      state.sending = false;
      state.error = e.status === 401 ? 'Tu sesión venció. Volvé a entrar.' : e.message;
      state.debt = e.status === 402;
      if (e.status === 409) { state.time = null; state.assigned = null; loadSlots(); }
      render();
      return;
    }
    history.pushState(null, '', `/reservar/?${apiParam}mis=1`);
    if (timing === 'NOW' && isOnline(k)) {
      // Pagar ahora: la reserva ya está; si el pago no pasa, se reintenta desde "Mis reservas"
      try {
        const pay = await api(`/payments/bookings/${b.id}/pay`, { method: 'POST', auth: true,
          body: JSON.stringify({ method, cardId: card?.id ?? null }) });
        if (pay.status === 'PENDING' && method === 'QR') return showQr(pay, b);
        return showMine(b.id);
      } catch (e) {
        return showMine(b.id, `La reserva quedó hecha pero el pago no pasó: ${e.message} Podés pagar acá abajo.`);
      }
    }
    showMine(b.id);
  }

  // ---------- Cuenta ----------

  /** El login también se usa desde "Mis reservas" (link del email). */
  const authRender = () => (view.inMine ? showMine() : render());

  async function authSubmit() {
    const a = state.auth;
    a.busy = true; a.error = null; authRender();
    try {
      if (a.mode === 'LOGIN') {
        if (!a.email.trim() || !a.password) throw new Error('Escribí tu email y tu contraseña.');
        saveSession(await api('/auth/login', { method: 'POST',
          body: JSON.stringify({ email: a.email.trim(), password: a.password }) })
          .catch((e) => { if (e.status === 401 || e.status === 403) e.message = 'Email o contraseña incorrectos.'; throw e; }));
      } else if (a.mode === 'SIGNUP') {
        if (a.name.trim().length < 2) throw new Error('Poné tu nombre y apellido.');
        const pw = passwordProblem(a.password);
        if (pw) throw new Error(pw);
        const r = await api('/auth/email/start', { method: 'POST', body: JSON.stringify({ email: a.email.trim() }) });
        if (!r.exempt) { a.mode = 'CODE'; a.busy = false; authRender(); return; }
        await register();
      } else if (a.mode === 'CODE') {
        const r = await api('/auth/email/confirm', { method: 'POST',
          body: JSON.stringify({ email: a.email.trim(), code: a.code.trim() }) });
        a.emailToken = r.emailToken;
        await register();
      } else if (a.mode === 'GOOGLE_NEW') {
        if (a.name.trim().length < 2) throw new Error('Poné tu nombre y apellido.');
        saveSession(await api('/auth/google/register', { method: 'POST', body: JSON.stringify({
          signupToken: a.signupToken, role: 'CLIENT', fullName: a.name.trim(),
          profileImageUrl: a.picture, phone: a.phone.trim() || null }) }));
      }
      a.password = ''; a.code = '';
    } catch (e) {
      a.error = e.message;
    }
    a.busy = false;
    authRender();
  }

  async function register() {
    const a = state.auth;
    saveSession(await api('/auth/register', { method: 'POST', body: JSON.stringify({
      fullName: a.name.trim(), email: a.email.trim(), password: a.password,
      phone: a.phone.trim() || null, role: 'CLIENT', emailToken: a.emailToken }) }));
  }

  /** Las mismas reglas que la app y el backend (PasswordPolicy). */
  function passwordProblem(p) {
    if (!p || p.length <= 6) return 'La contraseña debe tener más de 6 caracteres.';
    if (!/[A-Z]/.test(p)) return 'La contraseña debe tener al menos una mayúscula.';
    if (!/[^A-Za-z0-9]/.test(p)) return 'La contraseña debe tener al menos un símbolo.';
    return null;
  }

  async function onGoogle(resp) {
    const a = state.auth;
    a.busy = true; a.error = null; authRender();
    try {
      const r = await api('/auth/google', { method: 'POST', body: JSON.stringify({ idToken: resp.credential, role: 'CLIENT' }) });
      if (r.isNew) {
        Object.assign(a, { mode: 'GOOGLE_NEW', signupToken: r.signupToken, name: r.fullName || '',
          email: r.email, picture: r.profileImageUrl });
      } else {
        saveSession(r);
      }
    } catch (e) {
      a.error = e.message;
    }
    a.busy = false;
    authRender();
  }

  let googleReady = false;
  function mountGoogle() {
    const el = document.getElementById('g-btn');
    if (!el) return;
    if (!window.google?.accounts?.id) {
      if (!document.getElementById('gsi')) {
        const s = document.createElement('script');
        s.id = 'gsi'; s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
        s.onload = mountGoogle;
        document.head.appendChild(s);
      }
      return;
    }
    if (!googleReady) {
      google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onGoogle, ux_mode: 'popup' });
      googleReady = true;
    }
    google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with',
      width: Math.min(el.clientWidth || 320, 400), locale: 'es' });
  }

  function accountCard(n) {
    const a = state.auth;
    if (session) {
      return `<div class="acct"><span>Reservás como <b>${esc(session.name || session.email)}</b></span>
        <button class="link" id="logout">No soy yo</button></div>`;
    }
    const err = a.error ? `<p class="err">${esc(a.error)}</p>` : '';
    const busy = a.busy ? ' disabled' : '';
    if (a.mode === 'CODE') {
      return `<p class="muted">Te mandamos un código a <b>${esc(a.email)}</b>. Escribilo para crear tu cuenta.</p>
        <label for="a-code">Código</label><input id="a-code" inputmode="numeric" autocomplete="one-time-code" value="${esc(a.code)}">
        ${err}<button class="btn" id="auth"${busy}>${a.busy ? 'Creando tu cuenta…' : 'Crear cuenta'}</button>
        <button class="link" data-mode="SIGNUP">Cambiar el email</button>`;
    }
    if (a.mode === 'GOOGLE_NEW') {
      return `<p class="muted">Último paso para crear tu cuenta con <b>${esc(a.email)}</b>.</p>
        <label for="a-name">Nombre y apellido</label><input id="a-name" autocomplete="name" value="${esc(a.name)}">
        <label for="a-phone">Celular <span>· opcional</span></label>
        <input id="a-phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="0981 123 456" value="${esc(a.phone)}">
        ${err}<button class="btn" id="auth"${busy}>${a.busy ? 'Creando tu cuenta…' : 'Crear cuenta'}</button>`;
    }
    const signup = a.mode === 'SIGNUP';
    return `${n == null ? '' : `<p class="muted" style="margin-top:0">Para reservar necesitás una cuenta de oppi. Es gratis y la usás
        también en la app para ver tus reservas, chatear y recibir avisos.</p>`}
      <div class="tabs"><button class="tab${signup ? ' on' : ''}" data-mode="SIGNUP">Crear cuenta</button>
        <button class="tab${signup ? '' : ' on'}" data-mode="LOGIN">Ya tengo cuenta</button></div>
      <div id="g-btn" class="g-btn"></div>
      <div class="or"><span>o con tu email</span></div>
      ${signup ? `<label for="a-name">Nombre y apellido</label><input id="a-name" autocomplete="name" value="${esc(a.name)}">` : ''}
      <label for="a-email">Email</label><input id="a-email" type="email" autocomplete="email" value="${esc(a.email)}">
      ${signup ? `<label for="a-phone">Celular <span>· opcional</span></label>
        <input id="a-phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="0981 123 456" value="${esc(a.phone)}">` : ''}
      <label for="a-password">Contraseña ${signup ? '<span>· más de 6 caracteres, una mayúscula y un símbolo</span>' : ''}</label>
      <input id="a-password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" value="${esc(a.password)}">
      ${err}<button class="btn" id="auth"${busy}>${a.busy ? 'Un momento…' : signup ? 'Crear cuenta' : 'Entrar'}</button>
      ${signup ? '' : '<p class="muted" style="font-size:13px">¿Te olvidaste la contraseña? Recuperala desde la app de oppi.</p>'}`;
  }

  // ---------- Reservar ----------

  function render() {
    const s = state;
    const head = `<div class="bk-card"><div class="bk-head">${avatar(s.image, s.title, s.kind === 'BUSINESS')}
      <div><h1>${esc(s.title)}</h1><p>${esc(s.subtitle)}</p></div></div></div>`;

    let services = '';
    let group = null;
    for (const sv of s.services) {
      if (s.kind === 'BUSINESS' && sv.group !== group) { services += `<h3>${esc(sv.group)}</h3>`; group = sv.group; }
      services += `<button class="opt${s.service?.id === sv.id ? ' on' : ''}" data-service="${sv.id}">
        <span><b>${esc(sv.name)}</b><small>${sv.durationMinutes ? sv.durationMinutes + ' min' : ''}</small></span>
        <span class="pr">${gs(sv.price)}</span></button>`;
    }
    let html = head + `<div class="bk-card"><h2><span class="n">1</span>Elegí el servicio</h2>${services
      || '<p class="muted">Por ahora no hay servicios para reservar.</p>'}</div>`;

    const multi = s.service && s.service.offers.length > 1;
    if (multi) {
      html += `<div class="bk-card" id="step-who"><h2><span class="n">2</span>¿Con quién?</h2>
        <button class="opt${s.offer?.any ? ' on' : ''}" data-offer="any"><span class="who"><div class="bk-avatar any">✦</div>
        <span><b>Sin preferencia</b><small>Te asignamos a alguien libre en el horario que elijas</small></span></span></button>${s.service.offers.map((o, i) =>
        `<button class="opt${s.offer === o ? ' on' : ''}" data-offer="${i}"><span class="who">${avatar(o.image, o.name)}
        <span><b>${esc(o.name)}</b><small>${esc(o.branchName || '')}</small></span></span></button>`).join('')}</div>`;
    }

    if (s.offer) {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      let days = '';
      for (let i = 0; i < DAYS; i++) {
        const d = new Date(today); d.setDate(today.getDate() + i);
        const v = ymd(d);
        days += `<button class="day${s.date === v ? ' on' : ''}" data-day="${v}">
          <small>${i === 0 ? 'hoy' : i === 1 ? 'mañana' : esc(dayName(d))}</small><b>${d.getDate()}</b></button>`;
      }
      let slots = '';
      if (s.loadingSlots) slots = '<p class="muted">Buscando horarios…</p>';
      else if (s.slots && !s.slots.length) slots = '<p class="muted">No hay horarios libres este día. Probá con otro.</p>';
      else if (s.slots) slots = `<div class="slots">${s.slots.map((t) =>
        `<button class="slot${s.time === t ? ' on' : ''}" data-time="${t}">${t}</button>`).join('')}</div>`;
      html += `<div class="bk-card" id="step-day"><h2><span class="n">${multi ? 3 : 2}</span>Elegí el día y el horario</h2>
        <div class="days">${days}</div>${slots}</div>`;
    }

    if (s.time) {
      const f = s.form;
      const where = s.kind === 'PRO' && s.location === 'AMBAS'
        ? `<label>¿Dónde?</label>
           <button class="opt${s.where === 'EN_LOCAL' ? ' on' : ''}" data-where="EN_LOCAL"><span><b>En su espacio</b>
           <small>${esc(s.proAddress || 'Te pasa la dirección al confirmar')}</small></span></button>
           <button class="opt${s.where === 'A_DOMICILIO' ? ' on' : ''}" data-where="A_DOMICILIO"><span><b>A domicilio</b>
           <small>Va a tu casa</small></span></button>` : '';
      const address = s.where === 'A_DOMICILIO'
        ? `<label for="f-address">Dirección</label><input id="f-address" autocomplete="street-address"
           placeholder="Calle, número y barrio" value="${esc(f.address)}">` : '';
      if (session) loadCards();
      const all = payOptions(payments(), false);
      const hasOnline = all.some(isOnline);
      const k = currentPay();
      const timing = hasOnline ? `<label>¿Cuándo pagás?</label><div class="seg">
          <button class="${s.timing === 'NOW' ? 'on' : ''}" data-timing="NOW">Pagar ahora</button>
          <button class="${s.timing === 'AFTER' ? 'on' : ''}" data-timing="AFTER">Al finalizar</button></div>` : '';
      const pays = bookingPays();
      const pay = `<label>¿Cómo pagás?</label>${pays.map((m) => `<button class="opt${k === m ? ' on' : ''}" data-pay="${m}">
          <span><b>${PAY[m]}</b><small>${PAY_SUB[m]}</small></span></button>${
          m === 'CARD' && k === 'CARD' ? `<div class="cards">${cardPicker(payments())}</div>` : ''}`).join('')}
        <p class="muted" style="font-size:13px;margin:6px 0 0">${
          k === 'CARD' && s.timing === 'AFTER' ? 'No se cobra nada ahora. Al terminar el servicio se cobra solo de esta tarjeta, con lo que se haya sumado.'
          : isOnline(k) ? 'Se cobra al reservar. Si cancelás a tiempo, te lo devolvemos.'
          : 'Pagás en el lugar, al terminar el servicio.'}</p>`;
      const payText = !k ? '' : k === 'CARD'
        ? `${selectedCard() ? `${BRAND[selectedCard().brand] || 'Tarjeta'} •••• ${selectedCard().last4}` : 'Tarjeta'}${s.timing === 'AFTER' ? ', al terminar' : ', ahora'}`
        : k === 'QR' ? 'QR, ahora' : `${PAY[k]}, en el lugar`;
      const who = realOffer();
      const place = s.kind === 'BUSINESS'
        ? [who?.branchName, who?.branchAddress].filter(Boolean).join(' · ')
        : s.where === 'A_DOMICILIO' ? 'A domicilio' : (s.proAddress || 'En su espacio');
      const d = new Date(`${s.date}T${s.time}:00`);
      const n = multi ? 4 : 3;
      html += `<div class="bk-card" id="step-you"><h2><span class="n">${n}</span>${session ? 'Confirmá tu reserva' : 'Entrá a tu cuenta'}</h2>
        ${accountCard(n)}
        ${session ? `${where}${address}${timing}${pay}
        <label for="f-notes">Algo que quieras aclarar <span>· opcional</span></label>
        <textarea id="f-notes" maxlength="500">${esc(f.notes)}</textarea>` : ''}
        <div class="sum">
          <div><span>Servicio</span><b>${esc(s.service.name)}</b></div>
          <div><span>Con</span><b>${esc(who?.name || s.offer.name)}${s.offer.any ? ' <small class="muted">· sin preferencia</small>' : ''}</b></div>
          <div><span>Cuándo</span><b>${esc(longDate(d))}, ${s.time}</b></div>
          ${place ? `<div><span>Dónde</span><b style="text-align:right">${esc(place)}</b></div>` : ''}
          ${session && payText ? `<div><span>Pago</span><b>${esc(payText)}</b></div>` : ''}
          <div><span>Total</span><b>${gs(s.service.price)}</b></div>
        </div>
        ${session ? `${s.error ? `<p class="err">${esc(s.error)}</p>` : ''}
        ${s.debt ? `<a class="btn ghost" href="/reservar/?${apiParam}mis=1" style="margin-bottom:10px">Ver lo que tenés para pagar</a>` : ''}
        <button class="btn" id="send"${canSend() ? '' : ' disabled'}>${s.sending ? 'Reservando…' : k && isOnline(k) && s.timing === 'NOW' ? `Reservar y pagar ${gs(s.service.price)}` : 'Reservar'}</button>` : ''}
        <p class="muted" style="font-size:12px">Al ${session ? 'reservar' : 'crear tu cuenta'} aceptás los
        <a href="/terminos/">términos</a> y la <a href="/privacidad/">política de privacidad</a> de oppi.</p></div>`;
    } else if (s.error) {
      html += `<div class="bk-card"><p class="err">${esc(s.error)}</p></div>`;
    }

    paint(html);
    mountGoogle();
  }

  function paint(html) {
    // Conserva el foco y el cursor mientras se escribe
    const active = document.activeElement?.id;
    const caret = active && document.activeElement.selectionStart;
    app.innerHTML = html;
    if (active && document.getElementById(active)) {
      const el = document.getElementById(active);
      el.focus();
      try { el.setSelectionRange(caret, caret); } catch (_) { /* no es texto */ }
    }
  }

  /** Vuelve a dibujar la vista que esté abierta. */
  function rerender() {
    if (view.qr) renderQr();
    else if (view.pay) renderPay();
    else if (!view.inMine && state.kind != null) render();
  }

  // ---------- Mis reservas ----------

  // Por statusCode (status viene traducido): [texto, clase, sigue abierta]
  const STATUS = {
    PENDING: ['Esperando confirmación', 'PENDING', true], CONFIRMED: ['Confirmada', 'CONFIRMED', true],
    COMPLETED: ['Completada', 'COMPLETED'], CANCELLED: ['Cancelada', 'CANCELLED'],
    EXPIRED: ['Vencida', 'EXPIRED'], UNDER_REVIEW: ['En revisión', 'PENDING'],
  };
  const codeOf = (b) => b.statusCode || b.status;
  /** Servicio terminado sin pagar (ej. rebotó la tarjeta): no puede volver a reservar hasta pagarlo. */
  const isDebt = (b) => b.paymentOverdue === true;
  /** Eligió pagar ahora con tarjeta o QR y el pago no se completó. */
  const owesNow = (b) => STATUS[codeOf(b)]?.[2] && b.paymentTiming !== 'AFTER' && b.paymentStatus !== 'PAID'
    && b.balanceDue > 0 && !OFFLINE.includes(b.paymentMethod);

  const view = { pay: null, qr: null, mine: [], inMine: false };

  /** Link para guardarse la reserva en WhatsApp (se elige a quién: "Yo" o cualquier chat). */
  function waLink(b) {
    const d = new Date(b.scheduledAt);
    const place = [b.businessName, b.branchName].filter(Boolean).join(' · ');
    const from = ['n', 'p', 'nid', 'pid'].filter((k) => q.get(k)).map((k) => `${k}=${encodeURIComponent(q.get(k))}&`).join('');
    const text = `Mi reserva en oppi: ${b.serviceName} con ${b.professionalName}, ${longDate(d)} a las ${hhmm(d)}`
      + `${place ? ` en ${place}` : ''}. Para verla o cancelarla: ${location.origin}/reservar/?${apiParam}${from}mis=1`;
    return 'https://wa.me/?text=' + encodeURIComponent(text);
  }

  async function showMine(justBookedId, notice) {
    view.pay = null; view.qr = null; view.inMine = true;
    if (!session) {
      // Llegó por el link del email: entra acá mismo con la cuenta con la que reservó
      if (!state.auth.mineShown) { state.auth.mineShown = true; if (state.auth.mode === 'SIGNUP') state.auth.mode = 'LOGIN'; }
      app.innerHTML = `<div class="bk-card"><h2>Tus reservas</h2>
        <p class="muted" style="margin-top:0">Entrá con la cuenta con la que reservaste para ver el estado de tus
        reservas o cancelarlas.</p>${accountCard(null)}</div>`;
      mountGoogle();
      return;
    }
    app.innerHTML = '<div class="bk-card bk-loading">Cargando tus reservas…</div>';
    let list;
    try { list = await api('/bookings/my', { auth: true }); } catch (e) {
      if (!session) return showMine();
      return fatal('No pudimos cargar tus reservas', e.message);
    }
    const now = Date.now();
    view.mine = list;
    const debts = list.filter(isDebt);
    const upcoming = list.filter((b) => STATUS[codeOf(b)]?.[2] && new Date(b.scheduledAt) > now)
      .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
    const justB = justBookedId ? list.find((b) => b.id === justBookedId) : null;
    const just = justBookedId ? `<div class="bk-card center"><div class="done-ic">✓</div>
      <h2 style="justify-content:center">¡Reserva enviada!</h2>
      <p class="muted">Te mandamos los datos a <b>${esc(session.email)}</b> y te avisamos por email cuando la confirmen.
      El día anterior te llega un recordatorio.</p>
      ${justB ? `<a class="btn ghost wa" href="${esc(waLink(justB))}" target="_blank" rel="noopener">Enviármela por WhatsApp</a>` : ''}</div>` : '';
    const cards = upcoming.map((b) => {
      const d = new Date(b.scheduledAt);
      const [label, cls] = STATUS[codeOf(b)] || [b.status, 'PENDING'];
      const paid = b.paymentStatus === 'PAID' && !(b.balanceDue > 0);
      const place = [b.businessName, b.branchName].filter(Boolean).join(' · ');
      return `<div class="bk-card${b.id === justBookedId ? ' hl' : ''}">
        <div class="mine-top"><b>${esc(b.serviceName)}</b><span class="status ${cls}">${esc(label)}</span></div>
        <div class="sum" style="border:0;margin:6px 0 0;padding:0">
          <div><span>Con</span><b>${esc(b.professionalName)}</b></div>
          <div><span>Cuándo</span><b>${esc(longDate(d))}, ${hhmm(d)}</b></div>
          ${place ? `<div><span>Dónde</span><b style="text-align:right">${esc(place)}</b></div>` : ''}
          <div><span>Total</span><b>${gs(b.totalPrice)}</b></div>
          <div><span>Pago</span><b>${esc(payLabel(b, paid))}</b></div>
        </div>
        ${owesNow(b) ? `<button class="btn" data-paynow="${b.id}">Pagar ${gs(b.balanceDue)}</button>` : ''}
        <button class="btn danger" data-cancel="${b.id}">Cancelar reserva</button>
        <p class="err" id="err-${b.id}" hidden></p></div>`;
    }).join('');
    const debtCards = debts.map((b) => `<div class="bk-card debt">
        <div class="mine-top"><b>${esc(b.serviceName)}</b><span class="status CANCELLED">Sin pagar</span></div>
        <p class="muted" style="margin:8px 0 0">Con ${esc(b.professionalName)}, ${esc(longDate(new Date(b.scheduledAt)))}.
        Hasta pagarlo no podés hacer otra reserva.</p>
        <button class="btn" data-paynow="${b.id}">Pagar ${gs(b.balanceDue)}</button>
        <p class="muted" style="font-size:13px;margin:8px 0 0">¿Le pagaste en el local? Pedile que lo marque como cobrado en su app.</p></div>`).join('');
    app.innerHTML = just + (notice ? `<div class="bk-card"><p class="err" style="margin:0">${esc(notice)}</p></div>` : '')
      + debtCards + `<div class="bk-card"><div class="acct" style="margin:0"><span>Tus próximas reservas · <b>${esc(session.name || session.email)}</b></span>
        <button class="link" id="logout">Salir</button></div></div>`
      + (cards || '<div class="bk-card center"><p class="muted" style="margin:0">No tenés reservas próximas.</p></div>')
      + `<div class="bk-card center"><b>Seguí tu reserva desde la app</b>
      <p class="muted">Con oppi ves tus reservas, chateás con quien te atiende y te avisamos cuando la confirman.
      Entrá con la misma cuenta.</p><a class="btn ghost" href="/">Conocé oppi</a></div>`;
  }

  function payLabel(b, paid) {
    const m = b.paymentMethod;
    const name = isCard(m) ? (b.paymentTiming === 'AFTER' ? 'Tarjeta, se cobra al terminar' : 'Tarjeta')
      : m === 'QR' ? 'QR' : m === 'CARD_POS' ? 'Tarjeta en el local' : m === 'TRANSFER' ? 'Transferencia' : m === 'CASH' ? 'Efectivo' : 'A elegir';
    if (paid) return `${name} · pagado`;
    if (OFFLINE.includes(m)) return `${name}, en el lugar`;
    return owesNow(b) ? `${name} · falta pagar` : name;
  }

  // ---------- Pagar una reserva (pendiente o un servicio que quedó sin pagar) ----------

  function openPay(id) {
    const b = view.mine.find((x) => x.id === id);
    if (!b) return;
    const opts = payOptions(b.acceptedPaymentMethods, false).filter(isOnline);
    view.pay = { booking: b, method: opts[0], error: null, busy: false };
    loadCards();
    renderPay();
    scrollTo('app');
  }

  function renderPay() {
    const v = view.pay;
    const b = v.booking;
    const opts = payOptions(b.acceptedPaymentMethods, false).filter(isOnline);
    const ready = v.method === 'QR' || (v.method === 'CARD' && selectedCard());
    paint(`<div class="bk-card"><h2>Pagar ${esc(b.serviceName)}</h2>
      <p class="muted" style="margin:0">Con ${esc(b.professionalName)} · ${esc(longDate(new Date(b.scheduledAt)))}</p>
      <div class="sum"><div><span>A pagar</span><b>${gs(b.balanceDue)}</b></div></div>
      ${opts.length ? `<label>¿Cómo pagás?</label>${opts.map((m) => `<button class="opt${v.method === m ? ' on' : ''}" data-paymethod="${m}">
        <span><b>${PAY[m]}</b><small>${PAY_SUB[m]}</small></span></button>${
        m === 'CARD' && v.method === 'CARD' ? `<div class="cards">${cardPicker(b.acceptedPaymentMethods)}</div>` : ''}`).join('')}
      ${v.error ? `<p class="err">${esc(v.error)}</p>` : ''}
      <button class="btn" id="pay-go"${ready && !v.busy ? '' : ' disabled'}>${v.busy ? 'Pagando…' : `Pagar ${gs(b.balanceDue)}`}</button>
      <p class="muted" style="font-size:13px">También podés pagar en el local: pedile que lo marque como cobrado en su app.</p>`
      : '<p class="muted">Quien te atiende no cobra con tarjeta ni QR. Pagale en el local y pedile que lo marque como cobrado en su app.</p>'}
      <button class="link" id="pay-back">Volver a mis reservas</button></div>`);
  }

  async function payGo() {
    const v = view.pay;
    const card = v.method === 'CARD' ? selectedCard() : null;
    v.busy = true; v.error = null; renderPay();
    try {
      const pay = await api(`/payments/bookings/${v.booking.id}/pay`, { method: 'POST', auth: true,
        body: JSON.stringify({ method: card ? card.kind : 'QR', cardId: card?.id ?? null }) });
      if (pay.status === 'PENDING' && pay.method === 'QR') return showQr(pay, v.booking);
      return showMine(null, null).then(() => toast('¡Listo! Pagaste ' + gs(pay.amount) + '.'));
    } catch (e) {
      v.busy = false;
      v.error = e.status === 402 ? 'La tarjeta fue rechazada. Probá con otra.' : e.message;
      renderPay();
    }
  }

  function showQr(payment, booking) {
    view.pay = null;
    view.qr = { payment, booking, error: null, busy: false };
    renderQr();
  }

  function renderQr() {
    const v = view.qr;
    // Con Bancard acá va el QR que devuelve la pasarela (para escanear con la app del banco)
    paint(`<div class="bk-card center"><h2 style="justify-content:center">Pagá con QR</h2>
      <p class="muted">Escaneá el código con la app de tu banco y pagá ${gs(v.payment.amount)}.</p>
      <div class="qr-box">${wallet.testMode ? '<span>Modo de prueba<br><small>Acá va a aparecer el QR de pago</small></span>' : '<span>QR</span>'}</div>
      ${v.error ? `<p class="err">${esc(v.error)}</p>` : ''}
      <button class="btn" id="qr-done"${v.busy ? ' disabled' : ''}>${v.busy ? 'Verificando…' : 'Ya pagué'}</button>
      <button class="link" id="pay-back">Pagar después</button></div>`);
  }

  async function qrDone() {
    const v = view.qr;
    v.busy = true; v.error = null; renderQr();
    try {
      const pay = await api(`/payments/${v.payment.id}/confirm-qr`, { method: 'POST', auth: true });
      if (pay.status === 'PAID') return showMine(v.booking.id).then(() => toast('¡Listo! Recibimos tu pago.'));
      v.error = 'Todavía no vemos el pago. Esperá unos segundos y probá de nuevo.';
    } catch (e) { v.error = e.message; }
    v.busy = false; renderQr();
  }

  function toast(text) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3500);
  }

  async function cancel(id, btn) {
    const err = document.getElementById(`err-${id}`);
    err.hidden = true;
    btn.disabled = true;
    try {
      const quote = await api(`/bookings/${id}/cancellation-quote`, { auth: true });
      if (!quote.canCancel) throw new Error('Esta reserva ya no se puede cancelar.');
      const msg = {
        FREE: '¿Cancelar esta reserva? Es sin costo.',
        LATE_WITH_WILDCARD: `Ya pasó el plazo para cancelar gratis. Vas a usar una cancelación de cortesía (te quedan ${quote.wildcardsAfter} de ${quote.wildcardMax}). ¿Cancelar igual?`,
        LATE_NO_WILDCARD: 'Ya pasó el plazo para cancelar gratis y no te quedan cancelaciones de cortesía: puede afectar tu confiabilidad. ¿Cancelar igual?',
      }[quote.outcome] || '¿Cancelar esta reserva?';
      if (!confirm(msg)) { btn.disabled = false; return; }
      btn.textContent = 'Cancelando…';
      await api(`/bookings/${id}/cancel`, { method: 'PUT', auth: true,
        body: JSON.stringify({ expectedOutcome: quote.outcome, reason: 'OTHER', comment: 'Cancelada desde la web' }) });
      showMine();
    } catch (e) {
      err.hidden = false;
      err.textContent = e.status === 409 ? 'Cambiaron las condiciones de cancelación. Probá de nuevo.' : e.message;
      btn.disabled = false; btn.textContent = 'Cancelar reserva';
    }
  }

  // ---------- Eventos ----------

  app.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'logout') { logout(); q.get('mis') ? showMine() : render(); return; }
    if (b.dataset.cancel) { cancel(Number(b.dataset.cancel), b); return; }
    if (b.dataset.paynow) { openPay(Number(b.dataset.paynow)); return; }
    if (b.dataset.paymethod) { view.pay.method = b.dataset.paymethod; view.pay.error = null; renderPay(); return; }
    if (b.id === 'pay-go') { payGo(); return; }
    if (b.id === 'qr-done') { qrDone(); return; }
    if (b.id === 'pay-back') { showMine(); return; }
    // Tarjetas (en la reserva y en "Pagar")
    if (b.dataset.card) { wallet.cardId = Number(b.dataset.card); wallet.form = null; rerender(); return; }
    if (b.id === 'add-card') {
      wallet.form = { number: '', exp: '', cvc: '', name: session?.name || '', kind: 'CARD_CREDIT', error: null };
      rerender(); requestAnimationFrame(() => document.getElementById('c-number')?.focus()); return;
    }
    if (b.dataset.kind) { wallet.form.kind = b.dataset.kind; rerender(); return; }
    if (b.id === 'save-card') { saveCard(); return; }
    if (view.inMine && !session) {
      if (b.dataset.mode) { Object.assign(state.auth, { mode: b.dataset.mode, error: null }); showMine(); }
      else if (b.id === 'auth') authSubmit();
      return;
    }
    if (state.kind == null) return;
    if (b.dataset.service) pickService(Number(b.dataset.service));
    else if (b.dataset.offer) pickOffer(b.dataset.offer);
    else if (b.dataset.day) pickDay(b.dataset.day);
    else if (b.dataset.time) pickTime(b.dataset.time);
    else if (b.dataset.where) { state.where = b.dataset.where; render(); }
    else if (b.dataset.pay) { state.pay = b.dataset.pay; render(); }
    else if (b.dataset.timing) { state.timing = b.dataset.timing; render(); }
    else if (b.dataset.mode) { Object.assign(state.auth, { mode: b.dataset.mode, error: null }); render(); }
    else if (b.id === 'auth') authSubmit();
    else if (b.id === 'send') send();
  });

  app.addEventListener('input', (e) => {
    const form = { 'f-address': 'address', 'f-notes': 'notes' }[e.target.id];
    const auth = { 'a-name': 'name', 'a-email': 'email', 'a-phone': 'phone', 'a-password': 'password', 'a-code': 'code' }[e.target.id];
    const cardField = { 'c-number': 'number', 'c-exp': 'exp', 'c-cvc': 'cvc', 'c-name': 'name' }[e.target.id];
    if (cardField && wallet.form) {
      let val = e.target.value;
      if (cardField === 'number') val = val.replace(/\D/g, '').slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 ');
      if (cardField === 'exp') val = val.replace(/\D/g, '').slice(0, 4).replace(/^(\d{2})(\d)/, '$1/$2');
      if (cardField === 'cvc') val = val.replace(/\D/g, '').slice(0, 4);
      if (val !== e.target.value) e.target.value = val;
      wallet.form[cardField] = val;
      return;
    }
    if (form) state.form[form] = e.target.value;
    else if (auth) state.auth[auth] = e.target.value;
    else return;
    const btn = document.getElementById('send');
    if (btn) btn.disabled = !canSend();
  });

  app.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id?.startsWith('a-')) { e.preventDefault(); authSubmit(); }
  });

  window.addEventListener('popstate', () => location.reload());

  // ---------- Inicio ----------

  (async () => {
    try {
      if (q.get('mis')) {
        await showMine();
      } else if (q.get('p') || q.get('pid')) {
        await loadPro(); render();
      } else if (q.get('n') || q.get('nid')) {
        await loadBusiness(); render();
      } else {
        fatal('Elegí dónde reservar', 'Abrí el link de reservas que te pasó el profesional o el negocio.');
      }
      if (state.title) document.title = `Reservar con ${state.title} · oppi`;
    } catch (e) {
      if (e.status === 404 || e.status === 403) fatal('No encontramos esta página', 'Puede que el link esté mal o que ya no tome reservas.');
      else fatal('No pudimos cargar la página', e.message);
    }
  })();
})();
