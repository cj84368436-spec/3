import {authenticate, type Method} from "./login";
import React, { useEffect, useRef, useState } from "react";
import {
  AppState,
  Platform,
  Text,
  TextInput,
  Pressable,
  View,
} from "react-native";
import "react-native-url-polyfill/auto";
import { createClient, processLock } from "@supabase/supabase-js";
import * as Secure from "expo-secure-store";
import { File, Paths } from "expo-file-system";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { randomUUID } from "expo-crypto";
import { fetch } from "expo/fetch";
import {checkPlayOrder, filmLabel, filmProducts, recoverPurchases} from "./recovery";
import type { Purchase } from "expo-iap";
export const mode = process.env.EXPO_PUBLIC_MODE;
export const connected =
  Platform.OS !== "web" && (mode === "production" || mode === "play-test");
const project = process.env.EXPO_PUBLIC_SUPABASE_URL;
const origin = project && /^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(project) ? project.replace(/\/$/, "") : undefined;
const testOrigin = "https://eifblvimushksrvfhhdi.supabase.co";
const sharedLive=mode==="production" && process.env.EXPO_PUBLIC_DOODLET_SHARED==="live" && origin===testOrigin;
const matchesEnvironment = mode === "play-test" ? origin === testOrigin
  : mode === "production" && (origin !== testOrigin || sharedLive);
const url = matchesEnvironment && origin ? origin + "/functions/v1/kkeujeok-api" : undefined;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;
export const deletionConfig = url && origin && key?.startsWith("sb_publishable_") ? {url,origin,key,sharedLive} : null;
export const auth =
  connected &&
  project?.startsWith("https://") &&
  url?.startsWith("https://") &&
  key?.startsWith("sb_publishable_")
    ? createClient(project, key, {
        auth: {
          lock: processLock,
          detectSessionInUrl: false,
          storage: {
            getItem: Secure.getItemAsync,
            setItem: Secure.setItemAsync,
            removeItem: Secure.deleteItemAsync,
          },
        },
      }).auth
    : null;
