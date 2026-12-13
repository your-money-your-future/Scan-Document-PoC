const AUTHORIZE_BASE = "https://login.microsoftonline.com";
const GRAPH_SCOPE = "openid profile Files.ReadWrite";

function bytesToBase64Url(bytes) {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/gu, "");
}

async function sha256(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

function randomToken(byteLength = 32) {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

export class WorkAccountAuth {
  constructor({ tenantId, clientId, fetchImpl = fetch }) {
    this.tenantId = String(tenantId || "").trim();
    this.clientId = String(clientId || "").trim();
    this.fetchImpl = fetchImpl;
    this.accessToken = "";
  }

  get configured() { return Boolean(this.tenantId && this.clientId); }
  get redirectUri() { return `${location.origin}${location.pathname}`; }

  async beginSignIn() {
    if (!this.configured) throw new Error("Microsoft sign-in is locked until tenant and app identifiers are approved.");
    const verifier = randomToken(64);
    const state = randomToken(32);
    sessionStorage.setItem("scan.auth.verifier", verifier);
    sessionStorage.setItem("scan.auth.state", state);
    const challenge = bytesToBase64Url(await sha256(verifier));
    const params = new URLSearchParams({
      client_id: this.clientId,
      response_type: "code",
      redirect_uri: this.redirectUri,
      response_mode: "query",
      scope: GRAPH_SCOPE,
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      prompt: "select_account"
    });
    location.assign(`${AUTHORIZE_BASE}/${encodeURIComponent(this.tenantId)}/oauth2/v2.0/authorize?${params}`);
  }

  async finishRedirect() {
    const params = new URLSearchParams(location.search);
    if (!params.has("code") && !params.has("error")) return false;
    if (params.has("error")) throw new Error(params.get("error_description") || params.get("error"));
    const expectedState = sessionStorage.getItem("scan.auth.state");
    const verifier = sessionStorage.getItem("scan.auth.verifier");
    if (!expectedState || params.get("state") !== expectedState || !verifier) {
      throw new Error("Microsoft sign-in state could not be verified.");
    }
    const body = new URLSearchParams({
      client_id: this.clientId,
      grant_type: "authorization_code",
      code: params.get("code"),
      redirect_uri: this.redirectUri,
      code_verifier: verifier,
      scope: GRAPH_SCOPE
    });
    const response = await this.fetchImpl(`${AUTHORIZE_BASE}/${encodeURIComponent(this.tenantId)}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body
    });
    const payload = await response.json();
    if (!response.ok || !payload.access_token) throw new Error(payload.error_description || "Microsoft sign-in failed.");
    this.accessToken = payload.access_token;
    sessionStorage.removeItem("scan.auth.state");
    sessionStorage.removeItem("scan.auth.verifier");
    history.replaceState({}, "", this.redirectUri);
    return true;
  }
}
