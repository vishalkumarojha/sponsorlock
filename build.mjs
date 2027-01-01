import app from './worker/index.js'
import {mkdirSync,writeFileSync} from 'node:fs'
mkdirSync('public',{recursive:true})
const html=await (await app.fetch(new Request('https://localhost/'),{})).text()
new Function(html.split('<script>')[1].split('</script>')[0])
writeFileSync('public/index.html',html)
