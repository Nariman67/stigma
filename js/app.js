/* Стигма · интерфейс сайта: шапка, анимации, витрина, линзы, запись. 3D-сцены грузятся, только когда до них долистали. */
import { SALON, MODELS, LENS_OPTIONS, KIDS_TREATMENT, WORKSHOP, REVIEWS, fmt } from './config.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const idle = window.requestIdleCallback ? (fn) => requestIdleCallback(fn, { timeout: 1600 }) : (fn) => setTimeout(fn, 120);
const glOk = !!(window.WebGL2RenderingContext || window.WebGLRenderingContext);
// московское время (UTC+3), чтобы «открыто/закрыто» и дни записи были верными у любого посетителя
const msk = () => new Date(Date.now() + (180 + new Date().getTimezoneOffset()) * 60000);

function lazy(el, load, margin = '110%') {
  if (!('IntersectionObserver' in window)) { load(); return; }
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: `${margin} 0px ${margin} 0px` });
  io.observe(el);
}
function glFail(section, stageSel, err) {
  if (err) console.warn('[3D]', err);
  const st = $(stageSel, section);
  if (st && !$('.no-gl-msg', st)) st.insertAdjacentHTML('beforeend', '<p class="no-gl-msg">3D не запустилось в этом браузере.<br>Всё остальное работает: звоните или записывайтесь.</p>');
  section.classList.add('ready', 'no-gl');
}
let toastT = 0;
function toast(text) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = text; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ================= текст: слова выезжают, блоки проявляются ================= */
function split(el) {
  let i = 0;
  const walk = (node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/( +)/).forEach((p) => {
          if (!p) return;
          if (/^ +$/.test(p)) { frag.append(' '); return; }
          const w = document.createElement('span'); w.className = 'w';
          const s = document.createElement('span'); s.textContent = p; s.style.setProperty('--i', i++);
          w.append(s); frag.append(w);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1) walk(n);
    });
  };
  walk(el);
}
$$('[data-split]').forEach(split);
const rio = new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); }
}), { rootMargin: '0px 0px -9% 0px' });
$$('[data-reveal], [data-split]').forEach((el) => {
  const sib = [...el.parentElement.children].filter((c) => c.hasAttribute('data-reveal'));
  const k = sib.indexOf(el);
  if (k > 0 && el.parentElement.matches('.price-grid')) el.style.transitionDelay = `${k * 70}ms`;
  if (reduced) el.classList.add('in'); else rio.observe(el);
});

/* ================= шапка, меню, нижняя панель ================= */
const hd = $('#hd');
const hero = $('.hero');
const dock = $('.dock');
const zones = $$('main > section, .brands, .ft').map((el) => ({
  el, mode: el.matches('.sec-dark, .sec-dark2, .brands, .ft') ? 'dark' : el.matches('.kids') ? 'sun' : '',
}));
const navLinks = $$('.nav a');
let lastY = scrollY, ticking = false;
function onScroll() {
  ticking = false;
  const y = scrollY, dy = y - lastY;
  hd.classList.toggle('scrolled', y > 8);
  if (!document.body.classList.contains('menu-open')) {
    if (dy > 6 && y > innerHeight * 0.9) hd.classList.add('hide');
    else if (dy < -6 || y < 200) hd.classList.remove('hide');
  }
  lastY = y;
  let mode = '', id = '';
  for (const z of zones) {
    const r = z.el.getBoundingClientRect();
    if (r.top <= 36 && r.bottom > 36) { mode = z.mode; id = z.el.id; break; }
  }
  hd.classList.toggle('dark', mode === 'dark');
  hd.classList.toggle('sun', mode === 'sun');
  navLinks.forEach((a) => a.classList.toggle('on', !!id && a.getAttribute('href') === `#${id}`));
  dock.classList.toggle('show', y > innerHeight * 0.75 && !$('.book').open);
}
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
addEventListener('resize', onScroll);
onScroll();

