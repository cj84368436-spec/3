// One report at a time on the operator's computer. No listener or public admin route.
import postgres from "postgres";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {createInterface} from "node:readline/promises";

export function reviewPage(row){
 const escape=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
 const image=row.preview_jpeg?'<img alt="사용자가 첨부한 그림" src="data:image/jpeg;base64,'+
   row.preview_jpeg.toString("base64")+'">':'<p>축소본 없음</p>';
 return `<!doctype html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:">
 <title>끄적 신고 검토</title><h1>끄적 신고 검토</h1><p>${escape(row.id)}</p>
 <h2>${escape(row.reason)}</h2><p>${escape(row.detail||"설명 없음")}</p>${image}`;
}

export async function nextReport(db){
 return db.begin(async t=>{
   await t`set local role kkeujeok_reviewer`;
   const [row]=await t`select id,reason,detail,preview_jpeg from film.reports
     where status='open' and created>now()-interval '7 days' order by created,id limit 1`;
   return row;
 });
}

export async function decide(db,id,decision){
 if(!["unsafe","no_violation","insufficient"].includes(decision))throw Error("판정 확인 필요");
 return db.begin(async t=>{
   await t`set local role kkeujeok_reviewer`;
   const result=await t`update film.reports set status='reviewed',decision=${decision}
     where id=${id} and status='open'`;
   return result.count===1;
 });
}

async function run(){
 if(!process.env.REVIEW_DATABASE_URL||!process.stdin.isTTY)throw Error("검토용 DB 연결과 대화형 터미널 필요");
 const db=postgres(process.env.REVIEW_DATABASE_URL,{ssl:"verify-full",prepare:false,max:1});
 const prompt=createInterface({input:process.stdin,output:process.stdout});
 let folder;
 const stop=new AbortController();
 const timer=setTimeout(()=>stop.abort(),300000);
 prompt.on("SIGINT",()=>stop.abort());
 try{
   const row=await nextReport(db);
   if(!row)return console.log("대기 신고 없음");
   folder=await mkdtemp(join(tmpdir(),"kkeujeok-review-"));
   const file=join(folder,"review.html");
   await writeFile(file,reviewPage(row),{mode:0o600});
   console.log("비공개 창에서 확인 후 닫아 주세요.",pathToFileURL(file).href);
   const answer=await prompt.question("1 유해  2 위반 없음  3 판단 불가  Enter 보류  ",{signal:stop.signal});
   const choice=new Map([["1","unsafe"],["2","no_violation"],["3","insufficient"]]).get(answer);
   if(choice)console.log(await decide(db,row.id,choice)?"판정 저장 및 첨부 삭제 완료":"이미 처리됐거나 만료된 신고");
 }finally{
   clearTimeout(timer);prompt.close();
   if(folder)await rm(folder,{recursive:true});
   await db.end();
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 run().catch(()=>{console.error("검토를 중단했습니다. 연결과 처리 상태를 확인하세요.");process.exitCode=1});
}
