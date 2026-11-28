(() => {
  const cfg = window.APP_CONFIG || {};
  const configured = cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_URL.includes('ВСТАВЬТЕ') && !cfg.SUPABASE_ANON_KEY.includes('ВСТАВЬТЕ');
  const db = configured && window.supabase ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;
  const $ = (id) => document.getElementById(id);
  let user = null, isAdmin = false, favorites = new Set(), listings = [], toastTimer;
  const money = (v) => Number(v || 0) === 0 ? 'Цена договорная' : new Intl.NumberFormat('ru-RU').format(Number(v)) + ' ₽';
  const escapeHtml = (s='') => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const notify = (msg) => { $('toast').textContent = msg; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(()=>$('toast').classList.remove('show'), 3300); };
  const open = id => $(id).showModal();
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
  $('year').textContent = new Date().getFullYear();
  const needDb = () => { if (!db) { notify('Сначала подключите Supabase по инструкции в README.'); return false; } return true; };

  async function refreshUser() {
    if (!db) return;
    const { data } = await db.auth.getSession(); user = data.session?.user || null;
    if (user) {
      const p = await db.from('profiles').select('display_name,is_admin').eq('id', user.id).maybeSingle();
      notify('Профиль: ' + JSON.stringify(p.data) + ' Ошибка: ' + (p.error?.message || 'нет'));
isAdmin = p.data?.is_admin === true;
console.log('Права администратора:', isAdmin);
      $('loginBtn').textContent = isAdmin ? 'АДМИНИСТРАТОР' : 'Мой профиль';
      const f = await db.from('favorites').select('listing_id').eq('user_id', user.id);
      favorites = new Set((f.data || []).map(x=>x.listing_id));
    } else { isAdmin = false; favorites = new Set(); }
    $('loginBtn').textContent = user ? 'Мой профиль' : 'Войти';
    $('mobileAccount').innerHTML = `<span>♙</span>${user?'Профиль':'Войти'}`;
  }
  async function loadListings() {
    const grid = $('listingGrid');
    if (!db) { grid.innerHTML = `<div class="empty-state"><div class="empty-icon">✦</div><b>Площадка готова к запуску</b><p>Подключите Supabase — и здесь появятся реальные объявления пользователей.</p></div>`; return; }
    grid.innerHTML = '<div class="loading">Загружаем объявления…</div>';
    const term = $('searchInput').value.trim(), cat = $('categoryFilter').value, city = $('cityFilter').value.trim(), sort = $('sortFilter').value;
    let q = db.from('listings').select('*').eq('status','active').limit(80);
    if (cat) q = q.eq('category',cat);
    if (city) q = q.ilike('city',`%${city}%`);
    if (term) q = q.or(`title.ilike.%${term}%,description.ilike.%${term}%,city.ilike.%${term}%`);
    if (sort === 'cheap') q = q.order('price',{ascending:true}); else if (sort === 'expensive') q = q.order('price',{ascending:false}); else q = q.order('created_at',{ascending:false});
    const {data,error} = await q;
    if (error) { grid.innerHTML = `<div class="empty-state"><b>Не удалось загрузить объявления</b><p>${escapeHtml(error.message)}</p></div>`; return; }
    listings = data || [];
    renderListings();
  }
  function renderListings() {
    const grid = $('listingGrid');
    if (!listings.length) { grid.innerHTML = '<div class="empty-state"><div class="empty-icon">⌕</div><b>Пока ничего не найдено</b><p>Измените запрос или станьте первым, кто разместит объявление.</p></div>'; return; }
    grid.innerHTML = listings.map(x=>{
      const img = x.image_urls?.[0];
      return `<article class="listing-card" data-id="${x.id}"><button class="favorite ${favorites.has(x.id)?'is-fav':''}" data-fav="${x.id}" aria-label="В избранное">${favorites.has(x.id)?'♥':'♡'}</button><button class="listing-open" data-open="${x.id}"><div class="listing-photo">${img?`<img src="${escapeHtml(img)}" alt="${escapeHtml(x.title)}" loading="lazy">`:`<div class="photo-placeholder">${categoryEmoji(x.category)}</div>`}${x.is_promoted?'<span class="promoted">ТОП</span>':''}</div><div class="listing-info"><span class="listing-category">${escapeHtml(x.category)} · ${escapeHtml(x.city)}</span><b class="listing-name">${escapeHtml(x.title)}</b><strong class="listing-price">${money(x.price)}</strong><small>${new Date(x.created_at).toLocaleDateString('ru-RU')}</small></div></button></article>`;
    }).join('');
    grid.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',()=>showDetail(b.dataset.open)));
    grid.querySelectorAll('[data-fav]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();toggleFavorite(b.dataset.fav)}));
  }
  function categoryEmoji(c){return ({'Автомобили':'🚘','Товары':'📦','Услуги':'🧰','Работа':'💼','Недвижимость':'🏠','Животные':'🐾','Другое':'✦'})[c]||'✦';}
  async function showDetail(id) {
    const x = listings.find(v=>v.id===id); if (!x) return;
    $('detailContent').innerHTML = `<div class="detail-photo">${x.image_urls?.length?`<img src="${escapeHtml(x.image_urls[0])}" alt="${escapeHtml(x.title)}">`:`<div class="photo-placeholder">${categoryEmoji(x.category)}</div>`}</div><div class="eyebrow dark">${escapeHtml(x.category)} · ${escapeHtml(x.city)}</div><h2>${escapeHtml(x.title)}</h2><div class="detail-price">${money(x.price)}</div><p class="detail-description">${escapeHtml(x.description).replace(/\n/g,'<br>')}</p><div class="seller-box"><b>${escapeHtml(x.contact_name)}</b><span>Автор объявления</span>${x.phone?`<a class="btn btn-primary full" href="tel:${escapeHtml(x.phone.replace(/[^+\d]/g,''))}">Позвонить: ${escapeHtml(x.phone)}</a>`:''}${x.telegram?`<a class="btn btn-outline full" target="_blank" rel="noopener" href="https://t.me/${escapeHtml(x.telegram.replace(/^@/,''))}">Написать в Telegram</a>`:''}</div><button class="text-button report-btn" id="reportBtn">Пожаловаться на объявление</button>`;
    open('detailDialog'); $('reportBtn').addEventListener('click',()=>reportListing(id));
  }
  async function toggleFavorite(id) {
    if (!needDb()) return; if (!user) { notify('Войдите, чтобы сохранять избранное.'); open('authDialog'); return; }
    if (favorites.has(id)) { const {error}=await db.from('favorites').delete().eq('listing_id',id).eq('user_id',user.id); if(error){notify(error.message);return;} favorites.delete(id); }
    else { const {error}=await db.from('favorites').insert({listing_id:id,user_id:user.id}); if(error){notify(error.message);return;} favorites.add(id); }
    renderListings();
  }
  async function reportListing(id) {
    if (!user) { notify('Войдите, чтобы отправить жалобу.'); return; }
    const reason = prompt('Кратко укажите причину жалобы:'); if (!reason) return;
    const {error}=await db.from('reports').insert({listing_id:id,reporter_id:user.id,reason}); notify(error ? (error.code==='23505'?'Вы уже жаловались на это объявление.':error.message) : 'Жалоба отправлена модератору.');
  }
  $('loginBtn').addEventListener('click',()=>user?showAccount():open('authDialog'));
  $('mobileAccount').addEventListener('click',()=>user?showAccount():open('authDialog'));
  let authMode = 'login';

const AUTH_FUNCTION_URL = 'https://dkgcpbtjkqpoydtgzjcj.supabase.co/functions/v1/username-auth';

$('authModeToggle').addEventListener('click', () => {
  authMode = authMode === 'login' ? 'register' : 'login';

  $('authTitle').textContent = authMode === 'login'
    ? 'Вход в аккаунт'
    : 'Регистрация';

  $('authSubtitle').textContent = authMode === 'login'
    ? 'Введите логин и пароль.'
    : 'Придумайте логин и пароль.';

  $('authSubmit').textContent = authMode === 'login'
    ? 'Войти'
    : 'Зарегистрироваться';

  $('authModeToggle').textContent = authMode === 'login'
    ? 'Нет аккаунта? Зарегистрироваться'
    : 'Уже есть аккаунт? Войти';

  $('authMessage').textContent = '';
});

$('authForm').addEventListener('submit', async e => {
  e.preventDefault();

  if (!needDb()) return;

  const username = $('authUsername').value.trim();
  const password = $('authPassword').value;

  $('authSubmit').disabled = true;
  $('authMessage').textContent = 'Подождите...';

  try {
    const response = await fetch(AUTH_FUNCTION_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': cfg.SUPABASE_ANON_KEY
      },
      body: JSON.stringify({
        action: authMode,
        username,
        password
      })
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Ошибка авторизации');
    }

    if (!result.session) {
      throw new Error('Сервер не вернул сессию');
    }

    const { error } = await db.auth.setSession({
      access_token: result.session.access_token,
      refresh_token: result.session.refresh_token
    });

    if (error) throw error;

    $('authMessage').textContent = 'Успешно!';

    await refreshUser();
    await loadListings();

    $('authDialog').close();

  } catch (error) {
    $('authMessage').textContent = error.message;
  } finally {
    $('authSubmit').disabled = false;
  }
});
  db?.auth.onAuthStateChange(async()=>{await refreshUser(); await loadListings();});
  async function showAccount() {
    if(!user){open('authDialog');return;}
    const {data:mine}=await db.from('listings').select('*').eq('user_id',user.id).order('created_at',{ascending:false});
    $('accountContent').innerHTML=`<p class="modal-sub">${escapeHtml(user.email||'')}</p><div class="account-actions"><button class="btn btn-primary" id="accountPost">＋ Новое объявление</button><button class="btn btn-outline" id="logoutBtn">Выйти</button></div><h3>Мои объявления</h3>${(mine||[]).length?(mine||[]).map(x=>`<div class="my-ad"><div><b>${escapeHtml(x.title)}</b><small>${escapeHtml(x.city)} · ${escapeHtml(x.status)}</small></div><button class="text-button" data-delete="${x.id}">Удалить</button></div>`).join(''):'<p class="modal-sub">У вас пока нет объявлений.</p>'}${isAdmin?'<h3>Модерация</h3><div id="adminQueue">Загружаем…</div>':''}`;
    open('accountDialog'); $('accountPost').onclick=()=>{ $('accountDialog').close(); open('postDialog'); };
    $('logoutBtn').onclick=async()=>{await db.auth.signOut(); $('accountDialog').close(); await refreshUser(); await loadListings(); notify('Вы вышли из аккаунта.');};
    $('accountContent').querySelectorAll('[data-delete]').forEach(b=>b.onclick=async()=>{if(!confirm('Удалить объявление?'))return; const {error}=await db.from('listings').delete().eq('id',b.dataset.delete); if(error)notify(error.message);else{notify('Объявление удалено.');showAccount();loadListings();}});
    if(isAdmin) loadAdminQueue();
  }
  async function loadAdminQueue(){const el=$('adminQueue');const {data,error}=await db.from('listings').select('*').eq('status','pending').order('created_at');if(error){el.textContent=error.message;return;}el.innerHTML=data.length?data.map(x=>`<div class="my-ad"><div><b>${escapeHtml(x.title)}</b><small>${escapeHtml(x.city)} · ${escapeHtml(x.contact_name)}</small></div><span><button class="text-button" data-approve="${x.id}">Одобрить</button> <button class="text-button" data-reject="${x.id}">Отклонить</button></span></div>`).join(''):'<p class="modal-sub">Очередь пуста.</p>';el.querySelectorAll('[data-approve]').forEach(b=>b.onclick=()=>moderate(b.dataset.approve,'active'));el.querySelectorAll('[data-reject]').forEach(b=>b.onclick=()=>moderate(b.dataset.reject,'rejected'));}
  async function moderate(id,status){const {error}=await db.from('listings').update({status}).eq('id',id);notify(error?error.message:'Статус объявления изменён.');loadAdminQueue();loadListings();}
  $('postForm').addEventListener('submit',async e=>{
    e.preventDefault(); if(!needDb())return; if(!user){notify('Для публикации войдите или зарегистрируйтесь.');open('authDialog');return;}
    const files=[...$('postImages').files]; if(files.length>5){notify('Можно добавить не более 5 фотографий.');return;} if(files.some(f=>f.size>5*1024*1024)){notify('Каждая фотография должна быть меньше 5 МБ.');return;}
    const btn=$('publishBtn');btn.disabled=true;btn.textContent='Публикуем…';
    try{
      const urls=[];
      for(const file of files){const ext=file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';const path=`${user.id}/${crypto.randomUUID()}.${ext}`;const {error}=await db.storage.from('listing-images').upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;const {data}=db.storage.from('listing-images').getPublicUrl(path);urls.push(data.publicUrl);}
      const payload={user_id:user.id,title:$('postTitle').value.trim(),category:$('postCategory').value,price:Number($('postPrice').value||0),city:$('postCity').value.trim(),description:$('postDescription').value.trim(),image_urls:urls,contact_name:$('postContactName').value.trim(),phone:$('postPhone').value.trim(),telegram:$('postTelegram').value.trim().replace(/^@/,'')||null,status:'pending',is_promoted:false};
      const {error}=await db.from('listings').insert(payload);if(error)throw error;
      $('postForm').reset();$('postDialog').close();notify('Готово! Объявление отправлено на модерацию.');await loadListings();if(user)showAccount();
    }catch(err){$('postMessage').textContent=err.message||'Не удалось разместить объявление.';}finally{btn.disabled=false;btn.textContent='Отправить на модерацию';}
  });
  $('postTopBtn').onclick=$('postBannerBtn').onclick=$('mobilePost').onclick=()=>{if(!user){notify('Сначала войдите или зарегистрируйтесь.');open('authDialog');}else open('postDialog');};
  $('searchBtn').onclick=loadListings; $('searchInput').addEventListener('keydown',e=>{if(e.key==='Enter')loadListings();}); $('applyFilters').onclick=loadListings;
  $('resetFilters').onclick=()=>{$('searchInput').value='';$('categoryFilter').value='';$('cityFilter').value='';$('sortFilter').value='new';loadListings();};
  document.querySelectorAll('[data-category]').forEach(b=>b.onclick=()=>{$('categoryFilter').value=b.dataset.category; $('listingTitle').textContent=b.dataset.category;loadListings();$('listings').scrollIntoView({behavior:'smooth'});});
  document.querySelectorAll('[data-search]').forEach(b=>b.onclick=()=>{$('searchInput').value=b.dataset.search;loadListings();$('listings').scrollIntoView({behavior:'smooth'});});
  $('favoritesBtn').onclick=()=>{if(!user){open('authDialog');return;}const ids=[...favorites];listings=listings.filter(x=>ids.includes(x.id));$('listingTitle').textContent='Избранное';renderListings();$('listings').scrollIntoView({behavior:'smooth'});};
  $('freePlanBtn').onclick=()=>{if(user)open('postDialog');else open('authDialog');}; $('paidPlanBtn').onclick=()=>notify('Платное продвижение появится после подключения оплаты.');
  (async()=>{if(!db){notify('Демо-режим: подключите Supabase, чтобы включить публикации и аккаунты.');return;}await refreshUser();await loadListings();})();
})();
