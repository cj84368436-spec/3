// A job ID is committed together with its diary entry. A lost response is safe to replay.
export async function sendReceipt(job:string, confirmed:string|null, send:(job:string)=>Promise<void>, remember:(job:string)=>Promise<void>){
  if(job===confirmed)return
  await send(job)
  await remember(job)
}
export const filmProducts = [
  { id: "kkeujeok.film.10", n: 10, price: "1,900원" },
  { id: "kkeujeok.film.25", n: 25, price: "3,900원" },
] as const;

export function filmLabel(item:typeof filmProducts[number],storePrice?:string){
  return "필름 " + item.n + "장 · " + (storePrice || "예정가 " + item.price);
}

type Item={purchaseState:string; purchaseToken?:string|null;productId:string}
type Wallet={play_id:string; balance:number; play:string|null}
export async function checkPlayOrder(
 id:string, price:string, displayed:Wallet,
 orders:()=>Promise<Item[]>, wallet:()=>Promise<Wallet|undefined>, products:()=>Promise<{id:string;displayPrice:string}[]|null>,
){
  if(!price.trim()||!filmProducts.some(x=>x.id===id))return "price"
  const pending=await orders()
  if(pending.some(p=>filmProducts.some(x=>p.productId===x.id)))return "restore"
  const rows=(await products()??[]).filter(x=>x.id===id)
  if(rows.length!==1||rows[0].displayPrice!==price)return "price"
  const current=await wallet()
  if(!current || !displayed.play_id || current.play_id!==displayed.play_id ||
     current.play!==displayed.play || current.balance!==displayed.balance)return "wallet"
  return "ready"
}
export async function recoverPurchases<T extends Item>(list:()=>Promise<T[]>,verify:(p:T)=>Promise<void>){
  const records=await list()
  const seen=new Set<string>()
  let pending=false
  for(const p of records){
    if(!filmProducts.some(item=>item.id===p.productId))continue
    if(p.purchaseState==='pending'){pending=true; continue}
    if(p.purchaseState!=='purchased'||!p.purchaseToken||seen.has(p.purchaseToken))continue
    seen.add(p.purchaseToken)
    await verify(p)
  }
  return {pending,found:seen.size}
}

