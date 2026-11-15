import { translations, interpolate } from './i18n.js';
import { categories, departments, events, getCategory, getCity, getDepartment } from './data.js';
import './styles.css';

const savedLanguage = localStorage.getItem('pwogram-language');
const savedTheme = localStorage.getItem('pwogram-theme');
const state = {
  lang: savedLanguage === 'fr' ? 'fr' : 'kre',
  theme: savedTheme === 'light' ? 'light' : 'dark',
  menuOpen: false,
  filtersOpen: false,
  query: '',
  category: '',
  department: '',
  city: '',
  date: 'all',
  page: 1,
  selectedEvent: null,
  lightboxEvent: null,
  feedbackSent: false,
};

const app = document.querySelector('#app');
const t = (key, values) => interpolate(translations[state.lang][key] ?? key, values);
const currentLocale = () => translations[state.lang];

function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
}

function getLabel(item) {
  return item?.[state.lang] ?? item?.fr ?? item?.kre ?? '';
}

function formatDate(dateString, short = false) {
  const date = new Date(`${dateString}T12:00:00`);
  const locale = currentLocale();
  if (state.lang === 'kre') {
    const day = locale.dayNames[date.getDay()];
    const month = locale.monthNames[date.getMonth()];
    return `${short ? day.slice(0, 3) : capitalize(day)} ${date.getDate()} ${month} ${date.getFullYear()}`;
  }
  return new Intl.DateTimeFormat('fr-FR', { weekday: short ? 'short' : 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date).replace(/^./, (letter) => letter.toUpperCase());
}

function capitalize(text) { return text.charAt(0).toUpperCase() + text.slice(1); }
function formatPrice(price) { return price?.[state.lang] ?? ''; }
function eventName(event) { return event.name[state.lang]; }
function eventDescription(event) { return event.description[state.lang]; }
function eventCity(event) { return event.online ? t('onlineNoPlace') : getLabel(getCity(event.department, event.city)); }
function eventDepartment(event) { return event.online ? '' : getLabel(getDepartment(event.department)); }
function categoryLabel(id) { return getLabel(getCategory(id)); }
function isWeekend(dateString) { const day = new Date(`${dateString}T12:00:00`).getDay(); return day === 0 || day === 6; }

function updateMeta() {
  const locale = currentLocale();
  const title = state.selectedEvent ? `${eventName(state.selectedEvent)} · PwoGram` : `PwoGram — ${locale.heroTitle}`;
  document.documentElement.lang = locale.code;
  document.title = title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', `${locale.heroTitle} ${locale.heroBody}`);
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', title);
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', locale.footerLine);
}

function filteredEvents() {
  const query = state.query.trim().toLocaleLowerCase();
  const now = new Date('2026-11-15T12:00:00');
  return events.filter((event) => {
    const searchable = [eventName(event), event.name.kre, event.name.fr, eventDescription(event), event.zone, eventCity(event), eventDepartment(event)].join(' ').toLocaleLowerCase();
    const queryMatch = !query || searchable.includes(query);
    const categoryMatch = !state.category || event.categories.includes(state.category);
    const departmentMatch = !state.department || (state.department === 'online' ? event.online : event.department === state.department);
    const cityMatch = !state.city || event.city === state.city;
    const dateMatch = state.date === 'all' || (state.date === 'upcoming' && new Date(`${event.date}T12:00:00`) >= now) || (state.date === 'weekend' && isWeekend(event.date));
    return queryMatch && categoryMatch && departmentMatch && cityMatch && dateMatch;
  });
}

function renderHeader() {
  return `<header class="site-header">
    <div class="header-inner">
      <a class="logo" href="/" aria-label="PwoGram"><span>Pwo</span><strong>Gram</strong></a>
      <span class="brand-tag">${t('brandTag')}</span>
      <div class="header-actions">
        <button class="top-control lang-toggle" id="language-toggle" type="button" aria-label="${t('languageLabel')}">${state.lang === 'kre' ? 'KRE' : 'FR'} <span class="control-arrow">↗</span></button>
        <button class="top-control theme-toggle" id="theme-toggle" type="button" aria-label="${state.theme === 'dark' ? t('themeLight') : t('themeDark')}">${state.theme === 'dark' ? '☼' : '◐'} <span class="theme-label">${state.theme === 'dark' ? t('themeLight') : t('themeDark')}</span></button>
        <button class="menu-toggle" id="menu-toggle" type="button" aria-expanded="${state.menuOpen}" aria-label="${state.menuOpen ? t('menuClose') : t('menuOpen')}"><span></span><span></span><span></span></button>
      </div>
    </div>
    <div class="mobile-menu ${state.menuOpen ? 'is-open' : ''}">
      <nav aria-label="${t('mainNavLabel')}">
        <a href="#events" data-close-menu>${t('navEvents')} <span>01</span></a>
        <a href="#categories" data-close-menu>${t('navCategories')} <span>02</span></a>
        <a href="#promoters" data-close-menu>${t('navPromoters')} <span>03</span></a>
      </nav>
      <button class="button button-red menu-publish" type="button" data-noop>${t('publish')} <span>↗</span></button>
    </div>
  </header>`;
}

function renderSearchAndFilters() {
  const activeCount = [state.category, state.department, state.city, state.date !== 'all' ? state.date : ''].filter(Boolean).length;
  const departmentOptions = departments.map((dep) => `<option value="${dep.id}" ${state.department === dep.id ? 'selected' : ''}>${escapeHTML(getLabel(dep))}</option>`).join('');
  const cityOptions = state.department && state.department !== 'online' ? (getDepartment(state.department)?.cities ?? []).map((city) => `<option value="${city.id}" ${state.city === city.id ? 'selected' : ''}>${escapeHTML(getLabel(city))}</option>`).join('') : '';
  return `<section class="discovery-panel" aria-labelledby="search-heading">
    <div class="search-wrap">
      <label id="search-heading" class="sr-only" for="event-search">${t('searchLabel')}</label>
      <span class="search-icon" aria-hidden="true">⌕</span>
      <input id="event-search" type="search" value="${escapeHTML(state.query)}" placeholder="${t('searchPlaceholder')}" autocomplete="off" />
      <span class="search-hint">${t('searchHint')}</span>
    </div>
    <button class="filter-trigger" id="filter-trigger" type="button" aria-expanded="${state.filtersOpen}"><span class="filter-icon">≡</span> ${t('filters')} ${activeCount ? `<b>${activeCount}</b>` : ''}</button>
    <div class="filters ${state.filtersOpen ? 'is-open' : ''}">
      <div class="filter-heading"><span>${t('filtersTitle')}</span><button id="clear-filters" type="button">${t('clearFilters')}</button></div>
      <label class="select-field"><span>${t('category')}</span><select id="category-filter"><option value="">${t('allCategories')}</option>${categories.map((category) => `<option value="${category.id}" ${state.category === category.id ? 'selected' : ''}>${escapeHTML(getLabel(category))}</option>`).join('')}</select></label>
      <label class="select-field"><span>${t('department')}</span><select id="department-filter"><option value="">${t('allPlaces')}</option><option value="online" ${state.department === 'online' ? 'selected' : ''}>${t('onlineFilter')}</option>${departmentOptions}</select></label>
      <label class="select-field"><span>${t('city')}</span><select id="city-filter" ${!state.department || state.department === 'online' ? 'disabled' : ''}><option value="">${state.department === 'online' ? t('onlineNoPlace') : t('allCities')}</option>${cityOptions}</select></label>
      <label class="select-field"><span>${t('date')}</span><select id="date-filter"><option value="all" ${state.date === 'all' ? 'selected' : ''}>${t('dateAll')}</option><option value="upcoming" ${state.date === 'upcoming' ? 'selected' : ''}>${t('dateUpcoming')}</option><option value="weekend" ${state.date === 'weekend' ? 'selected' : ''}>${t('dateWeekend')}</option></select></label>
    </div>
  </section>`;
}

function renderPoster(event, large = false) {
  const poster = event.poster;
  return `<button class="poster-button ${large ? 'poster-large' : ''}" data-lightbox="${event.id}" type="button" aria-label="${t('openPoster')}: ${escapeHTML(eventName(event))}">
    <img src="${poster[state.lang]}" alt="${escapeHTML(poster.alt[state.lang])}" loading="lazy" draggable="false" />
    <span class="poster-tag">${t('example')}</span>
    <span class="poster-open">↗</span>
  </button>`;
}

function renderCategoryChips(event) {
  return `<div class="category-chips">${event.categories.slice(0, 3).map((id) => `<span>${escapeHTML(categoryLabel(id))}</span>`).join('')}</div>`;
}

function renderLocation(event) {
  return `<div class="location-line"><span class="location-pin">${event.online ? '◌' : '⌖'}</span><span>${escapeHTML(eventCity(event))}${eventDepartment(event) ? `<small>${escapeHTML(eventDepartment(event))}</small>` : ''}${event.zone ? `<small class="zone-line">${escapeHTML(event.zone)}</small>` : ''}</span></div>`;
}

function renderEventCard(event) {
  return `<article class="event-card" id="event-${event.id}">
    ${renderPoster(event)}
    <div class="card-content">
      ${renderCategoryChips(event)}
      <h3>${escapeHTML(eventName(event))}</h3>
      <div class="event-datetime"><span>${formatDate(event.date, true)}</span><span>${event.time}</span></div>
      ${renderLocation(event)}
      <div class="card-bottom"><span class="card-price">${escapeHTML(formatPrice(event.price))}</span><button class="text-link" data-event="${event.id}" type="button">${t('moreInfo')} <span>↗</span></button></div>
    </div>
  </article>`;
}

function renderFeatured() {
  const featured = events.find((event) => event.featured) ?? events[0];
  return `<section class="featured-section" aria-labelledby="featured-title">
    <div class="section-index"><span class="gold-star">✦</span><span>02</span></div>
    <div class="featured-copy"><p class="eyebrow">${t('featuredKicker')}</p><h2 id="featured-title">${escapeHTML(eventName(featured))}</h2><p>${t('featuredBody')}</p><button class="button button-red" data-event="${featured.id}" type="button">${t('featuredCta')} <span>↗</span></button></div>
    <div class="featured-poster">${renderPoster(featured, true)}<div class="featured-stamp"><span>✦</span><small>${t('starEvent')}</small></div></div>
  </section>`;
}

function renderPagination(totalPages) {
  return `<div class="pagination"><button class="pagination-button" data-page="${state.page - 1}" ${state.page === 1 ? 'disabled' : ''} type="button">← ${t('previous')}</button><span>${interpolate(t('pageOf'), { current: state.page, total: totalPages })}</span><button class="pagination-button" data-page="${state.page + 1}" ${state.page === totalPages ? 'disabled' : ''} type="button">${t('next')} →</button></div>`;
}

function renderFeedback() {
  return `<section class="feedback-section"><div><p class="eyebrow">${t('feedbackKicker')}</p><h2>${t('feedbackTitle')}</h2></div>${state.feedbackSent ? `<div class="feedback-thanks">✓ ${t('feedbackThanks')}</div>` : `<form id="feedback-form"><label class="sr-only" for="feedback">${t('feedbackTitle')}</label><textarea id="feedback" maxlength="500" placeholder="${t('feedbackPlaceholder')}" required></textarea><button class="button button-outline" type="submit">${t('feedbackSend')} <span>↗</span></button></form>`}</section>`;
}

function renderHome() {
  const filtered = filteredEvents();
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  if (state.page > totalPages) state.page = totalPages;
  const pageEvents = filtered.slice((state.page - 1) * pageSize, state.page * pageSize);
  return `<main>
    <section class="hero-section">
      <div class="hero-topline"><span>${t('heroKicker')}</span><span class="hero-line"></span><span>${t('heroPlaces')}</span></div>
      <div class="hero-grid"><div><h1>${t('heroTitle')}</h1></div><div class="hero-side"><p>${t('heroBody')}</p><a class="scroll-cue" href="#events"><span>↓</span> ${t('allEvents')}</a></div></div>
    </section>
    ${renderSearchAndFilters()}
    ${renderFeatured()}
    <section class="events-section" id="events" aria-labelledby="events-title"><div class="section-heading"><div><p class="eyebrow">03 / ${t('showing')}</p><h2 id="events-title">${t('allEvents')}</h2></div><p class="result-count">${interpolate(t('resultsCount'), { count: filtered.length })}</p></div>${pageEvents.length ? `<div class="events-grid">${pageEvents.map(renderEventCard).join('')}</div>${renderPagination(totalPages)}` : `<div class="empty-state"><span>⌁</span><h3>${t('noResults')}</h3><p>${t('noResultsBody')}</p><button class="button button-outline" id="empty-clear" type="button">${t('clearFilters')}</button></div>`}</section>
    ${renderFeedback()}
    <section class="promoter-strip" id="promoters"><div><p class="eyebrow">04 / ${t('navPromoters')}</p><h2>${t('promoterTitle')}</h2><p>${t('promoterBody')}</p></div><span class="coming-soon">${t('soon')} <span>↗</span></span></section>
  </main>`;
}

function renderDetail() {
  const event = state.selectedEvent;
  if (!event) return `<main class="not-found"><span>⌁</span><h1>${t('errorNotFound')}</h1><button class="button button-red" data-back type="button">${t('back')}</button></main>`;
  return `<main class="detail-page"><button class="back-link" data-back type="button">← ${t('back')}</button><div class="detail-layout"><div class="detail-poster-wrap">${renderPoster(event, true)}${event.featured ? `<div class="detail-featured"><span>✦</span> ${t('starEvent')}</div>` : ''}</div><article class="detail-copy"><p class="eyebrow">${t('eventDetails')} / ${t('example')}</p>${renderCategoryChips(event)}<h1>${escapeHTML(eventName(event))}</h1><p class="detail-description">${escapeHTML(eventDescription(event))}</p><div class="detail-facts"><div><span>${t('dateLabel')}</span><strong>${formatDate(event.date)}</strong></div><div><span>${t('timeLabel')}</span><strong>${event.time}</strong></div><div><span>${t('placeLabel')}</span><strong>${escapeHTML(eventCity(event))}${eventDepartment(event) ? ` · ${escapeHTML(eventDepartment(event))}` : ''}</strong>${event.zone ? `<small>${escapeHTML(event.zone)}</small>` : ''}</div><div><span>${t('priceLabel')}</span><strong>${escapeHTML(formatPrice(event.price))}</strong></div></div><div class="detail-actions"><button class="button button-red" type="button" data-noop>${t('whatsapp')} <span>↗</span></button><div class="action-row"><button class="button button-outline" type="button" data-noop>${t('instagram')}</button><button class="button button-outline" type="button" data-noop>${t('share')}</button><button class="button button-outline" type="button" data-noop>${t('schedule')}</button></div></div></article></div></main>`;
}

function renderFooter() {
  return `<footer class="site-footer"><div class="footer-logo"><span>Pwo</span><strong>Gram</strong></div><p>${t('footerLine')}</p><span>${t('footerNote')}</span></footer>`;
}

function renderLightbox() {
  if (!state.lightboxEvent) return '';
  const event = state.lightboxEvent;
  return `<div class="lightbox" role="dialog" aria-modal="true" aria-label="${t('openPoster')}" tabindex="-1"><button class="lightbox-close" id="lightbox-close" type="button" aria-label="${t('close')}">×</button><div class="lightbox-image">${renderPoster(event, true)}</div><p>${escapeHTML(eventName(event))}</p><small>${t('zoomHint')}</small></div>`;
}

function render() {
  state.selectedEvent = state.selectedEvent ?? getEventFromPath();
  document.body.dataset.theme = state.theme;
  document.body.dataset.lang = state.lang;
  updateMeta();
  app.innerHTML = `${renderHeader()}${state.selectedEvent ? renderDetail() : renderHome()}${renderFooter()}${renderLightbox()}`;
  bindEvents();
  if (state.lightboxEvent) document.querySelector('.lightbox')?.focus();
}

function getEventFromPath() {
  const match = window.location.pathname.match(/^\/evenement\/([^/]+)/);
  return match ? events.find((event) => event.id === match[1]) ?? null : null;
}

function openEvent(id) {
  const event = events.find((item) => item.id === id);
  if (!event) return;
  state.selectedEvent = event;
  history.pushState({}, '', `/evenement/${event.id}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}

function clearFilters() {
  Object.assign(state, { query: '', category: '', department: '', city: '', date: 'all', page: 1 });
  render();
}

function bindEvents() {
  document.querySelector('#language-toggle')?.addEventListener('click', () => { state.lang = state.lang === 'kre' ? 'fr' : 'kre'; localStorage.setItem('pwogram-language', state.lang); render(); });
  document.querySelector('#theme-toggle')?.addEventListener('click', () => { state.theme = state.theme === 'dark' ? 'light' : 'dark'; localStorage.setItem('pwogram-theme', state.theme); render(); });
  document.querySelector('#menu-toggle')?.addEventListener('click', () => { state.menuOpen = !state.menuOpen; render(); });
  document.querySelectorAll('[data-close-menu]').forEach((link) => link.addEventListener('click', () => { state.menuOpen = false; document.querySelector('.mobile-menu')?.classList.remove('is-open'); }));
  document.querySelector('#filter-trigger')?.addEventListener('click', () => { state.filtersOpen = !state.filtersOpen; render(); });
  document.querySelector('#clear-filters')?.addEventListener('click', clearFilters);
  document.querySelector('#empty-clear')?.addEventListener('click', clearFilters);
  document.querySelector('#event-search')?.addEventListener('input', (event) => { state.query = event.target.value; state.page = 1; render(); const input = document.querySelector('#event-search'); input?.focus(); input?.setSelectionRange(state.query.length, state.query.length); });
  document.querySelector('#category-filter')?.addEventListener('change', (event) => { state.category = event.target.value; state.page = 1; render(); });
  document.querySelector('#department-filter')?.addEventListener('change', (event) => { state.department = event.target.value; state.city = ''; state.page = 1; render(); });
  document.querySelector('#city-filter')?.addEventListener('change', (event) => { state.city = event.target.value; state.page = 1; render(); });
  document.querySelector('#date-filter')?.addEventListener('change', (event) => { state.date = event.target.value; state.page = 1; render(); });
  document.querySelectorAll('[data-event]').forEach((button) => button.addEventListener('click', () => openEvent(button.dataset.event)));
  document.querySelectorAll('[data-lightbox]').forEach((button) => button.addEventListener('click', (event) => { event.stopPropagation(); state.lightboxEvent = events.find((item) => item.id === button.dataset.lightbox); render(); }));
  document.querySelector('#lightbox-close')?.addEventListener('click', () => { state.lightboxEvent = null; render(); });
  document.querySelector('.lightbox')?.addEventListener('click', (event) => { if (event.target.classList.contains('lightbox')) { state.lightboxEvent = null; render(); } });
  document.querySelectorAll('[data-back]').forEach((button) => button.addEventListener('click', () => { state.selectedEvent = null; history.pushState({}, '', '/'); render(); }));
  document.querySelectorAll('[data-page]').forEach((button) => button.addEventListener('click', () => { state.page = Number(button.dataset.page); render(); document.querySelector('#events')?.scrollIntoView({ behavior: 'smooth' }); }));
  document.querySelector('#feedback-form')?.addEventListener('submit', (event) => { event.preventDefault(); state.feedbackSent = true; render(); });
  document.querySelectorAll('[data-noop]').forEach((button) => button.addEventListener('click', () => { button.classList.add('is-clicked'); setTimeout(() => button.classList.remove('is-clicked'), 500); }));
}

window.addEventListener('popstate', () => { state.selectedEvent = getEventFromPath(); render(); });
window.addEventListener('keydown', (event) => { if (event.key === 'Escape' && state.lightboxEvent) { state.lightboxEvent = null; render(); } });

render();
