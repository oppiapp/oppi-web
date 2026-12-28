// oppi · landing
// Datos de contacto y tiendas: cambialos acá y se actualizan en toda la página.
const CONFIG = {
  // Número de WhatsApp de soporte, con código de país y sin "+" ni espacios.
  whatsapp: '595986180662',
  email: 'soporte@oppiapp.com',
  // Links de las tiendas: dejalos vacíos mientras la app no esté publicada.
  appStore: '',
  googlePlay: '',
};

document.documentElement.classList.add('js');

// Contacto
document.querySelectorAll('[data-whatsapp]').forEach((a) => {
  const msg = a.dataset.whatsapp;
  a.href = `https://wa.me/${CONFIG.whatsapp}${msg ? `?text=${encodeURIComponent(msg)}` : ''}`;
  a.target = '_blank';
  a.rel = 'noopener';
});
document.querySelectorAll('[data-email]').forEach((a) => {
  a.href = `mailto:${CONFIG.email}?subject=${encodeURIComponent('Quiero sumarme a oppi')}`;
});

// Tiendas
const stores = document.querySelector('[data-stores]');
if (stores) {
  const links = [
    CONFIG.appStore && `<a href="${CONFIG.appStore}" target="_blank" rel="noopener">App Store</a>`,
    CONFIG.googlePlay && `<a href="${CONFIG.googlePlay}" target="_blank" rel="noopener">Google Play</a>`,
  ].filter(Boolean);
  stores.innerHTML = links.length
    ? `Descargá oppi en ${links.join(' y ')}.`
    : 'Muy pronto en App Store y Google Play.';
}

const year = document.querySelector('[data-year]');
if (year) year.textContent = new Date().getFullYear();

// Nav: fondo sólido al bajar y menú en celular
const nav = document.querySelector('.nav');
const burger = document.querySelector('.nav__burger');
const onScroll = () => nav.classList.toggle('is-solid', window.scrollY > 40);
onScroll();
window.addEventListener('scroll', onScroll, { passive: true });
burger.addEventListener('click', () => {
  const open = nav.classList.toggle('is-open');
  burger.setAttribute('aria-expanded', String(open));
  burger.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
});
nav.querySelectorAll('.nav__links a').forEach((a) =>
  a.addEventListener('click', () => {
    nav.classList.remove('is-open');
    burger.setAttribute('aria-expanded', 'false');
  }),
);

// Pestañas Negocios / Profesionales
const tabs = [...document.querySelectorAll('.tab')];
// Sin JS se ven los dos paneles; con JS arranca solo el de Negocios.
document.getElementById('panel-pro').hidden = true;
tabs.forEach((tab) =>
  tab.addEventListener('click', () => {
    tabs.forEach((t) => {
      const active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
      document.getElementById(t.getAttribute('aria-controls')).hidden = !active;
    });
  }),
);

// Aparición suave al hacer scroll
const targets = document.querySelectorAll(
  '.feature, .wa__item, .steps li, .problem__item, .price-card, .price-zero > div, .dash, .audience__copy, .clients__copy, .faq details',
);
targets.forEach((el) => el.classList.add('reveal'));
const bars = document.querySelector('.bars');
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          io.unobserve(e.target);
        }
      }),
    { threshold: 0.15 },
  );
  targets.forEach((el) => io.observe(el));
  if (bars) io.observe(bars);
} else {
  targets.forEach((el) => el.classList.add('is-in'));
  bars?.classList.add('is-in');
}
