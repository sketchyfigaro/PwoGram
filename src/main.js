import { translations, interpolate } from './i18n.js';
import { categories, departments, events as demoEvents, getCategory, getCity, getDepartment } from './data.js';
import { rules } from './rules.js';
import { siteContact } from './siteConfig.js';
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
  authUser: null,
  authModal: null,
  authMode: 'login',
  accountType: 'promoter',
  authError: '',
  authSubmitting: false,
  dashboardError: '',
  remoteEvents: [],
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
function roleLabel(role) { return role === 'admin' ? t('roleAdmin') : role === 'promoter' ? t('rolePromoter') : t('accountUser'); }
function isFreeEvent(event) { return String(event.price?.kre || '').toLocaleLowerCase() === 'gratis' || String(event.price?.fr || '').toLocaleLowerCase() === 'gratuit'; }
function allEvents() { return [...demoEvents, ...state.remoteEvents]; }
function placementEvents() {
  const active = allEvents().filter((item) => new Date(`${item.date}T${item.time || '00:00'}`) >= new Date('2026-11-15T12:00:00'));
  const byDate = (a, b) => `${a.date}${a.time || ''}${a.id}`.localeCompare(`${b.date}${b.time || ''}${b.id}`);
  const paid = active.filter((event) => !isFreeEvent(event)).sort(byDate);
  const free = active.filter(isFreeEvent).sort(byDate);
  return [...paid.slice(0, 3), ...paid.slice(3), ...free];
}
function placementForEvent(event) {
  const ordered = placementEvents();
  const index = ordered.findIndex((item) => item.id === event.id);
  if (index >= 0 && index < 3) return { tier: 'gold', label: t('goldTier'), star: true, position: index + 1 };
  if (index >= 3 && !isFreeEvent(event)) return { tier: 'red', label: t('sponsoredRibbon'), star: false, position: index + 1 };
  return { tier: 'standard', label: t('free'), star: false, position: index + 1 };
}
async function trackMetric(eventId, action) { fetch('/api/analytics', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId, action, referrer: document.referrer || null }) }).catch(() => {}); }

function updateMeta() {
  const locale = currentLocale();
  const title = state.selectedEvent ? `${eventName(state.selectedEvent)} · PwoGram` : `PwoGram — ${locale.heroTitle}`;
  document.documentElement.lang = locale.code;
  document.title = title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', `${locale.heroTitle} ${locale.heroBody}`);
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', title);
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', state.selectedEvent ? eventDescription(state.selectedEvent) : locale.footerLine);
  const ogImage = state.selectedEvent?.poster?.[state.lang] || state.selectedEvent?.poster?.url || '';
  document.querySelector('meta[property="og:image"]')?.setAttribute('content', ogImage ? new URL(ogImage, window.location.origin).href : '');
}

