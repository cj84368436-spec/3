import { openVault } from "./vault";
import { receive } from "./image-test";
import { imageTest } from "./bridge";
import { Policy, Terms, Refunds } from "./Refunds";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { TDSMobileProvider, Button } from "@toss/tds-mobile";
import {
  SafeAreaInsets,
  graniteEvent,
  closeView,
} from "@apps-in-toss/web-framework";
import { toPng } from "html-to-image";
import art from "../assets/walk.png";
import { Icon } from "./Icon";
import {
  demo,
  scope,
  login,
  restore,
  withdraw,
  report,
  shop, nativeShop, qrPay,
  packs,
  pick,
  exportImage,
  shareApp,
} from "./bridge";
import "./style.css";

type Entry = {
  job?: string;
  png?: string;
  id: number;
  memo: string;
  weather: string;
  paper: string;
};
type Diary = {
  entries: Entry[];
  film: number;
  orders: string[];
  pending?: number;
};
type Page =
  | "settings"
  | "home"
  | "check"
  | "busy"
  | "detail"
  | "diary"
  | "shop"
  | "delete";
function Calendar({
  entries,
  open,
}: {
  entries: Entry[];
  open: (e: Entry) => void;
}) {
  const [month, set] = useState(new Date());
  const y = month.getFullYear(),
    m = month.getMonth();
  const move = (n: number) => set(new Date(y, m + n, 1));
  const days = new Date(y, m + 1, 0).getDate();
  return (
    <>
      <nav>
        <button aria-label="이전 달" onClick={() => move(-1)}>
          〈
        </button>
        {y}년 {m + 1}월
        <button aria-label="다음 달" onClick={() => move(1)}>
          〉
        </button>
      </nav>
      <div className="grid">
        {Array.from("일월화수목금토", (s) => (
          <span key={s}>{s}</span>
        ))}
        {Array.from({ length: days }, (_, i) => {
          const day = i + 1;
          const item = entries.find(
            (e) =>
              new Date(e.id).toDateString() ===
              new Date(y, m, day).toDateString(),
          );
          return (
            <button
              key={day}
              style={{
                gridColumnStart:
                  day === 1 ? new Date(y, m, 1).getDay() + 1 : undefined,
              }}
              disabled={!item}
              onClick={() => item && open(item)}
            >
              {day}
              {item && <img alt="그림일기" src={item.png ?? art} />}
            </button>
          );
        })}
      </div>
    </>
  );
}
function App() {
  const [page, go] = useState<Page>("home"),
    [note, msg] = useState(""),
    [photo, preview] = useState("");
  const [section, sectionTo] = useState<"terms" | "policy" | "apply">("terms");
  function settings(tab: typeof section) {
    sectionTo(tab);
    preview("");
    go("settings");
  }
  const [cal, toggle] = useState(false),
    [entry, edit] = useState<Entry>();
  const [data, set] = useState<Diary>({ entries: [], film: 1, orders: [] });
  const key = useRef<Awaited<ReturnType<typeof openVault<Diary>>> | null>(null),
    current = useRef(data),
    sheet = useRef<HTMLDivElement>(null);
  const [ready, enable] = useState(false),
    [working, lock] = useState(false);
  const [store, connect] = useState<Awaited<ReturnType<typeof shop | typeof nativeShop>>>();
  const [confirmExit, askExit] = useState(false);
  const [balance, account] = useState<number>();
  async function save(d: Diary) {
    try {
      if (!key.current) throw Error();
      await key.current.write(d);
      current.current = d;
      set(d);
      return true;
    } catch {
      msg("저장하지 못했어요. 저장 공간을 확인하고 앱을 다시 열어 주세요.");
      return false;
    }
  }
  function open(e: Entry) {
    edit(e);
    go("detail");
  }
  const imageLock = useRef(false);
  function back() {
    if (imageLock.current) return;
    msg("");
    preview("");
    if (page === "home")
      void closeView().catch(() => msg("상단 닫기 버튼을 눌러 주세요."));
    else if (page === "delete") go("detail");
    else if (page === "detail") go("diary");
    else go("home");
  }
  useEffect(() => {
    const update = (s: ReturnType<typeof SafeAreaInsets.get>) => {
      document.body.style.paddingBottom = s.bottom + "px";
      document.body.style.setProperty("--safe", s.bottom + "px");
    };
    update(SafeAreaInsets.get());
    const off = SafeAreaInsets.subscribe({ onEvent: update });
    scope()
      .then(async (k) => {
        key.current = await openVault<Diary>(k, d =>
          Array.isArray(d?.entries) && Array.isArray(d.orders) && Number.isSafeInteger(d.film)
          && d.entries.every(e => Number.isFinite(e?.id) && typeof e.memo === "string")
        );
        const d = key.current.initial;
        if (d) {
          current.current = d;
          set(d);
          if (d.pending) go("busy");
        }
        enable(true);
        if (demo)
          void restore(account, grant).catch(() =>
            msg("필름을 다시 확인해 주세요."),
          );
      })
      .catch(() =>
        msg("계정 또는 일기 저장소를 열 수 없어요. 앱 데이터를 지우지 말고 다시 열어 주세요."),
      );
    return off;
  }, []);
  useEffect(() => {
    function resume() {
      if (ready && !document.hidden)
        void restore(account, grant).catch(() =>
          msg("결제를 다시 확인해 주세요."),
        );
    }
    const expired = () => {
      account(undefined); connect(undefined);
      askExit(false);
    };
    window.addEventListener("kkeujeok:expired", expired);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("kkeujeok:expired", expired);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [ready]);
  const handler = useRef(back);
  handler.current = back;
  useEffect(() => {
    const b = graniteEvent.addEventListener("backEvent", {
      onEvent: () => handler.current(),
    });
    const h = graniteEvent.addEventListener("homeEvent", {
      onEvent: () => {
        if (imageLock.current) return;
        preview("");
        go("home");
      },
    });
    return () => {
      b();
      h();
    };
  }, []);
  useEffect(() => {
    if (!imageLock.current && page !== "home" && page !== "detail") msg("");
    window.scrollTo(0, 0);
  }, [page]);
  useEffect(() => {
    if (!data.pending || page !== "busy") return;
    const id = data.pending;
    const timer = setTimeout(
      async () => {
        const d = current.current;
        if (d.pending !== id) return;
        const e = { id, memo: "", weather: "", paper: "그림만" };
        if (
          await save({
            ...d,
            entries: [e, ...d.entries],
            pending: undefined,
            film: d.film - 1,
          })
        )
          open(e);
        else go("home");
      },
      Math.max(0, id + 2300 - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [page, data.pending]);
  async function run(task: () => Promise<void>, error: string) {
    if (working) return;
    lock(true);
    msg("");
    try {
      await task();
    } catch (e) {
      msg(
        e instanceof Error && e.message === "unsupported"
          ? "이 기기에서는 이미지를 저장한 뒤 앨범에서 공유해 주세요."
          : error,
      );
    } finally {
      lock(false);
    }
  }
  function choose(camera: boolean) {
    return run(async () => {
      const image = await pick(camera);
      if (image) {
        preview(image);
        go("check");
      }
    }, "사진을 열지 못했어요. 취소했거나 권한이 꺼져 있는지 확인해 주세요.");
  }

  async function convert(src = "") {
    if (working || imageLock.current || !ready || data.pending) return;
    imageLock.current = true;
    lock(true);
    go("busy");
    let saved: Entry | undefined;
    let message = "";
    try {
      if (balance === undefined) account(await login());
      message = await receive(src,account,async (job,png)=>{
        const d = current.current;
        const existing=d.entries.find(e=>e.job===job);
        if (existing?.png) { saved=existing; return true; }
        const e={job,png,id:Date.now(),memo:"",weather:"",paper:"그림만"};
        if (!await save({...d,entries:[e,...d.entries]})) return false;
        saved=e;
        return true;
      });
    } catch {
      message = saved ? "저장됐어요. 그림 확인을 눌러 서버 상태를 확인해 주세요." :
        "연결을 확인하고 홈에서 그림 확인을 눌러 주세요.";
    } finally {
      preview("");
      if (saved) open(saved); else go("home");
      lock(false);
      imageLock.current=false;
      msg(message);
    }
  }
  async function start() {
    preview("");
    if (
      data.pending ||
      (data.film > 0 && await save({ ...data, pending: Date.now() }))
    )
      go("busy");
    else go("shop");
  }
  async function grant(id: string, sku: string) {
    const pack = packs.find((p) => p.sku === sku),
      d = current.current;
    if (!pack || !id) return false;
    return (
      d.orders.includes(id) ||
      save({ ...d, film: d.film + pack.n, orders: [...d.orders, id] })
    );
  }
  const show = Math.max(0, balance ?? data.film);
  const diary = () => {
    preview("");
    go("diary");
  };
  function send(share: boolean) {
    return run(async () => {
      await document.fonts.ready;
      const png = await toPng(sheet.current!, {
        pixelRatio: 2,
        backgroundColor: "white",
      });
      await exportImage(png, share);
      msg(share ? "공유했어요." : "이미지를 저장했어요.");
    }, "취소했거나 권한이 없어요. 다시 시도해 주세요.");
  }
  return (
    <main>
      <header>
        <button
          aria-label="나의 그림일기"
          onClick={diary}
          disabled={!ready || page === "busy"}
        >
          <Icon name="book" />
        </button>
        <strong>
          끄적끄적
          <Icon name="line" size={60} blue />
        </strong>
        {page === "home" ? (
          <button aria-label="설정" onClick={() => settings("terms")}>
            <Icon name="settings" />
          </button>
        ) : (
          <button
            aria-label="홈"
            disabled={imageLock.current}
            onClick={() => {
              preview("");
              go("home");
            }}
          >
            <Icon name="camera" />
          </button>
        )}
      </header>
      {note && <p role="alert">{note}</p>}
      {page === "home" && (
        <>
          <button
            className="pill"
            disabled={!ready}
            onClick={() => go(data.pending ? "busy" : "shop")}
          >
            <Icon name="film" />
            {data.pending ? "그림 확인" : "필름 " + (show + "장")}
          </button>
          {imageTest && <button disabled={working || !ready} onClick={()=>void convert()}>서버 그림 확인</button>}
          <section className="finder">
            <i />
            <i />
            <i />
            <i />
            <Icon name="camera" size={48} />
            <button
              className="pill"
              disabled={!ready || working}
              onClick={() => choose(true)}
            >
              카메라 켜기
            </button>
            <button disabled={!ready || (!demo && !data.film)} onClick={start}>
              샘플로 체험하기
            </button>
            <small>
              {!demo && !data.film
                ? "체험을 마쳤어요. 그림일기에서 다시 볼 수 있어요."
                : "사진 전송 없이 샘플 그림으로 체험해요."}
            </small>
          </section>
          <nav className="tools">
            <button disabled={!ready || working} onClick={() => choose(false)}>
              <Icon name="album" size={36} />
              앨범
            </button>
            <button disabled={!ready || working} onClick={() => choose(true)}>
              <span className="shutter" />
              <b>촬영</b>
            </button>
            <button disabled={!ready} onClick={diary}>
              <Icon name="book" size={36} />
              그림일기
            </button>
          </nav>
        </>
      )}
      {page === "check" && (
        <>
          <h2>사진 확인</h2>
          <img className="photo" src={photo} alt="선택한 사진" />
          {imageTest && <>
            <p>테스트용 사진만 사용해 주세요. 변환을 위해 사진을 Supabase와 미국 OpenAI에 전송해요. 진행 중인 그림이 있으면 먼저 불러와요.</p>
            <button className="pill" disabled={working} onClick={()=>void convert(photo)}>사진 전송에 동의하고 변환하기 · 필름 1장</button>
          </>}
          <p>
            샘플 선택 시 사진은 전송하지 않아요. 체험용 필름 1장으로 샘플 그림을 볼 수
            있어요.
          </p>
          <button
            className="pill"
            onClick={start}
            disabled={!demo && !data.film}
          >
            샘플 그림 보기
          </button>
          <button onClick={back}>다시 고르기</button>
        </>
      )}
      {page === "busy" && (
        <>
          <h2>그림 그리는 중</h2>
          <div className="girl" role="img" aria-label="그림을 그리는 꼬마" />
          <p>잠시만 기다려 주세요.</p>
        </>
      )}
      {page === "diary" && (
        <>
          <h2>나의 그림일기</h2>
          <button className="pill" onClick={() => toggle(!cal)}>
            {cal ? "목록 보기" : "달력 보기"}
          </button>
          {cal ? (
            <Calendar entries={data.entries} open={open} />
          ) : data.entries.length ? (
            data.entries.map((e) => (
              <button key={e.id} className="row" onClick={() => open(e)}>
                <img src={e.png ?? art} alt="" />
                <span>
                  {new Date(e.id).toLocaleDateString("ko-KR")}
                  <br />
                  {e.memo || "그림일기"}
                </span>
              </button>
            ))
          ) : (
            <p>아직 그림일기가 없어요.</p>
          )}
          <small>일기와 메모는 이 기기에만 저장돼요.</small>
        </>
      )}
      {page === "detail" && entry && (
        <>
          {entry.job && balance !== undefined && (
            <button
              disabled={working}
              onClick={() =>
                run(async () => {
                  await report(entry.job!, "other");
                  msg("신고를 접수했어요.");
                }, "신고를 접수하지 못했어요.")
              }
            >
              AI 그림 신고
            </button>
          )}
          <div ref={sheet} className="sheet">
            <h2>
              {new Date(entry.id).toLocaleDateString("ko-KR")} {entry.weather}
            </h2>
            <img src={entry.png ?? art} alt={entry.png ? "AI 그림" : "샘플 그림"} />
            <small>{entry.png ? "AI 생성" : "AI 생성 샘플"} · 끄적끄적</small>
            <div className="paper" data-paper={entry.paper}>
              {entry.memo}
            </div>
          </div>
          <nav>
            <select
              aria-label="종이"
              value={entry.paper}
              onChange={(e) => edit({ ...entry, paper: e.target.value })}
            >
              {["그림만", "줄노트", "원고지"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <select
              aria-label="날씨"
              value={entry.weather}
              onChange={(e) => edit({ ...entry, weather: e.target.value })}
            >
              <option value="">날씨</option>
              {["맑음", "흐림", "비", "눈"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </nav>
          <textarea
            aria-label="일기"
            placeholder="오늘의 이야기를 적어 보세요."
            maxLength={300}
            value={entry.memo}
            onChange={(e) => edit({ ...entry, memo: e.target.value })}
          />
          <button
            className="pill"
            onClick={async () => {
              if (
                await save({
                  ...data,
                  entries: data.entries.map((e) =>
                    e.id === entry.id ? entry : e,
                  ),
                })
              )
                diary();
            }}
          >
            일기 저장
          </button>
          <nav>
            <button disabled={working} onClick={() => send(false)}>
              이미지 저장
            </button>
            <button disabled={working} onClick={() => send(true)}>
              이미지 공유
            </button>
            <button onClick={() => go("delete")}>삭제</button>
          </nav>
        </>
      )}
      {page === "delete" && entry && (
        <>
          <h2>일기를 삭제할까요?</h2>
          <p>삭제한 일기는 복구할 수 없어요.</p>
          <Button onClick={back}>취소</Button>
          <button
            onClick={async () => {
              if (
                await save({
                  ...data,
                  entries: data.entries.filter((e) => e.id !== entry.id),
                })
              ) {
                edit(undefined);
                diary();
              }
            }}
          >
            일기 삭제
          </button>
        </>
      )}
      {page === "settings" && (
        <>
          <h2>설정</h2>
          <nav className="rule-tabs" aria-label="설정 메뉴">
            <button
              aria-pressed={section === "terms"}
              onClick={() => sectionTo("terms")}
            >
              이용약관
            </button>
            <button
              aria-pressed={section === "policy"}
              onClick={() => sectionTo("policy")}
            >
              환불 규정
            </button>
            <button
              aria-pressed={section === "apply"}
              onClick={() => sectionTo("apply")}
            >
              환불 신청
            </button>
          </nav>
          {section === "terms" ? (
            <Terms />
          ) : section === "policy" ? (
            <Policy />
          ) : (
            <Refunds
              connected={!demo && balance !== undefined}
              login={() => go("shop")}
            />
          )}
        </>
      )}
      {page === "shop" && (
        <>
          <h2>필름 {show}장</h2>
          <p>
            사진 한 장을 그림일기로 남겨요.
            <br />구매한 필름은 만료되지 않아요.
          </p>
          {balance !== undefined && balance < 0 && (
            <p role="status">
              환불 후 사용분 {-balance}장 정산이 남아 있어요. 다음 구매 시 이
              수량이 먼저 차감돼요.
            </p>
          )}
          <small>
            {demo
              ? "모의 결제 전용 · 실제 청구 없음"
              : qrPay ? "토스 결제창에서 구매하면 실제로 청구돼요." : "체험판 · 실제 결제는 잠겨 있어요."}
          </small>
          {!store &&
            balance === undefined &&
            (demo || import.meta.env.VITE_TOSS_TEST_ENDPOINT) && (
              <Button
                disabled={working}
                onClick={() =>
                  run(async () => {
                    const b = await login();
                    if (demo) connect(await shop(grant));
                    else {
                      account(b);
                      await restore(account, grant);
                    }
                  }, "로그인을 마치지 못했어요. 다시 시도해 주세요.")
                }
              >
                토스로 로그인
              </Button>
            )}
          {qrPay && balance !== undefined && !store && (
            <button disabled={working} onClick={()=>run(async()=>{
              await restore(account,grant);
              connect(await nativeShop(account));
            },"현재 구매할 수 없어요. 상품과 로그인 상태를 확인해 주세요.")}>판매 상품 확인</button>
          )}
          <section className="rules checkout">
            <p>
              미사용 유료 필름은 법정 기간 내 전액, 일부 사용 시 법적으로 환불
              가능한 미사용분만 환불해요. 전부 정상 사용하면 법정 요건에 따라
              단순 변심 환불이 제한될 수 있어요. 무료·보상 필름은 현금 환불
              대상이 아니에요. 법정 예외는 보장해요.
            </p>
            <details>
              <summary>결제 전 환불 규정 보기</summary>
              <Policy />
            </details>
            <button onClick={() => settings("apply")}>환불 신청</button>
          </section>
          {packs.map((p) => {
            const item = store?.products.find((i) => i.n === p.n);
            return (
              <button
                key={p.n}
                disabled={!item || working}
                className="pill pack"
                onClick={() =>
                  run(async () => {
                    if(!item)return;
                    if(!demo)connect(undefined);
                    await store!.buy(item.sku);
                    msg(demo ? "체험용 필름을 받았어요." : "필름 지급을 확인했어요.");
                  }, demo ? "모의 결제를 취소했거나 완료하지 못했어요." : "결제가 취소됐거나 확인 중이에요. 다시 구매하기 전에 구매 내역을 확인해 주세요.")
                }
              >
                필름 {p.n}장 · {item?.displayAmount || "예정가 " + p.price}
              </button>
            );
          })}
          {balance !== undefined && !demo && (
            <>
              <button
                disabled={working}
                onClick={() =>
                  run(
                    () => restore(account, grant),
                    "주문을 확인하지 못했어요.",
                  )
                }
              >
                구매 내역 다시 확인
              </button>
              {!confirmExit ? (
                <button onClick={() => askExit(true)}>회원탈퇴</button>
              ) : (
                <>
                  <p>
                    탈퇴하면 이 기기의 일기를 복구할 수 없어요. 남은 유료 필름은
                    환불 신청에서 확인해 주세요. 탈퇴해도 법정 환불 권리는
                    유지돼요.
                  </p>
                  <button disabled={working} onClick={() => askExit(false)}>
                    취소
                  </button>
                  <button
                    disabled={working}
                    onClick={() =>
                      run(async () => {
                        await withdraw();
                        const vault = key.current!;
                        key.current = null;
                        enable(false);
                        const cleanup = vault.erase();
                        current.current = { entries: [], orders: [], film: 0 };
                        set(current.current);
                        edit(undefined);
                        preview("");
                        account(undefined); connect(undefined);
                        askExit(false);
                        go("home");
                        try {
                          await cleanup;
                          location.reload();
                        } catch {
                          msg("회원탈퇴는 완료됐어요. 기기 기록 삭제를 마치려면 앱을 다시 열어 주세요.");
                        }
                      }, "탈퇴를 완료하지 못했어요. 다시 로그인해 주세요.")
                    }
                  >
                    탈퇴 확정
                  </button>
                </>
              )}
            </>
          )}
          <details>
            <summary>개인정보와 사진 처리 안내</summary>
            <p>
              샘플 모드는 사진을 외부에 보내지 않아요. 일기와 메모는 이 기기에만
              저장돼요. 로그인 시 가명 식별자와 필름 내역을 이용해 잔액을
              확인해요. 탈퇴 시 세션을 폐기하고 사진과 계정 정보를 정리해요.
              무료 지급 방지 기록은 탈퇴 후 90일, 거래 기록은 5년까지 보관해요.
              사진 변환은 별도 동의한 테스트 계정만 가능해요.
            </p>
          </details>
          <button onClick={() => run(shareApp, "공유를 마치지 못했어요.")}>
            끄적끄적 공유하기
          </button>
        </>
      )}
    </main>
  );
}
const ua = {
  fontA11y: undefined,
  fontScale: undefined,
  isAndroid: /Android/.test(navigator.userAgent),
  isIOS: /iPhone|iPad/.test(navigator.userAgent),
};
createRoot(document.getElementById("root")!).render(
  <TDSMobileProvider userAgent={ua}>
    <App />
  </TDSMobileProvider>,
);

