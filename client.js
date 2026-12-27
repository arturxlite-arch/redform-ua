'use strict'
const {services,stages}=CATALOG_SOURCE
const $=id=>document.getElementById(id)
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const money=n=>n.toLocaleString('uk-UA')+' грн'
const date=n=>new Date(n).toLocaleString('uk-UA',{dateStyle:'short',timeStyle:'short'})
const roles={admin:'Адміністратор',curator:'Куратор',client:'Клієнт'}
const option=(value,label,selected)=>'<option value="'+esc(value)+'" '+(value===selected?'selected':'')+'>'+esc(label)+'</option>'
const icon=name=>'<svg><use href="#'+name+'"/></svg>'
$('cards').innerHTML=services.map(({name,price,info},i)=>`<article>${icon(['landing','company','bag'][i])}
<h3>${name}</h3><p>${info}</p><div class="price"><span>від</span> ${money(price)}</div>
<button data-page="new" data-index="${i}">Замовити</button></article>`).join('')
const menu=document.querySelector('.menu')
menu.onclick=()=>menu.setAttribute('aria-expanded',String($('links').classList.toggle('show')))
document.addEventListener('click',e=>{
  if(!menu.contains(e.target)){$('links').classList.remove('show');menu.setAttribute('aria-expanded','false')}
  const btn=e.target.closest('[data-page]')
  if(btn)go(btn.dataset.page,{index:Number(btn.dataset.index)||0,room:btn.dataset.room||'',order:btn.dataset.order})
})
const model=$('model')
$('switches').onclick=e=>{
  const btn=e.target.closest('button')
  if(!btn)return
  for(const b of $('switches').children)b.setAttribute('aria-pressed',String(btn===b))
  model.dataset.mode=btn.dataset.mode
}
$('space').onpointermove=e=>{
  if(e.pointerType!=='mouse'||matchMedia('(prefers-reduced-motion:reduce)').matches)return
  const b=$('space').getBoundingClientRect()
  model.style.setProperty('--x',14-(e.clientY-b.top)/b.height*14+'deg')
  model.style.setProperty('--y',-22+(e.clientX-b.left)/b.width*18+'deg')
}
$('space').onpointerleave=()=>model.removeAttribute('style')