export type Account = {
  balance: number;
  play_id: string;
  ai: boolean;
  play: string | null;
  job?: { id: string; state: string };
};
export async function api(path: string, body?: Uint8Array | string, owner?:string) {
  const session = (await auth?.getSession())?.data.session;
  if (!session || (owner && session.user.id!==owner)) throw Error("로그인해 주세요.");
  const timer = new AbortController(),
    deadline = setTimeout(() => timer.abort(), 45000);
  try {
    const r = await fetch(url + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: "Bearer " + session.access_token,
        apikey: key!,
        ...(sharedLive ? {"x-doodlet-build":"shared-live"} : {}),
        "Content-Type":
          typeof body === "string" ? "application/json" : "image/jpeg",
        "X-Consent": "transfer-v2",
      },
      body: body instanceof Uint8Array ? new Uint8Array(body).buffer : body,
      signal: timer.signal,
    });
    if (!r.ok) throw Error(String(r.status));
    if (r.status === 204) return;
    if (r.headers.get("content-type")?.includes("image/png"))
      return new Uint8Array(await r.arrayBuffer());
    return r.json();
  } finally {
    clearTimeout(deadline);
  }
}
export function picture(name: string) {
  return new File(Paths.document, name);
}
export async function submit(uri: string, id: string) {
  // Re-encode on device; cap the long side before sending to the Edge worker.
  const first = await manipulateAsync(uri, [], { format: SaveFormat.JPEG, compress: 0.88 });
  let jpeg = first;
  try {
    if (Math.max(first.width, first.height) > 1536) {
      jpeg = await manipulateAsync(first.uri, [{ resize: first.width >= first.height ? { width: 1536 } : { height: 1536 } }],
        { format: SaveFormat.JPEG, compress: 0.88 });
    }
    const f = new File(jpeg.uri);
    if ((f.size ?? 0) > 8 * 1024 * 1024) throw Error("사진 크기 초과");
    await api("/jobs/" + id, await f.bytes());
  } finally {
    for (const temp of new Set([first.uri, jpeg.uri])) {
      const f = new File(temp);
      if (temp !== uri && f.exists) f.delete();
    }
  }
}
export const newId = () => randomUUID();
function Action({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        opacity: disabled ? 0.6 : 1,
        padding: 14,
        backgroundColor: "#cde4ff",
        borderRadius: 18,
      }}
    >
      <Text style={{ fontFamily: "bold", fontSize: 21, textAlign: "center" }}>
        {label}
      </Text>
    </Pressable>
  );
}
export function Login() {
  const [email, set] = useState(""),
    [secret, code] = useState(""),
    [method, change] = useState<Method>("request"),
    [busy, wait] = useState(false),
    [message, msg] = useState("");
  const pending = useRef(false);
  const password = method === "password";
  function switchTo(next: Method) {
    change(next);
    code("");
    msg("");
  }
  async function sign() {
    if (!auth || pending.current) return;
    pending.current = true;
    wait(true);
    try {
      const review = method === "password" && origin && key
        ? createClient(origin, key, {auth:{persistSession:false,autoRefreshToken:false,
            detectSessionInUrl:false,storageKey:"doodlet-review-transient"}}).auth
        : undefined;
      await authenticate(auth, method, email, secret, review);
      if (method === "request") {
        switchTo("verify");
        msg("메일로 받은 인증번호를 입력해 주세요.");
      } else code("");
    } catch {
      code("");
      msg(password ? "발급 계정과 사용 기간을 확인해 주세요. 일반 계정은 이메일 인증을 이용해 주세요." : "이메일과 인증번호, 연결을 확인해 주세요.");
    } finally {
      pending.current = false;
      wait(false);
    }
  }
  if (!auth) return <Text>서버 연결 설정이 필요해요.</Text>;
  return (
    <View style={{ gap: 12 }}>
      <Text>{password ? "비밀번호를 발급받은 계정으로 로그인해 주세요." :
        "필름을 보관할 이메일을 인증해 주세요. 같은 계정으로 다시 로그인하면 잔액을 불러와요."}</Text>
      {method !== "verify" &&
        <TextInput key="email" style={{ minHeight: 48, borderBottomWidth: 1 }}
          editable={!busy} autoCapitalize="none" autoCorrect={false}
          keyboardType="email-address" placeholder="이메일" accessibilityLabel="이메일"
          value={email} onChangeText={set} />}
      {method !== "request" &&
        <TextInput key={method} style={{ minHeight: 48, borderBottomWidth: 1 }}
          editable={!busy} autoCapitalize="none" autoCorrect={false} secureTextEntry={password}
          keyboardType={password ? "default" : "number-pad"}
          accessibilityLabel={password ? "비밀번호" : "인증번호"}
          placeholder={password ? "비밀번호" : "인증번호"} value={secret} onChangeText={code} />}
      <Action label={method === "request" ? "인증번호 받기" : "로그인"}
        onPress={sign} disabled={busy || !email.trim() || (method!=="request" && !secret.trim())} />
      <Action disabled={busy} label={method==="request" ? "비밀번호로 로그인" : password ? "이메일 인증으로 돌아가기" : "이메일 다시 입력"}
        onPress={()=>switchTo(method==="request" ? "password" : "request")} />
      <Text accessibilityLiveRegion="polite">{message}</Text>
    </View>
  );
}
export function useFilmShop({
  account,
  refresh,
}: {
  account: Account | undefined;
  refresh: () => Promise<Account|undefined>;
}) {
  const [prices, set] = useState<Record<string, string>>({}),
    [message, msg] = useState(""),
    [busy, wait] = useState(false);
  const lock = useRef(false);
  const retry = useRef<()=>Promise<void>>(async()=>{});
  const started = useRef(0);
  const epoch = useRef(0);
  const enabled =
    Platform.OS === "android" &&
    !!account &&
    account.play === mode &&
    process.env.EXPO_PUBLIC_ENABLE_PLAY === "yes";
  const iap = enabled
    ? (require("expo-iap") as typeof import("expo-iap"))
    : null;
  function end(s: string) {
    msg(s);
    lock.current = false;
    wait(false);
  }
  useEffect(() => {
    epoch.current++;
    set({});
    end("");
    if (!iap) return;
    let alive = true;
    const processing = new Set<string>();
    async function verify(p: Purchase) {
      if (!alive || !filmProducts.some(x=>x.id===p.productId)) return;
      epoch.current++;
      const token = p.purchaseToken;
      if (p.purchaseState === "pending") {
        lock.current = true;
        wait(true);
        msg("결제 대기 중이에요. 승인 후 다시 확인해 주세요.");
        return;
      }
      if (!token || p.purchaseState !== "purchased")
        return end("구매 상태를 확인해 주세요.");
      if (processing.has(token)) return;
      processing.add(token);
      try {
        const { status } = await api("/play", JSON.stringify({ token }));
        if (alive) {
          refresh();
          end(
            status === "credited"
              ? "필름을 확인했어요."
              : status === "pending"
                ? "결제 승인 대기 중이에요."
                : "취소됐어요.",
          );
        }
      } catch {
        if (alive)
          end("구매 확인이 지연되고 있어요. 구매 내역을 다시 확인해 주세요.");
      } finally {
        processing.delete(token);
      }
    }
    const a = iap.purchaseUpdatedListener(verify),
      b = iap.purchaseErrorListener((e) => {
        if(!alive)return;
        epoch.current++;
        end(
          e.code === "user-cancelled"
            ? "결제를 취소했어요."
            : "결제하지 못했어요. 구매 내역을 확인해 주세요.",
        );
      });
    let querying=false;
    async function restore() {
      if (!iap || !alive || querying) return;
      querying=true;
      try {
        const result=await recoverPurchases(()=>iap.getAvailablePurchases(),async p=>{if(alive)await verify(p)});
        if(!alive)return
        if(result.pending){
          lock.current=true;wait(true);msg("결제 승인 대기 중이에요.");
        }else if(!result.found && !processing.size && lock.current && Date.now()-started.current>60000){
          end("진행 중인 구매가 없어요. 잔액을 다시 확인했어요.");
        }
        refresh();
      } catch {
        if(alive)msg("Play 연결을 확인해 주세요. 자동으로 다시 시도할게요.");
      } finally{querying=false}
    }
    retry.current=restore;
    const timer=setInterval(()=>{if(AppState.currentState==='active')restore()},30000);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") restore();
    });
    iap
      .initConnection()
      .then(async () => {
        if (!alive) return;
        await restore();
        const ps = await iap.fetchProducts({
          type: "in-app",
          skus: filmProducts.map((x) => x.id),
        });
        if (alive)
          set(
            Object.fromEntries((ps || []).map((x) => [x.id, x.displayPrice])),
          );
      })
      .catch(() => {if(alive)end("Play 스토어 연결을 확인해 주세요.");});
    return () => {
      epoch.current++;
      alive = false;
      clearInterval(timer);retry.current=async()=>{};
      a.remove();
      b.remove();
      sub.remove();
      iap.endConnection().catch(() => {});
    };
  }, [iap, account?.play_id]);
  async function buy(id: string) {
    if (!iap || !account || !prices[id] || lock.current) return;
    const attempt=++epoch.current;
    lock.current = true;
    wait(true);
    started.current=Date.now();msg("이전 주문과 가격을 확인하고 있어요.");
    try {
      const result=await checkPlayOrder(id,prices[id],account,
        ()=>iap.getAvailablePurchases(),refresh,
        ()=>iap.fetchProducts({type:"in-app",skus:[id]}));
      if(attempt!==epoch.current||!lock.current)return;
      if(result==="restore"){
        end("기존 주문을 먼저 확인할게요.");
        await retry.current();
        return;
      }
      if(result==="wallet")return end("잔액이나 계정이 바뀌었거나 확인할 수 없어요. 다시 확인해 주세요.");
      if(result==="price"){
        const ps=await iap.fetchProducts({type:"in-app",skus:filmProducts.map(x=>x.id)});
        if(attempt!==epoch.current)return;
        set(Object.fromEntries((ps||[]).map(x=>[x.id,x.displayPrice])));
        return end("상품 가격을 다시 확인한 뒤 선택해 주세요.");
      }
      msg("Play에서 구매를 확인해 주세요.");
      await iap.requestPurchase({
        type: "in-app",
        request: {
          google: { skus: [id], obfuscatedAccountId: account.play_id },
        },
      });
    } catch {
      if(attempt===epoch.current)end("구매 상태를 확인하지 못했어요. 구매 내역을 확인해 주세요.");
    }
  }
  return (
    <View style={{ gap: 12 }}>
      <Text>구매한 필름은 만료되지 않아요.</Text>
      {account && account.balance < 0 && <Text accessibilityRole="alert">이전 구매 환불로 이미 사용한 필름 {-account.balance}장이 미정산 상태예요. 구매 시 아래 수량에서 먼저 차감돼요.</Text>}
      <Text>AI 변환에 실패하면 필름을 돌려드려요. 결제 취소·환불 문의는 cjen8436@gmail.com으로 보내 주세요.</Text>
      {filmProducts.map((x) => (
        <Action
          key={x.id}
          disabled={!enabled || !prices[x.id] || busy}
          label={filmLabel(x, prices[x.id]) + (account && account.balance < 0 ? " · 구매 후 사용 가능 " + Math.max(0, x.n + account.balance) + "장" : "")}
          onPress={() => buy(x.id)}
        />
      ))}
      <Text>
        {message ||
          (!enabled
            ? "구매 기능이 잠겨 있어요."
            : "Play에서 표시한 가격을 확인해 주세요.")}
      </Text>
      <Action
        label="구매 내역 다시 확인"
        onPress={()=>{if(iap)retry.current();else refresh()}}
      />
    </View>
  );
}

