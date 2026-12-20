import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet as S,
  ScrollView,
  TextInput,
  Image,
  Pressable,
  Platform,
  KeyboardAvoidingView,
  Animated,
  Linking,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Picker from "expo-image-picker";
import Storage from "@react-native-async-storage/async-storage";
import { Icon, IconName } from "../Icons";
import { output, art } from "../output";
type Page =
  | "camera"
  | "check"
  | "busy"
  | "result"
  | "diary"
  | "detail"
  | "settings"
  | "film"
  | "delete";
type Entry = { id: number; memo: string };
type Data = { entries: Entry[]; film: number; pending: number };
const key = "kkeujeok.demo.1",
  sky = "#cde4ff",
  ink = "#191919";
const row = {
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
} as const;
const center = { alignItems: "center", justifyContent: "center" } as const;
const bold = { fontFamily: "bold", fontSize: 24, color: ink } as const;
function Button({
  label,
  icon,
  go,
  fill = false,
  only = false,
  vertical = false,
}: {
  label: string;
  icon?: IconName;
  go: () => void;
  fill?: boolean;
  only?: boolean;
  vertical?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={go}
      style={({ pressed }) => [
        center,
        {
          opacity: pressed ? 0.55 : 1,
          minWidth: vertical ? 72 : 44,
          ...(label === "그림일기" || label === "수정 완료"
            ? { flex: 1, minHeight: 68 }
            : {}),
          minHeight: 44,
          gap: 4,
          flexDirection: vertical ? "column" : "row",
        },
        !only && {
          borderWidth: 1,
          borderColor: fill ? sky : "#e5e1db",
          backgroundColor: fill ? sky : "#fff",
          paddingHorizontal: 12,
          paddingVertical: vertical ? 7 : 10,
          borderRadius: 17,
        },
      ]}
    >
      {icon && <Icon name={icon} size={only ? 26 : 22} />}
      {!only && <Text style={[bold, { fontSize: 20 }]}>{label}</Text>}
    </Pressable>
  );
}
function Title({ children }: { children: string }) {
  return (
    <View style={[row, { alignSelf: "center", marginVertical: 9 }]}>
      <Icon blue name="rays" />
      <Text
        style={[
          bold,
          {
            backgroundColor: sky,
            paddingHorizontal: 23,
            paddingVertical: 7,
            borderRadius: 28,
            fontSize: 31,
            overflow: "hidden",
          },
        ]}
      >
        {children}
      </Text>
      <View style={{ transform: [{ scaleX: -1 }] }}>
        <Icon blue name="rays" />
      </View>
    </View>
  );
}
export default function App() {
  const [page, setPage] = useState<Page>("camera"),
    [data, set] = useState<Data>({ entries: [], film: 1, pending: 0 });
  const [message, msg] = useState(""),
    [photo, pic] = useState(""),
    [memo, write] = useState(""),
    [id, select] = useState(0);
  const [live, start] = useState(false),
    [front, flip] = useState(false),
    [flash, light] = useState(false);
  const [ready, loaded] = useState(false),
    [blocked, deny] = useState(false);
  const camera = useRef<CameraView>(null),
    lock = useRef(false),
    [perm, request] = useCameraPermissions();
  const { height, width } = useWindowDimensions(),
    small = height < 720;
  const motion = useRef(new Animated.Value(0)).current;
  function go(p: Page) {
    msg("");
    setPage(p);
    if (p !== "camera") start(false);
    if (p !== "check") pic("");
  }
  useEffect(() => {
    Storage.getItem(key)
      .then((raw) => {
        if (raw) {
          const d = JSON.parse(raw);
          set(d);
          if (d.pending) go("busy");
        }
        loaded(true);
      })
      .catch(() =>
        msg("일기를 읽을 수 없어요. 저장 공간을 확인한 후 다시 열어 주세요."),
      );
  }, []);
  async function commit(d: Data, p: Page) {
    if (lock.current) return;
    lock.current = true;
    try {
      await Storage.setItem(key, JSON.stringify(d));
      set(d);
      go(p);
    } catch {
      msg("저장 공간을 확인하고 다시 시도해 주세요.");
    } finally {
      lock.current = false;
    }
  }
  useEffect(() => {
    if (page !== "busy") return;
    const anim = Animated.loop(
      Animated.sequence(
        [1, 0].map((toValue) =>
          Animated.timing(motion, {
            toValue,
            duration: 350,
            useNativeDriver: Platform.OS !== "web",
          }),
        ),
      ),
    );
    anim.start();
    const timer = setTimeout(
      () => {
        write("");
        commit({ ...data, pending: 0, film: 0 }, "result");
      },
      Math.max(0, data.pending - Date.now()),
    );
    return () => {
      clearTimeout(timer);
      anim.stop();
    };
  }, [page, data.pending]);
  async function enable() {
    try {
      if (perm?.granted || (await request()).granted) {
        deny(false);
        start(true);
        msg("");
        return;
      }
    } catch {}
    deny(true);
    msg("카메라 권한을 허용하거나 앨범에서 골라 주세요.");
  }
  function preview(uri: string) {
    go("check");
    pic(uri);
  }
  async function shoot() {
    if (!live) return enable();
    try {
      const shot = await camera.current?.takePictureAsync({ quality: 0.85 });
      if (!shot) throw Error();
      preview(shot.uri);
    } catch {
      msg("촬영하지 못했어요. 다시 찍어 주세요.");
    }
  }
  async function album() {
    try {
      const res = await Picker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 1,
      });
      if (!res.canceled) preview(res.assets[0].uri);
    } catch {
      msg("사진을 열 수 없어요. 접근 권한을 확인하고 다시 골라 주세요.");
    }
  }
  function back() {
    if (page === "delete") go("detail");
    else if (page === "camera" || page === "detail" || page === "settings")
      go("diary");
    else go("camera");
  }
  async function send(share: boolean) {
    try {
      msg(await output(share));
    } catch (e: any) {
      if (e.name !== "AbortError")
        msg("그림을 내보내지 못했어요. 다시 시도해 주세요.");
    }
  }
  const detail = page === "detail",
    cam = page === "camera";
  const actions = (
    <View style={[row, { gap: 8, marginVertical: small ? 10 : 28 }]}>
      <Button icon="save" vertical label="저장" go={() => send(false)} />
      <Button vertical icon="share" label="공유" go={() => send(true)} />
      <Button
        icon="book"
        fill
        label={detail ? "수정 완료" : "그림일기"}
        go={() =>
          commit(
            {
              ...data,
              entries: detail
                ? data.entries.map((e) => (e.id === id ? { id, memo } : e))
                : [{ id: Date.now(), memo }, ...data.entries],
            },
            "diary",
          )
        }
      />
    </View>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#eff2f5" }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{
          flex: 1,
          backgroundColor: "white",
          width: "100%",
          maxWidth: 460,
          alignSelf: "center",
        }}
      >
        <Text
          style={{
            textAlign: "center",
            fontSize: 12,
            color: "#47617c",
            paddingTop: 4,
          }}
        >
          테스트 모드 · {data.film ? "첫 1장 무료" : "실제 과금 없음"}
        </Text>
        <View style={[row, { paddingHorizontal: 10, height: small ? 52 : 68 }]}>
          {page !== "busy" ? (
            <Button
              icon="back"
              label={cam ? "나의 그림일기" : "뒤로"}
              only
              go={back}
            />
          ) : (
            <View style={{ width: 44 }} />
          )}
          <View style={center}>
            <Text style={[bold, { fontSize: 32 }]}>끄적</Text>
            <View style={{ marginTop: -12 }}>
              <Icon blue name="line" size={60} />
            </View>
          </View>
          {cam ? (
            <Button
              icon="flash"
              label="플래시"
              only
              go={() => {
                if (Platform.OS === "web")
                  return msg("웹에서는 플래시를 지원하지 않아요.");
                light(!flash);
                msg(flash ? "플래시 꺼짐" : "플래시 켜짐");
              }}
            />
          ) : page === "diary" ? (
            <Button
              label="설정"
              icon="settings"
              only
              go={() => go("settings")}
            />
          ) : (
            <View style={{ width: 44 }} />
          )}
        </View>
        {!!message && (
          <Text
            accessibilityRole="alert"
            style={{ textAlign: "center", padding: 7, color: "#853917" }}
          >
            {message}
          </Text>
        )}
        {!ready ? null : cam ? (
          <>
            <Pressable
              accessibilityRole="button"
              onPress={() => go("film")}
              style={[
                row,
                {
                  alignSelf: "center",
                  backgroundColor: sky,
                  borderRadius: 30,
                  gap: 6,
                  paddingHorizontal: 20,
                  minHeight: 44,
                  marginBottom: 12,
                },
              ]}
            >
              <Icon name="film" />
              <Text style={bold}>필름 {data.film}장</Text>
            </Pressable>
            <View
              style={[
                center,
                { flex: 1, backgroundColor: "#e2effc", overflow: "hidden" },
              ]}
            >
              {live ? (
                <CameraView
                  ref={camera}
                  facing={front ? "front" : "back"}
                  flash={flash ? "on" : "off"}
                  style={S.absoluteFill}
                  onMountError={() => {
                    start(false);
                    msg("카메라를 열 수 없어요. 앨범에서 골라 주세요.");
                  }}
                />
              ) : (
                <>
                  <Icon name="camera" size={48} />
                  <View style={{ height: 14 }} />
                  <Button label="카메라 켜기" go={enable} />
                  {blocked && Platform.OS === "ios" && (
                    <Button
                      label="설정 열기"
                      go={() => Linking.openSettings()}
                    />
                  )}
                  <Pressable
                    onPress={() => preview("demo")}
                    style={[center, { minHeight: 48 }]}
                  >
                    <Text style={{ fontFamily: "pen", fontSize: 22 }}>
                      샘플로 체험하기
                    </Text>
                  </Pressable>
                </>
              )}
              {[0, 1, 2, 3].map((i) => (
                <View
                  pointerEvents="none"
                  key={i}
                  style={{
                    position: "absolute",
                    ...(i % 2 ? { right: 20 } : { left: 20 }),
                    ...(i > 1 ? { bottom: 20 } : { top: 20 }),
                    borderTopWidth: 4,
                    borderLeftWidth: 4,
                    borderColor: "white",
                    borderTopLeftRadius: 14,
                    width: 36,
                    height: 36,
                    transform: [
                      { scaleX: i % 2 ? -1 : 1 },
                      { scaleY: i > 1 ? -1 : 1 },
                    ],
                  }}
                />
              ))}
            </View>
            <View
              style={[
                row,
                { paddingHorizontal: "10%", height: small ? 118 : 164 },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                onPress={album}
                style={[center, { width: 60, gap: 4 }]}
              >
                <Icon name="album" size={37} />
                <Text style={[bold, { fontSize: 20 }]}>앨범</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="촬영"
                onPress={shoot}
                style={center}
              >
                <View style={{ borderWidth: 2, borderRadius: 50, padding: 5 }}>
                  <View
                    style={{
                      backgroundColor: "#a6ccff",
                      width: small ? 56 : 70,
                      aspectRatio: 1,
                      borderRadius: 50,
                    }}
                  />
                </View>
                <Text
                  style={[
                    bold,
                    {
                      fontSize: 21,
                      marginTop: 7,
                      backgroundColor: sky,
                      paddingHorizontal: 20,
                      borderRadius: 20,
                      overflow: "hidden",
                    },
                  ]}
                >
                  촬영
                </Text>
              </Pressable>
              <View style={{ width: 60, alignItems: "center" }}>
                <Pressable
                  accessibilityLabel="카메라 전환"
                  onPress={() => {
                    flip(!front);
                    if (!live) enable();
                  }}
                  style={[center, { width: 48, height: 48 }]}
                >
                  <Icon name="flip" size={40} />
                </Pressable>
              </View>
            </View>
          </>
        ) : page === "check" ? (
          <View style={[panel, { flex: 1 }]}>
            <Title>사진 확인</Title>
            <Image
              source={photo === "demo" ? art : { uri: photo }}
              resizeMode="contain"
              style={{ width: "100%", flex: 1 }}
              onError={() => {
                go("camera");
                msg("사진을 읽지 못했어요. 다시 선택해 주세요.");
              }}
            />
            <Text style={note}>
              사진은 전송하지 않아요. 테스트에서는 미리 그린 샘플이 표시돼요.
              남은 필름 {data.film}장
            </Text>
            <Button
              fill
              label="그림으로 바꾸기 · 필름 1장"
              go={() =>
                data.film
                  ? commit({ ...data, pending: Date.now() + 2000 }, "busy")
                  : go("film")
              }
            />
            <Button label="취소 · 다시 찍기" go={back} />
          </View>
        ) : page === "busy" ? (
          <View style={[panel, center]}>
            <Animated.View
              style={{
                transform: [
                  {
                    translateX: motion.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-16, 16],
                    }),
                  },
                ],
              }}
            >
              <Icon name="pen" size={52} />
            </Animated.View>
            <Text style={bold}>끄적끄적 그리고 있어요</Text>
            {!!message && (
              <Button
                label="취소"
                go={() => commit({ ...data, pending: 0 }, "camera")}
              />
            )}
          </View>
        ) : page === "result" || detail ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ flexGrow: 1 }}
          >
            <Title>{detail ? "나의 그림일기" : "그림 완성"}</Title>
            <Image
              source={art}
              accessibilityLabel="장미 옆에서 어깨를 맞댄 두 사람의 샘플 그림"
              resizeMode="contain"
              style={{
                width: "100%",
                flexGrow: 1,
                height: Math.min(width * 1.06, height * (small ? 0.45 : 0.49)),
              }}
            />
            <View style={{ paddingHorizontal: width < 360 ? 10 : 20 }}>
              <View
                style={[
                  row,
                  {
                    marginTop: 16,
                    gap: 8,
                    paddingHorizontal: 14,
                    borderWidth: 1.4,
                    borderColor: "#add2fb",
                    borderRadius: 21,
                    minHeight: 56,
                  },
                ]}
              >
                <Icon name="pen" size={20} />
                <TextInput
                  accessibilityLabel="한 줄 메모"
                  placeholder="한 줄 메모를 남겨요"
                  maxLength={60}
                  value={memo}
                  onChangeText={write}
                  style={{
                    flex: 1,
                    fontFamily: "pen",
                    fontSize: 22,
                    color: ink,
                  }}
                />
              </View>
              {actions}
              {detail && <Button label="일기 삭제" go={() => go("delete")} />}
            </View>
          </ScrollView>
        ) : page === "diary" ? (
          <View style={{ flex: 1, paddingHorizontal: 12, paddingBottom: 20 }}>
            <View
              style={[
                row,
                { justifyContent: "flex-start", gap: 10, marginLeft: 10 },
              ]}
            >
              <Icon name="book" size={46} />
              <Text style={[bold, { fontSize: 31 }]}>나의 그림일기</Text>
              <Icon blue name="rays" />
            </View>
            <Text
              style={[
                bold,
                {
                  alignSelf: "flex-start",
                  flexShrink: 0,
                  margin: 12,
                  backgroundColor: sky,
                  fontSize: 19,
                  paddingHorizontal: 12,
                  borderRadius: 16,
                  overflow: "hidden",
                },
              ]}
            >
              오늘의 기록
            </Text>
            <ScrollView style={{ flex: 1 }}>
              {!data.entries.length && (
                <Text style={note}>
                  아직 기록이 없어요. 첫 그림을 남겨 보세요.
                </Text>
              )}
              {data.entries.map((e) => {
                let d = new Date(e.id);
                return (
                  <Pressable
                    key={e.id}
                    onPress={() => {
                      select(e.id);
                      write(e.memo);
                      go("detail");
                    }}
                    style={[
                      row,
                      {
                        marginBottom: 10,
                        borderWidth: 1,
                        borderColor: "#ebe5dc",
                        borderRadius: 19,
                        padding: 10,
                        gap: 10,
                      },
                    ]}
                  >
                    <Image
                      source={art}
                      style={{
                        width: "52%",
                        height: Math.min(width * 0.42, 175),
                      }}
                      resizeMode="contain"
                    />
                    <View style={{ flex: 1, gap: 12 }}>
                      <Text
                        style={[
                          bold,
                          {
                            backgroundColor: sky,
                            borderRadius: 18,
                            overflow: "hidden",
                            alignSelf: "flex-start",
                            flexShrink: 0,
                            paddingHorizontal: 10,
                            fontSize: 20,
                          },
                        ]}
                      >
                        {d.getMonth() + 1}월 {d.getDate()}일
                      </Text>
                      <Text
                        numberOfLines={3}
                        style={{ fontFamily: "pen", fontSize: 21 }}
                      >
                        {e.memo || "메모 없음"}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Button
              icon="camera"
              label="새로운 사진으로 기록하기"
              fill
              go={back}
            />
          </View>
        ) : (
          <ScrollView contentContainerStyle={panel}>
            {page === "delete" ? (
              <>
                <Title>삭제할까요?</Title>
                <Button
                  label="삭제"
                  go={() =>
                    commit(
                      {
                        ...data,
                        entries: data.entries.filter((e) => e.id !== id),
                      },
                      "diary",
                    )
                  }
                />
                <Button label="취소" go={back} />
              </>
            ) : (
              <>
                <Title>
                  {page === "settings" ? "설정" : "필름 " + data.film + "장"}
                </Title>
                <Text style={note}>
                  테스트 모드에서는 AI 변환과 결제를 이용하지 않아요. 메모와
                  샘플 기록은 이 기기에만 저장되며 앱이나 사이트 데이터를 지우면
                  사라져요.
                </Text>
                <Button
                  label="테스트 필름 1장으로 초기화"
                  fill
                  go={() => commit({ ...data, film: 1 }, "camera")}
                />
                <Button
                  label="나의 그림일기"
                  icon="book"
                  go={() => go("diary")}
                />
              </>
            )}
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const note = {
  fontSize: 16,
  lineHeight: 24,
  color: "#404952",
  padding: 14,
  textAlign: "center",
} as const;
const panel = { flexGrow: 1, padding: 18, gap: 12 } as const;