const dlg=$('dlg'),main=$('content'),err=$('error')
let me=null,auth='pending',page='',gen=0,ctx={},items=[],people=[],waiting=false,filter='',lastMessages='',polling=false
const staff=()=>me&&me.role!=='client'
const admin=()=>me?.role==='admin'
function showError(e){err.textContent=e.message||String(e)}
async function api(action,payload={}){
  const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload})})
  const data=await r.json().catch(()=>({}))
  if(!r.ok||data.error)throw Error(data.error||'Не вдалося виконати запит. Спробуйте ще раз.')
  if((data.anonymous||data.register)&&!['register','me'].includes(action)){
    me=null;auth='pending';updateAccount()
    throw Error('Сеанс закінчився. Закрийте кабінет і ввійдіть знову.')
  }
  return data
}
function updateAccount(){
  $('login').textContent=me?'Кабінет':'Увійти'
}
function identify(data){
  me=data.me||null
  auth=me?'ready':data.anonymous?'anonymous':'register'
  updateAccount()
}
async function init(){
  try{identify(await api('me'))}catch{auth='pending'}
}
const ready=init()
$('close').onclick=()=>dlg.close()
dlg.onclose=()=>{gen++;page='';main.innerHTML='';err.textContent='';items=[];people=[]}
function nav(){
  const tabs={orders:'Замовлення',new:'Нове замовлення',chat:'Чат',profile:admin()?'Команда':'Профіль'}
  $('heading').textContent=me?(admin()?'Адмін-панель':staff()?'Кабінет куратора':'Мій кабінет'):page==='new'?'Нове замовлення':'Вхід і реєстрація'
  $('tabs').innerHTML=me?'<div class="tabs">'+Object.entries(tabs).map(([id,label])=>'<button class="'+(id===page?'selected':'')+'" data-page="'+id+'">'+label+'</button>').join('')+'<a target="_top" href="/signout-with-chatgpt?return_to=/">Вийти</a></div>':''
}
function signinPath(){
  return '/signin-with-chatgpt?return_to='+encodeURIComponent('/?tab='+page+'&service='+(ctx.index||0))
}
async function go(next,params={}){
  const token=++gen
  page=next;ctx=params;filter='';lastMessages='';waiting=false
  err.textContent='';main.innerHTML='<p>Завантаження…</p>';nav()
  if(!dlg.open)dlg.showModal()
  dlg.scrollTop=0
  try{
    await ready
    if(auth==='pending')identify(await api('me'))
    if(token!==gen)return
    nav()
    if(auth==='register')return registerForm()
    if(page==='new')return orderForm()
    if(!me){
      main.innerHTML=`<div class="form"><p>Увійдіть через ChatGPT, щоб бачити свої замовлення та спілкуватися з куратором. Під час першого входу ми попросимо вказати ім’я.</p><a class="red btn" href="${signinPath()}" target="_top">Увійти через ChatGPT</a></div>`
      return
    }
    if(page==='orders'){items=[];await refreshOrders(token,true)}
    if(page==='profile')await profile(token)
    if(page==='chat')await chat(token)
  }catch(e){if(token===gen){main.innerHTML='<button data-page="'+page+'">Спробувати ще раз</button>';showError(e)}}
}
async function submit(form,task){
  if(waiting)return
  const token=gen
  waiting=true;err.textContent=''
  const btn=form.querySelector('button[type=submit]')
  if(btn)btn.disabled=true
  try{await task(token)}catch(e){if(token===gen)showError(e)}
  finally{if(token===gen)waiting=false;if(btn)btn.disabled=false}
}
function registerForm(){
  $('heading').textContent='Створити профіль'
  main.innerHTML=`<form id="reg" class="form"><p>Ви увійшли через ChatGPT. Як до вас звертатися?</p>
  <label>Ваше ім’я<input autocomplete="name" name="nick" maxlength="50" required></label>
  <button class="red" type="submit">Зареєструватися</button></form>`
  $('reg').onsubmit=e=>{
    e.preventDefault()
    submit(e.target,async token=>{
      const data=await api('register',{name:e.target.nick.value})
      if(token!==gen)return
      identify(data);go(page,ctx)
    })
  }
}
function orderForm(){
  let draft={}
  if(ctx.restore){try{const cached=JSON.parse(sessionStorage.getItem('redform-draft'));if(cached&&Date.now()-cached.time<3600000)draft=cached}catch{}}
  const id=crypto.randomUUID()
  const today=new Date().toLocaleDateString('sv-SE')
  main.innerHTML=`<form id="orderForm" class="form">
  <label>Тип сайту<select name="service">${services.map((s,i)=>option(i,s.name+' · від '+money(s.price),Number(draft.service??ctx.index??0))).join('')}</select></label>
  <label>Назва проєкту<input name="title" value="${esc(draft.title)}" placeholder="Наприклад, кав’ярня «Зерно»" maxlength="100" required></label>
  <label>Що потрібно зробити?<textarea name="brief" maxlength="2500" rows="4" placeholder="Чим ви займаєтесь, для кого сайт і які функції потрібні?" required>${esc(draft.brief)}</textarea></label>
  <div class="fieldgrid"><label>Контакт для зв’язку (необов’язково)<input name="contact" placeholder="Email або Telegram" maxlength="140" value="${esc(draft.contact)}"></label>
  <label>Бажана дата запуску (необов’язково)<input type="date" name="deadline" min="${today}" value="${esc(draft.deadline)}"></label></div>
  <p class="muted">Заявка безкоштовна. Остаточну ціну та термін узгодимо в чаті.${!me?' Після входу перевірте дані та надішліть замовлення.':''}</p>
  ${me?'<button class="red" type="submit">Надіслати замовлення</button>':'<a href="'+signinPath()+'" target="_top" id="continue" class="btn red">Продовжити через ChatGPT</a>'}
  </form>`
  const form=$('orderForm')
  const values=()=>{
    const obj=Object.fromEntries(new FormData(form))
    return {...obj,service:Number(obj.service),nonce:id}
  }
  function validate(){
    for(const n of ['title','brief']){
      const field=form.elements.namedItem(n)
      field.setCustomValidity(field.value.trim()?'':'Заповніть це поле.')
      field.oninput=()=>field.setCustomValidity('')
    }
    return form.reportValidity()
  }
  if(!me)$('continue').onclick=e=>{
    if(!validate()){e.preventDefault();return}
    try{sessionStorage.setItem('redform-draft',JSON.stringify({...values(),time:Date.now()}))}catch{}
    ctx.index=values().service
    e.currentTarget.href=signinPath()
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if(!validate())return
    if(!me){$('continue').click();return}
    submit(form,async token=>{
      const result=await api('create',values())
      try{sessionStorage.removeItem('redform-draft')}catch{}
      if(token===gen)go('orders',{created:result.orderId})
    })
  }
}
function orderRow(o,opened){
  const status=stages[o.status]
  const progress=o.status===6?'':'<div class="progress" aria-hidden="true">'+stages.slice(0,6).map((_,i)=>'<i class="'+(i<=o.status?'done':'')+'"></i>').join('')+'</div>'
  return `<details class="soft order" data-id="${o.id}" ${opened?'open':''}>
    <summary><div><small>№${o.id} · ${services[o.service].name} · ${date(o.created)}</small><b>${esc(o.title)}</b></div><span class="status s${o.status}">${status}</span></summary>
    <div class="orderbody">${progress}
    <p><b>Від ${money(o.price)}</b>${o.deadline?' · Бажаний запуск '+esc(o.deadline.split('-').reverse().join('.')):''}</p>
    <p>${esc(o.brief)}</p>
    ${staff()?'<p>Замовник — '+esc(o.name)+'</p>':''}
    ${o.contact?'<p>Контакт — '+esc(o.contact)+'</p>':''}
    <h4>Історія статусів</h4>
    <ul class="history">${o.history.map(h=>'<li class="line"><span>'+stages[h.status]+'</span><time>'+date(h.time)+'</time></li>').join('')}</ul>
    ${staff()?`<form class="inline update" data-id="${o.id}"><select name="stage" aria-label="Статус замовлення №${o.id}">${stages.map((s,i)=>option(i,s,o.status)).join('')}</select><button type="submit" class="red">Зберегти</button></form>`:''}
    <button data-page="chat" data-order="${o.id}" data-room="${esc(o.client)}">${icon('bubble')}${staff()?'Написати клієнту':'Написати куратору'}</button>
    </div></details>`
}
function renderOrders(first=false){
  const opened=first?[ctx.created||items[0]?.id]:[...main.querySelectorAll('.order[open]')].map(d=>Number(d.dataset.id))
  const visible=items.filter(o=>filter===''||o.status===Number(filter))
  main.innerHTML=(ctx.created?'<div class="notice" role="status">Замовлення №'+ctx.created+' отримано. Тут з’являтимуться оновлення.</div>':'')+
    `<div class="line tools"><b>${staff()?'Усі замовлення':'Мої замовлення'} (${items.length})</b>
    <select id="filter" aria-label="Фільтр за статусом">${option('','Усі статуси',filter)+stages.map((s,i)=>option(String(i),s,filter)).join('')}</select></div>`+
    (visible.length?visible.map(o=>orderRow(o,opened.includes(o.id))).join(''):items.length?'<p>На цьому етапі замовлень немає.</p>':'<div class="form"><p>Замовлень поки немає.</p><button class="red" data-page="new">Замовити сайт</button></div>')
  $('filter').onchange=e=>{filter=e.target.value;renderOrders(true)}
  for(const f of main.querySelectorAll('.update')){
    f.onchange=()=>f.dataset.changed='yes'
    f.onsubmit=e=>{
      e.preventDefault()
      const o=items.find(o=>o.id===Number(f.dataset.id))
      submit(f,async token=>{
        try{await api('status',{orderId:o.id,status:Number(f.stage.value),version:o.updated})}
        finally{if(token===gen){filter='';ctx.created=null;await refreshOrders(token,false,true)}}
      })
    }
  }
}
async function refreshOrders(token,first=false,force=false){
  const result=await api('orders')
  if(token!==gen||(!force&&waiting))return
  if(me.role!==result.me.role){identify(result);go('orders');return}
  const changed=items.length!==result.orders.length||result.orders.some((o,i)=>items[i]?.updated!==o.updated||items[i].id!==o.id)
  if(!first&&!force&&main.querySelector('[data-changed]'))return
  if(first||force||changed){items=result.orders;renderOrders(first)}
}
function person(u){return u.name+' · '+u.id.slice(-6)}
async function profile(token){
  main.innerHTML='<div class="line"><b>'+esc(me.name)+'</b><span>'+roles[me.role]+'</span></div>'
  if(!admin()){
    main.insertAdjacentHTML('beforeend',`<details><summary>Доступ власника</summary><form class="form" id="activation"><label>Код активації<input type="password" name="key" required maxlength="64" autocomplete="off"></label><button class="red" type="submit">Активувати</button></form></details>`)
    $('activation').onsubmit=e=>{
      e.preventDefault()
      submit(e.target,async t=>{
        const result=await api('activate',{key:e.target.key.value})
        if(t!==gen)return
        identify(result);go('profile')
      })
    }
    return
  }
  const data=await api('people')
  if(token!==gen)return
  main.insertAdjacentHTML('beforeend','<p class="muted">Куратори мають доступ до всіх замовлень і клієнтських чатів. Перевірте ім’я та ідентифікатор перед призначенням.</p><div class="people">'+
    data.users.filter(u=>u.id!==me.id).map(u=>`<div class="line"><b>${esc(person(u))}<small>${roles[u.role]}</small></b>
    <button data-person="${esc(u.id)}" data-role="${u.role==='client'?'curator':'client'}">${u.role==='client'?'Призначити куратором':'Зняти права куратора'}</button></div>`).join('')+'</div>')
  for(const b of main.querySelectorAll('[data-person]'))b.onclick=()=>{
    if(!b.dataset.confirm){b.dataset.confirm='yes';b.classList.add('red');b.textContent='Підтвердити зміну';return}
    submit(b.parentElement,async t=>{
      await api('role',{target:b.dataset.person,role:b.dataset.role})
      if(t===gen)go('profile')
    })
  }
}
function fillRooms(){
  if(!$('rooms'))return
  $('rooms').innerHTML=option('@team','Внутрішній чат команди',ctx.room)+people.filter(u=>u.role==='client'||u.id===ctx.room).map(u=>option(u.id,person(u)+(u.last?' · '+date(u.last):''),ctx.room)).join('')
}
async function chat(token){
  if(staff()){
    const result=await api('people')
    if(token!==gen)return
    people=result.users
  }
  main.innerHTML=(staff()?'<label>Діалог<select id="rooms"></select></label>':'<b>Чат із куратором</b>')+
    '<div id="log" role="log" aria-live="polite"></div><form class="inline" id="send"><input id="msg" aria-label="Повідомлення" maxlength="3000" placeholder="Повідомлення" required autocomplete="off"><button type="submit" class="red">Надіслати</button></form>'
  if(staff()){
    ctx.room=ctx.room||'@team'
    fillRooms()
    $('rooms').onchange=e=>go('chat',{room:e.target.value})
  }
  if(ctx.order)$('msg').value='Щодо замовлення №'+ctx.order+' — '
  $('send').onsubmit=e=>{
    e.preventDefault()
    const field=$('msg')
    if(!field.value.trim())return
    submit(e.target,async t=>{
      field.readOnly=true
      try{await messages(t,field.value);field.value=''}
      finally{field.readOnly=false;field.focus()}
    })
  }
  await messages(token)
}
async function messages(token,body){
  const result=await api('chat',{room:ctx.room,body})
  if(token!==gen||(!body&&waiting))return
  if(me.role!==result.me.role){identify(result);go('orders');return}
  const ms=result.messages,log=$('log'),key=String(ms.at(-1)?.id||0)
  if(lastMessages===key)return
  const bottom=log.scrollHeight-log.scrollTop-log.clientHeight<50
  lastMessages=key
  log.innerHTML=ms.map(m=>'<div class="bubble '+(m.author===me.id?'mine':'')+'"><small>'+esc(m.name)+' · '+roles[m.role]+' · '+date(m.created)+'</small>'+esc(m.body)+'</div>').join('')||'<p>'+(staff()?'У цьому чаті ще немає повідомлень.':'Напишіть, який сайт вам потрібен. Тут з’явиться відповідь команди.')+'</p>'
  if(bottom||body)log.scrollTop=log.scrollHeight
}
setInterval(async()=>{
  if(!me||!dlg.open||waiting||polling||document.hidden)return
  const token=gen
  polling=true
  try{
    if(page==='orders'&&$('filter')&&!main.querySelector('select:focus'))await refreshOrders(token)
    if(page==='chat'&&$('log')){
      await messages(token)
      if(token===gen&&staff()&&document.activeElement!==$('rooms')){
        const result=await api('people')
        if(token===gen&&JSON.stringify(people)!==JSON.stringify(result.users)){people=result.users;fillRooms()}
      }
    }
  }catch(e){if(token===gen)showError(e)}finally{polling=false}
},5000)
const query=new URLSearchParams(location.search)
const start=query.get('tab')||(query.get('chat')?'chat':'')
if(['chat','orders','new'].includes(start)){
  history.replaceState(null,'','/')
  go(start,{index:Number(query.get('service'))||0,restore:true})
}
