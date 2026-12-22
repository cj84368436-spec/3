import {mkdir,copyFile} from 'node:fs/promises'
await mkdir('dist/delete-account',{recursive:true})
await copyFile('dist/index.html','dist/delete-account/index.html')
