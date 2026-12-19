// Generate the LAN client from the same self-contained HTML as the offline app.
import {readFileSync,writeFileSync} from 'node:fs'
const source=readFileSync(process.argv[2]||'dist/Matter-19507D-Client.html','utf8')
const model='data:application/octet-stream;base64,'+readFileSync('src/models/controller.bin.gz').toString('base64')
if(!source.includes(model))throw Error('Expected one embedded assembly GLB. Rebuild the offline client first.')
const style=readFileSync('project.css','utf8')
const project=readFileSync('project.js','utf8')
const lan=source.replace(model,'/models/Assembly.glb').replace('</head>',()=>'<style>'+style+'</style><script>'+project+'</script></head>')
writeFileSync('../mobile.html',lan)