const burger = $('.burger'), mnav = $('.mnav');
function setMenu(on) {
  burger.setAttribute('aria-expanded', on);
  burger.setAttribute('aria-label', on ? 'Закрыть меню' : 'Открыть меню');
  mnav.hidden = !on;
  document.body.classList.toggle('menu-open', on);
  document.documentElement.style.overflow = on ? 'hidden' : '';
  if (on) hd.classList.remove('hide');
}
burger.addEventListener('click', () => setMenu(mnav.hidden));
mnav.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !mnav.hidden) setMenu(false); });

/* ================= 1. первый экран ================= */
let heroFocused = false;
function focusHero() {
  if (heroFocused) return;
  heroFocused = true;
  hero.classList.remove('intro'); hero.classList.add('focused');
}
hero.addEventListener('hero-focus', focusHero);
setTimeout(focusHero, reduced ? 300 : 5200);   // запасной вариант, если 3D долго грузится
function prefetch3D() {
  ['./three/showroom.js', './three/lenslab.js', './three/kids.js', './three/workshop.js'].forEach((p, i) => setTimeout(() => import(p).catch(() => {}), i * 250));
}
if (glOk) {
  import('./three/hero.js').then((m) => m.initHero(hero)).then(() => idle(prefetch3D)).catch((err) => { console.warn('[hero]', err); focusHero(); });
} else focusHero();

/* ================= 2. витрина ================= */
const vit = $('#vitrina');
const info = $('.vit-info', vit);
const rail = $('.vit-rail', vit);
const lensSeg = $('.vit-lens .seg', vit);
const foldBtn = $('[data-act="fold"]', vit), macroBtn = $('[data-act="macro"]', vit);
const photoEl = $('.vit-photo', vit);
const GROUP = { sun: 'Солнцезащитные', optic: 'Оправа для зрения', kids: 'Детская оправа' };
let curId = MODELS[0].id, lensMode = 'orig', room = null;

rail.innerHTML = MODELS.map((m) => `<button class="mchip" type="button" data-id="${m.id}" data-group="${m.group}" aria-pressed="false">
  <span class="ph"><em>${esc(m.code.split(' ')[0])}</em></span><b>${esc(m.name)}</b><span>${fmt(m.price)}</span></button>`).join('');
lensSeg.innerHTML = LENS_OPTIONS.map((o) => `<button type="button" role="radio" aria-checked="${o.id === 'orig'}" data-lens="${o.id}">${esc(o.label)}</button>`).join('');

function lensNote(m, mode) {
  if (mode === 'orig') {
    if (m.group !== 'sun') return 'Демо-линзы без диоптрий. Линзы по вашему рецепту поставим в своей мастерской.';
    return m.polar ? 'Родные поляризованные линзы: блики от воды, снега и мокрого асфальта гаснут.' : 'Родные линзы с градиентом и защитой от ультрафиолета.';
  }
  if (mode === 'clear') return 'Прозрачные линзы по рецепту. Ставим и в солнцезащитные оправы.';
  if (mode === 'photo') return 'Хамелеоны темнеют на солнце и светлеют в помещении. Смотрите, как это выглядит.';
  return 'Фильтр синего света для работы за экраном. Заметен лёгкий жёлтый отблеск.';
}
function fill(m) {
  $('.vit-cat', info).textContent = GROUP[m.group] + (m.polar ? ' · поляризация' : '');
  $('.vit-name', info).textContent = m.name;
  $('.vit-code', info).textContent = `${m.code} · ${m.size.replace(' ', ' · дужка ')}`;
  $('.vit-about', info).textContent = m.about;
  $('.vit-price b', info).textContent = fmt(m.price);
  $('.vit-price s', info).textContent = m.oldPrice ? fmt(m.oldPrice) : '';
  $('.vit-badge', info).textContent = m.oldPrice ? `−${Math.round((1 - m.price / m.oldPrice) * 100)}%` : '';
  lensSeg.firstElementChild.textContent = m.group === 'sun' ? 'Как в комплекте' : 'Демо-линзы';
  $('.vit-lens-note', info).textContent = lensNote(m, lensMode);
}
let swapT = 0;
function select(id, first = false) {
  const m = MODELS.find((x) => x.id === id);
  if (!m || (!first && id === curId)) return;
  curId = id;
  $$('.mchip', rail).forEach((c) => { const on = c.dataset.id === id; c.classList.toggle('is-on', on); c.setAttribute('aria-pressed', on); });
  if (first || reduced) fill(m);
  else { info.classList.add('swap'); clearTimeout(swapT); swapT = setTimeout(() => { fill(m); info.classList.remove('swap'); }, 230); }
  if (room) room.show(id);
}
select(curId, true);

