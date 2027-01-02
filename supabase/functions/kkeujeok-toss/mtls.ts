// One client per worker. Never follow redirects with the partner identity.
export function client(cert: string, key: string, caCerts?: string[]) {
  if (!cert || !key) throw Error("Missing mTLS secrets");
  return Deno.createHttpClient({ cert, key, caCerts });
}
export function partner(http: Deno.HttpClient) {
  const root = "https://apps-in-toss-api.toss.im/api-partner/v1/apps-in-toss/";
  return async function request(
    path:
      | "user/oauth2/generate-token"
      | "user/oauth2/login-me"
      | "user/oauth2/access/remove-by-access-token"
      | "order/get-order-status",
    body?: unknown,
    headers: Record<string, string> = {},
  ) {
    const res = await fetch(root + path, {
      client: http,
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw Error("Partner unavailable");
    const data = await res.json();
    if (data.resultType !== "SUCCESS") throw Error("Partner rejected");
    return data.success;
  };
}
