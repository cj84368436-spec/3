import { Asset } from "expo-asset";
import * as Media from "expo-media-library";
import * as Share from "expo-sharing";
import { Platform } from "react-native";
export const art = require("./assets/walk.png");
export async function output(share: boolean, local?: string) {
  const asset = local ? undefined : await Asset.fromModule(art).downloadAsync();
  const uri = local || asset?.localUri || asset?.uri;
  if (!uri) throw Error("이미지 없음");
  if (Platform.OS === "web") {
    if (share) {
      const file = new File([await (await fetch(uri)).blob()], "kkeujeok.png", {
        type: "image/png",
      });
      if (!navigator.canShare?.({ files: [file] }))
        return "공유를 지원하지 않아요. 저장 후 공유해 주세요.";
      await navigator.share({ files: [file] });
    } else {
      const a = document.createElement("a");
      a.href = uri;
      a.download = "kkeujeok.png";
      a.click();
      return "그림 다운로드를 요청했어요.";
    }
  } else if (share) {
    if (!(await Share.isAvailableAsync()))
      return "이 기기에서는 공유할 수 없어요.";
    await Share.shareAsync(uri);
  } else {
    if (
      (Platform.OS !== "android" || Number(Platform.Version) < 33) &&
      !(await Media.requestPermissionsAsync(true)).granted
    )
      return "사진 저장 권한을 설정에서 허용해 주세요.";
    await Media.saveToLibraryAsync(uri);
    return "사진 앱에 저장했어요.";
  }
  return "";
}