function filteredEvents() {
  const query = state.query.trim().toLocaleLowerCase();
  const now = new Date('2026-11-15T12:00:00');
  const ranked = placementEvents();
  return ranked.filter((event) => {
    if (new Date(`${event.date}T${event.time}`) < now) return false;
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
      <div class="logo-lockup"><a class="logo" href="/" aria-label="PwoGram"><span>Pwo</span><strong>Gram</strong></a><span class="logo-signature">${t('brandSignature')}</span></div>
      <div class="header-actions">
        <button class="top-control lang-toggle" id="language-toggle" type="button" aria-label="${t('languageLabel')}">${state.lang === 'kre' ? 'KRE' : 'FR'}</button>
        <button class="top-control theme-toggle" id="theme-toggle" type="button" aria-label="${state.theme === 'dark' ? t('themeLight') : t('themeDark')}">${state.theme === 'dark' ? '☼' : '◐'} <span class="theme-label">${state.theme === 'dark' ? t('themeLight') : t('themeDark')}</span></button>
        <button class="top-control account-trigger" id="auth-header-trigger" type="button" aria-label="${state.authUser ? t('authAccount') : t('authLogin')}"><span class="account-icon" aria-hidden="true">◎</span><span class="account-label">${state.authUser ? t('authAccount') : t('accountButton')}</span></button>
        <button class="menu-toggle" id="menu-toggle" type="button" aria-expanded="${state.menuOpen}" aria-label="${state.menuOpen ? t('menuClose') : t('menuOpen')}"><span></span><span></span><span></span></button>
      </div>
    </div>
    <div class="mobile-menu ${state.menuOpen ? 'is-open' : ''}">
      <nav aria-label="${t('mainNavLabel')}">
        <a href="#events" data-close-menu>${t('navEvents')} <span>01</span></a>
        <a href="#categories" data-close-menu>${t('navCategories')} <span>02</span></a>
        <a href="#promoters" data-close-menu>${t('navPromoters')} <span>03</span></a>
        <a href="#users" data-close-menu>${t('navUsers')} <span>04</span></a>
      </nav>
      ${state.authUser ? `<div class="menu-account"><span class="account-dot">◉</span><span><strong>${escapeHTML(state.authUser.email)}</strong><small>${roleLabel(state.authUser.role)}</small></span></div><button class="button button-outline menu-auth-action" type="button" data-account>${t('authAccount')}</button><button class="button button-outline menu-auth-action" type="button" data-logout>${t('authLogout')}</button>` : `<div class="menu-auth-links"><button class="button button-outline" type="button" data-auth-open="login">${t('authLogin')}</button><button class="button button-red" type="button" data-auth-open="register">${t('authRegister')}</button></div>`}
      <button class="button button-red menu-publish" type="button" data-publish>${t('publish')}</button>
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
  if (!poster) return `<div class="poster-button poster-placeholder ${large ? 'poster-large' : ''}" aria-label="${t('noPoster')}"><span aria-hidden="true">✦</span><small>${t('noPoster')}</small></div>`;
  const isPdf = poster?.type === 'pdf';
  if (isPdf) return `<a class="poster-button poster-file ${large ? 'poster-large' : ''}" href="${escapeHTML(poster.url)}" target="_blank" rel="noopener noreferrer" aria-label="${t('openPoster')}: ${escapeHTML(eventName(event))}"><span class="poster-file-type">PDF</span><span class="poster-file-name">${escapeHTML(poster.name || t('posterField'))}</span><span class="poster-tag">${t('posterField')}</span></a>`;
  const src = poster?.[state.lang] || poster?.url;
  const alt = poster?.alt?.[state.lang] || eventName(event);
  return `<button class="poster-button ${large ? 'poster-large' : ''}" data-lightbox="${event.id}" type="button" aria-label="${t('openPoster')}: ${escapeHTML(eventName(event))}"><img src="${escapeHTML(src)}" alt="${escapeHTML(alt)}" loading="lazy" draggable="false" /><span class="poster-tag">${t('posterField')}</span><span class="poster-open" aria-hidden="true">+</span></button>`;
}

function renderCategoryChips(event) {
  return `<div class="category-chips">${event.categories.slice(0, 3).map((id) => `<span>${escapeHTML(categoryLabel(id))}</span>`).join('')}</div>`;
}

function renderLocation(event) {
  return `<div class="location-line"><span class="location-pin">${event.online ? '◌' : '⌖'}</span><span>${escapeHTML(eventCity(event))}${eventDepartment(event) ? `<small>${escapeHTML(eventDepartment(event))}</small>` : ''}${event.zone ? `<small class="zone-line">${escapeHTML(event.zone)}</small>` : ''}</span></div>`;
}

function renderEventCard(event) {
  const placement = placementForEvent(event);
  return `<article class="event-card" id="event-${event.id}">
    ${renderPoster(event)}
    <div class="card-content">
      <div class="placement-line"><span class="placement-badge placement-${placement.tier}">${placement.star ? '✦ ' : ''}${placement.label}</span></div>
      ${renderCategoryChips(event)}
      <h3>${escapeHTML(eventName(event))}</h3>
      <div class="event-datetime"><span>${formatDate(event.date, true)}</span><span>${event.time}</span></div>
      ${renderLocation(event)}
      <div class="card-bottom"><span class="card-price">${escapeHTML(formatPrice(event.price))}</span><button class="text-link" data-event="${event.id}" type="button">${t('moreInfo')}</button></div>
    </div>
  </article>`;
}

function renderFeatured() {
  const featured = allEvents().find((event) => event.featured) ?? allEvents()[0];
  if (!featured) return `<section class="featured-section featured-empty" aria-labelledby="featured-title"><div class="section-index"><span class="gold-star">✦</span><span>02</span></div><div class="featured-copy"><p class="eyebrow">${t('featuredKicker')}</p><h2 id="featured-title">${t('noEventsYet')}</h2><p>${t('noEventsYetBody')}</p></div></section>`;
  return `<section class="featured-section" aria-labelledby="featured-title">
    <div class="section-index"><span class="gold-star">✦</span><span>02</span></div>
    <div class="featured-copy"><p class="eyebrow">${t('featuredKicker')}</p><h2 id="featured-title">${escapeHTML(eventName(featured))}</h2><p>${t('featuredBody')}</p><button class="button button-red" data-event="${featured.id}" type="button">${t('featuredCta')}</button></div>
    <div class="featured-poster">${renderPoster(featured, true)}<div class="featured-stamp"><span>✦</span><small>${t('starEvent')}</small></div></div>
  </section>`;
}

function renderPagination(totalPages) {
  return `<div class="pagination"><button class="pagination-button" data-page="${state.page - 1}" ${state.page === 1 ? 'disabled' : ''} type="button">${t('previous')}</button><span>${interpolate(t('pageOf'), { current: state.page, total: totalPages })}</span><button class="pagination-button" data-page="${state.page + 1}" ${state.page === totalPages ? 'disabled' : ''} type="button">${t('next')}</button></div>`;
}

function renderFeedback() {
  return `<section class="feedback-section"><div><p class="eyebrow">${t('feedbackKicker')}</p><h2>${t('feedbackTitle')}</h2></div>${state.feedbackSent ? `<div class="feedback-thanks">✓ ${t('feedbackThanks')}</div>` : `<form id="feedback-form"><label class="sr-only" for="feedback">${t('feedbackTitle')}</label><textarea id="feedback" maxlength="500" placeholder="${t('feedbackPlaceholder')}" required></textarea><button class="button button-outline" type="submit">${t('feedbackSend')}</button></form>`}</section>`;
}

function renderHome() {
  const filtered = filteredEvents();
  const pageSize = 50;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  if (state.page > totalPages) state.page = totalPages;
  const pageEvents = filtered.slice((state.page - 1) * pageSize, state.page * pageSize);
  return `<main>
    <section class="hero-section">
      <div class="hero-topline"><span>${t('heroKicker')}</span><span class="hero-line"></span><span>${t('heroPlaces')}</span></div>
      <div class="hero-grid"><div><h1>${t('heroTitle')}</h1><p class="hero-description">${t('heroBody')}</p></div><div class="hero-side"><a class="scroll-cue" href="#events"><span>↓</span> ${t('allEvents')}</a></div></div>
    </section>
    ${renderSearchAndFilters()}
    ${renderFeatured()}
    <section class="events-section" id="events" aria-labelledby="events-title"><div class="section-heading"><div><p class="eyebrow">03 / ${t('showing')}</p><h2 id="events-title">${t('allEvents')}</h2></div><p class="result-count">${interpolate(t('resultsCount'), { count: filtered.length })}</p></div>${pageEvents.length ? `<div class="events-grid">${pageEvents.map(renderEventCard).join('')}</div>${renderPagination(totalPages)}` : `<div class="empty-state"><span>⌁</span><h3>${t('noResults')}</h3><p>${t('noResultsBody')}</p><button class="button button-outline" id="empty-clear" type="button">${t('clearFilters')}</button></div>`}</section>
    ${renderFeedback()}
    <section class="promoter-strip" id="promoters"><div><p class="eyebrow">03 / ${t('navPromoters')}</p><h2>${t('promoterTitle')}</h2><p>${t('promoterBody')}</p></div><div class="strip-actions"><button class="button button-red" type="button" data-publish>${t('publish')}</button><button class="button button-outline" type="button" data-auth-open="register" data-account-type="promoter">${t('createPromoterAccount')}</button></div></section>
    <section class="promoter-strip user-strip" id="users"><div><p class="eyebrow">04 / ${t('navUsers')}</p><h2>${t('usersTitle')}</h2><p>${t('usersBody')}</p></div><button class="button button-outline" type="button" data-auth-open="register" data-account-type="user">${t('createUserAccount')}</button></section>
  </main>`;
}

function detailUrl(event) { return new URL(`/evenement/${event.id}`, window.location.origin).href; }
function eventWhatsApp(event) { return event.whatsapp || event.whatsappPhone || event.whatsapp_phone || ''; }
function eventInstagram(event) { return event.instagram || event.instagramUrl || event.instagram_url || ''; }
function normalizePhoneClient(value) { const digits = String(value || '').replace(/\D/g, ''); if (digits.length === 8) return `509${digits}`; if (digits.length === 11 && digits.startsWith('509')) return digits; return ''; }
function normalizeInstagramClient(value) { const raw = String(value || '').trim().replace(/^@/, ''); if (!raw) return ''; if (/^https?:\/\//i.test(raw)) return /^https?:\/\/(?:www\.)?instagram\.com\/[A-Za-z0-9._]+\/?(?:\?.*)?$/i.test(raw) ? raw : ''; return /^[A-Za-z0-9._]+$/.test(raw) ? `https://www.instagram.com/${raw}/` : ''; }
function calendarStamp(date, time) { return `${String(date).replaceAll('-', '')}T${String(time || '00:00').replace(':', '')}00`; }
function nextDate(date) { const value = new Date(`${date}T12:00:00`); value.setDate(value.getDate() + 1); return value.toISOString().slice(0, 10); }
function calendarInfo(event) { const allDay = Boolean(event.allDay || event.all_day || !event.time); const startDate = event.date; const startTime = event.time || '00:00'; const endDate = allDay ? nextDate(startDate) : startDate; const endTime = event.endTime || event.end_time || (() => { const value = new Date(`${startDate}T${startTime}:00`); value.setHours(value.getHours() + 3); return value.toTimeString().slice(0, 5); })(); return { allDay, startDate, startTime, endDate, endTime }; }
function calendarLocation(event) { return event.online ? '' : [eventCity(event), event.zone].filter(Boolean).join(', '); }
function icsEscape(value) { return String(value || '').replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replaceAll('\n', '\\n'); }
function buildICS(event) {
  const info = calendarInfo(event);
  const url = detailUrl(event);
  const stamp = calendarStamp(new Date().toISOString().slice(0, 10), new Date().toTimeString().slice(0, 5));
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PwoGram//Haiti Agenda//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:${event.id}@pwogram`, `DTSTAMP:${stamp}Z`];
  if (info.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${info.startDate.replaceAll('-', '')}`);
    lines.push(`DTEND;VALUE=DATE:${info.endDate.replaceAll('-', '')}`);
  } else {
    lines.push(`DTSTART;TZID=America/Port-au-Prince:${calendarStamp(info.startDate, info.startTime)}`);
    lines.push(`DTEND;TZID=America/Port-au-Prince:${calendarStamp(info.endDate, info.endTime)}`);
  }
  lines.push(`SUMMARY:${icsEscape(eventName(event))}`);
  lines.push(`DESCRIPTION:${icsEscape(eventDescription(event) + '\n' + url)}`);
  lines.push(`LOCATION:${icsEscape(calendarLocation(event))}`);
  lines.push(`URL:${url}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n');
}
function downloadICS(event, type) { trackClick(event.id, type); const blob = new Blob([buildICS(event)], { type: 'text/calendar;charset=utf-8' }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `${event.id}.ics`; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 1000); }
function trackClick(eventId, type) { fetch('/api/clics', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId, type }) }).catch(() => {}); }
function copyText(value) { if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value); const area = document.createElement('textarea'); area.value = value; area.style.position = 'fixed'; area.style.opacity = '0'; document.body.appendChild(area); area.select(); document.execCommand('copy'); area.remove(); return Promise.resolve(); }

function renderDetail() {
  const event = state.selectedEvent;
  if (!event) return `<main class="not-found"><span>⌁</span><h1>${t('errorNotFound')}</h1><button class="button button-red" data-back type="button">${t('back')}</button></main>`;
  const placement = placementForEvent(event);
  const phone = normalizePhoneClient(eventWhatsApp(event));
  const instagram = normalizeInstagramClient(eventInstagram(event));
  const name = eventName(event);
  const whatsappHref = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(t('whatsappPrompt', { name }))}` : '';
  const infoButton = phone ? `<a class="button button-red" href="${whatsappHref}" target="_blank" rel="noopener noreferrer" data-detail-click="whatsapp" data-detail-event="${event.id}">${t('whatsapp')}</a>` : '';
  const instagramButton = instagram ? `<a class="button button-outline" href="${instagram}" target="_blank" rel="noopener noreferrer" data-detail-click="instagram" data-detail-event="${event.id}">${t('instagram')}</a>` : '';
  const origin = event.publicationSource === 'pwogram' ? `<div class="publication-origin publication-origin-pwogram"><strong>${t('originPwogram')}</strong><span>${t('originPwogramNote')}</span>${event.organizer?.name ? `<small>${t('trueOrganizer')}: ${escapeHTML(event.organizer.name)}</small>` : ''}</div>` : `<div class="publication-origin"><strong>${t('originOrganizer')}</strong></div>`;
  return `<main class="detail-page"><button class="back-link" data-back type="button">← ${t('back')}</button><div class="detail-layout"><div class="detail-poster-wrap">${renderPoster(event, true)}${placement.star ? `<div class="detail-featured"><span>✦</span> ${placement.label}</div>` : placement.tier !== 'standard' ? `<div class="sponsored-ribbon">${placement.label}</div>` : ''}</div><article class="detail-copy"><p class="eyebrow">${t('eventDetails')}</p>${origin}${renderCategoryChips(event)}<h1>${escapeHTML(name)}</h1><p class="detail-description">${escapeHTML(eventDescription(event))}</p><div class="detail-facts"><div><span>${t('dateLabel')}</span><strong>${formatDate(event.date)}</strong></div><div><span>${t('timeLabel')}</span><strong>${event.time || t('calendarAllDay')}</strong></div><div><span>${t('placeLabel')}</span><strong>${escapeHTML(eventCity(event))}${eventDepartment(event) ? ` · ${escapeHTML(eventDepartment(event))}` : ''}</strong>${event.zone ? `<small>${escapeHTML(event.zone)}</small>` : ''}</div><div><span>${t('priceLabel')}</span><strong>${escapeHTML(formatPrice(event.price))}</strong></div></div><div class="detail-actions">${infoButton}<div class="action-row">${instagramButton}<button class="button button-outline" type="button" data-detail-share="${event.id}">${t('share')}</button><button class="button button-outline" type="button" data-calendar-toggle="${event.id}">${t('schedule')}</button></div><div class="calendar-menu" data-calendar-menu="${event.id}" hidden><p>${t('calendarMenu')}</p><button type="button" data-calendar="google">${t('calendarGoogle')}</button><button type="button" data-calendar="apple">${t('calendarApple')}</button><button type="button" data-calendar="outlook">${t('calendarOutlook')}</button></div><div class="share-fallback" data-share-fallback="${event.id}" hidden><a href="https://wa.me/?text=${encodeURIComponent(`${name} — ${detailUrl(event)}`)}" target="_blank" rel="noopener noreferrer" data-detail-click="pataje" data-detail-event="${event.id}">${t('shareWhatsApp')}</a><button type="button" data-copy-link="${event.id}">${t('copyLink')}</button></div><details class="report-box"><summary>${t('reportEvent')}</summary><form data-report-form="${event.id}"><h3>${t('reportTitle')}</h3><label>${t('reportCategory')}<select name="category"><option value="incorrect_info">${t('reportIncorrect')}</option><option value="unsafe">${t('reportUnsafe')}</option><option value="spam">${t('reportSpam')}</option><option value="other">${t('reportOther')}</option></select></label><label>${t('reportNote')}<textarea name="note" maxlength="500" minlength="5" required></textarea></label><button class="button button-outline" type="submit">${t('reportSend')}</button><p class="form-status" data-report-status></p></form></details></div></article></div></main>`;
}

function renderBetaDashboard(kind) {
  const admin = kind === 'admin';
  const title = admin ? (state.lang === 'kre' ? 'Tablo administratè' : 'Tableau administrateur') : (state.lang === 'kre' ? 'Espas pwomotè' : 'Espace promoteur');
  const intro = admin ? (state.lang === 'kre' ? 'Kontwòl validasyon, plas sponsorize ak automatisation.' : 'Validation, placements sponsorisés et automatisations.') : (state.lang === 'kre' ? 'Swiv evènman ou yo ak rezilta yo, san done pèsonèl vizitè yo.' : 'Suivez vos événements et leurs résultats, sans données personnelles des visiteurs.');
  return `<main class="dashboard-page"><div class="dashboard-hero"><p class="eyebrow">PwoGram / BETA PUBLIK</p><h1>${title}</h1><p>${intro}</p><button class="back-link" data-back>← ${t('back')}</button></div><div id="dashboard-content" class="dashboard-content"><div class="dashboard-loading">${state.lang === 'kre' ? 'N ap chaje done yo…' : 'Chargement des données…'}</div></div></main>`;
}

async function adminRequest(url, body) {
  try {
    const response = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      state.dashboardError = payload.code || t('authServerError');
    } else state.dashboardError = '';
  } catch {
    state.dashboardError = t('authServerError');
  }
  render();
}

function formatTrialDate(value) {
  if (!value) return '';
  const date = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString(state.lang === 'fr' ? 'fr-FR' : 'ht-HT');
}

function eventStatusLabel(status) {
  const key = status === 'approved' ? 'eventStatusApproved' : status === 'rejected' ? 'eventStatusRejected' : 'eventStatusPending';
  return t(key);
}

function renderTrialPanel(trial) {
  if (!trial) return '';
  const noticeKey = trial.notice === '7' ? 'trialNotice7' : trial.notice === '3' ? 'trialNotice3' : trial.notice === '1' ? 'trialNotice1' : trial.notice === 'expired' ? 'trialExpiredNotice' : '';
  const status = trial.status === 'expired' ? t('trialExpired') : t('trialActive');
  const remaining = trial.status === 'expired' ? t('trialExpired') : interpolate(t('trialDaysRemaining'), { days: trial.days_remaining });
  return `<section class="dashboard-panel trial-panel"><div class="panel-heading"><h2>${t('trialTitle')}</h2><span>${status}</span></div><div class="trial-summary"><strong>${remaining}</strong><span>${t('trialStarts')} : ${formatTrialDate(trial.starts_at)} · ${t('trialEnds')} : ${formatTrialDate(trial.ends_at)}</span></div>${noticeKey ? `<p class="dashboard-note">${t(noticeKey)}</p>` : ''}<p>${t('trialAllFeatures')}</p></section>`;
}

function renderAdminCreateForm() {
  const fr = state.lang === 'fr';
  return `<section class="dashboard-panel"><div class="panel-heading"><h2>${fr ? 'Référencer un événement' : 'Referansye yon evènman'}</h2><span>${fr ? 'Création administrative, sans placement sponsorisé' : 'Kreyasyon administratif, san plas sponsorize'}</span></div><form id="admin-event-form" class="event-submit-form"><input type="hidden" name="publicationSource" value="pwogram" /><div class="form-row"><label>${fr ? 'Nom français' : 'Non franse'}<input name="nameFr" required maxlength="180" /></label><label>${fr ? 'Nom kreyòl' : 'Non kreyòl'}<input name="nameKre" required maxlength="180" /></label></div><div class="form-row"><label>${fr ? 'Description française' : 'Deskripsyon franse'}<textarea name="descriptionFr" required maxlength="2000"></textarea></label><label>${fr ? 'Description kreyòl' : 'Deskripsyon kreyòl'}<textarea name="descriptionKre" required maxlength="2000"></textarea></label></div><div class="form-row"><label>${t('dateEventLabel')}<input name="date" type="date" required /></label><label>${t('startTimeLabel')}<input name="time" type="time" required /></label><label>${t('endTimeLabel')}<input name="endTime" type="time" /></label></div><label class="checkbox-field"><input name="online" type="checkbox" value="true" /> ${t('onlineToggle')}</label><div class="form-row"><label>${t('department')}<select name="department"><option value="">${t('chooseDepartment')}</option>${departments.map((department) => `<option value="${department.id}">${escapeHTML(getLabel(department))}</option>`).join('')}</select></label><label>${t('city')}<select name="city"><option value="">${t('chooseCity')}</option></select></label></div><div class="form-row"><label>${fr ? 'Organisateur véritable' : 'Vrè òganizatè'}<input name="organizerName" maxlength="180" /></label><label>${fr ? 'WhatsApp organisateur' : 'WhatsApp òganizatè'}<input name="organizerContact" inputmode="tel" maxlength="40" /></label></div><label>${fr ? 'E-mail organisateur' : 'Imèl òganizatè'}<input name="organizerEmail" type="email" maxlength="254" /></label><button class="button button-red" type="submit">${fr ? 'Créer et publier le référencement' : 'Kreye epi pibliye referans lan'}</button><p class="form-status" id="admin-event-status"></p></form></section>`;
}

async function loadDashboard(kind) {
  const node = document.querySelector('#dashboard-content'); if (!node) return;
  const endpoint = kind === 'admin' ? '/api/admin/overview' : '/api/promoter/dashboard';
  try {
    const response = await fetch(endpoint, { credentials: 'same-origin' }); const payload = await response.json();
    if (!response.ok) { node.innerHTML = `<div class="dashboard-empty"><h2>${response.status === 403 ? t('promoterOnly') : t('authRequired')}</h2><button class="button button-red" data-auth-open="login">${t('authLogin')}</button></div>`; bindEvents(); return; }
    if (kind === 'admin') {
      const summary = payload.summary;
      const labels = state.lang === 'fr' ? { status: 'Statut', payment: 'Paiement', date: 'Date', note: 'Note', active: 'Actif' } : { status: 'Estati', payment: 'Peman', date: 'Dat', note: 'Nòt', active: 'Aktif' };
      const notice = state.dashboardError ? `<div class="dashboard-note">${escapeHTML(state.dashboardError)}</div>` : '';
      state.dashboardError = '';
      const eventRows = payload.events.map((event) => { const description = state.lang === 'fr' ? event.description_fr : event.description_kre; const price = state.lang === 'fr' ? event.price_fr : event.price_kre; const place = [event.city, event.department, event.zone].filter(Boolean).join(' · '); const posterLink = event.poster_mime ? `<a class="text-link" href="/api/admin/events/${event.id}/poster" target="_blank" rel="noopener noreferrer">${t('posterField')}</a>` : ''; const paymentProofLink = event.payment_proof_id ? `<a class="text-link" href="/api/admin/payment-proofs/${event.payment_proof_id}" target="_blank" rel="noopener noreferrer">${t('view_payment_proof')}</a>` : ''; const paymentAction = event.requested_tier === 'standard' ? '' : event.paid_status === 'confirmed' ? `<span class="admin-confirmed">✓ ${t('adminPaymentConfirmed')}</span>` : `<button class="button button-red" data-admin-payment="${event.id}" data-admin-tier="${event.requested_tier}">${t('adminConfirmPayment')}</button>`; return `<div class="admin-row"><div class="admin-row-main"><strong>${escapeHTML(state.lang === 'fr' ? event.name_fr : event.name_kre)}</strong><small>${labels.date} : ${event.event_date} · ${labels.status} : ${eventStatusLabel(event.status)} · ${labels.payment} : ${event.paid_status}</small><details class="admin-detail"><summary>${t('adminView')}</summary><p>${escapeHTML(description || '')}</p><p>${labels.date} : ${escapeHTML(event.event_date)} · ${escapeHTML(event.event_time || '')}<br>${escapeHTML(place)}<br>${escapeHTML(price || '')}<br>${escapeHTML(event.owner_email || '')}</p>${posterLink}${paymentProofLink}<form class="admin-origin-form" data-admin-origin-form="${event.id}"><select name="publicationSource"><option value="organizer" ${event.publication_source === 'organizer' ? 'selected' : ''}>${state.lang === 'fr' ? 'Publié par l’organisateur' : 'Pibliye pa òganizatè a'}</option><option value="pwogram" ${event.publication_source === 'pwogram' ? 'selected' : ''}>${state.lang === 'fr' ? 'Référencé par PwoGram' : 'Referansye pa PwoGram'}</option></select><input name="organizerName" maxlength="180" placeholder="${state.lang === 'fr' ? 'Organisateur véritable' : 'Vrè òganizatè'}" value="${escapeHTML(event.organizer_name || '')}" /><input name="organizerContact" maxlength="255" placeholder="WhatsApp" value="${escapeHTML(event.organizer_contact || '')}" /><input name="organizerEmail" maxlength="254" placeholder="E-mail" value="${escapeHTML(event.organizer_email || '')}" /><button class="button button-outline" type="submit">${state.lang === 'fr' ? 'Enregistrer' : 'Anrejistre'}</button></form></details></div><div class="row-actions"><button class="button button-outline" data-admin-status="approved" data-admin-event="${event.id}" ${event.status === 'approved' ? 'disabled' : ''}>${t('adminApprove')}</button><button class="button button-outline" data-admin-status="rejected" data-admin-event="${event.id}" ${event.status === 'rejected' ? 'disabled' : ''}>${t('adminReject')}</button>${paymentAction}</div></div>`; }).join('');
      const reportRows = (payload.reports || []).map((report) => `<div class="admin-row"><div class="admin-row-main"><strong>${escapeHTML(report.event_id)}</strong><small>${escapeHTML(report.note)} · ${report.created_at}</small><details class="admin-detail"><summary>${t('adminView')}</summary><p>${labels.note} : ${escapeHTML(report.note)}</p></details></div><div class="row-actions"><button class="button button-red" data-admin-report="${report.id}" data-admin-report-status="removed">${t('adminReportRemove')}</button></div></div>`).join('');
      const trialRows = (payload.trials || []).map((trial) => `<div class="admin-row"><div class="admin-row-main"><strong>${escapeHTML(trial.email)}</strong><small>${trial.status === 'expired' ? t('adminTrialExpired') : t('adminTrialActive')} · ${trial.days_remaining} ${state.lang === 'fr' ? 'jours' : 'jou'} · ${formatTrialDate(trial.ends_at)}</small></div></div>`).join('');
      node.innerHTML = `${notice}${renderAdminCreateForm()}<div class="metric-grid">${[[t('adminPending'), summary.pending], [t('adminPaid'), summary.paid], [t('adminVisitsToday'), summary.visitsToday], [t('adminReports'), summary.reports]].map(([label, value]) => `<div class="metric-card"><span>${label}</span><strong>${value}</strong></div>`).join('')}</div><section class="dashboard-panel"><div class="panel-heading"><h2>${t('adminEventsToReview')}</h2><span>${t('adminFirstPaid')}</span></div><div class="admin-list">${eventRows || `<p class="dashboard-empty">${t('adminNoPending')}</p>`}</div></section><section class="dashboard-panel"><div class="panel-heading"><h2>${t('adminTrialsTitle')}</h2><span>${payload.trials?.length || 0}</span></div><div class="admin-list">${trialRows || `<p class="dashboard-empty">${t('adminTrialNoData')}</p>`}</div></section><section class="dashboard-panel"><div class="panel-heading"><h2>${t('adminReportsTitle')}</h2><span>${summary.reports}</span></div><div class="admin-list">${reportRows || `<p class="dashboard-empty">${t('adminNoReports')}</p>`}</div></section><section class="dashboard-panel"><div class="panel-heading"><h2>${t('adminAutomationTitle')}</h2><span>${t('adminManualNote')}</span></div><div class="automation-grid">${Object.entries(payload.settings).map(([key, enabled]) => `<label><span>${key.replaceAll('_', ' ')}</span><input type="checkbox" data-automation="${key}" ${enabled ? 'checked' : ''}></label>`).join('')}</div></section>`;
    } else {
      node.innerHTML = `${renderTrialPanel(payload.trial)}<div class="dashboard-note">✓ ${state.lang === 'kre' ? 'Ou pa wè done pèsonèl vizitè yo.' : 'Aucune donnée personnelle de visiteur n’est enregistrée.'}</div><section class="dashboard-panel"><div class="panel-heading"><h2>${state.lang === 'fr' ? 'Proposer un événement' : 'Pwopoze yon evènman'}</h2><span>${state.lang === 'fr' ? 'Validation manuelle au début' : 'Administratè a valide manyèlman'}</span></div><form id="event-submit-form" class="event-submit-form" data-form-language="${state.lang}"><p class="form-language-note"><span>${t('selectedLanguage')}</span> : <strong>${t('languageName')}</strong></p><input type="hidden" name="sourceLang" value="${state.lang}" /><input type="hidden" name="nameKre" /><input type="hidden" name="nameFr" /><input type="hidden" name="descriptionKre" /><input type="hidden" name="descriptionFr" /><label class="file-field poster-upload-field">${t('posterField')}<input name="posterFile" type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" /><small>${t('accepted_formats')}</small></label><div class="form-row"><label>${t('nameLabel')}<input name="sourceName" required maxlength="180" placeholder="${t('namePlaceholder')}" /></label><label>${t('descriptionLabel')}<textarea name="sourceDescription" maxlength="2000" placeholder="${t('descriptionPlaceholder')}"></textarea></label></div><div class="form-row"><label>${t('dateEventLabel')}<input name="date" type="date" required aria-label="${t('dateEventLabel')}" /></label><label>${t('startTimeLabel')}<input name="time" type="time" aria-label="${t('startTimeLabel')}" /></label><label>${t('endTimeLabel')}<input name="endTime" type="time" aria-label="${t('endTimeLabel')}" /></label></div><label class="checkbox-field"><input name="online" type="checkbox" value="true" data-online-toggle /> ${t('onlineToggle')} — ${t('online')}</label><div class="location-fields" data-location-fields><div class="form-row"><label>${t('department')}<select name="department" data-publish-department required><option value="">${t('chooseDepartment')}</option>${departments.map((department) => `<option value="${department.id}">${escapeHTML(getLabel(department))}</option>`).join('')}</select></label><label>${t('city')}<select name="city" data-publish-city required disabled><option value="">${t('chooseCity')}</option></select></label></div><label>${t('zone')}<input name="zone" maxlength="120" placeholder="${t('addressPlaceholder')}" /></label></div><div class="form-row"><label>${t('whatsappField')}<input name="whatsappPhone" inputmode="tel" maxlength="32" placeholder="${t('whatsappField')}" /></label><label>${t('instagramField')}<input name="instagram" maxlength="255" placeholder="${t('instagramField')}" /></label></div><div class="form-row"><label>${t('priceLabel')}<input name="price" maxlength="80" placeholder="${t('free')}" /></label><label>${t('category')}<select name="categories" multiple aria-label="${t('categoryChoose')}">${categories.map((category) => `<option value="${category.id}">${escapeHTML(getLabel(category))}</option>`).join('')}</select><small>${t('categoryChoose')}</small></label></div><label>${t('tierChoose')}<select name="tier" required><option value="" disabled selected>${t('tierChoose')}</option><option value="standard">${t('standardTier')}</option><option value="gold">${t('goldTier')}</option><option value="red">${t('midTier')}</option><option value="blue">${t('lowTier')}</option></select></label><fieldset class="payment-proof-section" data-payment-proof hidden><legend>${t('payment_proof_section')}</legend><div class="payment-numbers"><strong>${t('paymentNumbersTitle')}</strong><span>${t('moncashNumber')} : ${siteContact.moncash}</span><span>${t('natcashNumber')} : ${siteContact.natcash}</span><small>${t('paymentNumbersNote')}</small></div><p>${t('placement_activation')}</p><div class="form-row"><label>${t('payment_method')}<select name="paymentMethod"><option value="">${t('payment_method')}</option><option value="moncash">MonCash</option><option value="natcash">NatCash</option></select></label><label>${t('declared_paid_amount')}<input name="declaredPaidAmount" maxlength="80" /></label></div><label>${t('transaction_reference')}<input name="transactionReference" maxlength="160" /></label><label class="file-field"><span>${t('upload_payment_proof')}</span><input name="paymentProofFile" type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" /><small>${t('accepted_formats')}</small></label></fieldset><p class="form-rules-note">${t('rulesNotice')} <a class="form-rules-link" href="/regles">${t('footerRules')}</a>.</p><button class="button button-red" type="submit">${t('submitForReview')}</button><p class="form-status" id="event-submit-status"></p></form></section><section class="dashboard-panel"><div class="panel-heading"><h2>${t('dashboardEvents')}</h2></div>${payload.events.map((event) => `<article class="promoter-event"><div><strong>${escapeHTML(state.lang === 'fr' ? event.name_fr : event.name_kre)}</strong><small>${eventStatusLabel(event.status)} · ${event.requested_tier} · ${event.paid_status}</small></div><div class="stats-row"><span>${t('statsViews')} <b>${event.stats.views}</b></span><span>${t('statsWhatsApp')} <b>${event.stats.whatsapp}</b></span><span>${t('statsInstagram')} <b>${event.stats.instagram}</b></span><span>${t('statsShare')} <b>${event.stats.share}</b></span><span>${t('statsSchedule')} <b>${event.stats.schedule}</b></span></div></article>`).join('') || `<div class="dashboard-empty"><h2>${state.lang === 'kre' ? 'Pa gen evènman ankò.' : 'Aucun événement pour le moment.'}</h2></div>`}</section><section class="dashboard-panel"><div class="panel-heading"><h2>${t('placementTitle')}</h2></div><p>${t('placementSummary')}</p></section>`;
    }
    bindEvents();
  } catch { node.innerHTML = `<div class="dashboard-empty"><h2>${t('authServerError')}</h2></div>`; }
}
function renderFooter() {
  return `<footer class="site-footer"><div class="footer-logo"><span>Pwo</span><strong>Gram</strong></div><div class="footer-contact"><p>${t('footerLine')}</p><span>${t('siteContactTitle')}</span><a href="mailto:${siteContact.primaryEmail}">${t('primaryEmailLabel')} : ${siteContact.primaryEmail}</a><a href="mailto:${siteContact.secondaryEmail}">${t('secondaryEmailLabel')} : ${siteContact.secondaryEmail}</a></div><a class="footer-link" href="/regles">${t('footerRules')}</a></footer>`;
}

function renderRulesDocument(text) {
  const lines = text.split(/\r?\n/);
  let html = '';
  let paragraph = [];
  let list = [];
  const flushParagraph = () => { if (paragraph.length) { html += `<p>${paragraph.map((line) => escapeHTML(line)).join('<br>')}</p>`; paragraph = []; } };
  const flushList = () => { if (list.length) { html += `<ul>${list.map((item) => `<li>${escapeHTML(item)}</li>`).join('')}</ul>`; list = []; } };
  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (!line) { flushParagraph(); flushList(); return; }
    if (line === '---') { flushParagraph(); flushList(); html += '<hr />'; return; }
    if (line.startsWith('- ')) { flushParagraph(); list.push(line.slice(2)); return; }
    flushList();
    const section = line.match(/^(\d+(?:\.\d+)?)\.\s+(.+)$/);
    if (section) { flushParagraph(); html += `<${section[1].includes('.') ? 'h3' : 'h2'}>${escapeHTML(line)}</${section[1].includes('.') ? 'h3' : 'h2'}>`; return; }
    if (line === 'Akseptasyon règ ak kondisyon yo' || line === 'Acceptation des règles et des conditions') { flushParagraph(); html += `<h2>${escapeHTML(line)}</h2>`; return; }
    if (index === 0) { flushParagraph(); html += `<h1>${escapeHTML(line)}</h1>`; return; }
    paragraph.push(line);
  });
  flushParagraph(); flushList();
  return html;
}

function renderRules() {
  return `<main class="rules-page"><p class="eyebrow">PwoGram</p><article class="rules-document">${renderRulesDocument(rules[state.lang])}</article><button class="back-link" data-back>${t('back')}</button></main>`;
}

function renderAuthModal() {
  if (!state.authModal) return '';
  if (state.authModal === 'account' && state.authUser) {
    const canDashboard = ['admin', 'promoter'].includes(state.authUser.role);
    return `<div class="auth-backdrop" data-auth-close><section class="auth-card account-card" role="dialog" aria-modal="true" aria-labelledby="account-title"><button class="auth-close" type="button" data-auth-close aria-label="${t('authClose')}">×</button><p class="eyebrow">${t('authAccount')}</p><h2 id="account-title">${t('authWelcome')}</h2><div class="account-summary"><div><span>${t('authEmail')}</span><strong>${escapeHTML(state.authUser.email)}</strong></div><div><span>${t('authRole')}</span><strong>${roleLabel(state.authUser.role)}</strong></div></div><p class="auth-security-note">${canDashboard ? (state.authUser.role === 'admin' ? t('adminManualNote') : t('promoterAccountNote')) : `${t('userAccountNote')} ${t('promoterOnly')}`}</p>${canDashboard ? `<button class="button button-red auth-submit" type="button" data-dashboard="${state.authUser.role === 'admin' ? 'admin' : 'promoteur'}">${state.authUser.role === 'admin' ? 'Tablo administratè' : 'Espas pwomotè'}</button>` : ''}<button class="button button-outline auth-submit" type="button" data-logout>${t('authLogout')}</button></section></div>`;
  }
  const isRegister = state.authMode === 'register';
  const accountChoice = isRegister ? `<fieldset class="account-type-choice"><legend>${t('account_type_choice')}</legend><p>${t('accountTypeHint')}</p><label><input type="radio" name="accountType" value="user" ${state.accountType === 'user' ? 'checked' : ''} /> ${t('accountUser')}</label><label><input type="radio" name="accountType" value="promoter" ${state.accountType === 'promoter' ? 'checked' : ''} /> ${t('accountPromoter')}</label><small id="account-type-note">${state.accountType === 'promoter' ? t('promoterAccountNote') : t('userAccountNote')}</small></fieldset>` : '';
  return `<div class="auth-backdrop" data-auth-close><section class="auth-card" role="dialog" aria-modal="true" aria-labelledby="auth-title"><button class="auth-close" type="button" data-auth-close aria-label="${t('authClose')}">×</button><p class="eyebrow">${isRegister ? t('promoterSignupTitle') : t('authLogin')}</p><h2 id="auth-title">${isRegister ? t('promoterSignupTitle') : t('authLogin')}</h2><p class="auth-intro">${isRegister ? t('promoterSignupSubtitle') : t('authWelcome')}</p>${state.authError ? `<div class="auth-error" role="alert">${escapeHTML(state.authError)}</div>` : ''}<form id="auth-form" class="auth-form"><label>${t('emailOrPhoneLabel')}<input name="email" type="text" inputmode="email" autocomplete="username" required maxlength="254" /></label><label>${t('authPassword')}<input name="password" type="password" autocomplete="${isRegister ? 'new-password' : 'current-password'}" required minlength="8" maxlength="128" /></label>${isRegister ? `<label>${t('authPasswordConfirm')}<input name="passwordConfirm" type="password" autocomplete="new-password" required minlength="8" maxlength="128" /><small>${t('authPasswordHint')}</small></label>${accountChoice}` : ''}<button class="button button-red auth-submit" type="submit" ${state.authSubmitting ? 'disabled' : ''}>${state.authSubmitting ? t('authLoading') : isRegister ? t('authCreateAccount') : t('authLoginSubmit')}</button></form><button class="auth-switch" type="button" data-auth-switch="${isRegister ? 'login' : 'register'}">${isRegister ? t('authSwitchToLogin') : t('authSwitchToRegister')}</button></section></div>`;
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
  const dashboardKind = window.location.pathname === '/admin' ? 'admin' : window.location.pathname === '/promoteur' ? 'promoter' : null;
  const rulesPage = window.location.pathname === '/regles';
  app.innerHTML = `${renderHeader()}${rulesPage ? renderRules() : dashboardKind ? renderBetaDashboard(dashboardKind) : state.selectedEvent ? renderDetail() : renderHome()}${renderFooter()}${renderAuthModal()}${renderLightbox()}`;
  bindEvents();
  if (dashboardKind) loadDashboard(dashboardKind);
  if (state.lightboxEvent) document.querySelector('.lightbox')?.focus();
}

function getEventFromPath() {
  const match = window.location.pathname.match(/^\/evenement\/([^/]+)/);
  return match ? allEvents().find((event) => event.id === match[1]) ?? null : null;
}

function openEvent(id) {
  const event = allEvents().find((item) => item.id === id);
  if (!event) return;
  state.selectedEvent = event;
  trackMetric(id, 'view');
  trackClick(id, 'vue');
  history.pushState({}, '', `/evenement/${event.id}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}

