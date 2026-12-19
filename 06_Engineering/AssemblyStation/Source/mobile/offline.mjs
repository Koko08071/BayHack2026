import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
const read = path => readFileSync('dist'+path,'utf8')
const html=read('/index.html')
const script=html.match(/<script [^>]*src="([^"]+)"><\/script>/)
const style=html.match(/<link [^>]*href="([^"]+\.css)">/)
let code=read(script[1])
for(const file of readdirSync('dist/assets').filter(x=>x.endsWith('.gz'))){
  const key='/assets/'+file
  code=code.replaceAll(key,'data:application/octet-stream;base64,'+readFileSync('dist'+key).toString('base64'))
}
const out=html.replace(script[0],()=>'<script type="module">'+code.replaceAll('</script','<\\/script')+'</script>')
  .replace(style[0],()=>'<style>'+read(style[1])+'</style>')
writeFileSync('dist/Matter-19507D-Client.html',out)
await import('./lan.mjs')
