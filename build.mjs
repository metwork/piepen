import {readFileSync,writeFileSync} from 'node:fs'
const read=f=>readFileSync(f,'utf8')
const source=read('engine.mjs').replace(/^export /gm,'')+'\n'+read('app.mjs').replace(/^import .*$/m,'')
const html=read('index.html').replace(/<link .*>/g,'')
 .replace('piepen-192.png','data:image/png;base64,'+readFileSync('piepen-192.png').toString('base64'))
 .replace('</title>',()=>'</title><style>'+read('style.css')+'</style>')
 .replace(/<script.*<\/script>/,()=>'<script type="module">'+source+'</script>')
writeFileSync('Piepen.html',html)