function clearFilters() {
  Object.assign(state, { query: '', category: '', department: '', city: '', date: 'all', page: 1 });
  render();
}

const authErrorKey = { invalid_email: 'authInvalidEmail', invalid_password: 'authInvalidPassword', email_in_use: 'authEmailInUse', invalid_credentials: 'authInvalidCredentials', server_error: 'authServerError', cross_site_request: 'authServerError' };

async function loadSession() {
  try {
    const response = await fetch('/api/auth/me', { credentials: 'same-origin' });
    const payload = await response.json();
    state.authUser = payload.user ?? null;
  } catch {
    state.authUser = null;
  }
  render();
}

async function loadPublicEvents() {
  try {
    const response = await fetch('/api/events/public', { credentials: 'same-origin' });
    const payload = await response.json();
    if (response.ok && Array.isArray(payload.events)) { state.remoteEvents = payload.events; render(); }
  } catch {
    state.remoteEvents = [];
  }
}

async function submitAuth(form) {
  const formData = new FormData(form);
  const email = String(formData.get('email') || '').trim();
  const password = String(formData.get('password') || '');
  const passwordConfirm = String(formData.get('passwordConfirm') || '');
  if (state.authMode === 'register' && password !== passwordConfirm) { state.authError = t('authPasswordMismatch'); render(); return; }
  state.authSubmitting = true;
  state.authError = '';
  render();
  try {
    const response = await fetch(`/api/auth/${state.authMode}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, accountType: state.accountType }) });
    const payload = await response.json();
    if (!response.ok) { state.authError = t(authErrorKey[payload.code] || 'authServerError'); state.authSubmitting = false; render(); return; }
    state.authUser = payload.user;
    state.authModal = null;
    state.authSubmitting = false;
    state.authError = '';
    render();
  } catch {
    state.authError = t('authServerError');
    state.authSubmitting = false;
    render();
  }
}

async function logout() {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  state.authUser = null;
  state.authModal = null;
  render();
}

function syncPublishLocation(form) {
  const online = form.querySelector('[data-online-toggle]')?.checked;
  const fields = form.querySelector('[data-location-fields]');
  const department = form.querySelector('[data-publish-department]');
  const city = form.querySelector('[data-publish-city]');
  if (fields) fields.hidden = online;
  [department, city].forEach((input) => { if (input) input.required = !online; });
  if (online) { if (department) department.value = ''; if (city) city.value = ''; }
}

function updatePublishCities(form) {
  const department = departments.find((item) => item.id === form.querySelector('[data-publish-department]')?.value);
  const city = form.querySelector('[data-publish-city]');
  if (!city) return;
  city.innerHTML = `<option value="">${t('chooseCity')}</option>${(department?.cities || []).map((item) => `<option value="${item.id}">${escapeHTML(getLabel(item))}</option>`).join('')}`;
  city.disabled = !department;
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
  document.querySelectorAll('[data-lightbox]').forEach((button) => button.addEventListener('click', (event) => { event.stopPropagation(); state.lightboxEvent = allEvents().find((item) => item.id === button.dataset.lightbox); render(); }));
  document.querySelector('#lightbox-close')?.addEventListener('click', () => { state.lightboxEvent = null; render(); });
  document.querySelector('.lightbox')?.addEventListener('click', (event) => { if (event.target.classList.contains('lightbox')) { state.lightboxEvent = null; render(); } });
  document.querySelectorAll('[data-back]').forEach((button) => button.addEventListener('click', () => { state.selectedEvent = null; history.pushState({}, '', '/'); render(); }));
  document.querySelectorAll('[data-page]').forEach((button) => button.addEventListener('click', () => { state.page = Number(button.dataset.page); render(); document.querySelector('#events')?.scrollIntoView({ behavior: 'smooth' }); }));
  document.querySelector('#feedback-form')?.addEventListener('submit', (event) => { event.preventDefault(); state.feedbackSent = true; render(); });
  document.querySelectorAll('[data-report-form]').forEach((form) => form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const status = form.querySelector('[data-report-status]');
    const data = new FormData(form);
    const response = await fetch('/api/reports', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId: form.dataset.reportForm, category: data.get('category'), note: data.get('note') }) }).catch(() => null);
    const payload = response ? await response.json().catch(() => ({})) : {};
    if (status) status.textContent = response?.ok ? t('reportSent') : payload.code === 'invalid_report' ? t('reportRequired') : t('authServerError');
    if (response?.ok) form.reset();
  }));
  document.querySelectorAll('[data-noop]').forEach((button) => button.addEventListener('click', () => { button.classList.add('is-clicked'); setTimeout(() => button.classList.remove('is-clicked'), 500); }));
  document.querySelectorAll('[data-detail-click]').forEach((link) => link.addEventListener('click', () => { trackClick(link.dataset.detailEvent, link.dataset.detailClick); }));
  document.querySelectorAll('[data-detail-share]').forEach((button) => button.addEventListener('click', async () => { const event = state.selectedEvent; trackClick(event.id, 'pataje'); const shareData = { title: eventName(event), text: `${eventName(event)} — ${formatDate(event.date)}${event.time ? ` · ${event.time}` : ''}`, url: detailUrl(event) }; if (navigator.share) { try { await navigator.share(shareData); } catch (error) { if (error?.name !== 'AbortError') document.querySelector(`[data-share-fallback="${event.id}"]`)?.removeAttribute('hidden'); } } else document.querySelector(`[data-share-fallback="${event.id}"]`)?.removeAttribute('hidden'); }));
  document.querySelectorAll('[data-copy-link]').forEach((button) => button.addEventListener('click', async () => { await copyText(detailUrl(state.selectedEvent)); button.textContent = t('copied'); trackClick(button.dataset.copyLink, 'pataje'); }));
  document.querySelectorAll('[data-calendar-toggle]').forEach((button) => button.addEventListener('click', () => { const menu = document.querySelector(`[data-calendar-menu="${button.dataset.calendarToggle}"]`); if (menu) menu.hidden = !menu.hidden; }));
  document.querySelectorAll('[data-calendar]').forEach((button) => button.addEventListener('click', () => { const event = state.selectedEvent; const info = calendarInfo(event); const title = encodeURIComponent(eventName(event)); const details = encodeURIComponent(`${eventDescription(event)}\n${detailUrl(event)}`); const location = encodeURIComponent(calendarLocation(event)); if (button.dataset.calendar === 'google') { trackClick(event.id, 'google'); const params = new URLSearchParams({ action: 'TEMPLATE', text: eventName(event), dates: info.allDay ? `${info.startDate.replaceAll('-', '')}/${info.endDate.replaceAll('-', '')}` : `${calendarStamp(info.startDate, info.startTime)}/${calendarStamp(info.endDate, info.endTime)}`, details: `${eventDescription(event)}\n${detailUrl(event)}`, location: calendarLocation(event), ctz: 'America/Port-au-Prince' }); window.open(`https://calendar.google.com/calendar/render?${params.toString()}`, '_blank', 'noopener,noreferrer'); } else { downloadICS(event, button.dataset.calendar); } }));
  document.querySelectorAll('[data-metric]').forEach((button) => button.addEventListener('click', () => { trackMetric(button.dataset.metricEvent, button.dataset.metric); button.classList.add('is-clicked'); }));
  document.querySelectorAll('[data-admin-origin-form]').forEach((form) => form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    await adminRequest(`/api/admin/events/${form.dataset.adminOriginForm}/origin`, data);
  }));
  document.querySelectorAll('[data-admin-status]').forEach((button) => button.addEventListener('click', () => adminRequest(`/api/admin/events/${button.dataset.adminEvent}/status`, { status: button.dataset.adminStatus })));
  document.querySelectorAll('[data-admin-payment]').forEach((button) => button.addEventListener('click', () => adminRequest('/api/admin/payments/confirm', { eventId: button.dataset.adminPayment, tier: button.dataset.adminTier })));
  document.querySelectorAll('[data-admin-report]').forEach((button) => button.addEventListener('click', () => adminRequest(`/api/admin/reports/${button.dataset.adminReport}/status`, { status: button.dataset.adminReportStatus })));
  document.querySelectorAll('[data-automation]').forEach((input) => input.addEventListener('change', () => fetch('/api/admin/automation', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: input.dataset.automation, enabled: input.checked }) })));
  const adminEventForm = document.querySelector('#admin-event-form');
  adminEventForm?.querySelector('[name="department"]')?.addEventListener('change', (event) => {
    const department = departments.find((item) => item.id === event.target.value);
    const city = adminEventForm.querySelector('[name="city"]');
    if (city) city.innerHTML = `<option value="">${t('chooseCity')}</option>${(department?.cities || []).map((item) => `<option value="${item.id}">${escapeHTML(getLabel(item))}</option>`).join('')}`;
  });
  adminEventForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    data.online = form.querySelector('[name="online"]')?.checked;
    const status = form.querySelector('#admin-event-status');
    const response = await fetch('/api/admin/events', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).catch(() => null);
    const payload = response ? await response.json().catch(() => ({})) : {};
    if (status) status.textContent = response?.ok ? (state.lang === 'fr' ? 'Événement référencé et publié.' : 'Evènman an referansye epi pibliye.') : (payload.code || t('authServerError'));
    if (response?.ok) { form.reset(); loadDashboard('admin'); }
  });
  const publishForm = document.querySelector('#event-submit-form');
  publishForm?.querySelector('[data-publish-department]')?.addEventListener('change', () => updatePublishCities(publishForm));
  publishForm?.querySelector('[data-online-toggle]')?.addEventListener('change', () => syncPublishLocation(publishForm));
  publishForm?.querySelector('[name="tier"]')?.addEventListener('change', (event) => { const section = publishForm.querySelector('[data-payment-proof]'); if (section) section.hidden = event.target.value === 'standard' || !event.target.value; });
  if (publishForm) syncPublishLocation(publishForm);
  publishForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const sourceText = String(formData.get('sourceName') || '').trim();
    const sourceDescription = String(formData.get('sourceDescription') || '').trim();
    const sourceLang = formData.get('sourceLang') === 'fr' ? 'fr' : 'kre';
    formData.set('nameKre', sourceText);
    formData.set('nameFr', sourceText);
    formData.set('descriptionKre', sourceDescription);
    formData.set('descriptionFr', sourceDescription);
    formData.set('priceKre', String(formData.get('price') || ''));
    formData.set('priceFr', String(formData.get('price') || ''));
    formData.set('online', form.querySelector('[data-online-toggle]')?.checked ? 'true' : 'false');
    formData.set('categories', JSON.stringify([...form.querySelector('[name="categories"]')?.selectedOptions || []].map((option) => option.value)));
    if (form.querySelector('[data-online-toggle]')?.checked) { formData.set('department', ''); formData.set('city', ''); formData.set('zone', ''); }
    const response = await fetch('/api/events', { method: 'POST', credentials: 'same-origin', body: formData });
    const payload = await response.json().catch(() => ({}));
    const status = document.querySelector('#event-submit-status');
    const errors = { invalid_whatsapp: 'invalidWhatsApp', invalid_instagram: 'invalidInstagram', missing_event_fields: 'requiredPlace', missing_place: 'invalidPlace', invalid_file_format: 'invalid_file_format', file_too_large: 'file_too_large', payment_proof_required: 'payment_proof_required', spam_detected: 'spamDetected' };
    if (status) status.textContent = response.ok ? t('eventSent') : t(errors[payload.code] || 'authServerError');
    if (response.ok) { form.reset(); updatePublishCities(form); syncPublishLocation(form); }
  });
  document.querySelector('#auth-header-trigger')?.addEventListener('click', () => { state.authError = ''; state.authModal = state.authUser ? 'account' : 'login'; render(); });
  document.querySelectorAll('[data-auth-open]').forEach((button) => button.addEventListener('click', () => { state.authMode = button.dataset.authOpen; state.accountType = button.dataset.accountType === 'user' ? 'user' : 'promoter'; state.authError = ''; state.authModal = 'form'; state.menuOpen = false; render(); }));
  document.querySelectorAll('[data-auth-switch]').forEach((button) => button.addEventListener('click', () => { state.authMode = button.dataset.authSwitch; state.authError = ''; render(); }));
  document.querySelectorAll('input[name="accountType"]').forEach((input) => input.addEventListener('change', (event) => { state.accountType = event.target.value === 'user' ? 'user' : 'promoter'; const note = document.querySelector('#account-type-note'); if (note) note.textContent = state.accountType === 'promoter' ? t('promoterAccountNote') : t('userAccountNote'); }));
  document.querySelectorAll('[data-auth-close]').forEach((element) => element.addEventListener('click', (event) => { if (event.target === element) { state.authModal = null; state.authError = ''; render(); } }));
  document.querySelector('#auth-form')?.addEventListener('submit', (event) => { event.preventDefault(); submitAuth(event.currentTarget); });
  document.querySelectorAll('[data-logout]').forEach((button) => button.addEventListener('click', logout));
  document.querySelector('[data-account]')?.addEventListener('click', () => { state.authModal = 'account'; state.menuOpen = false; render(); });
  document.querySelector('[data-dashboard]')?.addEventListener('click', (event) => { state.authModal = null; history.pushState({}, '', `/${event.currentTarget.dataset.dashboard}`); render(); });
  document.querySelectorAll('[data-publish]').forEach((button) => button.addEventListener('click', () => { if (!state.authUser) { state.authMode = 'login'; state.authError = t('publishRequiresLogin'); state.authModal = 'form'; render(); } else if (state.authUser.role !== 'promoter' && state.authUser.role !== 'admin') { state.authModal = 'account'; render(); } else { history.pushState({}, '', '/promoteur'); render(); } }));
}

window.addEventListener('popstate', () => { state.selectedEvent = getEventFromPath(); render(); });
window.addEventListener('keydown', (event) => { if (event.key === 'Escape' && state.lightboxEvent) { state.lightboxEvent = null; render(); } });

render();
loadSession();
loadPublicEvents();
