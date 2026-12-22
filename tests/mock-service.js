// Used as service.tsx only in an isolated web test copy. No live SDK, uploads or payments.
export const mode="play-test",connected=true,deletionConfig=null;
export const auth={onAuthStateChange(fn){fn("INITIAL_SESSION",{user:{id:"tester"}})}};
export {useFilmShop} from "./shop-real";
export const Login=()=>null;
export const newId=()=>"01234567-0123-4123-8123-0123456789ab";
export function picture(name){
  return {
    get uri(){return localStorage.getItem(name)},
    get size(){return localStorage.getItem(name)?.length?1:0},
    write(){localStorage.setItem(name,window.fixturePNG)}
  };
}
export async function submit(uri,job){
  if(job!==newId())throw Error("job");
  localStorage.setItem("submitCount",String(Number(localStorage.submitCount||0)+1));
  localStorage.setItem("state","running");
}
export async function api(path){
  const state=localStorage.state;
  if(path==="/me"){
    const job=state&&["running","done"].includes(state)?{id:newId(),state}:undefined;
    return {balance:!state||state==="failed"?1:0,job,ai:true,play:null};
  }
  if(path==="/jobs/"+newId()+"/ack"){
    if(!localStorage.getItem(newId()+".png"))throw Error("file missing");
    localStorage.state="ack";return;
  }
  if(path!=="/jobs/"+newId())throw Error("unexpected request");
  localStorage.pollCount=String(Number(localStorage.pollCount||0)+1);
  if(state==="offline")throw Error("timeout");
  if(state==="missing")throw Error("404");
  if(state==="done")return new Uint8Array([1]);
  return {state};
}