rail.addEventListener('click', (e) => {
  const c = e.target.closest('.mchip'); if (!c) return;
  select(c.dataset.id);
  const rr = rail.getBoundingClientRect(), cr = c.getBoundingClientRect();
  if (cr.left < rr.left || cr.right > rr.right) rail.scrollBy({ left: cr.left - rr.left - 8, behavior: 'smooth' });
});
$$('.vit-filter button', vit).forEach((b) => b.addEventListener('click', () => {
  $$('.vit-filter button', vit).forEach((x) => x.setAttribute('aria-selected', x === b));
  const f = b.dataset.filter, chips = $$('.mchip', rail);
  chips.forEach((c) => c.classList.toggle('off', f !== 'all' && c.dataset.group !== f));
  const vis = chips.filter((c) => !c.classList.contains('off'));
  if (vis.length && !vis.some((c) => c.dataset.id === curId)) select(vis[0].dataset.id);
  rail.scrollTo({ left: 0, behavior: 'smooth' });
}));
lensSeg.addEventListener('click', (e) => {
  const b = e.target.closest('[data-lens]'); if (!b) return;
  lensMode = b.dataset.lens;
  $$('[data-lens]', lensSeg).forEach((x) => x.setAttribute('aria-checked', x === b));
  $('.vit-lens-note', info).textContent = lensNote(MODELS.find((x) => x.id === curId), lensMode);
  if (room) room.setLens(lensMode);
});
function setFoldUI(on) { foldBtn.setAttribute('aria-pressed', on); foldBtn.textContent = on ? 'Раскрыть дужки' : 'Сложить дужки'; }
$$('[data-view]', vit).forEach((b) => b.addEventListener('click', () => room && room.view(b.dataset.view)));
foldBtn.addEventListener('click', () => { if (!room) return; if (macroBtn.getAttribute('aria-pressed') === 'true') room.macro(false); setFoldUI(room.toggleFold()); });
macroBtn.addEventListener('click', () => {
  if (!room) return;
  const on = macroBtn.getAttribute('aria-pressed') !== 'true';
  room.macro(on);
  if (on) setFoldUI(false);
});
let photoLast = -2;
function onPhoto(v) {
  if (v < 0) { vit.classList.remove('photo-on'); photoLast = -2; return; }
  vit.classList.add('photo-on');
  if (Math.abs(v - photoLast) > 0.01) { photoEl.style.setProperty('--v', v.toFixed(3)); photoLast = v; }
}
function thumbs() {
  const ids = MODELS.map((m) => m.id); let i = 0;
  const next = () => idle(() => {
    if (i >= ids.length || !room) return;
    const id = ids[i++];
    try {
      const url = room.thumb(id, 400, 250);
      const ph = $(`.mchip[data-id="${id}"] .ph`, rail);
      if (ph && url) ph.innerHTML = `<img alt="" src="${url}" width="400" height="250">`;
    } catch (err) { console.warn('[thumb]', err); }
    next();
  });
  next();
}
lazy(vit, async () => {
  if (!glOk) { glFail(vit, '.vit-stage'); return; }
  try {
    const { initShowroom } = await import('./three/showroom.js');
    room = await initShowroom(vit, { first: curId, onPhoto, onMacro: (on) => macroBtn.setAttribute('aria-pressed', on) });
    room.show(curId);
    if (lensMode !== 'orig') room.setLens(lensMode);
    vit.classList.add('ready');
    setTimeout(thumbs, 900);
  } catch (err) { glFail(vit, '.vit-stage', err); }
});

