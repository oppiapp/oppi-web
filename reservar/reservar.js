// Reservar sin la app: oppiapp.com/reservar/?p=usuario | ?pid=id | ?n=slug | ?nid=id
// Estado de una reserva hecha acá: ?t=clave
(() => {
  const q = new URLSearchParams(location.search);
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const API = q.get('api') === 'staging' || local
    ? 'https://solve-backend-staging-staging.up.railway.app/api'
    : 'https://solve-backend-production-4b92.up.railway.app/api';
  const app = document.getElementById('app');
  const apiParam = q.get('api') === 'staging' ? 'api=staging&' : '';
  const MIN_LEAD_MIN = 30;
  const DAYS = 21;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const gs = (n) => n == null ? '' : 'Gs. ' + Math.round(n).toLocaleString('es-PY').replace(/,/g, '.');
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dayName = (d) => d.toLocaleDateString('es-PY', { weekday: 'short' }).replace('.', '');
  const longDate = (d) => d.toLocaleDateString('es-PY', { weekday: 'long', day: 'numeric', month: 'long' });
  const first = (name) => String(name || '').trim().split(/\s+/)[0];

  async function api(path, opts = {}) {
    const res = await fetch(API + path, {
      ...opts,
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    let body = null;
    try { body = await res.json(); } catch (_) { /* sin cuerpo */ }
    if (!res.ok) {
      const msg = body && (body.message || body.error);
      const err = new Error(msg && !/^(Bad Request|Conflict|Forbidden|Not Found|Internal Server Error)$/.test(msg)
        ? msg : 'No pudimos completar la acción. Probá de nuevo.');
      err.status = res.status;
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

  // ---------- Reservar ----------

  const state = {
    kind: null,          // PRO o BUSINESS
    title: '', subtitle: '', image: null,
    services: [],        // {id, name, price, durationMinutes, offers:[{professionalId, serviceId, name, image, branchName, branchAddress}]}
    location: 'EN_LOCAL',// para profesionales: EN_LOCAL, A_DOMICILIO, AMBAS
    service: null, offer: null, date: null, time: null,
    where: 'EN_LOCAL', slots: null, loadingSlots: false,
    sending: false, error: null,
    form: { name: '', phone: '', address: '', notes: '' },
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
        id: s.id, name: s.name, price: s.price, durationMinutes: s.durationMinutes, description: s.description,
        offers: [{ professionalId: pro.id, serviceId: s.id, name: pro.fullName, image: pro.profileImageUrl }],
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
      id: s.id, name: s.name, price: s.price, durationMinutes: s.durationMinutes, description: s.description,
      group: s.subcategoryLabel || 'Otros servicios',
      offers: (s.offers || []).filter((o) => team[o.professionalId]).map((o) => ({
        ...o, name: team[o.professionalId].fullName, image: team[o.professionalId].profileImageUrl,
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
    state.time = null; state.error = null;
    render(); loadSlots(); scrollTo('step-day');
  }

  function pickDay(date) { state.date = date; state.time = null; state.error = null; render(); loadSlots(); }
  function pickTime(t) { state.time = t; state.error = null; render(); scrollTo('step-you'); }

  function scrollTo(id) {
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  const phoneOk = (p) => {
    let d = String(p).replace(/\D/g, '');
    if (d.startsWith('595')) d = '0' + d.slice(3);
    if (d.length === 9 && d.startsWith('9')) d = '0' + d;
    return /^09\d{8}$/.test(d);
  };

  function canSend() {
    const f = state.form;
    return state.offer && state.time && f.name.trim().length >= 2 && phoneOk(f.phone)
      && (state.where !== 'A_DOMICILIO' || f.address.trim().length >= 5) && !state.sending;
  }

  async function send() {
    if (!canSend()) return;
    state.sending = true; state.error = null; render();
    try {
      const f = state.form;
      const r = await api('/public/bookings', {
        method: 'POST',
        body: JSON.stringify({
          professionalId: state.offer.professionalId,
          serviceId: state.offer.serviceId,
          scheduledAt: `${state.date}T${state.time}:00`,
          name: f.name, phone: f.phone, notes: f.notes,
          serviceLocation: state.where, clientAddress: state.where === 'A_DOMICILIO' ? f.address : null,
        }),
      });
      remember(r.token);
      history.replaceState(null, '', `/reservar/?${apiParam}t=${encodeURIComponent(r.token)}`);
      showBooking(r, true);
    } catch (e) {
      state.sending = false;
      state.error = e.message;
      if (e.status === 409) { state.time = null; loadSlots(); }
      render();
    }
  }

  function remember(token) {
    try {
      const list = JSON.parse(localStorage.getItem('oppi.webBookings') || '[]').filter((t) => t !== token);
      localStorage.setItem('oppi.webBookings', JSON.stringify([token, ...list].slice(0, 10)));
    } catch (_) { /* modo privado */ }
  }

  function render() {
    const s = state;
    const head = `<div class="bk-card"><div class="bk-head">${avatar(s.image, s.title, s.kind === 'BUSINESS')}
      <div><h1>${esc(s.title)}</h1><p>${esc(s.subtitle)}</p></div></div>
      <p class="bk-note">Reservá sin bajar la app: elegí el servicio y el horario, y dejá tu nombre y celular.
      ${s.kind === 'BUSINESS' ? 'El negocio' : first(s.title)} confirma la reserva y te escribe. Pagás en el lugar.</p></div>`;

    let services = '';
    let group = null;
    for (const sv of s.services) {
      if (s.kind === 'BUSINESS' && sv.group !== group) { services += `<h3>${esc(sv.group)}</h3>`; group = sv.group; }
      services += `<button class="opt${s.service?.id === sv.id ? ' on' : ''}" data-service="${sv.id}">
        <span><b>${esc(sv.name)}</b><small>${sv.durationMinutes ? sv.durationMinutes + ' min' : ''}</small></span>
        <span class="pr">${gs(sv.price)}</span></button>`;
    }
    let html = head + `<div class="bk-card"><h2><span class="n">1</span>Elegí el servicio</h2>${services
      || '<p class="muted">Por ahora no hay servicios para reservar por la web.</p>'}</div>`;

    if (s.service && s.service.offers.length > 1) {
      html += `<div class="bk-card" id="step-who"><h2><span class="n">2</span>¿Con quién?</h2>${s.service.offers.map((o, i) =>
        `<button class="opt${s.offer === o ? ' on' : ''}" data-offer="${i}"><span class="who">${avatar(o.image, o.name)}
        <span><b>${esc(o.name)}</b><small>${esc(o.branchName || '')}</small></span></span></button>`).join('')}</div>`;
    }

    if (s.offer) {
      const n = s.service.offers.length > 1 ? 3 : 2;
      const today = new Date(); today.setHours(0, 0, 0, 0);
      let days = '';
      for (let i = 0; i < DAYS; i++) {
        const d = new Date(today); d.setDate(today.getDate() + i);
        const v = ymd(d);
        days += `<button class="day${s.date === v ? ' on' : ''}" data-day="${v}">
          <small>${i === 0 ? 'hoy' : i === 1 ? 'mañana' : esc(dayName(d))}</small><b>${d.getDate()}</b></button>`;
      }
      let slots;
      if (s.loadingSlots) slots = '<p class="muted">Buscando horarios…</p>';
      else if (s.slots && !s.slots.length) slots = '<p class="muted">No hay horarios libres este día. Probá con otro.</p>';
      else if (s.slots) slots = `<div class="slots">${s.slots.map((t) =>
        `<button class="slot${s.time === t ? ' on' : ''}" data-time="${t}">${t}</button>`).join('')}</div>`;
      else slots = '';
      html += `<div class="bk-card" id="step-day"><h2><span class="n">${n}</span>Elegí el día y el horario</h2>
        <div class="days">${days}</div>${slots}</div>`;
    }

    if (s.time) {
      const n = s.service.offers.length > 1 ? 4 : 3;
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
      const place = s.kind === 'BUSINESS'
        ? [s.offer.branchName, s.offer.branchAddress].filter(Boolean).join(' · ')
        : s.where === 'A_DOMICILIO' ? 'A domicilio' : (s.proAddress || 'En su espacio');
      const d = new Date(`${s.date}T${s.time}:00`);
      html += `<div class="bk-card" id="step-you"><h2><span class="n">${n}</span>Tus datos</h2>
        ${where}
        <label for="f-name">Nombre y apellido</label><input id="f-name" autocomplete="name" value="${esc(f.name)}" maxlength="80">
        <label for="f-phone">Celular <span>· para que te confirmen por WhatsApp</span></label>
        <input id="f-phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="0981 123 456" value="${esc(f.phone)}">
        ${address}
        <label for="f-notes">Algo que quieras aclarar <span>· opcional</span></label>
        <textarea id="f-notes" maxlength="500">${esc(f.notes)}</textarea>
        <div class="sum">
          <div><span>Servicio</span><b>${esc(s.service.name)}</b></div>
          <div><span>Con</span><b>${esc(s.offer.name)}</b></div>
          <div><span>Cuándo</span><b>${esc(longDate(d))}, ${s.time}</b></div>
          ${place ? `<div><span>Dónde</span><b style="text-align:right">${esc(place)}</b></div>` : ''}
          <div><span>Total</span><b>${gs(s.service.price)}</b></div>
        </div>
        ${s.error ? `<p class="err">${esc(s.error)}</p>` : ''}
        <button class="btn" id="send"${canSend() ? '' : ' disabled'}>${s.sending ? 'Reservando…' : 'Confirmar reserva'}</button>
        <p class="muted" style="font-size:12px">Al reservar aceptás los <a href="/terminos/">términos</a> y la
        <a href="/privacidad/">política de privacidad</a> de oppi.</p></div>`;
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
  }

  app.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || state.kind == null) return;
    if (b.dataset.service) pickService(Number(b.dataset.service));
    else if (b.dataset.offer) pickOffer(Number(b.dataset.offer));
    else if (b.dataset.day) pickDay(b.dataset.day);
    else if (b.dataset.time) pickTime(b.dataset.time);
    else if (b.dataset.where) { state.where = b.dataset.where; render(); }
    else if (b.id === 'send') send();
  });

  app.addEventListener('input', (e) => {
    const k = { 'f-name': 'name', 'f-phone': 'phone', 'f-address': 'address', 'f-notes': 'notes' }[e.target.id];
    if (!k) return;
    state.form[k] = e.target.value;
    const btn = document.getElementById('send');
    if (btn) btn.disabled = !canSend();
  });

  // ---------- Estado de la reserva ----------

  const STATUS = {
    PENDING: ['Esperando confirmación', 'Te van a escribir por WhatsApp para confirmarla.'],
    CONFIRMED: ['Confirmada', '¡Listo! Te esperan.'],
    COMPLETED: ['Completada', 'Gracias por reservar con oppi.'],
    CANCELLED: ['Cancelada', 'Esta reserva se canceló.'],
    EXPIRED: ['Vencida', 'Nadie la confirmó a tiempo. Podés reservar otro horario.'],
    UNDER_REVIEW: ['En revisión', 'El equipo de oppi la está revisando.'],
  };

  function showBooking(b, justCreated) {
    const d = new Date(b.scheduledAt);
    const [label, text] = STATUS[b.status] || [b.status, ''];
    const place = [b.businessName, b.branchName].filter(Boolean).join(' · ');
    const link = `${location.origin}/reservar/?${apiParam}t=${encodeURIComponent(b.token)}`;
    const when = `${longDate(d)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const waText = `Mi turno de ${b.serviceName} con ${first(b.professionalName)}`
      + `${b.businessName ? ' en ' + b.businessName : ''}: ${when}.\nVer o cancelar la reserva: ${link}`;
    app.innerHTML = `<div class="bk-card center">
        ${justCreated ? '<div class="done-ic">✓</div><h2 style="justify-content:center">¡Reserva enviada!</h2>' : ''}
        <span class="status ${esc(b.status)}">${esc(label)}</span>
        <p class="muted">${esc(text)}</p></div>
      <div class="bk-card"><div class="sum" style="border:0;margin:0;padding:0">
        <div><span>Servicio</span><b>${esc(b.serviceName)}</b></div>
        <div><span>Con</span><b>${esc(b.professionalName)}</b></div>
        <div><span>Cuándo</span><b>${esc(when)}</b></div>
        ${place ? `<div><span>Dónde</span><b style="text-align:right">${esc(place)}</b></div>` : ''}
        ${b.address && !b.atHome ? `<div><span>Dirección</span><b style="text-align:right">${esc(b.address)}</b></div>` : ''}
        ${b.atHome ? '<div><span>Dónde</span><b>A domicilio</b></div>' : ''}
        <div><span>A nombre de</span><b>${esc(b.clientName)}</b></div>
        <div><span>Total</span><b>${gs(b.price)} · se paga en el lugar</b></div>
      </div>
      <p class="bk-note">Guardá este link para ver tu reserva o cancelarla:<br><a href="${esc(link)}">${esc(link)}</a></p>
      <a class="btn wa" href="https://wa.me/?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener">Mandármelo por WhatsApp</a>
      <button class="btn ghost" id="copy">Copiar link</button>
      ${b.cancellable ? '<button class="btn danger" id="cancel">Cancelar reserva</button>' : ''}
      <p class="err" id="err" hidden></p></div>
      <div class="bk-card center"><b>¿Querés recordatorios y reservar más rápido?</b>
      <p class="muted">Con la app de oppi ves todas tus reservas, chateás y te avisamos antes del turno.</p>
      <a class="btn ghost" href="/">Conocé oppi</a></div>`;
    document.getElementById('copy').onclick = async (e) => {
      try { await navigator.clipboard.writeText(link); e.target.textContent = 'Link copiado'; } catch (_) { prompt('Copiá el link:', link); }
    };
    const c = document.getElementById('cancel');
    if (c) c.onclick = async () => {
      if (!confirm('¿Cancelar esta reserva? Le avisamos a quien te iba a atender.')) return;
      c.disabled = true; c.textContent = 'Cancelando…';
      try { showBooking(await api(`/public/bookings/${encodeURIComponent(b.token)}/cancel`, { method: 'POST' })); }
      catch (e) {
        const err = document.getElementById('err'); err.hidden = false; err.textContent = e.message;
        c.disabled = false; c.textContent = 'Cancelar reserva';
      }
    };
  }

  // ---------- Inicio ----------

  (async () => {
    try {
      if (q.get('t')) {
        showBooking(await api(`/public/bookings/${encodeURIComponent(q.get('t'))}`));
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
