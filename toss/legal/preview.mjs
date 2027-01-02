// Generate review copies from the same static pages used for the policy site.
import {readFileSync,writeFileSync} from "node:fs";
import assert from "node:assert/strict";
for(const slug of ["terms","privacy","transfer"]){
 const source = readFileSync(new URL(slug+".html",import.meta.url),"utf8");
 for (const page of ["terms","privacy","transfer"]) assert.ok(source.includes('href="'+page+'.html"'));
 const text=source.split("<main>")[1].split("</main>")[0]
  .replace(/<h1>/g,"# ").replace(/<h2>/g,"## ").replace(/<br>/g,"  \n")
  .replace(/<\/(?:p|aside|h1|h2|li)>/g,"\n\n").replace(/<[^>]+>/g,"")
  .replace(/\n{3,}/g,"\n\n").trim()+"\n";
 const file=new URL(slug+".ko.md",import.meta.url);
 if(process.argv.includes("--check"))assert.ok(text===readFileSync(file,"utf8"),slug);
 else writeFileSync(file,text);
}
