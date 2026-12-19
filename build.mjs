import {readFileSync,writeFileSync} from 'node:fs'
const read=f=>readFileSync(f,'utf8')
const source=read('engine.mjs').replace(/^export /gm,'')+'\n'+read('app.mjs').replace(/^import .*$/m,'')
const html=read('index.html').replace(/<link .*>/g,'')
 .replace('logo.svg','data:image/svg+xml;base64,'+readFileSync('logo.svg').toString('base64'))
 .replace('</title>',()=>'</title><style>'+read('style.css')+'</style>')
 .replace(/<script.*<\/script>/,()=>'<script type="module">'+source+'</script>')
writeFileSync('Piepen.html',html)
