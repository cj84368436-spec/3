import {ScrollView,View} from "react-native"
import {SafeAreaView} from "react-native-safe-area-context"
import {DeleteAccount,Privacy} from "../safety"
export default function DeletePage(){
 return <SafeAreaView style={{flex:1,backgroundColor:'white'}}><ScrollView keyboardShouldPersistTaps="handled"><View style={{maxWidth:540,width:'100%',padding:24,gap:32,alignSelf:'center'}}><DeleteAccount/><Privacy/></View></ScrollView></SafeAreaView>
}
