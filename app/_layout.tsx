import { Slot } from "expo-router";
import { useFonts } from "expo-font";
import { Text } from "react-native";
export default function Layout() {
  const [ready, error] = useFonts({
    pen: require("../assets/Gaegu-Regular.ttf"),
    bold: require("../assets/Gaegu-Bold.ttf"),
  });
  return error ? (
    <Text>글꼴을 불러오지 못했어요. 다시 열어 주세요.</Text>
  ) : ready ? (
    <Slot />
  ) : null;
}
