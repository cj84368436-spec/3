import {Month} from "../calendar"
import {DrawingGirl} from "../drawing-girl"
import {DeleteAccount,Privacy,Report,transfer} from "../safety"
import {sendReceipt} from "../recovery"
import {
  api,
  auth,
  connected,
  Login,
  useFilmShop,
  mode,
  newId,
  picture,
  submit,
  type Account,
} from "../service";
import React, { useState, useEffect, useRef } from "react";
import {
  BackHandler, AppState,
  View,
  Text,
  StyleSheet as S,
  ScrollView,
  TextInput,
  Image,
  Pressable,
  Platform,
  KeyboardAvoidingView,
  Linking,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Picker from "expo-image-picker";
import Storage from "@react-native-async-storage/async-storage";
import { Icon, IconName } from "../Icons";
import { output, art } from "../output";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { DiarySheet, sheets, weathers, renderWebSheet, type SheetStyle, type Weather } from "../diary-sheet";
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
type Entry = { id: number; memo: string; file?: string; style?: SheetStyle; weather?: Weather };
type Data = {
  entries: Entry[];
  film: number;
  pending: number;
  job?: string;ack?:string;
  draft?: number;
};
const sky = "#cde4ff",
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
  const carry = useRef("");
  const [uid, identify] = useState<string | null>(auth ? null : "");
  useEffect(() => {
    const listener = auth?.onAuthStateChange((_, session) =>
      identify(session?.user.id || ""),
    );
    return () => listener?.data.subscription.unsubscribe();
  }, []);
  return uid === null ? null : <Diary key={uid} uid={uid} carry={carry} />;
}
function Diary({
  uid,
  carry,
}: {
  uid: string;
  carry: React.MutableRefObject<string>;
}) {
  const key = connected
    ? "kkeujeok.live." + mode + "." + uid
    : "kkeujeok.demo.1";
  const [calendar,showCalendar]=useState(false),[month,moveMonth]=useState(()=>new Date());
  function openEntry(e:Entry){
    select(e.id);write(e.memo);chooseSheet(e.style||"plain");chooseWeather(e.weather||"");go("detail");
  }
  const [account, update] = useState<Account>(),
    [consent, agree] = useState(false);

  const [page, setPage] = useState<Page>("camera"),
    [data, set] = useState<Data>({ entries: [], film: 1, pending: 0 });
  const balance = connected ? Math.max(0, account?.balance ?? 0) : data.film;
  const [message, msg] = useState(""),
    [photo, pic] = useState(""),
    [memo, write] = useState(""),
    [id, select] = useState(0);
  const [sheetStyle, chooseSheet] = useState<SheetStyle>("plain");
  const [weather, chooseWeather] = useState<Weather>("");
  const [readySheet, markSheetReady] = useState("");
  const sheetRef = useRef<View>(null);
  const exporting = useRef(false);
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
  function go(p: Page) {
    msg("");
    setPage(p);privacy(false);remove("");
    if (p !== "camera") start(false);
    if (p !== "result" && p !== "detail") markSheetReady("");
    if (p !== "check") {
      pic("");
      agree(false);
    }
  }
  const [showPrivacy,privacy]=useState(false),[deleteEmail,remove]=useState("");
  const receiptBusy=useRef(false)
  const shop = useFilmShop({ account, refresh });
  const refreshVersion=useRef(0);
  async function refresh() {
    const version=++refreshVersion.current;
    if (!uid) return;
    try {
      const me: Account = await api("/me",undefined,uid);
      if(version!==refreshVersion.current)return;
      update(me);
      return me;
    } catch {
      if(version===refreshVersion.current)msg("서버 연결을 확인해 주세요. 필름에서 다시 확인할 수 있어요.");
    }
  }
  useEffect(()=>{
    const job=data.ack
    if(!job||!uid)return
    let live=true
    async function retry(){
      if(!live||!job||receiptBusy.current)return
      receiptBusy.current=true
      try{
        const confirmed=await Storage.getItem(key+".confirmed")
        if(confirmed===job)return
        await sendReceipt(job,confirmed,async id=>{await api("/jobs/"+id+"/ack","{}",uid)},async id=>{
          if(live)await Storage.setItem(key+".confirmed",id)
        })
        if(live)await refresh()
      }catch{if(live)msg("그림은 기기에 저장됐어요. 연결되면 저장 확인을 다시 보낼게요.")}
      finally{receiptBusy.current=false}
    }
    retry()
    const timer=setInterval(retry,30000)
    const sub=AppState.addEventListener("change",state=>{if(state==="active")retry()})
    return ()=>{live=false;clearInterval(timer);sub.remove()}
  },[data.ack,uid])
  useEffect(() => {
    let active = true;
    async function load() {
      const raw = await Storage.getItem(key);
      if (!active) return;
      const d: Data = raw ? JSON.parse(raw) : data;
      set(d);
      if (d.job || d.pending) go("busy");
      else if (d.draft) {
        select(d.draft);
        const entry = d.entries.find(e=>e.id===d.draft);
        write(entry?.memo || "");
        chooseSheet(entry?.style || "plain");
        chooseWeather(entry?.weather || "");
        go("result");
      } else if (uid && carry.current) preview(carry.current);
      carry.current = "";

      loaded(true);
      if (uid) {
        const me = await refresh();
        if (active && me?.job && !d.job && me.job.id!==d.ack) {
          set((current) => ({ ...current, job: me.job?.id }));
          go("busy");
        }
      }
    }
    load().catch(() =>
      msg("일기를 읽을 수 없어요. 저장 공간을 확인해 주세요."),
    );
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (page === "camera") return false;
      if (page !== "busy") back();
      else if (connected) {
        go("camera");
        msg("필름에서 작업을 이어갈 수 있어요.");
      }
      return true;
    });
    return () => sub.remove();
  }, [page,deleteEmail,showPrivacy]);
  const sending = useRef(false);
  async function begin() {
    if (!connected)
      return data.film
        ? commit({ ...data, pending: Date.now() + 2000 }, "busy")
        : go("film");
    if (sending.current) return;
    if (!uid) {
      carry.current = photo;
      return go("film");
    }
    if (data.job) return go("busy");
    if (!account || !balance) {
      go("film");
      refresh();
      return;
    }
    if(account.job?.id===data.ack&&data.ack){refresh();return msg("저장 확인 후 다시 시도해 주세요.")}
    if (account.job) {
      set({ ...data, job: account.job.id });
      return go("busy");
    }
    if (!account.ai) return msg("이미지 변환이 잠겨 있어요.");
    if (!consent) return agree(true);
    sending.current = true;
    let recorded=false;
    try {
      const job = newId();
      await Storage.setItem(key, JSON.stringify({ ...data, job }));
      recorded=true;
      const source = photo;
      set({ ...data, job });
      go("busy");
      await submit(source, job);
    } catch {
      msg(recorded?"전송 상태를 확인하고 있어요.":"작업을 저장하지 못했어요. 저장 공간을 확인해 주세요.");
    } finally {
      sending.current = false;
    }
  }
  async function finish(file?: string) {
    const now = Date.now();
    const old = file ? data.entries.find((e) => e.file === file) : undefined;
    const e: Entry = old || { id: now, memo: "", file };
    select(e.id);
    write(e.memo);
    chooseSheet(e.style || "plain");
    chooseWeather(e.weather || "");
    return commit(
      {
        ...data,
        pending: 0,
        job: undefined,
        draft: e.id,ack:file?data.job:undefined,
        film: 0,
        entries: old ? data.entries : [e, ...data.entries],
      },
      "result",
    );
  }
  useEffect(() => {
    if (!connected || page !== "busy" || !data.job) return;
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    const job = data.job;
    // An HTTP timeout cannot establish whether the server charged or refunded a job.
    // Keep its ID until both the terminal state and local write are confirmed.
    const slow = setTimeout(() => {
      if(active)msg("평소보다 오래 걸리고 있어요. 촬영 화면으로 나가도 필름에서 다시 확인할 수 있어요.");
    }, 4*60*1000);
    async function leave(message:string) {
      if(!await commit({...data,job:undefined},"camera"))return false;
      refresh();
      if(message)msg(message);
      return true;
    }
    async function poll() {
      if (!active) return;
      if (!sending.current) {
        try {
          const result = await api("/jobs/" + job,undefined,uid);
          if (!active) return;
          if (result instanceof Uint8Array) {
            const name = job + ".png";
            const file = picture(name);
            file.write(result);
            if (file.size !== result.length) throw Error("file");
            if(await finish(name))return;
          } else if (["failed","ack","expired"].includes(result.state)) {
            const notice=result.state==="failed"?"변환하지 못해 필름을 돌려드렸어요.":
              result.state==="expired"?"7일 보관 기간이 지나 서버 그림을 받을 수 없어요.":"";
            if(await leave(notice))return;
          }
        } catch (e) {
          if (!active) return;
          if ((e as Error).message === "404") {
            if(await leave("접수된 작업이 없어요. 잔액과 연결을 확인해 주세요."))return;
          } else {
            msg("연결과 저장 공간을 확인해 주세요. 자동으로 다시 확인할게요.");
          }
        }
      }
      if (active) timer = setTimeout(poll, 3000);
    }
    poll();
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(slow);
    };
  }, [page, data.job]);
  async function commit(d: Data, p: Page) {
    if (lock.current) return;
    lock.current = true;
    try {
      await Storage.setItem(key, JSON.stringify(d));
      set(d);
      go(p);
      return true;
    } catch {
      msg("저장 공간을 확인하고 다시 시도해 주세요.");
    } finally {
      lock.current = false;
    }
  }
  useEffect(() => {
    if (page !== "busy" || connected) return;
    const timer = setTimeout(
      () => {
        write("");
        finish();
      },
      Math.max(0, data.pending - Date.now()),
    );
    return () => clearTimeout(timer);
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
    if(deleteEmail){remove("");return}
    if(showPrivacy){privacy(false);return}
    if (page === "film") carry.current = "";
    if (page === "delete") go("detail");
    else if (page === "camera" || page === "detail" || page === "settings")
      go("diary");
    else go("camera");
  }
  const filename = data.entries.find((e) => e.id === id)?.file;
  const localUri = filename ? picture(filename).uri : undefined;
  const sheet = {date:id || Date.now(), memo, style:sheetStyle, weather, uri:localUri};
  const sheetKey = [page, id, sheetStyle, localUri].join(":");
  async function send(share: boolean) {
    if (exporting.current) return;
    exporting.current = true;
    let rendered: string | undefined;
    try {
      if (sheetStyle === "plain") {
        msg(await output(share, localUri));
      } else if (Platform.OS === "web") {
        rendered = await renderWebSheet(sheet);
        msg(await output(share, rendered));
      } else {
        if (readySheet !== sheetKey || !sheetRef.current) return msg("그림을 불러오는 중이에요. 잠시 후 다시 시도해 주세요.");
        // Android ViewShot scales only when both pixel dimensions are supplied.
        const view = sheetRef.current;
        const height = await new Promise<number>((resolve, reject) => {
          view.measure((_x, _y, width, height) => {
            if (!width || !height) return reject(Error("layout"));
            resolve(Math.round(1080 * height / width));
          });
        });
        if (view !== sheetRef.current) return;
        rendered = await captureRef(view, {format:"png", quality:1, result:"tmpfile", width:1080, height});
        msg(await output(share, rendered));
      }
    } catch (e: any) {
      if (e.name !== "AbortError") msg("그림일기를 내보내지 못했어요. 다시 시도해 주세요.");
    } finally {
      if (rendered) {
        if (Platform.OS === "web") {
          const objectUrl = rendered;
          setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
        } else releaseCapture(rendered);
      }
      exporting.current=false;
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
              draft: undefined,
              entries: data.entries.map((e) =>
                e.id === id ? { ...e, memo, style:sheetStyle, weather } : e,
              ),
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
          {connected
            ? mode === "play-test"
              ? "Play 테스트"
              : uid
                ? "그림일기"
                : "이메일 인증 후 첫 1장 무료"
            : "테스트 모드 · " + (data.film ? "첫 1장 무료" : "실제 과금 없음")}
        </Text>
        <View style={[row, { paddingHorizontal: 10, height: small ? 52 : 68 }]}>
          {page !== "busy" ? (
            <Button
              icon={cam ? "book" : "back"}
              label={cam ? "나의 그림일기" : "뒤로"}
              only
              go={back}
            />
          ) : (
            <View style={{ width: 44 }} />
          )}
          <View style={center}>
            <Text style={[bold, { fontSize: 32 }]}>끄적끄적</Text>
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
              onPress={() => {
                if (data.job || (account?.job&&account.job.id!==data.ack)) {
                  set({ ...data, job: data.job || account?.job?.id });
                  go("busy");
                } else {
                  go("film");
                  refresh();
                }
              }}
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
              <Text style={bold}>
                필름 {connected && !account ? "확인" : balance + "장"}
              </Text>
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
                  {blocked && Platform.OS !== "web" && (
                    <Button
                      label="설정 열기"
                      go={() => Linking.openSettings()}
                    />
                  )}
                  {!connected && (
                    <Pressable
                      onPress={() => preview("demo")}
                      style={[center, { minHeight: 48 }]}
                    >
                      <Text style={{ fontFamily: "pen", fontSize: 22 }}>
                        샘플로 체험하기
                      </Text>
                    </Pressable>
                  )}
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
          <ScrollView contentContainerStyle={panel}>
            <Title>사진 확인</Title>
            <Image
              source={photo === "demo" ? art : { uri: photo }}
              resizeMode="contain"
              style={{ width: "100%", height: Math.max(175,height*.34),flexGrow:1 }}
              onError={() => {
                go("camera");
                msg("사진을 읽지 못했어요. 다시 선택해 주세요.");
              }}
            />
            <Text style={note}>
              {connected
                ? consent
                  ? "" + transfer + " 서버 결과는 저장 확인 또는 7일 후 삭제합니다. 전송에 동의하시나요?"
                  : "사진과 필름 수를 확인해 주세요."
                : "사진은 전송하지 않아요. 테스트에서는 미리 그린 샘플이 표시돼요."}
              남은 필름 {connected && !account ? "확인" : balance + "장"}
            </Text>
            <Button
              fill
              label={
                connected && !account
                  ? "계정 및 잔액 확인"
                  : consent
                    ? "동의하고 필름 1장 사용"
                    : "그림으로 바꾸기 · 필름 1장"
              }
              go={begin}
            />
            <Button label="취소 · 다시 찍기" go={back} />
          </ScrollView>
        ) : page === "busy" ? (
          <ScrollView contentContainerStyle={[panel, center, { gap: 8 }]}>
            <DrawingGirl />
            <Text accessibilityRole="header" style={[bold, { textAlign: "center" }]}>끄적끄적 그리고 있어요</Text>
            <Text style={[note, { padding: 0, fontSize: 14, lineHeight: 20 }]}>
              완성되면 자동으로 보여드려요.
            </Text>
            {connected && !!message && (
              <Button label="촬영 화면으로" go={() => go("camera")} />
            )}
            {!connected && !!message && (
              <Button
                label="취소"
                go={() => commit({ ...data, pending: 0 }, "camera")}
              />
            )}
          </ScrollView>
        ) : page === "result" || detail ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ flexGrow: 1 }}
          >
            <Title>{detail ? "나의 그림일기" : "그림 완성"}</Title>
            <View style={{flexDirection:"row",justifyContent:"center",gap:8,marginHorizontal:12,marginBottom:8}}>
              {sheets.map(x=><Pressable key={x.id} accessibilityRole="button" accessibilityState={{selected:sheetStyle===x.id}}
                onPress={()=>chooseSheet(x.id)} style={{paddingVertical:8,paddingHorizontal:9,borderRadius:12,
                  backgroundColor:sheetStyle===x.id?sky:"#f5f5f5"}}>
                <Text style={{fontFamily:"pen",fontSize:19,color:ink}}>{x.label}</Text>
              </Pressable>)}
            </View>
            {sheetStyle === "plain" ? (
            <Image
              source={filename ? { uri: picture(filename).uri } : art}
              accessibilityLabel={
                filename
                  ? "완성된 그림"
                  : "장미 옆에서 어깨를 맞댄 두 사람의 샘플 그림"
              }
              resizeMode="contain"
              style={{
                width: "100%",
                flexGrow: 1,
                height: Math.min(width * 1.06, height * (small ? 0.45 : 0.49)),
              }}
            />
            ) : <DiarySheet key={sheetKey} ref={sheetRef} sheet={sheet} width={Math.min(width-32,420)}
                  onReady={()=>markSheetReady(sheetKey)}/>}
            {sheetStyle !== "plain" && <View style={{flexDirection:"row",justifyContent:"center",gap:6,marginTop:8,flexWrap:"wrap"}}>
              {weathers.map(x=><Pressable key={x.id} accessibilityRole="button" accessibilityLabel={x.label}
                accessibilityState={{selected:weather===x.id}} onPress={()=>chooseWeather(x.id)}
                style={{minHeight:44,justifyContent:"center",paddingHorizontal:10,borderRadius:12,backgroundColor:weather===x.id?sky:"#f5f5f5"}}>
                <Text style={{fontSize:18}}>{x.icon}</Text>
              </Pressable>)}
            </View>}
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
              {connected&&filename&&<Report key={filename} job={filename.replace(/\.png$/,"")} owner={uid}/>}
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
            <View style={[row,{justifyContent:"flex-start",gap:4,marginLeft:6}]}>
              {["오늘의 기록","달력"].map((label,i)=>
                <Pressable key={label} accessibilityRole="button" accessibilityState={{selected:calendar===!!i}}
                  style={{minHeight:46,justifyContent:"center"}} onPress={()=>showCalendar(!!i)}>
                  <Text style={[bold,{backgroundColor:calendar===!!i?sky:"white",fontSize:19,paddingHorizontal:12,borderRadius:16,overflow:"hidden"}]}>{label}</Text>
                </Pressable>)}
            </View>
            <ScrollView key={calendar?"month":"list"} style={{flex:1}}>
              {calendar?<Month entries={data.entries} month={month} move={moveMonth} open={openEntry}/>:<>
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
                    onPress={()=>openEntry(e)}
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
                      source={e.file ? { uri: picture(e.file).uri } : art}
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
                      {e.file&&<Text style={{color:"#385778"}}>AI 생성 그림</Text>}
                      <Text
                        numberOfLines={3}
                        style={{ fontFamily: "pen", fontSize: 21 }}
                      >
                        {e.memo || "메모 없음"}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}</>}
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
            {deleteEmail?<><DeleteAccount owner={uid} email={deleteEmail} onAccepted={async()=>{
              let failed=false
              for(const entry of data.entries)if(entry.file)try{const f=picture(entry.file);if(f.exists)f.delete()}catch{failed=true}
              try{await Storage.multiRemove([key,key+".confirmed"])}catch{failed=true}
              const result=await auth?.signOut({scope:"local"})
              if(failed||result?.error)throw Error()
            }}/><Button label="돌아가기" go={back}/></>:showPrivacy?<><Privacy/><Button label="돌아가기" go={back}/></>:page === "delete" ? (
              <>
                <Title>삭제할까요?</Title>
                <Button
                  label="삭제"
                  go={async () => {
                    const ok = await commit(
                      {
                        ...data,
                        draft: data.draft === id ? undefined : data.draft,
                        entries: data.entries.filter((e) => e.id !== id),
                      },
                      "diary",
                    );
                    if (ok && filename && picture(filename).exists)
                      picture(filename).delete();
                  }}
                />
                <Button label="취소" go={back} />
              </>
            ) : (
              <>
                <Title>
                  {page === "settings" ? "설정" : "필름 " + balance + "장"}
                </Title>
                <Text style={note}>
                  {connected
                    ? "일기와 메모는 이 기기에만 저장돼요. 삭제·재설치 시 사라져요. 필름은 인증한 계정에 남아요."
                    : `테스트 모드에서는 AI 변환과 결제를 이용하지 않아요. 메모와
                  샘플 기록은 이 기기에만 저장되며 앱이나 사이트 데이터를 지우면
                  사라져요.`}
                </Text>
                {page==="settings"&&<Button label="개인정보처리방침" go={()=>privacy(true)}/>}
                {page==="settings"&&!!uid&&<Button label="회원 탈퇴" go={async()=>{
                  const email=(await auth?.getSession())?.data.session?.user.email
                  if(email)remove(email);else msg("로그인을 확인해 주세요.")
                }}/>}
                {connected ? (
                  !uid ? (
                    <Login />
                  ) : (
                    <>
                      {page === "film" &&
                        (account ? (
                          shop
                        ) : (
                          <Button label="잔액 다시 확인" go={refresh} />
                        ))}
                      <Button
                        label="로그아웃"
                        go={() => auth?.signOut({ scope: "local" })}
                      />
                    </>
                  )
                ) : (
                  <Button
                    label="테스트 필름 1장으로 초기화"
                    fill
                    go={() => commit({ ...data, film: 1 }, "camera")}
                  />
                )}
                <Button
                  label="나의 그림일기"
                  icon="book"
                  go={() => {
                    carry.current = "";
                    go("diary");
                  }}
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

