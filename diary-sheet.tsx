import React, { forwardRef } from "react";
import { Image, Text, View, StyleSheet, type ImageSourcePropType } from "react-native";
import { Asset } from "expo-asset";
import { art } from "./output";

export type SheetStyle = "plain" | "lined" | "grid";
export type Weather = "" | "sun" | "cloud" | "rain" | "snow";
export const sheets: {id:SheetStyle; label:string}[] = [
  {id:"plain",label:"그림만"},{id:"lined",label:"줄노트"},{id:"grid",label:"원고지"}
];
export const weathers: {id:Weather; label:string; icon:string}[] = [
  {id:"",label:"미선택",icon:"—"},{id:"sun",label:"맑음",icon:"☀"},{id:"cloud",label:"흐림",icon:"☁"},
  {id:"rain",label:"비",icon:"☂"},{id:"snow",label:"눈",icon:"❄"}
];
export type Sheet = {date:number;memo:string;weather:Weather;style:SheetStyle;uri?:string};
const ink="#262626", blue="#b7d6f7", paper="#fffefb", COLS=20, ROWS=3;
export function dateLabel(date:number){
  const d=new Date(date);
  return `${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일`;
}
export function weatherLabel(id:Weather){
  const w=weathers.find(x=>x.id===id);
  return w?.id ? w.icon+" "+w.label : "";
}
export function rows(memo:string){
  const chars=Array.from(memo.replace(/\r?\n/g," "));
  return Array.from({length:ROWS},(_,i)=>chars.slice(i*COLS,(i+1)*COLS));
}
export const DiarySheet=forwardRef<View,{sheet:Sheet;width:number;onReady:()=>void}>(
  function DiarySheet({sheet,width,onReady},ref){
    const scale=width/360,pad=12*scale,cell=(width-pad*2-4*scale)/COLS;
    const source:ImageSourcePropType=sheet.uri?{uri:sheet.uri}:art;
    const weather=weatherLabel(sheet.weather);
    return <View ref={ref} collapsable={false}
      style={{width,backgroundColor:paper,borderWidth:1.5*scale,borderColor:blue,padding:pad,alignSelf:"center"}}>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",minHeight:32*scale}}>
        <Text style={{fontFamily:"pen",fontSize:19*scale,color:ink}}>{dateLabel(sheet.date)}</Text>
        {!!weather&&<Text style={{fontFamily:"pen",fontSize:19*scale,color:ink}}>{weather}</Text>}
      </View>
      <View style={{borderWidth:1,borderColor:blue,backgroundColor:"#fff",marginTop:4*scale}}>
        <Image source={source} onLoad={onReady} onError={()=>{}} resizeMode="contain"
          style={{width:"100%",height:width*.92}} accessibilityLabel="공유할 그림"/>
      </View>
      <View style={{marginTop:10*scale}}>
        {rows(sheet.memo).map((line,i)=>sheet.style==="grid"?
          <View key={i} style={{flexDirection:"row",borderLeftWidth:1,borderColor:blue}}>
            {Array.from({length:COLS},(_,j)=>
              <View key={j} style={{width:cell,height:cell*1.35,justifyContent:"center",alignItems:"center",
                borderRightWidth:1,borderTopWidth:1,borderBottomWidth:i===ROWS-1?1:0,borderColor:blue}}>
                <Text style={{fontFamily:"pen",fontSize:cell*.89,color:ink}}>{line[j]||""}</Text>
              </View>)}
          </View>:
          <View key={i} style={{height:26*scale,borderBottomWidth:1,borderColor:blue,justifyContent:"center"}}>
            <Text style={{fontFamily:"pen",fontSize:17*scale,color:ink}}>{line.join("")}</Text>
          </View>)}
      </View>
      {sheet.uri&&<Text style={{fontFamily:"pen",alignSelf:"flex-end",fontSize:15*scale,color:ink}}>AI 생성 그림</Text>}
    </View>;
  }
);
// Browser export draws the same card at printable resolution; the server never receives memo/date/weather.
export async function renderWebSheet(sheet:Sheet):Promise<string>{
  const original=sheet.uri||(await Asset.fromModule(art).downloadAsync()).uri;
  const img=new window.Image();
  img.src=original;
  await img.decode();
  await document.fonts?.ready;
  const c=document.createElement("canvas"), w=1080, pad=36, s=3;
  const grid=sheet.style==="grid", cell=(w-2*pad-12)/COLS;
  const footer=grid?cell*1.35*ROWS:26*s*ROWS;
  const ih=w*.92, iy=pad+36*s;
  c.width=w;c.height=Math.ceil(iy+ih+30+footer+pad+(sheet.uri?60:0));
  const ctx=c.getContext("2d");if(!ctx)throw Error("canvas");
  ctx.fillStyle=paper;ctx.fillRect(0,0,w,c.height);
  ctx.strokeStyle=blue;ctx.lineWidth=4;ctx.strokeRect(2,2,w-4,c.height-4);
  const font=(px:number)=>{ctx.font=`${px}px pen, sans-serif`;ctx.fillStyle=ink;ctx.textBaseline="middle";};
  font(57);ctx.fillText(dateLabel(sheet.date),pad,pad+48);
  const weather=weatherLabel(sheet.weather);
  if(weather)ctx.fillText(weather,w-pad-ctx.measureText(weather).width,pad+48);
  ctx.fillStyle="#fff";ctx.fillRect(pad,iy,w-pad*2,ih);
  ctx.lineWidth=3;ctx.strokeRect(pad,iy,w-pad*2,ih);
  const factor=Math.min((w-pad*2-6)/img.naturalWidth,(ih-6)/img.naturalHeight);
  const dw=img.naturalWidth*factor,dh=img.naturalHeight*factor;
  ctx.drawImage(img,(w-dw)/2,iy+(ih-dh)/2,dw,dh);
  const y0=iy+ih+30;
  rows(sheet.memo).forEach((line,i)=>{
    if(grid){
      for(let j=0;j<COLS;j++){
        const x=pad+j*cell,y=y0+i*cell*1.35;
        ctx.strokeRect(x,y,cell,cell*1.35);font(cell*.89);
        const ch=line[j]||"";ctx.fillText(ch,x+(cell-ctx.measureText(ch).width)/2,y+cell*.675);
      }
    }else{
      const y=y0+(i+1)*78;
      ctx.beginPath();ctx.moveTo(pad,y);ctx.lineTo(w-pad,y);ctx.stroke();font(51);
      ctx.fillText(line.join(""),pad,y-39,w-pad*2);
    }
  });
  if(sheet.uri){font(45);ctx.fillText("AI 생성 그림",w-pad-ctx.measureText("AI 생성 그림").width,c.height-pad-24)}
  const blob=await new Promise<Blob>((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error("canvas")),"image/png"));
  return URL.createObjectURL(blob);
}
