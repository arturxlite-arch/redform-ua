import * as f from 'node:fs'
const read=path=>f.readFileSync(path,'utf8')
f.mkdirSync('dist/server',{recursive:true})
f.mkdirSync('dist/drizzle',{recursive:true})
for(const name of f.readdirSync('.').filter(n=>n.endsWith('.sql')))f.copyFileSync(name,'dist/drizzle/'+name)
if(process.env.SITE_PROJECT_ID){
  f.mkdirSync('dist/.openai',{recursive:true})
  f.writeFileSync('dist/.openai/hosting.json',JSON.stringify({project_id:process.env.SITE_PROJECT_ID,d1:'DB'}))
}
const catalog=JSON.stringify(JSON.parse(read('catalog.json')))
const page=read('page.html').replace('STYLE_SOURCE',()=>read('styles.css'))
  .replace('CLIENT_SOURCE',()=>read('client.js').replace('CATALOG_SOURCE',()=>catalog))
const worker=read('worker.js')
  .replace('CATALOG_SOURCE',()=>catalog)
  .replace('IMAGE_SOURCE',()=>JSON.stringify(f.readFileSync('aero.png','base64')))
  .replace('HTML_SOURCE',()=>JSON.stringify(page))
f.writeFileSync('dist/server/index.js',worker)