/* ================= 3. линзы ================= */
const lab = $('#linzy');
const range = $('input[type="range"]', lab), pOut = $('.lab-p', lab);
const fmtD = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2).replace('.', ',');
const fmt1 = (v) => v.toFixed(1).replace('.', ',');
let labApi = null;
function setRange() {
  const v = +range.value;
  pOut.textContent = fmtD(v);
  range.style.setProperty('--fill', `${((v - range.min) / (range.max - range.min)) * 100}%`);
  if (labApi) labApi.setPower(v);
}
range.addEventListener('input', setRange); setRange();
$$('[data-n]', lab).forEach((b) => b.addEventListener('click', () => {
  $$('[data-n]', lab).forEach((x) => x.setAttribute('aria-checked', x === b));
  if (labApi) labApi.setIndex(+b.dataset.n);
}));
$$('[data-coat]', lab).forEach((b) => b.addEventListener('click', () => {
  const on = b.getAttribute('aria-pressed') !== 'true';
  b.setAttribute('aria-pressed', on);
  if (labApi) labApi.setCoat(b.dataset.coat, on);
}));
const labKey = $('.lab-key', lab), labEdge = $('.lab-edge', lab), labThin = $('.lab-thin', lab), labSun = $('.lab-sun', lab);
let labLast = '';
function onLabData(d) {
  const key = d.plus ? 'Толщина в центре' : 'Толщина края';
  const val = fmt1(d.plus ? d.center : d.edge);
  const thin = String(Math.max(0, Math.round(d.thinner * 100)));
  const sig = key + val + thin;
  if (sig === labLast) return;
  labLast = sig;
  labKey.textContent = key; labEdge.textContent = val; labThin.textContent = thin;
}
function onLabPhoto(v) {
  lab.classList.toggle('photo-on', v >= 0);
  if (v >= 0) labSun.style.setProperty('--v', v.toFixed(3));
}
lazy(lab, async () => {
  if (!glOk) { glFail(lab, '.lab-stage'); return; }
  try {
    const { initLensLab } = await import('./three/lenslab.js');
    labApi = await initLensLab(lab, { onData: onLabData, onPhoto: onLabPhoto });
    labApi.setPower(+range.value);
    labApi.setIndex(+($('[data-n][aria-checked="true"]', lab) || { dataset: { n: 1.5 } }).dataset.n);
    $$('[data-coat]', lab).forEach((b) => labApi.setCoat(b.dataset.coat, b.getAttribute('aria-pressed') === 'true'));
  } catch (err) { glFail(lab, '.lab-stage', err); }
});

/* ================= 4. детям ================= */
const kids = $('#deti');
$('.dev-list', kids).innerHTML = KIDS_TREATMENT.map(([n, d, p]) => `<li><b>${esc(n)}</b><span>${esc(d)}</span><em>${p ? fmt(p) : 'по записи'}</em></li>`).join('');
const meter = $('.kids-meter', kids);
let flexLast = -1;
function onFlex(deg) {
  if (deg === flexLast) return;
  flexLast = deg;
  meter.innerHTML = `Изгиб <b>${deg}°</b> · оправа цела`;
}
lazy(kids, async () => {
  if (!glOk) { glFail(kids, '.kids-stage'); return; }
  try {
    const { initKids } = await import('./three/kids.js');
    await initKids(kids, { onFlex });
  } catch (err) { glFail(kids, '.kids-stage', err); }
});

