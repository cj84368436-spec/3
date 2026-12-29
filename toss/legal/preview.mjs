import {readFileSync,writeFileSync} from 'node:fs'
const here = name => new URL(name, import.meta.url)
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
for (const key of ['terms','privacy']) {
  const [title,notice,...lines] = readFileSync(here(key+'.ko.md'),'utf8').trim().split(/\r?\n/).filter(Boolean).map(escape)
  if (!title.startsWith('# ') || !notice.includes('초안')) throw Error('검토용 초안 형식을 확인하세요')
  const body = lines.map(line=>line.startsWith('## ') ? '<h2>'+line.slice(3)+'</h2>' : '<p>'+line.replaceAll('cjen8436@gmail.com','<a href="mailto:cjen8436@gmail.com">cjen8436@gmail.com</a>')+'</p>').join('\n')
  const name=key==='terms'?'서비스 이용약관':'개인정보처리방침'
  const other=key==='terms'?'privacy':'terms'
  const html=`<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title.slice(2)} · 검토용</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:700px;padding:36px clamp(18px,5vw,40px);color:#1d2d40;font:16px/1.8 system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere}
header{font-weight:800;letter-spacing:-.04em}header span{color:#446a95;font-size:14px;margin-left:8px}
h1{font-size:clamp(25px,6vw,34px);margin:24px 0 12px;letter-spacing:-.05em}
h2{font-size:20px;line-height:1.45;margin:32px 0 8px;border-top:1px solid #cfe2f8;padding-top:20px;break-after:avoid}
aside{background:#eaf4ff;padding:12px 16px;border-radius:14px;color:#214c74;font-size:14px}
p{margin:10px 0}a{color:#15569a;text-underline-offset:4px}footer{margin:32px 0;display:flex;gap:18px;flex-wrap:wrap}footer a{padding:10px 0}
</style></head>
<body id="top"><header>끄적끄적<span>Doodlet</span></header><main>
<h1>${name}</h1><aside>${notice}</aside>
${body}</main>
<footer><a href="./${other}.html">${other==='terms'?'서비스 이용약관':'개인정보처리방침'}</a><a href="#top">맨 위로 ↑</a></footer>
</body></html>\n`
  writeFileSync(here(key+'.html'),html)
}
