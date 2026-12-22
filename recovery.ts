// A job ID is committed together with its diary entry. A lost response is safe to replay.
export async function sendReceipt(job:string, confirmed:string|null, send:(job:string)=>Promise<void>, remember:(job:string)=>Promise<void>){
  if(job===confirmed)return
  await send(job)
  await remember(job)
}
type Item={purchaseState:string; purchaseToken?:string|null;productId:string}
export async function recoverPurchases<T extends Item>(list:()=>Promise<T[]>,verify:(p:T)=>Promise<void>){
  const records=await list()
  const seen=new Set<string>()
  let pending=false
  for(const p of records){
    if(!['kkeujeok.film.12','kkeujeok.film.30'].includes(p.productId))continue
    if(p.purchaseState==='pending'){pending=true; continue}
    if(p.purchaseState!=='purchased'||!p.purchaseToken||seen.has(p.purchaseToken))continue
    seen.add(p.purchaseToken)
    await verify(p)
  }
  return {pending,found:seen.size}
}
