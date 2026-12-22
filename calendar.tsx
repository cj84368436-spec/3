import React from "react";
import {Image,Pressable,Text,View,useWindowDimensions} from "react-native";
import {picture} from "./service";
import {art} from "./output";

type DayEntry = {id:number; file?:string};
const pen={fontFamily:"bold",color:"#191919",fontSize:19} as const;
const row={flexDirection:"row",alignItems:"center"} as const;

export function Month<T extends DayEntry>({entries,month,move,open}:{
 entries:T[];month:Date;move:(date:Date)=>void;open:(entry:T)=>void
}){
 const side=Math.min(62,Math.floor((useWindowDimensions().width-24)/7)-4);
 const year=month.getFullYear(),m=month.getMonth();
 const first=new Date(year,m,1).getDay();
 const days=new Date(year,m+1,0).getDate();
 const latest=new Map<number,T>();
 for(const entry of entries){
   const d=new Date(entry.id),day=d.getDate();
   if(d.getFullYear()===year&&d.getMonth()===m&&entry.id>(latest.get(day)?.id??0))latest.set(day,entry);
 }
 function arrow(step:number){
   return <Pressable accessibilityRole="button" accessibilityLabel={step<0?"이전 달":"다음 달"}
     style={{width:48,height:46,alignItems:"center",justifyContent:"center"}}
     onPress={()=>move(new Date(year,m+step,1))}>
      <Text style={{...pen,fontSize:28}}>{step<0?"〈":"〉"}</Text>
   </Pressable>
 }
 return <View style={{width:"100%",maxWidth:560,alignSelf:"center"}}>
   <View style={[row,{justifyContent:"space-between"}]}>
    {arrow(-1)}<Text style={{...pen,fontSize:26}}>{year}년 {m+1}월</Text>{arrow(1)}
   </View>
   <View style={row}>{Array.from("일월화수목금토",label=>
     <Text key={label} style={{...pen,flex:1,textAlign:"center",color:"#385778",lineHeight:32}}>{label}</Text>)}</View>
   {Array.from({length:Math.ceil((first+days)/7)},(_,week)=>
     <View key={week} style={{flexDirection:"row",borderTopWidth:1,borderTopColor:"#cde4ff"}}>
       {Array.from({length:7},(_,col)=>{
         const day=week*7+col-first+1,entry=latest.get(day);
         const style={flex:1,alignItems:"center",paddingVertical:3,minHeight:62} as const;
         if(!entry)return <View key={col} style={style}>{day>0&&day<=days&&<Text style={pen}>{day}</Text>}</View>;
         return <Pressable key={col} style={style} accessibilityRole="button"
              accessibilityLabel={year+"년 "+(m+1)+"월 "+day+"일 그림일기"} onPress={()=>open(entry)}>
           <Text style={{...pen,backgroundColor:"#cde4ff",paddingHorizontal:6,borderRadius:10,overflow:"hidden"}}>{day}</Text>
           <Image resizeMode="contain" style={{width:side,height:side}}
            source={entry.file?{uri:picture(entry.file).uri}:art}/>
         </Pressable>
       })}
     </View>)}
 </View>
}
