// Exercise the APIs actually used by Expo SDK 54, Metro 0.83 and query-string 7.
const {createRequire}=require('node:module')
const cli=createRequire(createRequire(require.resolve('expo/package.json')).resolve('@expo/cli'))
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const qs=require('query-string')
assert.equal(qs.parse('text=%EA%B7%B8%EB%A6%BC').text,'그림')
assert.equal(qs.parse('x=%ZZ').x,'%ZZ')
assert.equal(require('semver').satisfies('7.8.6','^7.6.3'),true)
const size=require('image-size')
assert.deepEqual(size('assets/walk.png'),size(fs.readFileSync('assets/walk.png')))
assert.equal(size('assets/walk.png').width,1080)
const css=require('css-select')
assert.equal(typeof css.compile('svg > path[fill="#fff"]'),'function')
assert.equal(require('postcss').parse('p{color:blue}').first.selector,'p')
assert.equal(cli('minimatch').minimatch('assets/walk.png','assets/*.png'),true)
assert.ok(cli('glob').globSync('assets/*.png').includes('assets/walk.png'))
const plist=require('simple-plist')
assert.deepEqual(plist.parse(plist.stringify({label:'끄적'})),{label:'끄적'})
const tar=cli('tar')
async function testTar(){
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'kkeujeok-tar-'))
try{
 const file=path.join(tmp,'test.tar')
 await tar.create({file},['assets/walk.png'])
 await tar.extract({file,cwd:tmp})
 let entry
 await require('node:stream/promises').pipeline(fs.createReadStream(file),
   tar.extract({cwd:tmp,strip:1,onentry:e=>{entry=e.path}}))
 assert.ok(entry?.endsWith('walk.png'))
 assert.deepEqual(fs.readFileSync(path.join(tmp,'walk.png')),fs.readFileSync('assets/walk.png'))
 assert.deepEqual(fs.readFileSync(path.join(tmp,'assets/walk.png')),fs.readFileSync('assets/walk.png'))
}finally{fs.rmSync(tmp,{recursive:true})}
}
testTar().then(()=>{
console.log('Dependency compatibility checks passed')
})
