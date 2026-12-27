const {services,stages}=CATALOG_SOURCE
const html=HTML_SOURCE
const image=IMAGE_SOURCE
const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}
function json(data,status=200){
  return Response.json(data,{status,headers:{...headers,'Cache-Control':'private, no-store'}})
}
const error=(error,status=400)=>json({error},status)
const str=(s,max)=>typeof s==='string'&&s.trim().length<=max?s.trim():''
const denied=()=>error('Недостатньо прав.',403)
export default {async fetch(req,{DB,ADMIN_CODE_HASH}){
  const url=new URL(req.url),uid=req.headers.get('oai-authenticated-user-id')
  if(url.pathname==='/aero.png')return new Response(Uint8Array.from(atob(image),c=>c.charCodeAt(0)),{headers:{...headers,'Content-Type':'image/png','Cache-Control':'public,max-age=86400'}})
  if(url.pathname==='/')return new Response(html,{headers:{...headers,'Content-Type':'text/html;charset=UTF-8','Cache-Control':'no-cache'}})
  if(url.pathname!=='/api')return new Response('',{status:404})
  if(req.method!=='POST'||req.headers.get('content-type')!=='application/json'||req.headers.get('sec-fetch-site')==='cross-site')return denied()
  if(!uid)return json({anonymous:true})
  if(Number(req.headers.get('content-length'))>30000)return error('Завеликий запит.')
  const data=await req.json().catch(()=>null)
  if(!data||typeof data!=='object')return error('Перевірте дані.')
  const {action='me',name,key,target,room,body,orderId,status,version,nonce,service}=data
  const q=(sql,...args)=>DB.prepare(sql).bind(...args)
  const getUser=()=>q('SELECT * FROM users WHERE id=?',uid).first()
  if(action==='register'){
    if(!str(name,50))return error('Введіть ім’я до 50 символів.')
    await q('INSERT OR IGNORE INTO users(id,name) VALUES(?,?)',uid,name.trim()).run()
  }
  let me=await getUser()
  if(!me)return json({register:true})
  if(action==='activate'){
    if(!str(key,64))return error('Введіть код.')
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key.trim()))),x=>x.toString(16).padStart(2,'0')).join('')
    if(!ADMIN_CODE_HASH||digest!==ADMIN_CODE_HASH)return error('Неправильний код.')
    await q("UPDATE OR IGNORE users SET role='admin' WHERE id=?",uid).run()
    me=await getUser()
    if(me.role!=='admin')return error('Адміністратора вже призначено.')
  }
  if(['me','activate','register'].includes(action))return json({me})
  const staff=['admin','curator'].includes(me.role)
  const now=Date.now()
  if(action==='create'){
    const title=str(data.title,100),brief=str(data.brief,2500),contact=str(data.contact,140),deadline=str(data.deadline,10)
    if(!Number.isInteger(service)||!services[service]||!title||!brief||!str(nonce,64))return error('Оберіть послугу, вкажіть назву й опишіть завдання.')
    if(data.deadline&&(!/^\d{4}-\d\d-\d\d$/.test(deadline)||!Number.isFinite(Date.parse(deadline))||deadline<new Date(now-86400000).toISOString().slice(0,10)))return error('Перевірте бажану дату.')
    if(data.contact&&!contact&&String(data.contact).trim())return error('Контакт має містити до 140 символів.')
    await q('INSERT INTO orders(client,nonce,service,price,title,brief,contact,deadline,history,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(client,nonce) DO NOTHING',uid,nonce,service,services[service].price,title,brief,contact,deadline,JSON.stringify([{status:0,time:now}]),now,now).run()
    return json({orderId:(await q('SELECT id FROM orders WHERE client=? AND nonce=?',uid,nonce).first()).id})
  }
  if(action==='status'){
    if(!staff)return denied()
    if(!Number.isInteger(orderId)||!Number.isInteger(status)||!stages[status])return error('Невідомий статус або замовлення.')
    const order=await q('SELECT status,history,updated FROM orders WHERE id=?',orderId).first()
    if(!order)return error('Замовлення не знайдено.',404)
    const conflict=()=>error('Статус уже змінено. Оновіть список замовлень.',409)
    if(version!==order.updated)return conflict()
    if(order.status!==status){
      const time=Math.max(now,version+1)
      const history=JSON.parse(order.history)
      history.push({status,time})
      const result=await q('UPDATE orders SET status=?,history=?,updated=? WHERE id=? AND updated=?',status,JSON.stringify(history),time,orderId,version).run()
      if(!result.meta.changes)return conflict()
    }
    return json({ok:true})
  }
  if(action==='orders'){
    const sql='SELECT o.id,o.title,o.brief,o.service,o.price,o.contact,o.deadline,o.created,o.updated,o.status,o.history,o.client,u.name FROM orders o JOIN users u ON u.id=o.client'
    const list=staff? q(sql+' ORDER BY o.id DESC'):q(sql+' WHERE o.client=? ORDER BY o.id DESC',uid)
    return json({orders:(await list.all()).results.map(o=>({...o,history:JSON.parse(o.history)})),me})
  }
  if(action==='role'){
    if(me.role!=='admin')return denied()
    if(!['curator','client'].includes(data.role)||!str(target,200))return error('Перевірте роль.')
    await q("UPDATE users SET role=? WHERE id=? AND role!='admin'",data.role,target).run()
    return json({ok:true})
  }
  if(action==='people'){
    if(!staff)return denied()
    const users=(await q('SELECT users.*, (SELECT max(created) FROM messages WHERE room=users.id) AS last FROM users ORDER BY last DESC, name').all()).results
    return json({users,me})
  }
  if(action==='chat'){
    const active=staff?(str(room,200)||'@team'):uid
    if(staff&&active!=='@team'&&!await q('SELECT id FROM users WHERE id=?',active).first())return error('Користувача не знайдено.',404)
    if(body!==undefined){
      if(!str(body,3000))return error('Введіть повідомлення до 3000 символів.')
      await q('INSERT INTO messages(room,author,body,created) VALUES(?,?,?,?)',active,uid,body.trim(),now).run()
    }
    const messages=(await q('SELECT m.*,u.name,u.role FROM messages m JOIN users u ON u.id=m.author WHERE room=? ORDER BY m.id DESC LIMIT 200',active).all()).results.reverse()
    return json({me,messages,active})
  }
  return error('Невідома дія.')
}}
