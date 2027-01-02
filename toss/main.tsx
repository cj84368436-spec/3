import { openVault } from "./vault";
import { receive } from "./image-test";
import { imageTest, release, hasLogin } from "./bridge";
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
function Manuscript({ memo }: { memo: string }) {
  const chars = Array.from(memo.replace(/\r?\n/g, " "));
  const columns = 10;
  const rows = Math.max(3, Math.ceil(chars.length / columns));
  return (
    <div
      className="manuscript"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      role="img"
      aria-label={memo || "빈 원고지"}
    >
      {Array.from({ length: rows * columns }, (_, i) => (
        <span key={i} aria-hidden="true">{chars[i]}</span>
      ))}
    </div>
  );
}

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
  const [consent, setConsent] = useState(false);
  const [reason, setReason] = useState("");
  const [leave, setLeave] = useState<"home"|"diary"|null>(null);
  function navigate(to:"home"|"diary") {
    if (imageLock.current || working) return;
    const original = data.entries.find(x=>x.id===entry?.id);
    if (page==="detail" && entry && original && (["memo","paper","weather"] as const).some(k=>entry[k]!==original[k])) {
      setLeave(to);
      return;
    }
    preview(""); go(to);
  }
  const homeHandler=useRef(()=>navigate("home"));
  homeHandler.current=()=>navigate("home");
  function open(e: Entry) {
    setReason("");
    setLeave(null);
    edit(e);
    go("detail");
  }
  const imageLock = useRef(false);
  function back() {
    if (imageLock.current || working) return;
    if (leave) { setLeave(null); return; }
    msg("");
    preview("");
    if (page === "home")
      void closeView().catch(() => msg("상단 닫기 버튼을 눌러 주세요."));
    else if (page === "delete") go("detail");
    else if (page === "detail") navigate("diary");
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
        homeHandler.current();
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
        setConsent(false);
        preview(image);
        go("check");
      }
    }, "사진을 열지 못했어요. 취소했거나 권한이 꺼져 있는지 확인해 주세요.");
  }

  async function convert(src = "") {
    if (working || imageLock.current || !ready || data.pending || (src && !consent)) return;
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
  const filmLabel = demo ? "필름 "+Math.max(0,data.film)+"장" :
    balance !== undefined ? "필름 "+Math.max(0,balance)+"장" :
    hasLogin ? "로그인 후 잔액 확인" : "샘플 체험 "+Math.max(0,data.film)+"회";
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
          onClick={()=>navigate("diary")}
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
            onClick={()=>navigate("home")}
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
            {data.pending ? "그림 확인" : filmLabel}
          </button>
          {imageTest && <button disabled={working || !ready} onClick={()=>void convert()}>미수신 그림 확인</button>}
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
            <button disabled={!ready} onClick={()=>navigate("diary")}>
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
            <p>선택한 사진 속 얼굴과 배경을 그림 변환을 위해 Supabase와 OpenAI로 전송해요. 일기 메모는 보내지 않아요. 원본은 처리 후 서버에서 삭제하며, 미수신 결과는 최대 7일간 보관해요. OpenAI의 악용 방지 기록은 기본 최대 30일이며 예외가 있어요.</p>
            <a href="https://doodlet-policy.whang.chatgpt.site/transfer/" target="_blank" rel="noopener noreferrer">국외 이전 대상·국가·보관 기간 확인</a>
            <p>거부해도 샘플과 기존 일기를 볼 수 있어요.</p>
            <label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> 사진 변환을 위한 개인정보 국외 이전에 동의합니다.</label>
            <button className="pill" disabled={working || !consent} onClick={()=>void convert(photo)}>그림으로 변환하기 · 필름 1장</button>
          </>}
          <p>
            샘플은 사진 전송이나 계정 필름 차감 없이 이 기기에서만 체험해요.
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
          {leave && <div role="alertdialog" style={{position:"sticky",top:0,zIndex:10,background:"white",padding:12}} aria-label="저장하지 않은 일기">
            <p>저장하지 않은 내용이 있어요. 이대로 나갈까요?</p>
            <button autoFocus onClick={()=>setLeave(null)}>계속 쓰기</button>
            <button onClick={()=>{go(leave);setLeave(null);}}>저장하지 않고 나가기</button>
          </div>}
          {entry.job && (<details><summary>AI 그림 신고</summary>
            <select aria-label="신고 사유" value={reason} onChange={e=>setReason(e.target.value)}>
              <option value="">사유 선택</option><option value="harm">폭력·위험</option><option value="sexual">선정성</option>
              <option value="privacy">개인정보 침해</option><option value="hate">혐오·차별</option><option value="other">기타</option>
            </select>
            <button
              disabled={working || !reason}
              onClick={() =>
                run(async () => {
                  if(!reason)return;
                  if(balance===undefined)account(await login());
                  await report(entry.job!, reason);setReason("");
                  msg("신고를 접수했어요.");
                }, "신고를 접수하지 못했어요.")
              }
            >
              신고 접수
            </button></details>
          )}
          <div ref={sheet} className="sheet">
            <h2>
              {new Date(entry.id).toLocaleDateString("ko-KR")} {entry.weather}
            </h2>
            <img src={entry.png ?? art} alt={entry.png ? "AI 그림" : "샘플 그림"} />
            <small>{entry.png ? "AI 생성" : "AI 생성 샘플"} · 끄적끄적</small>
            <div className="paper" data-paper={entry.paper}>
              {entry.paper === "원고지" ? <Manuscript memo={entry.memo} /> : entry.memo}
            </div>
          </div>
          <div className="diary-options">
            <div role="group" aria-label="종이">
              {["그림만", "줄노트", "원고지"].map((paper) => (
                <button key={paper} type="button" aria-pressed={entry.paper === paper}
                  onClick={() => edit({ ...entry, paper })}>
                  {paper}
                </button>
              ))}
            </div>
            <div role="group" aria-label="날씨">
              {["맑음", "흐림", "비", "눈"].map((weather) => (
                <button key={weather} type="button" aria-pressed={entry.weather === weather}
                  onClick={() => edit({ ...entry, weather: entry.weather === weather ? "" : weather })}>
                  {weather}
                </button>
              ))}
            </div>
          </div>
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
          <div className="legal-links">
            <a href="https://doodlet-policy.whang.chatgpt.site/terms/" target="_blank" rel="noopener noreferrer">이용약관 전문</a> · <a href="https://doodlet-policy.whang.chatgpt.site/privacy/" target="_blank" rel="noopener noreferrer">개인정보처리방침</a>
          </div>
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
              onBalance={account}
              connected={!demo && balance !== undefined}
              login={() => go("shop")}
            />
          )}
          {!demo && hasLogin && (balance===undefined ?
            <button onClick={()=>go("shop")}>로그인 후 회원탈퇴</button> : <>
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
          </>)}
        </>
      )}
      {page === "shop" && (
        <>
          <h2>{filmLabel}</h2>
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
            hasLogin && (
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
                필름 {p.n}장 · {item?.displayAmount || (release ? "가격 확인 전" : "예정가 " + p.price)}
                {balance!==undefined && balance<0 && <small> · 정산 후 {Math.max(0,p.n+balance)}장</small>}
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

            </>
          )}
          <details>
            <summary>개인정보와 사진 처리 안내</summary>
            <p>
              샘플 모드는 사진을 외부에 보내지 않아요. 일기와 메모는 이 기기에만
              저장돼요. 로그인 시 가명 식별자와 필름 내역을 이용해 잔액을
              확인해요. 탈퇴 시 세션을 폐기하고 사진과 계정 정보를 정리해요.
              무료 지급 방지 기록은 탈퇴 후 90일, 거래 기록은 5년까지 보관해요.
              사진 변환은 별도 동의 후 이용할 수 있어요.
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