/* ================= 5. «Стигма» и тест на астигматизм ================= */
(function fan() {
  const svg = $('.astig-fan');
  let h = '', d = 0;
  for (let a = 0; a < 180; a += 15) {
    const rad = (a * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
    for (const k of [-1, 0, 1]) {
      const ox = -s * k * 3.4, oy = c * k * 3.4;
      for (const dir of [1, -1]) {
        h += `<line pathLength="1" style="--d:${d}" stroke-width="1.7" x1="${(dir * c * 16 + ox).toFixed(2)}" y1="${(dir * s * 16 + oy).toFixed(2)}" x2="${(dir * c * 88 + ox).toFixed(2)}" y2="${(dir * s * 88 + oy).toFixed(2)}"/>`;
      }
    }
    d++;
  }
  for (let i = 1; i <= 12; i++) {
    const rad = ((i * 30 - 90) * Math.PI) / 180;
    h += `<text x="${(Math.cos(rad) * 100).toFixed(2)}" y="${(Math.sin(rad) * 100).toFixed(2)}">${i}</text>`;
  }
  h += '<circle class="c" r="4.2"/>';
  svg.innerHTML = h;
})();
const astigRes = $('.astig-res');
$$('[data-astig]').forEach((b) => b.addEventListener('click', () => {
  const same = b.dataset.astig === 'same';
  astigRes.innerHTML = same
    ? '<b>Похоже, всё в порядке</b>Линии одинаковые, значит заметного астигматизма в этом глазу нет. Проверьте второй глаз. А раз в год зрение стоит проверять целиком: так мы ловим изменения заранее.<br><button class="btn btn-ink btn-sm" type="button" data-book="Проверка зрения">Записаться на проверку</button>'
    : '<b>Стоит показаться врачу</b>Если часть линий бледнее или расплывается, возможен астигматизм. Такой тест не ставит диагноз. Офтальмолог проверит за 15 минут и подберёт коррекцию.<br><button class="btn btn-sun btn-sm" type="button" data-book="Полная диагностика">Записаться к офтальмологу</button>';
  astigRes.hidden = false;
  astigRes.style.animation = 'none'; void astigRes.offsetWidth; astigRes.style.animation = '';
}));

/* ================= 6. мастерская ================= */
const ws = $('#masterskaya');
$('.ws-list', ws).innerHTML = WORKSHOP.map(([n, p]) => `<li><span>${esc(n)}</span><b>${fmt(p)}</b></li>`).join('');
lazy(ws, async () => {
  if (!glOk) { glFail(ws, '.ws-pin'); return; }
  try {
    const { initWorkshop } = await import('./three/workshop.js');
    await initWorkshop(ws, { onStage: (st) => { ws.dataset.stage = st; } });
  } catch (err) { glFail(ws, '.ws-pin', err); }
}, '80%');

/* ================= 7. отзывы ================= */
const track = $('.rev-track');
const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
track.innerHTML = REVIEWS.map(([name, date, tag, text]) => `<article class="rcard">
  <span class="tagline">${esc(tag)}</span><p>${esc(text)}</p>
  <footer><span class="av" aria-hidden="true">${esc(initials(name))}</span><div><b>${esc(name)}</b><span>${esc(date)} · 2ГИС</span></div></footer></article>`).join('');
$$('[data-rev]').forEach((b) => b.addEventListener('click', () => {
  const card = $('.rcard', track);
  const step = card ? card.getBoundingClientRect().width + 14 : 400;
  track.scrollBy({ left: +b.dataset.rev * step, behavior: 'smooth' });
}));

/* ================= 8. контакты ================= */
function status() {
  const d = msk(), h = d.getHours() + d.getMinutes() / 60;
  const open = h >= SALON.open && h < SALON.close;
  const el = $('.cont-status');
  el.classList.toggle('open', open);
  $('span', el).textContent = open ? `Сейчас открыто, до ${SALON.close}:00` : h < SALON.open ? `Сейчас закрыто, откроемся в ${SALON.open}:00` : `Сейчас закрыто, завтра с ${SALON.open}:00`;
}
status(); setInterval(status, 60000);
$$('[data-wa]').forEach((a) => {
  if (!SALON.whatsapp) { a.remove(); return; }
  a.href = `https://wa.me/${SALON.whatsapp}`; a.target = '_blank'; a.rel = 'noopener';
});

/* ================= запись ================= */
const book = $('.book'), form = $('.book-form', book);
const SERVICES = ['Проверка зрения', 'Полная диагностика', 'Подбор оправы', 'Подбор линз', 'Контактные линзы', 'Подбор ночных линз', 'Ребёнку: проверка зрения', 'Ремонт очков'];
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const chip = (group, value, label = value) => `<label><input type="radio" name="${group}" value="${esc(value)}"><span>${esc(label)}</span></label>`;
const svcBox = $('[data-group="service"]', form), dayBox = $('[data-group="day"]', form), timeBox = $('[data-group="time"]', form);
const modelP = $('.book-model', form);
const sendWa = $('[data-send="wa"]', form);
let bookModel = '';
svcBox.innerHTML = SERVICES.map((s) => chip('service', s)).join('');
timeBox.innerHTML = ['9:00–12:00', '12:00–15:00', '15:00–19:00', 'Любое время'].map((t) => chip('time', t)).join('');
function days() {
  const now = msk(), out = [];
  for (let i = 0; out.length < 6; i++) {
    if (i === 0 && now.getHours() >= 18) continue;
    const d = new Date(now); d.setDate(now.getDate() + i);
    const lab2 = i === 0 ? 'Сегодня' : i === 1 ? 'Завтра' : `${WD[d.getDay()]}, ${d.getDate()}`;
    out.push(chip('day', `${lab2.toLowerCase()}, ${d.getDate()} ${MON[d.getMonth()]}`, lab2));
  }
  dayBox.innerHTML = out.join('');
}
function message() {
  const v = (g) => ($(`input[name="${g}"]:checked`, form) || {}).value || '';
  const f = (n) => form.elements[n].value.trim();
  const L = ['Здравствуйте! Хочу записаться в «Стигму».'];
  if (v('service')) L.push(`Услуга: ${v('service')}`);
  if (bookModel) L.push(`Модель: ${bookModel}`);
  const when = [v('day'), v('time')].filter(Boolean).join(', ');
  if (when) L.push(`Когда удобно: ${when}`);
  if (f('name')) L.push(`Имя: ${f('name')}`);
  if (f('phone')) L.push(`Телефон: ${f('phone')}`);
  if (f('note')) L.push(`Комментарий: ${f('note')}`);
  return L.join('\n');
}
function syncWa() { if (SALON.whatsapp) sendWa.href = `https://wa.me/${SALON.whatsapp}?text=${encodeURIComponent(message())}`; }
if (!SALON.whatsapp) sendWa.remove();
form.addEventListener('input', syncWa); form.addEventListener('change', syncWa);
function openBook(service = '', model = '') {
  days();
  form.reset();
  if (service) {
    let inp = $$('input[name="service"]', svcBox).find((x) => x.value === service);
    if (!inp) { svcBox.insertAdjacentHTML('afterbegin', chip('service', service)); inp = $('input', svcBox); }
    inp.checked = true;
  }
  bookModel = model;
  modelP.hidden = !model;
  modelP.textContent = model ? `Отложим для примерки: ${model}` : '';
  syncWa();
  if (book.showModal) book.showModal(); else book.setAttribute('open', '');
  dock.classList.remove('show');
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-book], [data-book-model]');
  if (!b) return;
  e.preventDefault();
  if (!mnav.hidden) setMenu(false);
  if (b.hasAttribute('data-book-model')) {
    const m = MODELS.find((x) => x.id === curId);
    openBook('Подбор оправы', `${m.name}, ${m.code}, ${fmt(m.price)}`);
  } else openBook(b.dataset.book || '');
});
book.addEventListener('click', (e) => { if (e.target === book) book.close(); });
book.addEventListener('close', onScroll);
$('[data-send="copy"]', form).addEventListener('click', async () => {
  const text = message();
  try { await navigator.clipboard.writeText(text); toast('Текст записи скопирован'); }
  catch { toast('Не получилось скопировать, позвоните нам'); }
});
sendWa.addEventListener('click', () => { syncWa(); setTimeout(() => book.close(), 400); });
