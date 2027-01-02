import React,{useState} from 'react'
import {Text,TextInput,Pressable,View,Platform} from 'react-native'
import {manipulateAsync,SaveFormat} from 'expo-image-manipulator'
import {File} from 'expo-file-system'
import {api,deletionConfig,picture} from './service'
const paragraph={fontSize:15,lineHeight:23,color:'#303841'} as const
function Choice({label,action,disabled=false}:{label:string;action:()=>void;disabled?:boolean}){
 return <Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={{minHeight:44,justifyContent:'center',alignItems:'center',borderRadius:16,backgroundColor:'#cde4ff',padding:10,opacity:disabled?.55:1}}><Text style={{fontFamily:'bold',fontSize:20}}>{label}</Text></Pressable>
}
export const transfer="변환에 동의하면 선택한 사진 한 장이 서버를 거쳐 그림 변환 지시문과 함께 OpenAI로 암호화 전송돼요. 얼굴과 배경이 포함될 수 있어요. 일기 메모와 결제 정보는 보내지 않아요. 그림 생성과 악용 방지를 위해 처리하며, 기본 안전 기록은 최대 30일 보관될 수 있어요. 법적 의무나 안전 검토에 따른 예외가 있어요. 취소하면 사진을 전송하지 않고 기존 일기는 계속 볼 수 있어요."
export function Privacy(){
 return <View style={{gap:12}}>
 <Text style={paragraph}>개인정보처리방침 초안 · 출시 전 검토 중</Text>
 <Text style={paragraph}>삼성부동산경제정책연구소 · 개인정보 보호책임자 김창준 · cjen8436@gmail.com</Text>
 <Text style={paragraph}>이메일과 계정 ID는 인증·잔액 복구에, 작업 ID와 필름 내역은 생성·정산에 사용합니다. Supabase에서 인증과 비공개 저장을 처리합니다. 발급받은 비밀번호로 로그인할 때는 인증 서비스로 암호화 전송하며 앱에 비밀번호를 따로 저장하지 않습니다. 앱의 메모와 날씨는 기기에만 저장합니다.</Text>
 <Text style={paragraph}>{transfer}</Text>
 <Text style={paragraph}>이전 국가와 수탁 법인, 연락처는 계약 확인 후 확정합니다. 확정 전에는 실제 사진 전송을 열지 않습니다. 서버 원본은 처리 후 삭제를 시도하며, 결과는 기기 저장 확인 또는 완성 후 7일이 지나면 정리합니다. 장애 시 지연될 수 있습니다.</Text>
 <Text style={paragraph}>Google Play에서 구매하면 구매 토큰, 상품 번호, 계정 연결 정보와 거래 상태를 확인해 필름을 지급하거나 환불을 처리합니다.</Text>
 <Text style={paragraph}>신고 시 사유와 작업 번호를 최대 90일 보관합니다. 선택한 신고 설명과 생성 그림 축소본은 검토 종료 또는 7일 후 정리합니다. 탈퇴하면 계정과 서버 그림을 삭제합니다. 무료 지급 중복 방지 정보는 탈퇴 후 90일, 결제·환불 분쟁에 필요한 내역은 별도 보관합니다. 보관 기준은 출시 전 검토 중입니다.</Text>
 </View>
}
export function Report({job,owner}:{job:string,owner:string}){
 const [open,toggle]=useState(false),[status,set]=useState(''),[busy,wait]=useState(false)
 const [detail,describe]=useState(''),[attach,consent]=useState(false)
 const choices=[['harm','위험하거나 폭력적인 내용'],['sexual','성적 내용'],['hate','혐오·차별'],['privacy','개인정보 침해'],['other','기타 부적절한 내용']]
 async function report(reason:string){
  wait(true)
  try{
   let thumbnail:string|undefined
   if(attach){
    const source=picture(job+'.png').uri
    const resized=await manipulateAsync(source,[{resize:{width:256}}],{format:SaveFormat.JPEG,compress:0.65,base64:true})
    try{
     if(!resized.base64||resized.base64.length>87384||resized.height>512)throw Error()
     thumbnail=resized.base64
    }finally{
     if(resized.uri!==source){const temp=new File(resized.uri);if(temp.exists)temp.delete()}
    }
   }
   const result=await api('/reports',JSON.stringify({job,reason,detail:detail.trim(),thumbnail,sharePreview:attach}),owner)
   set('신고를 접수했어요. 접수 번호 '+result.receipt)
   toggle(false);describe('');consent(false)
  }
  catch{set('신고를 보내지 못했어요. 연결 후 다시 시도해 주세요.')}
  finally{wait(false)}
 }
 return <View style={{gap:8}}>
 <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{toggle(!open);consent(false);describe('');set('')}} style={{minHeight:44,justifyContent:'center'}}><Text style={{textAlign:'center',color:'#385778'}}>AI 생성 그림 · {open?'신고 닫기':'신고하기'}</Text></Pressable>
 {open&&<><Text style={paragraph}>사유를 누르면 신고가 접수됩니다. 원본 사진과 일기는 보내지 않아요. 설명과 축소본은 검토가 끝나거나 7일이 지나면 정리해요.</Text>
 <TextInput accessibilityLabel="신고 설명" editable={!busy} value={detail} onChangeText={describe} maxLength={200} multiline placeholder="어떤 부분이 문제인가요? 개인정보는 빼 주세요. (선택)" style={{minHeight:78,padding:10,borderWidth:1,borderColor:'#cde4ff',borderRadius:12,color:'#191919'}}/>
 <Pressable disabled={busy} accessibilityRole="checkbox" accessibilityState={{checked:attach}} onPress={()=>consent(!attach)} style={{minHeight:44,justifyContent:'center'}}>
 <Text style={paragraph}>{attach?'☑':'☐'} 검토용 AI 그림 축소본 첨부에 동의해요 (선택)</Text></Pressable>
 {choices.map(([reason,label])=><Choice key={reason} label={label} action={()=>report(reason)} disabled={busy}/>)}</>}
 {!!status&&<Text accessibilityLiveRegion="polite" style={paragraph}>{status}</Text>}
 </View>
}
type Props={owner?:string,email?:string,onAccepted?:()=>Promise<void>}
export function DeleteAccount({owner,email='',onAccepted}:Props){
 const [address,set]=useState(email),[code,write]=useState(''),[sent,mark]=useState(false),[status,msg]=useState(''),[busy,wait]=useState(false),[done,finish]=useState(false),[sure,confirm]=useState(false)
 async function request(){
  if(!deletionConfig||busy)return
  wait(true)
  const {origin,key,url,sharedLive}=deletionConfig
  const headers={'Content-Type':'application/json',apikey:key}
  try{
   const email=address.trim()
   if(!sent){
    const r=await fetch(origin+'/auth/v1/otp',{method:'POST',headers,body:JSON.stringify({email,create_user:false})})
    if(!r.ok)throw Error()
    mark(true);msg('등록한 이메일에서 인증번호를 확인하세요.')
    return
   }
   if(!sure)return
   const r=await fetch(origin+'/auth/v1/verify',{method:'POST',headers,body:JSON.stringify({email,token:code.trim(),type:'email'})})
   if(!r.ok)throw Error()
   const session=await r.json()
   if(!session.user?.id||!session.access_token||(owner&&owner!==session.user.id))throw Error()
   const response=await fetch(url+'/account/delete',{method:'POST',headers:{...headers,...(sharedLive?{"x-doodlet-build":"shared-live"}:{}),Authorization:'Bearer '+session.access_token},body:JSON.stringify({uid:session.user.id,confirm:'DELETE'})})
   if(response.status!==202)throw Error()
   finish(true);write('');set('');msg('삭제 요청을 접수했습니다. 서버 정리는 순차적으로 진행됩니다.')
   await onAccepted?.().catch(()=>msg('삭제 요청이 접수됐어요. 이 기기의 앱 데이터도 지워 주세요.'))
  }catch{msg('접수 여부를 확인하지 못했어요. 이메일과 인증번호, 연결을 확인하고 다시 시도해 주세요.')}
  finally{wait(false)}
 }
 const input={minHeight:48,borderWidth:1,borderColor:'#90bdea',borderRadius:12,paddingHorizontal:12,color:'#191919'} as const
 return <View style={{gap:14}}>
 <Text style={{fontSize:29,fontFamily:'bold'}}>끄적끄적 계정 삭제</Text>
 <Text style={paragraph}>본인 확인 후 삭제를 요청하면 되돌릴 수 없습니다. 로그인과 필름 사용이 중지되고 남은 필름은 사라집니다. 탈퇴 후에도 법정 환불 권리는 유지됩니다. 미사용 유료 필름은 고객센터로 문의하고 필요한 그림은 먼저 저장해 주세요.</Text>
 <Text style={paragraph}>계정과 서버 사진·결과·신고는 작업 정리 후 삭제합니다. 중복 지급 방지 기록은 90일, 구매·환불 내역은 분쟁 처리를 위해 별도 보관합니다. {Platform.OS==='web'?'기기 일기는 앱 데이터 삭제로 별도 정리해 주세요.':'이 기기의 해당 계정 일기도 지웁니다.'} 사진 앱에 저장한 파일은 남아요.</Text>
 {!done&&(deletionConfig?<><TextInput accessibilityLabel="가입 이메일" editable={!sent&&!owner} autoCapitalize="none" keyboardType="email-address" value={address} onChangeText={set} style={input} placeholder="가입 이메일"/>
 {sent&&<><TextInput accessibilityLabel="삭제 인증번호" keyboardType="number-pad" value={code} onChangeText={write} style={input} placeholder="이메일 인증번호"/>
 <Pressable accessibilityRole="checkbox" accessibilityState={{checked:sure}} onPress={()=>confirm(!sure)} style={{minHeight:44}}><Text style={paragraph}>{sure?'☑':'☐'} 필름 소멸과 계정 삭제에 동의합니다.</Text></Pressable></>}
 <Choice disabled={busy||!address.trim()||(sent&&(!sure||!code.trim()))} label={sent?'계정 삭제 요청':'인증번호 받기'} action={request}/>
 {sent&&<Choice disabled={busy} label="다시 입력" action={()=>{mark(false);write('');confirm(false);msg('')}}/>}
 </>:<Text style={paragraph}>연결되지 않은 데모입니다. 계정 삭제 요청은 연결된 환경에서 가능합니다.</Text>)}
 {!!status&&<Text accessibilityLiveRegion="polite" style={paragraph}>{status}</Text>}
 </View>
}

