import { imageRequest } from "./bridge";

async function jpeg(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(1, 1440 / Math.max(img.naturalWidth,img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * scale));
  c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0,0,c.width,c.height);
  ctx.drawImage(img,0,0,c.width,c.height);
  return new Promise<Blob>((resolve,reject) =>
    c.toBlob(b=> b?.type==="image/jpeg" ? resolve(b) : reject(Error()),"image/jpeg",0.88));
}

export async function receive(src: string, update: (balance:number)=>void,
  persist: (job:string,png:string)=>Promise<boolean>) {
  const me = async () => {
    const state = await (await imageRequest("/me")).json();
    update(state.balance);
    return state;
  };
  const state = await me();
  if (!state.job && !src) return "확인할 그림이 없어요.";
  if (!state.job && !state.ai) return "테스트 계정과 서버 설정을 확인해 주세요.";
  if (!state.job && state.balance < 1) return "서버 필름이 부족해요.";
  const id = state.job?.id ?? crypto.randomUUID();
  const path = "/jobs/" + id;
  if (!state.job) await imageRequest(path, await jpeg(src));
  const until = Date.now()+150000;
  while (Date.now()<until) {
    const result = await imageRequest(path);
    if (result.headers.get("content-type")?.split(";")[0] === "image/png") {
      const blob = await result.blob();
      const png = await new Promise<string>((resolve,reject)=>{
        const reader = new FileReader();
        reader.onload=()=>resolve(String(reader.result));
        reader.onerror=()=>reject(Error());
        reader.readAsDataURL(blob);
      });
      const img=new Image();
      img.src=png;
      await img.decode();
      if (!await persist(id,png)) return "기기 저장 공간을 확보하고 그림 확인을 눌러 주세요.";
      await imageRequest(path+"/ack",undefined,true);
      await me();
      return "";
    }
    const {state:status}=await result.json();
    if (status==="failed" || status==="expired" || status==="ack") {
      await me();
      return status==="failed" ? "변환에 실패했어요. 필름 잔액을 확인해 주세요." : "작업이 종료됐어요. 그림일기를 확인해 주세요.";
    }
    await new Promise(resolve=>setTimeout(resolve,2500));
  }
  return "처리 중이에요. 잠시 후 그림 확인을 눌러 주세요.";
}
