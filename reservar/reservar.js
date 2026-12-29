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

  const PAY = { CASH: 'Efectivo', TRANSFER: 'Transferencia' };

  // ---------- Estado ----------

  const state = {
    kind: null, title: '', subtitle: '', image: null, back: null,
    services: [], location: 'EN_LOCAL', proAddress: null,
    service: null, offer: null, date: null, time: null,
    where: 'EN_LOCAL', slots: null, loadingSlots: false,
    pay: null, sending: false, error: null,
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

  async function loadSlots() {
    const { offer, service, date } = state;
    if (!offer || !date) return;
    state.loadingSlots = true; state.slots = null; render();
    const key = `${offer.serviceId}|${date}`;
    try {
      const r = await api(`/professionals/${offer.professionalId}/available-slots?date=${date}`
        + `&duration=${service.durationMinutes || 60}&serviceId=${offer.serviceId}`);
      if (`${state.offer?.serviceId}|${state.date}` !== key) return; // cambió mientras cargaba
      const booked = new Set(r.bookedSlots || []);
      const min = new Date(Date.now() + MIN_LEAD_MIN * 60000);
      state.slots = (r.availableSlots || []).filter((t) => !booked.has(t))
        .filter((t) => new Date(`${date}T${t}:00`) >= min);
    } catch (e) {
      state.slots = [];
      state.error = e.message;
    }
    state.loadingSlots = false;
    render();
  }

  /** Medios que se pagan en el lugar y acepta quien atiende; sin ninguno, se paga desde la app al terminar. */
  const offlinePays = () => (state.offer?.payments || ['CASH']).filter((m) => PAY[m]);

  function pickService(id) {
    state.service = state.services.find((s) => s.id === id);
    state.offer = state.service.offers.length === 1 ? state.service.offers[0] : null;
    state.time = null; state.slots = null; state.error = null;
    if (!state.date) state.date = ymd(new Date());
    render(); loadSlots();
    scrollTo(state.offer ? 'step-day' : 'step-who');
  }

  function pickOffer(i) {
    state.offer = state.service.offers[i];
    state.time = null; state.error = null; state.pay = null;
    render(); loadSlots(); scrollTo('step-day');
  }

  function pickDay(date) { state.date = date; state.time = null; state.error = null; render(); loadSlots(); }
  function pickTime(t) { state.time = t; state.error = null; render(); scrollTo('step-you'); }

  function scrollTo(id) {
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  function canSend() {
    return session && state.offer && state.time && !state.sending
      && (state.where !== 'A_DOMICILIO' || state.form.address.trim().length >= 5);
  }

  async function send() {
    if (!canSend()) return;
    state.sending = true; state.error = null; render();
    const pays = offlinePays();
    const method = pays.length ? (state.pay || pays[0]) : null;
    try {
      const b = await api('/bookings', {
        method: 'POST', auth: true,
        body: JSON.stringify({
          professionalId: state.offer.professionalId,
          serviceId: state.offer.serviceId,
          scheduledAt: `${state.date}T${state.time}:00`,
          notes: state.form.notes || null,
          channel: 'LINK',
          serviceLocation: state.kind === 'PRO' ? state.where : null,
          clientAddress: state.where === 'A_DOMICILIO' ? state.form.address : null,
          paymentMethod: method,
          paymentTiming: 'AFTER',
        }),
      });
      history.pushState(null, '', `/reservar/?${apiParam}mis=1`);
      showMine(b.id);
    } catch (e) {
      state.sending = false;
      state.error = e.status === 401 ? 'Tu sesión venció. Volvé a entrar.' : e.message;
      if (e.status === 409) { state.time = null; loadSlots(); }
      render();
    }
  }

  // ---------- Cuenta ----------

  async function authSubmit() {
    const a = state.auth;
    a.busy = true; a.error = null; render();
    try {
      if (a.mode === 'LOGIN') {
        saveSession(await api('/auth/login', { method: 'POST',
          body: JSON.stringify({ email: a.email.trim(), password: a.password }) })
          .catch((e) => { if (e.status === 401 || e.status === 403) e.message = 'Email o contraseña incorrectos.'; throw e; }));
      } else if (a.mode === 'SIGNUP') {
        if (a.name.trim().length < 2) throw new Error('Poné tu nombre y apellido.');
        const pw = passwordProblem(a.password);
        if (pw) throw new Error(pw);
        const r = await api('/auth/email/start', { method: 'POST', body: JSON.stringify({ email: a.email.trim() }) });
        if (!r.exempt) { a.mode = 'CODE'; a.busy = false; render(); return; }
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
    render();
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
    a.busy = true; a.error = null; render();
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
    render();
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
    return `<p class="muted" style="margin-top:0">Para reservar necesitás una cuenta de oppi. Es gratis y la usás
        también en la app para ver tus reservas, chatear y recibir avisos.</p>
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
      html += `<div class="bk-card" id="step-who"><h2><span class="n">2</span>¿Con quién?</h2>${s.service.offers.map((o, i) =>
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
      const pays = offlinePays();
      const pay = pays.length > 1
        ? `<label>¿Cómo pagás?</label><div class="chips">${pays.map((m) =>
          `<button class="chip${(s.pay || pays[0]) === m ? ' on' : ''}" data-pay="${m}">${PAY[m]}</button>`).join('')}</div>`
        : '';
      const payText = pays.length ? `${PAY[s.pay || pays[0]]}, en el lugar` : 'Desde la app, al terminar';
      const place = s.kind === 'BUSINESS'
        ? [s.offer.branchName, s.offer.branchAddress].filter(Boolean).join(' · ')
        : s.where === 'A_DOMICILIO' ? 'A domicilio' : (s.proAddress || 'En su espacio');
      const d = new Date(`${s.date}T${s.time}:00`);
      const n = multi ? 4 : 3;
      html += `<div class="bk-card" id="step-you"><h2><span class="n">${n}</span>${session ? 'Confirmá tu reserva' : 'Entrá a tu cuenta'}</h2>
        ${accountCard(n)}
        ${session ? `${where}${address}${pay}
        <label for="f-notes">Algo que quieras aclarar <span>· opcional</span></label>
        <textarea id="f-notes" maxlength="500">${esc(f.notes)}</textarea>` : ''}
        <div class="sum">
          <div><span>Servicio</span><b>${esc(s.service.name)}</b></div>
          <div><span>Con</span><b>${esc(s.offer.name)}</b></div>
          <div><span>Cuándo</span><b>${esc(longDate(d))}, ${s.time}</b></div>
          ${place ? `<div><span>Dónde</span><b style="text-align:right">${esc(place)}</b></div>` : ''}
          <div><span>Pago</span><b>${esc(payText)}</b></div>
          <div><span>Total</span><b>${gs(s.service.price)}</b></div>
        </div>
        ${session ? `${s.error ? `<p class="err">${esc(s.error)}</p>` : ''}
        <button class="btn" id="send"${canSend() ? '' : ' disabled'}>${s.sending ? 'Reservando…' : 'Reservar'}</button>` : ''}
        <p class="muted" style="font-size:12px">Al ${session ? 'reservar' : 'crear tu cuenta'} aceptás los
        <a href="/terminos/">términos</a> y la <a href="/privacidad/">política de privacidad</a> de oppi.</p></div>`;
    } else if (s.error) {
      html += `<div class="bk-card"><p class="err">${esc(s.error)}</p></div>`;
    }

    // Conserva el foco y el cursor mientras se escribe
    const active = document.activeElement?.id;
    const caret = active && document.activeElement.selectionStart;
    app.innerHTML = html;
    if (active && document.getElementById(active)) {
      const el = document.getElementById(active);
      el.focus();
      try { el.setSelectionRange(caret, caret); } catch (_) { /* no es texto */ }
    }
    mountGoogle();
  }

  // ---------- Mis reservas ----------

  // /bookings/my devuelve el estado ya traducido (BookingStatus.displayName)
  const STATUS = {
    Pendiente: ['Esperando confirmación', 'PENDING', true], Confirmada: ['Confirmada', 'CONFIRMED', true],
    Completada: ['Completada', 'COMPLETED'], Cancelada: ['Cancelada', 'CANCELLED'],
    Expirada: ['Vencida', 'EXPIRED'], 'En revisión': ['En revisión', 'PENDING'],
  };

  async function showMine(justBookedId) {
    if (!session) {
      app.innerHTML = `<div class="bk-card center"><h2 style="justify-content:center">Tus reservas</h2>
        <p class="muted">Entrá desde el link de reservas del profesional o negocio para ver tus reservas.</p>
        <a class="btn ghost" href="/">Ir a oppiapp.com</a></div>`;
      return;
    }
    app.innerHTML = '<div class="bk-card bk-loading">Cargando tus reservas…</div>';
    let list;
    try { list = await api('/bookings/my', { auth: true }); } catch (e) {
      if (!session) return showMine();
      return fatal('No pudimos cargar tus reservas', e.message);
    }
    const now = Date.now();
    const upcoming = list.filter((b) => STATUS[b.status]?.[2] && new Date(b.scheduledAt) > now)
      .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
    const just = justBookedId ? `<div class="bk-card center"><div class="done-ic">✓</div>
      <h2 style="justify-content:center">¡Reserva enviada!</h2>
      <p class="muted">Te avisamos cuando la confirmen. El día anterior te mandamos un recordatorio por email.</p></div>` : '';
    const cards = upcoming.map((b) => {
      const d = new Date(b.scheduledAt);
      const [label, cls] = STATUS[b.status] || [b.status, 'PENDING'];
      const place = [b.businessName, b.branchName].filter(Boolean).join(' · ');
      return `<div class="bk-card${b.id === justBookedId ? ' hl' : ''}">
        <div class="mine-top"><b>${esc(b.serviceName)}</b><span class="status ${cls}">${esc(label)}</span></div>
        <div class="sum" style="border:0;margin:6px 0 0;padding:0">
          <div><span>Con</span><b>${esc(b.professionalName)}</b></div>
          <div><span>Cuándo</span><b>${esc(longDate(d))}, ${hhmm(d)}</b></div>
          ${place ? `<div><span>Dónde</span><b style="text-align:right">${esc(place)}</b></div>` : ''}
          <div><span>Total</span><b>${gs(b.totalPrice)}</b></div>
        </div>
        <button class="btn danger" data-cancel="${b.id}">Cancelar reserva</button>
        <p class="err" id="err-${b.id}" hidden></p></div>`;
    }).join('');
    app.innerHTML = just + `<div class="bk-card"><div class="acct" style="margin:0"><span>Tus próximas reservas · <b>${esc(session.name || session.email)}</b></span>
        <button class="link" id="logout">Salir</button></div></div>`
      + (cards || '<div class="bk-card center"><p class="muted" style="margin:0">No tenés reservas próximas.</p></div>')
      + `<div class="bk-card center"><b>Seguí tu reserva desde la app</b>
      <p class="muted">Con oppi ves tus reservas, chateás con quien te atiende y te avisamos cuando la confirman.
      Entrá con la misma cuenta.</p><a class="btn ghost" href="/">Conocé oppi</a></div>`;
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
    if (state.kind == null) return;
    if (b.dataset.service) pickService(Number(b.dataset.service));
    else if (b.dataset.offer) pickOffer(Number(b.dataset.offer));
    else if (b.dataset.day) pickDay(b.dataset.day);
    else if (b.dataset.time) pickTime(b.dataset.time);
    else if (b.dataset.where) { state.where = b.dataset.where; render(); }
    else if (b.dataset.pay) { state.pay = b.dataset.pay; render(); }
    else if (b.dataset.mode) { Object.assign(state.auth, { mode: b.dataset.mode, error: null }); render(); }
    else if (b.id === 'auth') authSubmit();
    else if (b.id === 'send') send();
  });

  app.addEventListener('input', (e) => {
    const form = { 'f-address': 'address', 'f-notes': 'notes' }[e.target.id];
    const auth = { 'a-name': 'name', 'a-email': 'email', 'a-phone': 'phone', 'a-password': 'password', 'a-code': 'code' }[e.target.id];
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
