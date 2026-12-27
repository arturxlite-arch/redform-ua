import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import worker from './dist/server/index.js'
import http from 'node:http'
const db=new DatabaseSync(':memory:')
for(const path of fs.readdirSync('dist/drizzle').sort())db.exec(fs.readFileSync('dist/drizzle/'+path,'utf8'))
const DB={prepare(sql){const s=db.prepare(sql);return {bind(...a){return {first:()=>s.get(...a),all:()=>({results:s.all(...a)}),run:()=>({meta:s.run(...a)})}}}}}
function invoke(user,action,data={},origin='same-origin'){
  return worker.fetch(new Request('http://localhost/api',{method:'POST',headers:{'content-type':'application/json','oai-authenticated-user-id':user,'sec-fetch-site':origin},body:JSON.stringify({action,...data})}),{DB})
}
async function call(user,action,data={},status=200){
  const r=await invoke(user,action,data)
  assert.equal(r.status,status)
  return r.json()
}
const html=await (await worker.fetch(new Request('http://localhost/'),{DB})).text()
assert(html.includes('Створюємо')&&html.includes('17700'))
new Function(html.split('<script>')[1].split('</script>')[0])
if(process.argv.includes('--preview')){
  const server=http.createServer(async (req,res)=>{
    const u=new URL(req.url,'http://127.0.0.1:4391')
    if(u.pathname.startsWith('/signin-')||u.pathname.startsWith('/signout-')){
      res.writeHead(302,{'set-cookie':u.pathname.startsWith('/signin-')?'test=1; Path=/':'test=; Path=/; Max-Age=0',location:u.searchParams.get('return_to')||'/'})
      res.end()
      return
    }
    const chunks=[]
    for await(const chunk of req)chunks.push(chunk)
    const r=await worker.fetch(new Request(u,{method:req.method,headers:{'content-type':'application/json','oai-authenticated-user-id':req.headers.cookie?.includes('test=1')?'qa-client':''},body:req.method==='POST'?Buffer.concat(chunks):undefined}),{DB})
    res.writeHead(r.status,Object.fromEntries(r.headers))
    res.end(Buffer.from(await r.arrayBuffer()))
  })
  server.listen(4391,'127.0.0.1',()=>console.log('http://127.0.0.1:4391/'))
}else{
  assert((await call('','orders')).anonymous)
  assert((await call('a','me')).register)
  assert.equal((await invoke('a','me',{},'cross-site')).status,403)
  for(const name of ['a','b','c','d'])assert.equal((await call(name,'register',{name})).me.role,'client')
  await call('a','activate',{key:'wrong'},400)
  db.exec("UPDATE users SET role='admin' WHERE id='a'")
  await call('a','role',{target:'c',role:'curator'})
  await call('d','role',{target:'d',role:'curator'},403)
  await call('c','role',{target:'d',role:'curator'},403)
  await call('b','chat',{body:'test',room:'@team'})
  assert.equal((await call('d','chat',{room:'b'})).messages.length,0)
  assert.equal((await call('c','chat',{room:'@team'})).messages.length,0)
  await call('a','chat',{body:'team'})
  assert.equal((await call('c','chat')).messages[0].body,'team')
  await call('c','chat',{room:'b',body:'reply'})
  assert.equal((await call('b','chat')).messages.length,2)
  const data={nonce:'test',service:0,price:1,title:'Продукт',brief:'Test',client:'d',contact:'@example'}
  await call('b','create',{...data,brief:' '},400)
  await call('b','create',{...data,service:-1},400)
  await call('b','create',{...data,deadline:'2020-11-20'},400)
  const {orderId}=await call('b','create',data)
  assert.equal((await call('b','create',data)).orderId,orderId)
  const list=user=>call(user,'orders').then(d=>d.orders)
  assert.equal((await list('d')).length,0)
  assert.equal((await list('c')).length,1)
  const order=(await list('a'))[0]
  assert.equal(order.price,17700)
  assert.equal(order.client,'b')
  const change={orderId,version:order.updated,status:1}
  await call('b','status',change,403)
  await call('d','status',change,403)
  await call('c','status',{...change,status:7},400)
  await call('c','status',change)
  await call('a','status',{...change,status:3},409)
  for(let status=2;status<=5;status++)await call('a','status',{orderId,version:(await list('b'))[0].updated,status})
  const final=(await list('b'))[0]
  assert.deepEqual(final.history.map(entry=>entry.status),[0,1,2,3,4,5])
  assert.equal(final.status,5)
  await call('a','role',{target:'c',role:'client'})
  assert.equal((await list('c')).length,0)
  await call('c','people',{},403)
  console.log('PASS — authorization, chat, order validation, price, idempotency, user isolation, concurrent updates, tracking, role revocation')
}
