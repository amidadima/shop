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
    cart: load('cart', []), promo: load('promo', ''),
    delivery: load('delivery', ''),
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
  const photos = item => item.imgs && item.imgs.length ? item.imgs : [`images/${item.id}.jpg`];
  let toastTimer;

  function toast(message, duration = 2500) {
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
    const adjustment = promo ? Math.round(sum * promo.percent / 100) : 0;
    const subtotal = sum + adjustment;
    const delivery = (state.settings.delivery || []).find(item => item.id === deliveryId) || null;
    const threshold = Number(state.settings.freeShipFrom) || 0;
    const shipping = delivery ? (threshold && subtotal >= threshold ? 0 : delivery.price) : 0;
    return {sum, promo, adjustment, subtotal, delivery, shipping, threshold, total: subtotal + shipping};
  }

  function renderRailNav() {
    $('#rail-nav').innerHTML = state.products.map((item, index) => `<button data-action="select" data-index="${index}" aria-label="${esc(item.name)}" aria-current="${index === state.index}">${String(index + 1).padStart(2, '0')}</button>`).join('');
  }
  function select(index, immediate = false) {
    if (!state.products.length) return;
    state.index = (index + state.products.length) % state.products.length;
    const item = current();
    $('#product-category').textContent = `${item.category}${item.tag ? ` / ${item.tag}` : ''}`;
    $('#product-name').textContent = item.name;
    $('#product-desc').textContent = item.desc;
    $('#product-price').textContent = money(item.price);
    $('#stage-count').textContent = `${String(state.index + 1).padStart(2, '0')} / ${String(state.products.length).padStart(2, '0')}`;
    $('#ghost-number').textContent = item.name.split(' ')[0];
    $('#scene-poster').src = `${window.PRODUCT_IMAGES[item.id]}`;
    $$('#rail-nav button').forEach((button, buttonIndex) => button.setAttribute('aria-current', String(buttonIndex === state.index)));
    state.rail?.goTo(state.index, immediate);
    haptic();
  }
  function navigate(direction) { select(state.index + direction); }

  function closeSheet(restoreFocus = true) {
    $('#sheet-root').innerHTML = '';
    state.sheet = null;
    state.productView = null;
    document.body.classList.remove('sheet-open');
    if (restoreFocus && state.previousFocus?.isConnected) state.previousFocus.focus();
  }
  function showSheet(content, type = '') {
    state.previousFocus = document.activeElement;
    state.sheet = type;
    document.body.classList.add('sheet-open');
    $('#sheet-root').innerHTML = `<div class="sheet-backdrop"><section class="sheet ${type}" role="dialog" aria-modal="true" aria-label="${type === 'product-sheet' ? 'Осмотр вещи' : type === 'checkout-sheet' ? 'Оформление заказа' : '1401041'}"><button class="sheet-close" data-action="close-sheet" aria-label="Закрыть">×</button>${content}</section></div>`;
    $('.sheet-close').focus();
  }

  function openProduct(id) {
    const item = product(id);
    if (!item) return;
    state.productView = {id: item.id, size: item.sizes[0], color: item.colors?.[0]?.name || '', photo: 0};
    const gallery = photos(item);
    const info = state.settings.info || {};
    showSheet(`<div class="product-gallery"><div class="gallery-track" id="gallery-track">${gallery.map((src, index) => `<div class="gallery-photo"><img src="${esc(src)}" alt="${esc(item.name)}, фотография ${index + 1}" width="1024" height="1024"></div>`).join('')}</div>${gallery.length > 1 ? `<span class="gallery-count" id="gallery-count">01 / ${String(gallery.length).padStart(2, '0')}</span>` : ''}</div>
      <div class="sheet-kicker micro">${esc(item.category)}${item.tag ? ` / ${esc(item.tag)}` : ''}</div>
      <div class="product-heading"><h2>${esc(item.name)}</h2><span class="price">${money(item.price)}</span></div>
      <p class="product-description">${esc(item.desc)}</p>
      <div class="sheet-section"><span class="micro">Размер</span><div class="option-row">${item.sizes.map(size => `<button class="option" data-action="size" data-value="${esc(size)}" aria-pressed="${size === item.sizes[0]}">${esc(size)}</button>`).join('')}</div></div>
      <button class="button primary wide" data-action="modal-add">В корзину · ${money(item.price)}</button>
      <div class="sheet-section">${info.delivery ? `<details class="details"><summary>Доставка</summary><p>${esc(info.delivery)}</p></details>` : ''}${info.returns ? `<details class="details"><summary>Возврат и обмен</summary><p>${esc(info.returns)}</p></details>` : ''}</div>`, 'product-sheet');
    const track = $('#gallery-track');
    if (track) track.addEventListener('scroll', () => {
      const index = Math.round(track.scrollLeft / track.clientWidth);
      const counter = $('#gallery-count');
      if (counter) counter.textContent = `${String(index + 1).padStart(2, '0')} / ${String(gallery.length).padStart(2, '0')}`;
    }, {passive:true});
  }

  function addToCart(item) {
    if (!item) return;
    const size = state.productView?.id === item.id ? state.productView.size : item.sizes[0];
    if (!size) { toast('Выберите размер'); return; }
    const color = state.productView?.id === item.id ? state.productView.color : (item.colors?.[0]?.name || '');
    const entry = {id:item.id, size, color, qty:1};
    const existing = state.cart.find(cartItem => keyOf(cartItem) === keyOf(entry));
    if (existing) existing.qty = Math.min(20, existing.qty + 1); else state.cart.push(entry);
    save('cart', state.cart); updateBadge(); haptic('success');
    toast(`${item.name} — в выбранном`);
    if (state.sheet === 'product-sheet') {
      const button = $('[data-action="modal-add"]');
      if (button) button.textContent = 'Добавлено · открыть выбранное';
      button?.setAttribute('data-action', 'cart');
    }
  }

  function summaryHtml(calculation, includeDelivery = false) {
    return `<div class="summary"><div class="summary-line"><span>Вещи</span><span>${money(calculation.sum)}</span></div>${calculation.promo ? `<div class="summary-line"><span>${esc(calculation.promo.label || 'Промокод')}</span><span>${calculation.adjustment > 0 ? '+' : '−'}${money(Math.abs(calculation.adjustment))}</span></div>` : ''}${includeDelivery ? `<div class="summary-line"><span>Доставка${calculation.delivery ? ` / ${esc(calculation.delivery.name)}` : ''}</span><span>${calculation.shipping ? money(calculation.shipping) : 'Бесплатно'}</span></div>` : ''}<div class="summary-line total"><span>Итого</span><span>${money(includeDelivery ? calculation.total : calculation.subtotal)}</span></div></div>`;
  }
  function openCart() {
    if (!state.cart.length) {
      showSheet(`<div class="empty-state"><img src="emb_white.svg" alt=""><h2>Пока пусто.</h2><p>Выберите вещь на рейле. Она останется здесь, пока вы решаете.</p><button class="button primary" data-action="home">Вернуться к коллекции</button></div>`, 'cart-sheet');
      return;
    }
    const calculation = calculate();
    const remaining = Math.max(0, calculation.threshold - calculation.subtotal);
    showSheet(`<div class="sheet-kicker micro">${String(count()).padStart(2, '0')} / сохранено на этом устройстве</div><h2 class="sheet-title">Выбранное</h2>
      <div class="cart-list">${state.cart.map(entry => {
        const item = product(entry.id); const key = esc(keyOf(entry));
        return `<article class="cart-item"><div class="cart-image"><img src="${window.PRODUCT_IMAGES[item.id]}" alt="${esc(item.name)}"></div><div class="cart-info"><h3>${esc(item.name)}</h3><small>${esc(entry.size)} / ${esc(entry.color || 'чёрный')}</small><div class="qty"><button data-action="minus" data-key="${key}" aria-label="Уменьшить количество">−</button><span>${entry.qty}</span><button data-action="plus" data-key="${key}" aria-label="Увеличить количество">+</button></div></div><span class="cart-price">${money(item.price * entry.qty)}</span><button class="remove-item" data-action="remove" data-key="${key}">Удалить</button></article>`;
      }).join('')}</div>
      ${calculation.threshold ? `<div class="sheet-section"><span class="micro">${remaining ? `До бесплатной доставки ${money(remaining)}` : 'Доставка за наш счёт'}</span><div class="shipping-progress"><i style="width:${Math.min(100, calculation.subtotal / calculation.threshold * 100)}%"></i></div></div>` : ''}
      <div class="sheet-section">${calculation.promo ? `<div class="promo-form"><div><span class="micro">${esc(calculation.promo.label || 'Промокод')} · ${calculation.promo.percent > 0 ? '+' : '−'}${Math.abs(calculation.promo.percent)}%</span><div class="promo-note">Код применён.</div></div><button class="text-button micro" data-action="promo-off">Удалить</button></div>` : `<form class="promo-form" id="promo-form"><div class="field" style="margin-top:0"><label for="promo-input">Промокод</label><input class="input" id="promo-input" autocomplete="off"></div><button class="button secondary" type="submit">Применить</button></form><div class="promo-note" id="promo-note" aria-live="polite"></div>`}</div>
      ${summaryHtml(calculation)}
      <button class="button primary wide sheet-section" data-action="checkout">Перейти к оформлению</button>`, 'cart-sheet');
  }

  function openCheckout() {
    if (!state.cart.length) return openCart();
    if (!(state.settings.delivery || []).some(item => item.id === state.delivery)) state.delivery = state.settings.delivery[0].id;
    const calculation = calculate(state.delivery);
    showSheet(`<div class="sheet-kicker micro">Оформление / контакт и доставка</div><h2 class="sheet-title">Подтвердить заказ</h2>
      ${!IN_TG && !PREVIEW ? '<p class="form-note">Для настоящего заказа откройте приложение в Telegram.</p>' : ''}
      <div class="field"><label for="field-name">Имя</label><input class="input" id="field-name" data-form="name" autocomplete="name" value="${esc(state.form.name)}"><div class="field-error" id="error-name"></div></div>
      <div class="field"><label for="field-phone">Телефон</label><input class="input" id="field-phone" data-form="phone" type="tel" autocomplete="tel" value="${esc(state.form.phone)}"><div class="field-error" id="error-phone"></div></div>
      <div class="sheet-section"><span class="micro">Способ доставки</span><div class="delivery-list">${state.settings.delivery.map(delivery => `<button class="delivery-option" data-action="delivery" data-id="${esc(delivery.id)}" aria-pressed="${delivery.id === state.delivery}"><i></i><div>${esc(delivery.name)}<small>${esc(delivery.note || '')}</small></div><span data-delivery-price="${esc(delivery.id)}">${calculate(delivery.id).shipping ? money(calculate(delivery.id).shipping) : 'Бесплатно'}</span></button>`).join('')}</div></div>
      <div class="field" id="address-field"><label for="field-address">Город, улица, дом, квартира</label><textarea class="input" id="field-address" data-form="address" rows="3">${esc(state.form.address)}</textarea><div class="field-error" id="error-address"></div></div>
      <div class="field"><label for="field-comment">Комментарий, необязательно</label><textarea class="input" id="field-comment" data-form="comment" rows="2">${esc(state.form.comment)}</textarea></div>
      <div id="checkout-summary">${summaryHtml(calculation, true)}</div>
      <button class="button primary wide sheet-section" data-action="submit-order">Подтвердить · ${money(calculation.total)}</button>
      <p class="form-note">Оплата после подтверждения. Мы напишем вам и отправим реквизиты.</p>`, 'checkout-sheet');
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
    if (submit && !state.sending) submit.textContent = `Подтвердить · ${money(calculation.total)}`;
  }

  async function submitOrder() {
    if (state.sending) return;
    const calculation = calculate(state.delivery);
    const invalid = [];
    const requirements = {
      name: state.form.name.trim().length >= 2,
      phone: state.form.phone.replace(/\D/g, '').length >= 10,
      address: !calculation.delivery.needAddress || state.form.address.trim().length >= 5
    };
    Object.entries(requirements).forEach(([field, valid]) => {
      const input = $(`[data-form="${field}"]`);
      const error = $(`#error-${field}`);
      input?.setAttribute('aria-invalid', String(!valid));
      if (error) error.textContent = valid ? '' : field === 'name' ? 'Укажите имя.' : field === 'phone' ? 'Укажите телефон для связи.' : 'Укажите адрес доставки.';
      if (!valid) invalid.push(input);
    });
    if (invalid.length) { invalid[0]?.focus(); haptic('warning'); return; }
    if (!IN_TG && !PREVIEW) { toast('Откройте приложение в Telegram, чтобы подтвердить заказ', 3600); return; }
    state.sending = true;
    const button = $('[data-action="submit-order"]');
    if (button) { button.disabled = true; button.textContent = 'Отправляем…'; }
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
      showSheet(`<div class="done-state"><img src="emb_white.svg" alt=""><div class="micro muted">Заказ оформлен</div><h2>Первый шаг<br><em>сделан.</em></h2><div class="order-number">№ ${esc(result.orderId)} / ${money(result.total)}</div><p>${esc(state.settings.payText || 'Мы свяжемся с вами для подтверждения.')}</p><button class="button primary" data-action="home">Вернуться в зал</button></div>`, 'done-sheet');
    } catch (error) {
      haptic('warning'); toast(`Заказ не отправлен. Данные сохранены. ${error.message}`, 4500);
      if (button) { button.disabled = false; button.textContent = `Повторить · ${money(calculation.total)}`; }
    } finally { state.sending = false; }
  }

  function openInfo() {
    const info = state.settings.info || {};
    showSheet(`<div class="sheet-kicker micro">1401041 / условия</div><h2 class="sheet-title">Доставка и возврат</h2><p class="sheet-copy">${esc(info.delivery || '')}</p><div class="sheet-section"><span class="micro">Возврат и обмен</span><p class="sheet-copy">${esc(info.returns || '')}</p></div><div class="sheet-section"><span class="micro">Репетиция</span><p class="sheet-copy">Пройти первый проход ещё раз можно в любой момент. Он не меняет выбранные вещи и не отправляет данные.</p><button class="button secondary wide sheet-section" data-action="rehearsal-again">Начать репетицию заново</button></div>`, 'info-sheet');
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
      result.textContent = 'Число принято. Учтено в выбранном.'; haptic('success');
    } else {
      result.textContent = 'Число не принято.'; haptic('warning');
      setTimeout(() => { cipher = ''; renderCipher(); }, 1000);
    }
  }

  function rehearsalMarkup(step) {
    const steps = [
      {kicker:'Репетиция / начало', title:'До первого<br><em>шага.</em>', text:'Один проход без контактов, оплаты и настоящего заказа. Сначала — движение. Потом — вещь.', action:'Начать репетицию'},
      {kicker:'Репетиция / выбор', title:'Выбор без<br><em>последствий.</em>', text:'Объект 000 существует только здесь. Выберите его, чтобы пройти путь от решения до подтверждения.', action:'Выбрать 000'},
      {kicker:'Репетиция / подтверждение', title:'Теперь<br><em>подтвердить.</em>', text:'Никакие данные не нужны. Этот заказ останется внутри репетиции.', action:'Подтвердить репетицию', receipt:true},
      {kicker:'Репетиция / завершено', title:'Первый шаг<br><em>сделан.</em>', text:'Репетиция закончена. Дальше — настоящие вещи и ваш выбор.', action:'Войти в зал'}
    ];
    const item = steps[step];
    return `<div class="rh-shell"><header class="rh-header"><img src="logo_white.svg" alt="1401041"><button class="text-button micro" data-action="rehearsal-skip">Пропустить</button></header><div class="rh-main"><div class="rh-copy"><div class="micro muted">${item.kicker}</div><h1>${item.title}</h1><p>${item.text}</p>${item.receipt ? '<div class="rh-receipt"><div><span>Объект</span><b>000</b></div><div><span>Количество</span><b>1</b></div><div><span>Доставка</span><b>Не требуется</b></div><div><span>Итого</span><b>0 ₽</b></div></div>' : ''}<div class="rh-actions"><button class="button primary" data-action="${step === 3 ? 'rehearsal-finish' : 'rehearsal-next'}" data-step="${step}">${item.action}<span>→</span></button></div></div><div class="rh-visual" aria-hidden="true"><div class="rh-rail"></div><div class="rh-carriage step-${step}" style="--step:${step}"><div class="rh-wheels"></div><div class="rh-wire"></div><div class="rh-object"><small>ОБЪЕКТ</small>000</div></div></div></div><footer class="rh-footer micro"><span>00${step} / 03</span><span>Без оплаты и передачи данных</span></footer></div>`;
  }
  function showRehearsal(step = 0) {
    const layer = $('#rehearsal');
    layer.classList.remove('leaving'); layer.hidden = false;
    layer.innerHTML = rehearsalMarkup(step);
    layer.querySelector('button')?.focus();
  }
  function finishRehearsal() {
    save('rehearsed', true); haptic('success');
    const layer = $('#rehearsal'); layer.classList.add('leaving');
    setTimeout(() => { layer.hidden = true; layer.classList.remove('leaving'); layer.innerHTML = ''; }, 460);
  }

  const actions = {
    home: () => closeSheet(), 'close-sheet': () => closeSheet(),
    prev: () => navigate(-1), next: () => navigate(1),
    select: element => select(Number(element.dataset.index)),
    inspect: () => openProduct(current().id),
    'quick-add': () => addToCart(current()),
    'modal-add': element => addToCart(product(state.productView?.id)),
    size: element => { if (state.productView) state.productView.size = element.dataset.value; $$('.option').forEach(button => button.setAttribute('aria-pressed', String(button === element))); haptic(); },
    cart: () => openCart(),
    plus: element => { const item = state.cart.find(entry => keyOf(entry) === element.dataset.key); if (item) item.qty = Math.min(20, item.qty + 1); save('cart', state.cart); updateBadge(); openCart(); },
    minus: element => { const item = state.cart.find(entry => keyOf(entry) === element.dataset.key); if (item) { item.qty -= 1; if (item.qty <= 0) state.cart = state.cart.filter(entry => entry !== item); } save('cart', state.cart); updateBadge(); openCart(); },
    remove: element => { state.cart = state.cart.filter(entry => keyOf(entry) !== element.dataset.key); save('cart', state.cart); updateBadge(); openCart(); },
    'promo-off': () => { state.promo = ''; save('promo', ''); openCart(); },
    checkout: () => openCheckout(),
    delivery: element => { state.delivery = element.dataset.id; save('delivery', state.delivery); haptic(); syncCheckout(); },
    'submit-order': () => submitOrder(),
    info: () => openInfo(), cipher: () => openCipher(),
    'cipher-key': element => { if (cipher.length < 7) { cipher += element.dataset.value; haptic(); renderCipher(); } },
    'cipher-back': () => { cipher = cipher.slice(0, -1); renderCipher(); },
    'cipher-clear': () => { cipher = ''; renderCipher(); },
    'rehearsal-next': element => showRehearsal(Math.min(3, Number(element.dataset.step) + 1)),
    'rehearsal-finish': () => finishRehearsal(), 'rehearsal-skip': () => finishRehearsal(),
    'rehearsal-again': () => { closeSheet(false); showRehearsal(0); },
    reload: () => location.reload()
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
    if (!promo) { input.setAttribute('aria-invalid', 'true'); note.textContent = 'Код не найден. Проверьте ввод.'; note.classList.add('error'); haptic('warning'); return; }
    state.promo = promo.code; save('promo', state.promo); haptic('success'); openCart();
  });
  document.addEventListener('input', event => {
    const field = event.target.dataset.form;
    if (field) { state.form[field] = event.target.value; event.target.removeAttribute('aria-invalid'); const error = $(`#error-${field}`); if (error) error.textContent = ''; }
    if (event.target.id === 'promo-input') { event.target.removeAttribute('aria-invalid'); $('#promo-note').textContent = ''; }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && state.sheet) { closeSheet(); return; }
    if (event.key === 'Tab' && state.sheet) {
      const focusable = $$('.sheet button:not(:disabled), .sheet input, .sheet textarea, .sheet summary, .sheet a[href]').filter(element => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      return;
    }
    if (state.sheet || !$('#rehearsal').hidden) return;
    if (event.key === 'ArrowRight') navigate(1);
    if (event.key === 'ArrowLeft') navigate(-1);
  });

  window.Store = {
    navigate,
    attachRail(rail) { state.rail = rail; rail.goTo(state.index, true); },
    select
  };

  async function initRail() {
    try {
      const {createRail} = await import('./scene.js');
      const rail = await createRail({
        host: $('#scene'), products: state.products,
        onNavigate: direction => navigate(direction),
        onError: () => document.body.classList.remove('scene-ready')
      });
      state.rail = rail; rail.goTo(state.index, true);
      document.body.classList.add('scene-ready');
    } catch (error) {
      console.warn('WebGL unavailable; photographic fallback active.', error);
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
      updateBadge(); renderRailNav(); select(0, true);
      initRail();
      if (!load('rehearsed', false)) showRehearsal(0);
    } catch {
      $('.product-caption').innerHTML = '<h1>Не загрузилось.</h1><p>Проверьте соединение и повторите.</p><button class="button secondary" data-action="reload">Повторить</button>';
    }
  }
  boot();
})();
