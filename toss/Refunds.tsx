import React, { useEffect, useState } from "react";
import { refundReview, type PurchaseLot } from "./bridge";

export function Policy() {
  return (
    <div className="rules">
      <h3>환불 규정</h3>
      <p>
        미사용 유료 필름은 법정 청약철회 기간 안에 해당 구매 금액을 전액
        환불해요. 원칙적으로 계약 내용을 적은 서면을 받은 날부터 7일이며, 공급이
        더 늦으면 공급받거나 공급이 시작된 날부터 7일이에요. 서면 미교부나 철회
        방해 등에는 법정 특례를 적용해요.
      </p>
      <p>
        일부 사용했다면 제공이 시작되지 않은 유료 필름 중 법적으로 환불 가능한
        부분을 실제 결제 금액과 사용 내역에 따라 환불해요. 마켓에서 부분 환불이
        어려워도 별도로 검토해요.
      </p>
      <p>
        전부 정상 사용한 경우에도 법정 고지·체험 제공 등 요건을 갖췄을 때만 단순
        변심에 따른 철회가 제한될 수 있어요. 무료·광고 보상 필름은 현금으로
        환불하지 않아요.
      </p>
      <p>
        생성 실패나 시간 초과 시 예약한 필름을 한 번 자동으로 돌려드려요. 서비스
        종료 시 미사용 유료 필름은 환불해요.
      </p>
      <p>
        그림이나 서비스가 표시·광고 또는 계약과 다르면 공급일부터 3개월
        이내이면서 그 사실을 안 날 또는 알 수 있었던 날부터 30일 이내에 철회할
        수 있어요. 미성년자 계약 취소 등 법령상 권리는 항상 보장해요.
      </p>
      <p>
        디지털콘텐츠의 적법한 청약철회는 철회일부터 3영업일 이내에 대금을
        환급해요. 결제 취소를 지체 없이 요청하며 위약금은 없어요. 마켓의 환불
        완료와 카드 명세서 반영 시점은 다를 수 있어요.
      </p>
    </div>
  );
}
export function Terms() {
  return (
    <div className="rules">
      <h3>이용약관</h3>
      <p>
        끄적끄적은 사용 권한이 있는 사진으로 AI 그림과 그림일기를 만드는 서비스예요.
        타인의 권리를 침해하거나 불법·유해한 콘텐츠를 만들 수 없어요. AI 결과는
        실제 사진과 다를 수 있어요.
      </p>
      <p>
        그림 한 장을 만들 때 필름 1장을 예약하고 완성되면 사용 처리해요. 무료
        필름부터 사용하고 그다음 먼저 지급된 유료 필름부터 사용해요. 구매한
        필름은 만료되지 않아요.
      </p>
      <p>
        일기는 이 기기에 저장돼요. 앱 데이터 삭제나 탈퇴 전 소중한 일기는 따로
        저장해 주세요. 탈퇴 후에도 법정 환불 권리는 유지돼요.
      </p>
      <p>
        유료 서비스의 변경·종료는 미리 안내하고 남은 유료 필름은 정산해요. 환불
        규정과 관계 법령을 따르며 소비자에게 불리한 약정보다 법령을 우선해요.
      </p>
      <p>
        샘플 체험은 무료예요. 상품 구매 시 결제창에 표시된 금액이 청구돼요.
      </p>
    </div>
  );
}
const reasons = [
  ["withdraw", "미사용 청약철회"],
  ["partial", "일부 사용 후 잔여분"],
  ["defect", "계약과 다른 결과·서비스 오류"],
  ["closure", "서비스 종료"],
  ["other", "그 밖의 사유 또는 이의 신청"],
];
export function Refunds({
  connected,
  onBalance,
  login,
}: {
  connected: boolean;
  onBalance: (value: number) => void;
  login: () => void;
}) {
  const [orders, set] = useState<PurchaseLot[]>();
  const [lot, select] = useState("");
  const [reason, choose] = useState("withdraw");
  const [busy, lock] = useState(false);
  const [message, msg] = useState("");
  const [retry, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    if (connected)
      refundReview()
        .then(({ orders }) => {
          if (active) set(orders);
        })
        .catch(() => {
          if (active)
            msg(
              "구매 내역을 확인하지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.",
            );
        });
    return () => {
      active = false;
    };
  }, [connected, retry]);
  async function apply() {
    lock(true);
    try {
      const result = await refundReview({ lot, reason });
      if (Number.isSafeInteger(result.balance)) onBalance(result.balance);
      msg(
        result.status === "refunded"
          ? "이미 환불이 반영된 구매예요."
          : "검토 신청을 접수했어요. 현금 환불은 아직 완료되지 않았어요.",
      );
      select("");
      refresh((n) => n + 1);
    } catch {
      msg(
        "신청 결과를 확인하지 못했어요. 내역을 새로 확인하거나 토스 구매 내역에서 신청해 주세요.",
      );
    } finally {
      lock(false);
    }
  }
  return (
    <section className="rules">
      <h3>환불 신청</h3>
      <p>
        Android는 토스 앱의 인앱 결제 구매 내역에서 해당 주문을 열고
        ‘환불받기’를 눌러 주세요. 사유를 선택하면 주문 상세에서 결과를 확인할 수
        있어요.
      </p>
      <p>
        iPhone은 Apple의 reportaproblem.apple.com에서 ‘환불 요청’을 선택해
        주세요. Apple이 심사해요.
      </p>
      <p>
        부분 환불, 마켓 신청이 어려운 경우와 이의 신청은 구매별 검토를 요청할 수
        있어요. 이미 신청한 주문은 중복 신청할 필요가 없어요. 구매 내역이 없으면
        토스의 미니앱 상세 정보에 등록된 고객센터로 문의해 주세요.
      </p>
      {!connected ? (
        <>
          <p>체험 필름과 모의 결제는 실제 결제 내역이 없어요.</p>
          <button className="pill" onClick={login}>
            필름과 로그인 확인
          </button>
        </>
      ) : (
        <>
          <button
            onClick={() => {
              msg("");
              refresh((n) => n + 1);
            }}
            disabled={busy}
          >
            구매 내역 새로고침
          </button>
          {!orders && !message && <p>내역을 확인하고 있어요.</p>}
          {orders?.length === 0 && <p>확인된 유료 구매 내역이 없어요.</p>}
          {orders?.map((o) => (
            <article key={o.id}>
              <h4>
                필름 {o.units}장 ·{" "}
                {new Date(o.credited).toLocaleDateString("ko-KR")} 지급
              </h4>
              <p>
                {o.legacy
                  ? "이전 구매 내역은 개별 검토가 필요해요."
                  : `사용 ${o.used}장 · 생성 중 ${o.reserved}장 · 잔여 ${o.remaining}장`}{" "}
                · 회수 {o.recovered}장
              </p>
              {o.status === "review" ? (
                <p>검토 접수 · {o.receipt}</p>
              ) : o.recovered === o.units ? (
                <p>환불 반영 완료</p>
              ) : lot === o.id ? (
                <>
                  <select
                    aria-label="환불 사유"
                    value={reason}
                    onChange={(e) => choose(e.target.value)}
                  >
                    {reasons.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <p>검토 중에는 이 주문의 남은 필름만 사용이 중지돼요. 신청 즉시 환불되지는 않아요.</p>
                  <button disabled={busy} onClick={() => select("")}>
                    취소
                  </button>
                  <button className="pill" disabled={busy} onClick={apply}>
                    검토 신청 접수
                  </button>
                </>
              ) : (
                <button
                  disabled={busy}
                  onClick={() => {
                    choose(o.used ? "partial" : "withdraw");
                    select(o.id);
                  }}
                >
                  환불 검토 신청
                </button>
              )}
            </article>
          ))}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
