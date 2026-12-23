(() => {
  'use strict';
  const API_URL = 'https://1401041.ddggoff.workers.dev';
  const TG = window.Telegram && window.Telegram.WebApp;
  const IN_TG = Boolean(TG && TG.initData);
  const PREVIEW = /[?&]preview=1/.test(location.search);
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const norm = value => String(value || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
  const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
  const safe = callback => { try { return callback(); } catch {} };
  const haptic = (kind = 'selection') => safe(() => {
    if (!TG) return;
    if (kind === 'success' || kind === 'warning') TG.HapticFeedback.notificationOccurred(kind);
    else if (kind === 'impact') TG.HapticFeedback.impactOccurred('light');
    else TG.HapticFeedback.selectionChanged();
  });
  safe(() => {
    if (!TG) return;
    TG.ready(); TG.expand();
    TG.setHeaderColor('#080808'); TG.setBackgroundColor('#080808');
    TG.setBottomBarColor('#080808'); TG.disableVerticalSwipes();
  });

  const state = {
    products: [], settings: {}, index: 0, rail: null, sheet: null,
    cart: load('cart', []), promo: load('promo', ''), delivery: load('delivery', ''),
    form: Object.assign({name:'', phone:'', address:'', comment:''}, load('form', {})),
    productView: null, previousFocus: null, sending: false
  };
  if (!Array.isArray(state.cart)) state.cart = [];
  const product = id => state.products.find(item => item.id === Number(id));
  const money = value => `${Number(value).toLocaleString('ru-RU')} ${state.settings.currency || '₽'}`;
  const keyOf = item => `${item.id}|${item.size}|${item.color || ''}`;
  const count = () => state.cart.reduce((sum, item) => sum + item.qty, 0);
  const goods = () => state.cart.reduce((sum, item) => sum + product(item.id).price * item.qty, 0);
  const findPromo = code => code ? (state.settings.promos || []).find(item => norm(item.code) === norm(code)) : null;
  const current = () => state.products[state.index];
  const photos = item => item.id === 6 ? [`alpha/${item.id}.png`] : (item.imgs && item.imgs.length ? item.imgs : [`images/${item.id}.jpg`]);
  const plural = (value, forms) => {
    const mod100 = value % 100, mod10 = value % 10;
    if (mod100 >= 11 && mod100 <= 14) return forms[2];
    if (mod10 === 1) return forms[0];
    if (mod10 >= 2 && mod10 <= 4) return forms[1];
    return forms[2];
  };
  let toastTimer;

  function toast(message, duration = 2800) {
    const element = $('#toast');
    element.textContent = message;
    element.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove('show'), duration);
  }
  function updateBadge() { $('#bag-count').textContent = String(count()).padStart(2, '0'); }
  function calculate(deliveryId) {
    const sum = goods();
    const promo = findPromo(state.promo);
    const adjustment = promo ? -Math.round(sum * Math.abs(promo.percent) / 100) : 0;
    const subtotal = sum + adjustment;
    const delivery = (state.settings.delivery || []).find(item => item.id === deliveryId) || null;
    const threshold = Number(state.settings.freeShipFrom) || 0;
    const shipping = delivery ? (threshold && subtotal >= threshold ? 0 : delivery.price) : 0;
    return {sum, promo, adjustment, subtotal, delivery, shipping, threshold, total:subtotal + shipping};
  }

  function updateRailParallax(position) {
    const track = $('#rail-track');
    if (track) track.style.transform = `translate3d(${-position * innerWidth * .24}px,0,0)`;
  }
  function select(index, immediate = false) {
    if (!state.products.length) return;
    state.index = (index + state.products.length) % state.products.length;
    const item = current();
    $('#product-category').textContent = item.category;
    $('#product-name').textContent = item.name;
    $('#product-price').textContent = money(item.price);
    $('#stage-count').textContent = `${String(state.index + 1).padStart(2, '0')} / ${String(state.products.length).padStart(2, '0')}`;
    $('#scene-poster').src = `alpha/${item.id}.png`;
    document.body.classList.toggle('mitt-active', item.id === 5);
    if (!state.rail) updateRailParallax(state.index);
    state.rail?.goTo(state.index, immediate);
    if (!immediate) haptic();
  }
  function navigate(direction) { select(state.index + direction); }

  function setPull(value) {
    const amount = Math.max(0, Math.min(1, Number(value) || 0));
    document.body.style.setProperty('--pull', amount.toFixed(3));
    document.body.classList.toggle('is-pulling', amount > .02);
  }
  let gestureHintTimer;
  function hideGestureHint() {
    clearTimeout(gestureHintTimer);
    const hint = $('#gesture-hint');
    if (!hint) return;
    hint.classList.remove('visible');
    hint.hidden = true;
  }
  function showGestureHint() {
    if (load('gestureHintSeen', false)) return;
    save('gestureHintSeen', true);
    const hint = $('#gesture-hint');
    if (!hint) return;
    hint.hidden = false;
    requestAnimationFrame(() => hint.classList.add('visible'));
    state.rail?.hint?.();
    gestureHintTimer = setTimeout(hideGestureHint, 3200);
  }
  function closeSheet(restoreFocus = true) {
    $('#sheet-root').innerHTML = '';
    state.sheet = null;
    state.productView = null;
    document.body.classList.remove('sheet-open');
    $('#stage').inert = false;
    setPull(0);
    if (restoreFocus && state.previousFocus?.isConnected) state.previousFocus.focus({preventScroll:true});
  }
  function attachBackSwipe(sheet) {
    let gesture = null;
    sheet.addEventListener('touchstart', event => {
      const touch = event.touches[0];
      if (!touch) return;
      const edge = sheet.getBoundingClientRect().right - 36;
      gesture = touch.clientX >= edge ? {x:touch.clientX, y:touch.clientY, horizontal:false} : null;
    }, {passive:true});
    sheet.addEventListener('touchmove', event => {
      if (!gesture) return;
      const touch = event.touches[0];
      if (!touch) return;
      const dx = touch.clientX - gesture.x, dy = touch.clientY - gesture.y;
      if (!gesture.horizontal && Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { gesture = null; return; }
      if (dx < -8 && Math.abs(dx) > Math.abs(dy) * 1.2) gesture.horizontal = true;
      if (gesture.horizontal) event.preventDefault();
    }, {passive:false, capture:true});
    sheet.addEventListener('touchend', event => {
      if (!gesture) return;
      const currentGesture = gesture;
      gesture = null;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - currentGesture.x, dy = touch.clientY - currentGesture.y;
      if (currentGesture.horizontal && dx <= -64 && Math.abs(dx) > Math.abs(dy) * 1.35) { haptic(); closeSheet(); }
    }, {passive:true});
    sheet.addEventListener('touchcancel', () => { gesture = null; }, {passive:true});
  }
  function showSheet(content, type = '') {
    hideGestureHint();
    setPull(0);
    state.previousFocus = document.activeElement;
    state.sheet = type;
    document.body.classList.add('sheet-open');
    $('#stage').inert = true;
    const label = type === 'product-sheet' ? 'Карточка вещи' : type === 'checkout-sheet' ? 'Оформление заказа' : type === 'cart-sheet' ? 'Корзина' : '1401041';
    $('#sheet-root').innerHTML = `<div class="sheet-backdrop"><section class="sheet ${type}" role="dialog" aria-modal="true" aria-label="${label}"><button class="sheet-close" data-action="close-sheet">← К рейлу</button>${content}</section></div>`;
    if (type === 'product-sheet' || type === 'cart-sheet') attachBackSwipe($('.sheet'));
    $('.sheet-close').focus({preventScroll:true});
  }
  function updateCartTotals() {
    if (state.sheet !== 'cart-sheet') return;
    const calculation = calculate();
    const totalCount = count();
    const kicker = $('.cart-sheet > .sheet-kicker');
    const summary = $('#cart-summary');
    const shipping = $('#cart-shipping');
    if (kicker) kicker.textContent = `В корзине — ${totalCount} ${plural(totalCount, ['вещь','вещи','вещей'])}`;
    if (summary) summary.innerHTML = summaryHtml(calculation);
    if (shipping) shipping.innerHTML = shippingHtml(calculation);
  }
  function syncCartEntry(key) {
    if (state.sheet !== 'cart-sheet') return;
    if (!state.cart.length) { openCart(); return; }
    const entry = state.cart.find(cartItem => keyOf(cartItem) === key);
    const article = $$('.cart-item').find(element => element.dataset.cartKey === key);
    if (article && entry) {
      const item = product(entry.id);
      article.querySelector('.qty span').textContent = entry.qty;
      article.querySelector('.cart-price').textContent = money(item.price * entry.qty);
      article.querySelector('[data-action="plus"]').disabled = entry.qty >= 20;
      article.querySelector('[data-action="minus"]').setAttribute('aria-label', entry.qty === 1 ? 'Удалить одну вещь' : 'Уменьшить количество');
    } else if (article) {
      article.remove();
      $('.cart-item button, [data-action="checkout"]')?.focus({preventScroll:true});
    }
    updateCartTotals();
  }
  function changeCartQuantity(element, delta) {
    const key = element.dataset.key;
    const entry = state.cart.find(cartItem => keyOf(cartItem) === key);
    if (!entry) return;
    entry.qty = Math.min(20, entry.qty + delta);
    if (entry.qty <= 0) state.cart = state.cart.filter(cartItem => cartItem !== entry);
    save('cart', state.cart); updateBadge(); syncCartEntry(key);
  }
  function removeCartEntry(key) {
    state.cart = state.cart.filter(entry => keyOf(entry) !== key);
    save('cart', state.cart); updateBadge(); syncCartEntry(key);
  }

  function openProduct(id) {
    const item = product(id);
    if (!item) return;
    state.productView = {id:item.id, size:item.sizes[0], color:item.colors?.[0]?.name || '', photo:0};
    const gallery = photos(item);
    const info = state.settings.info || {};
    const paidDelivery = (state.settings.delivery || []).filter(option => option.price > 0);
    const fromPrice = paidDelivery.length ? Math.min(...paidDelivery.map(option => option.price)) : 0;
    const shippingLine = state.settings.freeShipFrom ? `Доставка от ${money(fromPrice)} · бесплатно от ${money(state.settings.freeShipFrom)}` : 'Способ и стоимость доставки — при оформлении';
    const sizeLabel = item.sizes.length === 1 && item.sizes[0] === 'ONE' ? 'Единый размер' : 'Выберите размер';
    showSheet(`<div class="product-layout"><div class="product-gallery"><div class="gallery-track" id="gallery-track">${gallery.map((src, index) => `<div class="gallery-photo"><img class="gallery-image" src="${esc(src)}" alt="${esc(item.name)}, фотография ${index + 1}" decoding="async" ${index === 0 ? 'fetchpriority="high"' : ''}></div>`).join('')}</div><div class="gallery-controls"><span class="gallery-count" id="gallery-count">01 / ${String(gallery.length).padStart(2, '0')}</span>${gallery.length > 1 ? `<div class="gallery-arrows"><button data-action="gallery" data-direction="-1" aria-label="Предыдущая фотография">←</button><button data-action="gallery" data-direction="1" aria-label="Следующая фотография">→</button></div>` : ''}</div></div>
      <div class="product-info"><div class="sheet-kicker micro">Осмотр вещи</div><div class="product-heading"><h2>${esc(item.name)}</h2><span class="price">${money(item.price)}</span></div><p class="product-description">${esc(item.desc)}</p>
      <div class="sheet-section"><span class="micro">${sizeLabel}</span><div class="option-row">${item.sizes.map(size => `<button class="option" data-action="size" data-value="${esc(size)}" aria-pressed="${size === item.sizes[0]}">${esc(size)}</button>`).join('')}</div></div>
      <p class="shipping-line">${esc(shippingLine)}</p>
      <div class="sheet-section">${info.delivery ? `<details class="details"><summary>Доставка</summary><p>${esc(info.delivery)}</p></details>` : ''}${info.returns ? `<details class="details"><summary>Возврат и обмен</summary><p>${esc(info.returns)}</p></details>` : ''}</div></div></div>
      <div class="product-buybar"><button class="button primary wide product-add" data-action="modal-add">Добавить в корзину · ${money(item.price)}</button><p class="product-note">Оплата после подтверждения заказа</p></div>`, 'product-sheet');
    $('.product-sheet').dataset.product = item.id;
    gallery.forEach(src => { const image = new Image(); image.src = src; });
    const track = $('#gallery-track');
    if (track) track.addEventListener('scroll', () => {
      const index = Math.round(track.scrollLeft / track.clientWidth);
      if (state.productView) state.productView.photo = index;
      const counter = $('#gallery-count');
      if (counter) counter.textContent = `${String(index + 1).padStart(2, '0')} / ${String(gallery.length).padStart(2, '0')}`;
    }, {passive:true});
  }
  function moveGallery(direction) {
    const track = $('#gallery-track');
    if (!track || !state.productView) return;
    const total = track.children.length;
    const next = (state.productView.photo + direction + total) % total;
    track.scrollTo({left:next * track.clientWidth, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  }
  function addToCart(item) {
    if (!item) return;
    const size = state.productView?.id === item.id ? state.productView.size : item.sizes[0];
    if (!size) { toast('Сначала выберите размер'); return; }
    const color = state.productView?.id === item.id ? state.productView.color : (item.colors?.[0]?.name || '');
    const entry = {id:item.id, size, color, qty:1};
    const existing = state.cart.find(cartItem => keyOf(cartItem) === keyOf(entry));
    if (existing) existing.qty = Math.min(20, existing.qty + 1); else state.cart.push(entry);
    save('cart', state.cart); updateBadge(); haptic('success');
    toast(`${item.name}, размер ${size} — добавлено в корзину`);
    if (state.sheet === 'product-sheet') {
      const button = $('[data-action="modal-add"]');
      if (button) button.textContent = 'Добавлено · открыть корзину';
      button?.setAttribute('data-action', 'cart');
    }
  }

  function summaryHtml(calculation, includeDelivery = false) {
    return `<div class="summary"><div class="summary-line"><span>Вещи</span><span>${money(calculation.sum)}</span></div>${calculation.promo ? `<div class="summary-line discount"><span>${esc(calculation.promo.label || 'Промокод')}</span><span>−${money(Math.abs(calculation.adjustment))}</span></div>` : ''}${includeDelivery ? `<div class="summary-line"><span>Доставка${calculation.delivery ? ` / ${esc(calculation.delivery.name)}` : ''}</span><span>${calculation.shipping ? money(calculation.shipping) : 'Бесплатно'}</span></div>` : ''}<div class="summary-line total"><span>Итого</span><span>${money(includeDelivery ? calculation.total : calculation.subtotal)}</span></div></div>`;
  }
  function shippingHtml(calculation) {
    if (!calculation.threshold) return '';
    const remaining = Math.max(0, calculation.threshold - calculation.subtotal);
    return `<span class="micro">${remaining ? `До бесплатной доставки — ${money(remaining)}` : 'Доставка за наш счёт'}</span><div class="shipping-progress"><i style="width:${Math.min(100, calculation.subtotal / calculation.threshold * 100)}%"></i></div>`;
  }
  function promoHtml(calculation) {
    if (calculation.promo) return `<div class="promo-form"><div class="field"><label for="promo-applied">Промокод</label><input class="input" id="promo-applied" value="${esc(calculation.promo.code)}" readonly></div><button class="button secondary" data-action="promo-off">Удалить промокод</button></div><div class="promo-note" aria-live="polite">Скидка ${Math.abs(calculation.promo.percent)}% применена.</div>`;
    return `<form class="promo-form" id="promo-form"><div class="field"><label for="promo-input">Промокод</label><input class="input" id="promo-input" autocomplete="off" placeholder="Введите код"></div><button class="button secondary" type="submit">Применить промокод</button></form><div class="promo-note" id="promo-note" aria-live="polite"></div>`;
  }
  function updateCartAfterPromo() {
    if (state.sheet !== 'cart-sheet') return;
    const calculation = calculate();
    const promo = $('#cart-promo');
    const summary = $('#cart-summary');
    const shipping = $('#cart-shipping');
    if (promo) promo.innerHTML = promoHtml(calculation);
    if (summary) summary.innerHTML = summaryHtml(calculation);
    if (shipping) shipping.innerHTML = shippingHtml(calculation);
  }
  function openCart() {
    if (!state.cart.length) {
      showSheet(`<div class="empty-state"><img src="emb_white.svg" alt=""><div class="micro muted">Корзина</div><h2>Здесь появится<br>ваша вещь.</h2><p>Добавьте вещь с рейла или откройте карточку, чтобы рассмотреть её и выбрать размер.</p><button class="button primary" data-action="home">Перейти к коллекции</button></div>`, 'cart-sheet');
      return;
    }
    const calculation = calculate();
    const totalCount = count();
    showSheet(`<div class="sheet-kicker micro">В корзине — ${totalCount} ${plural(totalCount, ['вещь','вещи','вещей'])}</div><h2 class="sheet-title">Корзина</h2>
      <div class="cart-list">${state.cart.map(entry => {
        const item = product(entry.id); const key = esc(keyOf(entry));
        return `<article class="cart-item" data-cart-key="${key}"><div class="cart-image"><button class="cart-product-link" data-action="product" data-id="${item.id}" aria-label="Осмотреть ${esc(item.name)}"><img src="alpha/${item.id}.png" alt="${esc(item.name)}"></button></div><div class="cart-info"><h3><button class="cart-product-link cart-product-name" data-action="product" data-id="${item.id}">${esc(item.name)}</button></h3><span class="cart-price">${money(item.price * entry.qty)}</span><small>Размер ${esc(entry.size)}</small><div class="cart-item-footer"><div class="qty"><button data-action="minus" data-key="${key}" aria-label="${entry.qty === 1 ? 'Удалить одну вещь' : 'Уменьшить количество'}">−</button><span aria-label="Количество">${entry.qty}</span><button data-action="plus" data-key="${key}" aria-label="Увеличить количество" ${entry.qty >= 20 ? 'disabled' : ''}>+</button></div><button class="remove-item" data-action="remove" data-key="${key}">Удалить</button></div></div></article>`;
      }).join('')}</div>
      <div class="sheet-section shipping-note" id="cart-shipping">${shippingHtml(calculation)}</div>
      <div class="sheet-section" id="cart-promo">${promoHtml(calculation)}</div>
      <div id="cart-summary">${summaryHtml(calculation)}</div><button class="button primary wide sheet-section" data-action="checkout">Оформить заказ</button><p class="form-note">Далее — контакты, способ доставки и итоговая сумма.</p><button class="text-button micro" data-action="info">Доставка и возврат</button>`, 'cart-sheet');
  }

  function openCheckout() {
    if (!state.cart.length) return openCart();
    if (!(state.settings.delivery || []).some(item => item.id === state.delivery)) state.delivery = state.settings.delivery[0].id;
    const calculation = calculate(state.delivery);
    const modeNote = PREVIEW && !IN_TG ? '<p class="form-note mode-note">Демонстрационный режим. Заказ не будет отправлен.</p>' : !IN_TG ? '<p class="form-note mode-note">Для оформления заказа откройте приложение в Telegram.</p>' : '';
    showSheet(`<button class="back-button micro" data-action="cart">← Вернуться в корзину</button><div class="sheet-kicker micro">Контакты и доставка</div><h2 class="sheet-title">Оформление заказа</h2>${modeNote}
      <div class="field"><label for="field-name">Имя</label><input class="input" id="field-name" data-form="name" autocomplete="name" maxlength="100" value="${esc(state.form.name)}"><div class="field-error" id="error-name"></div></div>
      <div class="field"><label for="field-phone">Телефон для связи</label><input class="input" id="field-phone" data-form="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="40" value="${esc(state.form.phone)}"><div class="field-error" id="error-phone"></div></div>
      <div class="sheet-section"><span class="micro">Способ доставки</span><div class="delivery-list">${state.settings.delivery.map(delivery => `<button class="delivery-option" data-action="delivery" data-id="${esc(delivery.id)}" aria-pressed="${delivery.id === state.delivery}"><i></i><div>${esc(delivery.name)}<small>${esc(delivery.note || '')}</small></div><span>${calculate(delivery.id).shipping ? money(calculate(delivery.id).shipping) : 'Бесплатно'}</span></button>`).join('')}</div></div>
      <div class="field" id="address-field"><label for="field-address">Город, улица, дом, квартира</label><textarea class="input" id="field-address" data-form="address" rows="3" maxlength="300">${esc(state.form.address)}</textarea><div class="field-error" id="error-address"></div></div>
      <div class="field"><label for="field-comment">Комментарий к заказу, необязательно</label><textarea class="input" id="field-comment" data-form="comment" rows="2" maxlength="300">${esc(state.form.comment)}</textarea></div>
      <div id="checkout-summary">${summaryHtml(calculation, true)}</div><button class="button primary wide sheet-section" data-action="submit-order">Подтвердить заказ · ${money(calculation.total)}</button><p class="form-note">Это не оплата. Мы напишем вам в Telegram, подтвердим детали и отправим реквизиты.</p>`, 'checkout-sheet');
    syncCheckout();
  }
  function syncCheckout() {
    const calculation = calculate(state.delivery);
    $$('.delivery-option').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.id === state.delivery)));
    const address = $('#address-field');
    if (address) address.hidden = !(calculation.delivery && calculation.delivery.needAddress);
    const summary = $('#checkout-summary');
    if (summary) summary.innerHTML = summaryHtml(calculation, true);
    const submit = $('[data-action="submit-order"]');
    if (submit && !state.sending) submit.textContent = `Подтвердить заказ · ${money(calculation.total)}`;
  }
  async function submitOrder() {
    if (state.sending) return;
    const calculation = calculate(state.delivery);
    const invalid = [];
    const requirements = {
      name:state.form.name.trim().length >= 2,
      phone:state.form.phone.replace(/\D/g, '').length >= 10,
      address:!calculation.delivery?.needAddress || state.form.address.trim().length >= 5
    };
    Object.entries(requirements).forEach(([field, valid]) => {
      const input = $(`[data-form="${field}"]`);
      const error = $(`#error-${field}`);
      input?.setAttribute('aria-invalid', String(!valid));
      if (error) error.textContent = valid ? '' : field === 'name' ? 'Укажите имя.' : field === 'phone' ? 'Укажите телефон для связи.' : 'Укажите адрес доставки.';
      if (!valid) invalid.push(input);
    });
    if (invalid.length) { invalid[0]?.focus(); haptic('warning'); return; }
    if (!IN_TG && !PREVIEW) { toast('Оформление заказа доступно в приложении Telegram', 3600); return; }
    state.sending = true;
    const button = $('[data-action="submit-order"]');
    if (button) { button.disabled = true; button.textContent = 'Отправляем заказ…'; }
    try {
      let result;
      if (IN_TG) {
        const response = await fetch(API_URL, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({initData:TG.initData, items:state.cart.map(item => ({id:item.id,size:item.size,color:item.color,qty:item.qty})), customer:state.form, delivery:state.delivery, promo:state.promo || ''})});
        result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.error || 'Сервер не ответил');
      } else result = {ok:true, orderId:'PREV01', total:calculation.total};
      save('form', state.form); save('delivery', state.delivery);
      state.cart = []; state.promo = ''; save('cart', []); save('promo', ''); updateBadge();
      haptic('success');
      const previewNote = PREVIEW && !IN_TG;
      showSheet(`<div class="done-state"><img src="emb_white.svg" alt=""><div class="micro muted">${previewNote ? 'Демонстрация завершена · заказ не отправлен' : 'Заказ оформлен'}</div><h2>Первый шаг<br><em>сделан.</em></h2><div class="order-number">№ ${esc(result.orderId)} / ${money(result.total)}</div><p>${previewNote ? 'В обычном режиме здесь появится номер настоящего заказа.' : esc(state.settings.payText || 'Мы свяжемся с вами для подтверждения.')}</p><button class="button primary" data-action="home">Вернуться к коллекции</button></div>`, 'done-sheet');
    } catch (error) {
      haptic('warning'); toast('Заказ не отправлен. Проверьте соединение и повторите. Введённые данные сохранены.', 4500);
      if (button) { button.disabled = false; button.textContent = `Повторить · ${money(calculation.total)}`; }
    } finally { state.sending = false; }
  }

  function openInfo() {
    const info = state.settings.info || {};
    showSheet(`<div class="sheet-kicker micro">1401041 / условия</div><h2 class="sheet-title">Доставка и возврат</h2><p class="sheet-copy">${esc(info.delivery || '')}</p><div class="sheet-section"><span class="micro">Возврат и обмен</span><p class="sheet-copy">${esc(info.returns || '')}</p></div><div class="sheet-section"><span class="micro">Оплата</span><p class="sheet-copy">${esc(state.settings.payText || '')}</p></div>`, 'info-sheet');
  }
  let cipher = '';
  function openCipher() {
    cipher = '';
    showSheet(`<div class="cipher"><div class="sheet-kicker micro">Семь цифр</div><h2 class="sheet-title">Введите число.</h2><div class="cipher-dots">${'<i></i>'.repeat(7)}</div><div class="keypad">${[1,2,3,4,5,6,7,8,9].map(number => `<button data-action="cipher-key" data-value="${number}">${number}</button>`).join('')}<button data-action="cipher-clear" aria-label="Очистить">×</button><button data-action="cipher-key" data-value="0">0</button><button data-action="cipher-back" aria-label="Удалить цифру">←</button></div><div class="cipher-result" id="cipher-result" aria-live="polite"></div></div>`, 'cipher-sheet');
  }
  function renderCipher() {
    $$('.cipher-dots i').forEach((dot, index) => dot.classList.toggle('on', index < cipher.length));
    if (cipher.length < 7) return;
    const result = $('#cipher-result');
    if (cipher === '1401041') {
      const promo = findPromo('1401041');
      if (promo) { state.promo = promo.code; save('promo', state.promo); }
      result.textContent = 'Число принято. Скидка появится в корзине.'; haptic('success');
    } else {
      result.textContent = 'Число не принято. Попробуйте ещё раз.'; haptic('warning');
      setTimeout(() => { cipher = ''; renderCipher(); }, 1000);
    }
  }

  function rehearsalMarkup(step) {
    const steps = [
      {kicker:'Репетиция · шаг 1 из 4', title:'Сначала —<br><em>попробовать.</em>', text:'Перед настоящим заказом можно пройти его репетицию. Без контактов, оплаты и отправки данных. Сейчас покажем, как всё устроено.', action:'Начать репетицию'},
      {kicker:'Репетиция · шаг 2 из 4', title:'Выберите<br><em>объект 000.</em>', text:'Он существует только для репетиции. С ним вы пройдёте тот же путь, что и с настоящей вещью: выбор, проверка, подтверждение.', action:'Выбрать объект 000'},
      {kicker:'Репетиция · шаг 3 из 4', title:'Проверьте<br><em>и подтвердите.</em>', text:'Это пробный заказ. Ничего не будет отправлено: ни заказ, ни личные данные. Нажатие просто завершит репетицию.', action:'Подтвердить пробный заказ', receipt:true},
      {kicker:'Репетиция завершена', title:'Теперь —<br><em>настоящий шаг.</em>', text:'Дальше — коллекция. Осмотрите вещи, добавьте нужную в корзину и оформите заказ, когда будете готовы.', action:'Перейти к коллекции'}
    ];
    const item = steps[step];
    return `<div class="rh-shell"><header class="rh-header"><img src="logo_white.svg" alt="1401041"><button class="text-button micro" data-action="rehearsal-skip">К коллекции</button></header><div class="rh-main"><div class="rh-copy"><div class="micro muted">${item.kicker}</div><h1>${item.title}</h1><p>${item.text}</p>${item.receipt ? '<div class="rh-receipt"><div><span>Объект</span><b>000 · пробный</b></div><div><span>Количество</span><b>1</b></div><div><span>Доставка</span><b>Не требуется</b></div><div><span>Итого</span><b>0 ₽</b></div></div>' : ''}<div class="rh-actions"><button class="button primary" data-action="${step === 3 ? 'rehearsal-finish' : 'rehearsal-next'}" data-step="${step}">${item.action}<span>→</span></button></div></div><div class="rh-visual" aria-hidden="true"><img class="rh-metal" src="assets/silver-rail.webp" alt=""><div class="rh-carriage step-${step}"><div class="rh-object"><small>ОБЪЕКТ</small>000</div></div></div></div><footer class="rh-footer micro"><span>0${step + 1} / 04</span><span>Пробный заказ · без оплаты и передачи данных</span></footer></div>`;
  }
  function showRehearsal(step = 0) {
    const layer = $('#rehearsal');
    layer.classList.remove('leaving'); layer.hidden = false;
    $('.header').inert = true; $('#stage').inert = true;
    layer.innerHTML = rehearsalMarkup(step);
    layer.querySelector('.rh-actions button')?.focus();
  }
  function finishRehearsal() {
    save('rehearsed', true); haptic('success');
    const layer = $('#rehearsal'); layer.classList.add('leaving');
    const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240;
    setTimeout(() => {
      layer.hidden = true; layer.classList.remove('leaving'); layer.innerHTML = '';
      $('.header').inert = false; $('#stage').inert = false;
      $('[data-action="quick-add"]')?.focus();
      showGestureHint();
    }, delay);
  }

  const actions = {
    home:() => closeSheet(), 'close-sheet':() => closeSheet(),
    prev:() => navigate(-1), next:() => navigate(1),
    inspect:() => openProduct(current().id),
    product:element => { const index = state.products.findIndex(item => item.id === Number(element.dataset.id)); if (index < 0) return; select(index, true); openProduct(state.products[index].id); haptic(); },
    gallery:element => moveGallery(Number(element.dataset.direction)),
    'quick-add':() => addToCart(current()),
    'modal-add':() => addToCart(product(state.productView?.id)),
    size:element => { if (state.productView) state.productView.size = element.dataset.value; $$('.option').forEach(button => button.setAttribute('aria-pressed', String(button === element))); haptic(); },
    cart:() => openCart(),
    plus:element => changeCartQuantity(element, 1),
    minus:element => changeCartQuantity(element, -1),
    remove:element => removeCartEntry(element.dataset.key),
    'promo-off':() => { state.promo = ''; save('promo', ''); updateCartAfterPromo(); $('#promo-input')?.focus({preventScroll:true}); },
    checkout:() => openCheckout(),
    delivery:element => { state.delivery = element.dataset.id; save('delivery', state.delivery); haptic(); syncCheckout(); },
    'submit-order':() => submitOrder(),
    info:() => openInfo(), cipher:() => openCipher(),
    'cipher-key':element => { if (cipher.length < 7) { cipher += element.dataset.value; haptic(); renderCipher(); } },
    'cipher-back':() => { cipher = cipher.slice(0, -1); renderCipher(); },
    'cipher-clear':() => { cipher = ''; renderCipher(); },
    'rehearsal-next':element => showRehearsal(Math.min(3, Number(element.dataset.step) + 1)),
    'rehearsal-finish':() => finishRehearsal(), 'rehearsal-skip':() => finishRehearsal(),
    reload:() => location.reload()
  };

  document.addEventListener('click', event => {
    if (event.target.classList.contains('sheet-backdrop')) { closeSheet(); return; }
    const element = event.target.closest('[data-action]');
    if (!element) return;
    const action = actions[element.dataset.action];
    if (action) action(element, event);
  });
  document.addEventListener('submit', event => {
    if (event.target.id !== 'promo-form') return;
    event.preventDefault();
    const input = $('#promo-input'); const note = $('#promo-note'); const promo = findPromo(input.value);
    if (!promo) { input.setAttribute('aria-invalid', 'true'); note.textContent = 'Такого промокода нет. Проверьте ввод.'; note.classList.add('error'); haptic('warning'); return; }
    state.promo = promo.code; save('promo', state.promo); haptic('success'); updateCartAfterPromo();
  });
  document.addEventListener('input', event => {
    const field = event.target.dataset.form;
    if (field) { state.form[field] = event.target.value; event.target.removeAttribute('aria-invalid'); const error = $(`#error-${field}`); if (error) error.textContent = ''; }
    if (event.target.id === 'promo-input') { event.target.removeAttribute('aria-invalid'); $('#promo-note').textContent = ''; }
  });
  function trapFocus(container, event) {
    const selector = 'button:not(:disabled), input, textarea, summary, a[href]';
    const regions = state.sheet ? [$('.header'), container] : [container];
    const focusable = regions.flatMap(region => [...region.querySelectorAll(selector)]).filter(element => element.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && state.sheet) { closeSheet(); return; }
    if (event.key === 'Tab' && state.sheet) { trapFocus($('.sheet'), event); return; }
    if (event.key === 'Tab' && !$('#rehearsal').hidden) { trapFocus($('#rehearsal'), event); return; }
    if (state.sheet || !$('#rehearsal').hidden) return;
    if (event.key === 'Escape') { setPull(0); return; }
    if (event.key === 'ArrowDown') { event.preventDefault(); openProduct(current().id); return; }
    if (event.key === 'ArrowRight') { event.preventDefault(); navigate(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); navigate(-1); }
  });

  window.Store = {
    navigate,
    attachRail(rail) { state.rail = rail; rail.goTo(state.index, true); },
    select
  };
  async function initRail() {
    try {
      const {createRail} = await import('./scene.js');
      const rail = await createRail({host:$('#scene'), products:state.products, onNavigate:direction => navigate(direction), onInspect:() => openProduct(current().id), onPull:setPull, onProgress:updateRailParallax, onError:() => { document.body.classList.remove('scene-ready'); document.body.classList.add('scene-fallback'); }});
      state.rail = rail; rail.goTo(state.index, true);
      document.body.classList.add('scene-ready');
    } catch (error) {
      document.body.classList.add('scene-fallback');
    }
  }
  async function boot() {
    try {
      const response = await fetch(`products.json?t=${Date.now()}`);
      if (!response.ok) throw new Error('catalog');
      const data = await response.json();
      state.settings = data.settings || {}; state.products = data.products || [];
      if (!state.products.length) throw new Error('empty');
      state.cart = state.cart.filter(entry => product(entry.id) && product(entry.id).sizes.includes(entry.size)).map(entry => ({id:entry.id,size:entry.size,color:entry.color || '',qty:Math.min(20,Math.max(1,entry.qty | 0))}));
      if (state.promo && !findPromo(state.promo)) state.promo = '';
      if (!state.form.name && IN_TG) {
        const user = safe(() => TG.initDataUnsafe.user) || {};
        state.form.name = [user.first_name, user.last_name].filter(Boolean).join(' ');
      }
      updateBadge(); select(0, true); initRail();
      if (!load('rehearsed', false)) showRehearsal(0);
      else if (!load('gestureHintSeen', false)) setTimeout(showGestureHint, 500);
    } catch {
      $('.product-caption').innerHTML = '<h1>Коллекция не загрузилась.</h1><button class="button secondary sheet-section" data-action="reload">Обновить страницу</button>';
    }
  }
  boot();
})();
