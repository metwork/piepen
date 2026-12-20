import {readFileSync,writeFileSync} from 'node:fs'
const read=f=>readFileSync(f,'utf8')
const source=['merchants.mjs','logos.mjs','engine.mjs','classifier.mjs','app.mjs'].map(file=>read(file).replace(/^export /gm,'').replace(/^import .*$/gm,'')).join('\n')
const html=read('index.html').replace(/<link .*>/g,'')
 .replace('piepen-192.png','data:image/png;base64,'+readFileSync('piepen-192.png').toString('base64'))
 .replace('</title>',()=>'</title><style>'+read('style.css')+'</style>')
 .replace(/<script.*<\/script>/,()=>'<script type="module">'+source+'</script>')
writeFileSync('Piepen.html',html)
