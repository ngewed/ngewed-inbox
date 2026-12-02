import { SELF, env, createExecutionContext, createScheduledController, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../src/worker.js";

const BASE = "https://inbox.test";
const PW = "password-awal-123";
const KEY = "k_test_0123456789abcdef0123456789"; // gitleaks:allow (kunci tes palsu)
let ipSeq = 0;
const freshIp = () => `10.0.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;

function req(path, { method = "GET", body, cookie, ip = "203.0.113.9", headers = {} } = {}) {
  const h = { "CF-Connecting-IP": ip, ...headers };
  if (cookie) h.Cookie = cookie;
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (method !== "GET" && !("Origin" in h)) h.Origin = BASE;
  return SELF.fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
}
const login = (password, ip = freshIp()) => req("/api/login", { method: "POST", body: { password }, ip });
const cookieOf = (res) => res.headers.get("Set-Cookie").split(";")[0];
async function loggedIn() {
  const res = await login(PW);
  expect(res.status).toBe(200);
  return cookieOf(res);
}
async function addEmail(id, { createdAt = new Date().toISOString(), read = 0 } = {}) {
  await env.DB.prepare(
    "INSERT INTO emails (id, from_addr, to_addr, subject, snippet, text_body, html_body, is_read, created_at) VALUES (?, 'a@x.com', 'utama@example.com', 'Subjek', 'kode 123456', 'isi teks', '<p>isi html</p>', ?, ?)"
  ).bind(id, read, createdAt).run();
}
async function hmacHex(keyHex, data) {
  const raw = new Uint8Array(keyHex.match(/../g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const b64url = (s) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM emails"),
    env.DB.prepare("DELETE FROM settings"),
    env.DB.prepare("DELETE FROM ratelimit"),
    env.DB.prepare("DELETE FROM addresses")
  ]);
});

describe("halaman & header", () => {
  it("GET / memakai CSP ber-nonce, anti-iframe, HSTS", async () => {
    const res = await SELF.fetch(BASE + "/");
    expect(res.status).toBe(200);
    const csp = res.headers.get("Content-Security-Policy");
    const nonce = csp.match(/'nonce-([0-9a-f]+)'/)[1];
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("default-src 'none'");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    expect(res.headers.get("Strict-Transport-Security")).toContain("max-age=");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    const html = await res.text();
    const scripts = html.match(/<script[^>]*>/g);
    expect(scripts.length).toBe(2);
    for (const tag of scripts) expect(tag).toBe(`<script nonce="${nonce}">`);
  });
  it("nonce berbeda di tiap request", async () => {
    const a = (await SELF.fetch(BASE + "/")).headers.get("Content-Security-Policy");
    const b = (await SELF.fetch(BASE + "/")).headers.get("Content-Security-Policy");
    expect(a).not.toBe(b);
  });
  it("/health tidak membocorkan konfigurasi", async () => {
    expect(await (await SELF.fetch(BASE + "/health")).json()).toEqual({ ok: true });
  });
  it("/api/me tidak menyebut API key", async () => {
    const j = await (await SELF.fetch(BASE + "/api/me")).json();
    expect(j.authenticated).toBe(false);
    expect(j.passwordSet).toBe(true);
    expect("apiKeySet" in j).toBe(false);
  });
});

describe("semua API wajib login", () => {
  const routes = [
    ["GET", "/api/emails"], ["GET", "/api/poll"], ["GET", "/api/addresses"],
    ["GET", "/api/emails/abc"], ["DELETE", "/api/emails/abc"], ["POST", "/api/emails/abc/read"],
    ["POST", "/api/password"], ["POST", "/api/logout-all"],
    ["GET", "/api/allowlist"], ["POST", "/api/allowlist"], ["POST", "/api/allowlist/mode"], ["DELETE", "/api/allowlist/abc"]
  ];
  for (const [method, path] of routes) {
    it(`${method} ${path} tanpa login → 401`, async () => {
      await addEmail("abc");
      const res = await req(path, { method, body: method === "GET" ? undefined : {} });
      expect(res.status).toBe(401);
      expect((await env.DB.prepare("SELECT COUNT(*) c FROM emails").first()).c).toBe(1);
    });
  }
  it("cookie palsu, rusak, dan format lama ditolak", async () => {
    await loggedIn();
    for (const c of ["__Host-gebang_inbox=abc", "__Host-gebang_inbox=" + b64url("1.9999999999999.deadbeef"), "gebang_inbox_session=apa-saja"]) {
      expect((await req("/api/emails", { cookie: c })).status).toBe(401);
    }
  });
  it("token kedaluwarsa ditolak walau tanda tangannya benar", async () => {
    await loggedIn();
    const key = (await env.DB.prepare("SELECT value FROM settings WHERE key='session_key'").first()).value;
    const past = Date.now() - 1000;
    const tok = b64url(`1.${past}.${await hmacHex(key, `gebang-inbox:v2:1:${past}`)}`);
    expect((await req("/api/emails", { cookie: `__Host-gebang_inbox=${tok}` })).status).toBe(401);
    const future = Date.now() + 60000;
    const ok = b64url(`1.${future}.${await hmacHex(key, `gebang-inbox:v2:1:${future}`)}`);
    expect((await req("/api/emails", { cookie: `__Host-gebang_inbox=${ok}` })).status).toBe(200);
  });
});

describe("login & brute force", () => {
  it("login benar memberi cookie __Host- yang aman", async () => {
    const res = await login(PW);
    expect(res.status).toBe(200);
    const sc = res.headers.get("Set-Cookie");
    expect(sc).toMatch(/^__Host-gebang_inbox=/);
    for (const flag of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) expect(sc).toContain(flag);
    expect(sc).not.toContain("Domain=");
    expect((await req("/api/emails", { cookie: cookieOf(res) })).status).toBe(200);
  });
  it("5 kali salah dari satu IP → ke-6 ditolak 429 walau password benar; IP lain tetap bisa", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) expect((await login("salah-" + i, ip)).status).toBe(401);
    const locked = await login(PW, ip);
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect((await login(PW, freshIp())).status).toBe(200);
  });
  it("saat terkunci tidak ada tulis ke D1 (kuota tulis aman)", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) await login("salah", ip);
    const before = await env.DB.prepare("SELECT count FROM ratelimit WHERE key = ?").bind(`ip:${ip}`).first();
    for (let i = 0; i < 20; i++) expect((await login("salah", ip)).status).toBe(429);
    const after = await env.DB.prepare("SELECT count FROM ratelimit WHERE key = ?").bind(`ip:${ip}`).first();
    expect(after.count).toBe(before.count);
  });
  it("serangan dari banyak IP → kunci global setelah 30 gagal", async () => {
    for (let i = 0; i < 30; i++) expect((await login("salah", freshIp())).status).toBe(401);
    expect((await login(PW, freshIp())).status).toBe(429);
  });
  it("sesi yang sudah ada tetap jalan saat login dikunci global", async () => {
    const cookie = await loggedIn();
    for (let i = 0; i < 30; i++) await login("salah", freshIp());
    expect((await req("/api/emails", { cookie })).status).toBe(200);
  });
  it("jendela kunci berakhir → boleh mencoba lagi", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) await login("salah", ip);
    await env.DB.prepare("UPDATE ratelimit SET reset_at = ? WHERE key = ?").bind(Date.now() - 1, `ip:${ip}`).run();
    expect((await login(PW, ip)).status).toBe(200);
  });
  it("body bukan JSON → 400", async () => {
    const res = await SELF.fetch(BASE + "/api/login", { method: "POST", headers: { Origin: BASE }, body: "password=x" });
    expect(res.status).toBe(400);
  });
});

describe("CSRF / Origin", () => {
  it("POST dari subdomain saudara ditolak 403", async () => {
    const cookie = await loggedIn();
    await addEmail("e1");
    const res = await req("/api/emails/e1/read", { method: "POST", body: { read: true }, cookie, headers: { Origin: "https://studio.example.com" } });
    expect(res.status).toBe(403);
    expect((await env.DB.prepare("SELECT is_read FROM emails WHERE id='e1'").first()).is_read).toBe(0);
  });
  it("Sec-Fetch-Site same-site / cross-site ditolak, same-origin diterima", async () => {
    const cookie = await loggedIn();
    await addEmail("e1");
    for (const site of ["same-site", "cross-site"]) {
      expect((await req("/api/emails/e1", { method: "DELETE", cookie, headers: { Origin: BASE, "Sec-Fetch-Site": site } })).status).toBe(403);
    }
    expect((await req("/api/emails/e1", { method: "DELETE", cookie, headers: { "Sec-Fetch-Site": "same-origin" } })).status).toBe(200);
  });
  it("login lintas situs ditolak", async () => {
    const res = await req("/api/login", { method: "POST", body: { password: PW }, headers: { Origin: "https://evil.example" } });
    expect(res.status).toBe(403);
  });
});

describe("ganti password", () => {
  const change = (cookie, body, ip = freshIp()) => req("/api/password", { method: "POST", body, cookie, ip });
  it("validasi: kosong, pendek, konfirmasi beda, sama dengan lama → 400 tanpa menyentuh limiter", async () => {
    const cookie = await loggedIn();
    const ip = freshIp();
    for (const body of [
      {},
      { current: PW, next: "pendek", confirm: "pendek" },
      { current: PW, next: "password-baru-panjang", confirm: "password-baru-panjanx" },
      { current: PW, next: PW, confirm: PW },
      { current: PW, next: "x".repeat(257), confirm: "x".repeat(257) }
    ]) expect((await change(cookie, body, ip)).status).toBe(400);
    expect(await env.DB.prepare("SELECT COUNT(*) c FROM ratelimit").first()).toEqual({ c: 0 });
  });
  it("password saat ini salah → 401 dan dihitung limiter; ke-6 → 429", async () => {
    const cookie = await loggedIn();
    const ip = freshIp();
    const bad = { current: "tebakan", next: "password-baru-panjang", confirm: "password-baru-panjang" };
    for (let i = 0; i < 5; i++) {
      const r = await change(cookie, bad, ip);
      expect(r.status).toBe(401);
      expect((await r.json()).error).toBe("Password saat ini salah.");
    }
    expect((await change(cookie, { ...bad, current: PW }, ip)).status).toBe(429);
  });
  it("sukses: hash PBKDF2 tersimpan, sesi lain mati, perangkat ini tetap masuk, password lama tak berlaku", async () => {
    const other = await loggedIn();
    const mine = await loggedIn();
    const NEW = "kalimat panjang baru 2026";
    const res = await change(mine, { current: PW, next: NEW, confirm: NEW });
    expect(res.status).toBe(200);
    const fresh = cookieOf(res);
    const s = Object.fromEntries((await env.DB.prepare("SELECT key, value FROM settings").all()).results.map((r) => [r.key, r.value]));
    expect(s.pw_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(s.pw_salt).toMatch(/^[0-9a-f]{32}$/);
    expect(s.pw_iter).toBe("30000");
    expect(JSON.stringify(s)).not.toContain(NEW);
    expect((await req("/api/emails", { cookie: other })).status).toBe(401);
    expect((await req("/api/emails", { cookie: mine })).status).toBe(401);
    expect((await req("/api/emails", { cookie: fresh })).status).toBe(200);
    expect((await login(PW)).status).toBe(401);
    expect((await login(NEW)).status).toBe(200);
  });
  it("bisa diganti dua kali berturut-turut", async () => {
    let cookie = await loggedIn();
    const A = "password-kedua-aman", B = "password-ketiga-aman";
    let r = await change(cookie, { current: PW, next: A, confirm: A });
    expect(r.status).toBe(200);
    cookie = cookieOf(r);
    r = await change(cookie, { current: A, next: B, confirm: B });
    expect(r.status).toBe(200);
    expect((await login(A)).status).toBe(401);
    expect((await login(B)).status).toBe(200);
  });
  it("tidak bisa lewat API key", async () => {
    const res = await req("/api/password", { method: "POST", body: { current: PW, next: "password-baru-panjang", confirm: "password-baru-panjang" }, headers: { Authorization: `Bearer ${KEY}` } });
    expect(res.status).toBe(403);
  });
  it("pemulihan: hapus hash di D1 → password awal (secret) berlaku lagi", async () => {
    const cookie = await loggedIn();
    const NEW = "password-baru-panjang";
    await change(cookie, { current: PW, next: NEW, confirm: NEW });
    await env.DB.prepare("DELETE FROM settings WHERE key IN ('pw_hash','pw_salt','pw_iter')").run();
    expect((await login(PW)).status).toBe(200);
  });
});

describe("keluar dari semua perangkat", () => {
  it("semua cookie lama mati", async () => {
    const a = await loggedIn();
    const b = await loggedIn();
    expect((await req("/api/logout-all", { method: "POST", body: {}, cookie: a })).status).toBe(200);
    expect((await req("/api/emails", { cookie: a })).status).toBe(401);
    expect((await req("/api/emails", { cookie: b })).status).toBe(401);
    expect((await login(PW)).status).toBe(200);
  });
});

describe("API key", () => {
  it("key benar → data lengkap seperti versi lama (kompatibel)", async () => {
    await addEmail("e1");
    const res = await req("/api/emails", { headers: { Authorization: `Bearer ${KEY}` } });
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.emails[0].html_body).toBe("<p>isi html</p>");
    expect(j.emails[0].text_body).toBe("isi teks");
    expect((await req("/api/emails", { headers: { "X-Api-Key": KEY } })).status).toBe(200);
  });
  it("key salah 5× → IP itu terkunci, IP lain dengan key benar tetap jalan", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) expect((await req("/api/emails", { ip, headers: { Authorization: "Bearer salah" } })).status).toBe(401);
    expect((await req("/api/emails", { ip, headers: { Authorization: `Bearer ${KEY}` } })).status).toBe(429);
    expect((await req("/api/emails", { ip: freshIp(), headers: { Authorization: `Bearer ${KEY}` } })).status).toBe(200);
  });
});

describe("hemat kuota & ketahanan", () => {
  it("fields=summary tidak mengirim isi email", async () => {
    const cookie = await loggedIn();
    await addEmail("e1");
    const j = await (await req("/api/emails?fields=summary", { cookie })).json();
    expect(j.emails[0].subject).toBe("Subjek");
    expect("html_body" in j.emails[0]).toBe(false);
    expect("text_body" in j.emails[0]).toBe(false);
    expect(j.total).toBe(1);
  });
  it("/api/poll memberi email terbaru & jumlah belum dibaca", async () => {
    const cookie = await loggedIn();
    await addEmail("e1", { createdAt: "2026-11-01T00:00:00.000Z" });
    await addEmail("e2", { createdAt: "2026-11-02T00:00:00.000Z", read: 1 });
    expect(await (await req("/api/poll", { cookie })).json()).toEqual({ latest: "2026-11-02T00:00:00.000Z", unread: 1 });
  });
  it("query list & poll memakai index tanpa TEMP B-TREE", async () => {
    const plan = async (sql) => (await env.DB.prepare("EXPLAIN QUERY PLAN " + sql).all()).results.map((r) => r.detail).join(" | ");
    const list = await plan("SELECT id FROM emails ORDER BY created_at DESC, id DESC LIMIT 50 OFFSET 0");
    expect(list).toContain("idx_emails_created_id");
    expect(list).not.toContain("TEMP B-TREE");
    expect(await plan("SELECT MAX(created_at) AS m FROM emails")).toContain("idx_emails_created_id");
    expect(await plan("SELECT COUNT(*) AS c FROM emails WHERE is_read = 0")).toContain("idx_emails_unread");
  });
  it("id email rusak → 400, bukan crash", async () => {
    const cookie = await loggedIn();
    expect((await req("/api/emails/%E0%A4%A", { cookie })).status).toBe(400);
    expect((await req("/api/emails/%E0%A4%A/read", { method: "POST", body: {}, cookie })).status).toBe(400);
  });
  it("route tak dikenal → 404 JSON", async () => {
    expect((await SELF.fetch(BASE + "/admin")).status).toBe(404);
  });
});

describe("cron retensi", () => {
  it("hapus email > 30 hari & baris limiter kedaluwarsa, simpan sisanya", async () => {
    await addEmail("lama", { createdAt: new Date(Date.now() - 31 * 864e5).toISOString() });
    await addEmail("baru", { createdAt: new Date(Date.now() - 29 * 864e5).toISOString() });
    await env.DB.batch([
      env.DB.prepare("INSERT INTO ratelimit VALUES ('ip:old', 5, ?)").bind(Date.now() - 1000),
      env.DB.prepare("INSERT INTO ratelimit VALUES ('ip:new', 5, ?)").bind(Date.now() + 60000)
    ]);
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: "17 20 * * *" }), env, ctx);
    await waitOnExecutionContext(ctx);
    expect((await env.DB.prepare("SELECT id FROM emails").all()).results.map((r) => r.id)).toEqual(["baru"]);
    expect((await env.DB.prepare("SELECT key FROM ratelimit").all()).results.map((r) => r.key)).toEqual(["ip:new"]);
  });
});

describe("email masuk tetap tersimpan (regresi)", () => {
  it("handler email menyimpan pesan MIME sungguhan", async () => {
    const raw = [
      "From: Google <no-reply@accounts.google.com>",
      "To: acak123@example.com",
      "Subject: Kode verifikasi",
      "Date: Sun, 29 Nov 2026 10:00:00 +0000",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "Kode kamu 482915. Atau klik https://example.com/verify?t=1"
    ].join("\r\n");
    const bytes = new TextEncoder().encode(raw);
    let rejected = null;
    const message = {
      from: "no-reply@accounts.google.com",
      to: "acak123@example.com",
      raw: new Response(bytes).body,
      rawSize: bytes.length,
      headers: new Headers(),
      setReject: (r) => { rejected = r; }
    };
    await worker.email(message, env, createExecutionContext());
    expect(rejected).toBe(null);
    const row = await env.DB.prepare("SELECT subject, to_addr, text_body, is_read FROM emails").first();
    expect(row.subject).toBe("Kode verifikasi");
    expect(row.to_addr).toBe("acak123@example.com");
    expect(row.text_body).toContain("482915");
    expect(row.is_read).toBe(0);
  });
});

async function deliver(to) {
  const raw = `From: Spammer <s@spam.example>\r\nTo: ${to}\r\nSubject: Halo\r\nContent-Type: text/plain\r\n\r\nisi`;
  const bytes = new TextEncoder().encode(raw);
  let rejected = null;
  await worker.email({ from: "s@spam.example", to, raw: new Response(bytes).body, rawSize: bytes.length, headers: new Headers(), setReject: (r) => { rejected = r; } }, env, createExecutionContext());
  return rejected;
}
const emailCount = async () => (await env.DB.prepare("SELECT COUNT(*) c FROM emails").first()).c;

describe("alamat penerima (allowlist)", () => {
  const D = "example.com";
  const allow = (cookie, local) => req("/api/allowlist", { method: "POST", body: { local }, cookie });
  const mode = (cookie, only) => req("/api/allowlist/mode", { method: "POST", body: { only }, cookie });
  it("mode mati (default) → semua alamat diterima seperti sebelumnya", async () => {
    expect(await deliver(`acak-${Date.now()}@${D}`)).toBe(null);
    expect(await emailCount()).toBe(1);
  });
  it("mode aktif → alamat asing ditolak TANPA menulis ke D1", async () => {
    const cookie = await loggedIn();
    expect((await mode(cookie, true)).status).toBe(200);
    expect(await deliver(`mifgc0aiia@${D}`)).toBe("Alamat tujuan tidak dikenal.");
    expect(await emailCount()).toBe(0);
  });
  it("mode aktif → alamat terdaftar, alamat utama, +tag, dan huruf besar tetap diterima", async () => {
    const cookie = await loggedIn();
    await mode(cookie, true);
    expect((await allow(cookie, "acak123")).status).toBe(200);
    expect(await deliver(`acak123@${D}`)).toBe(null);
    expect(await deliver(`ACAK123+netflix@${D}`)).toBe(null);
    expect(await deliver(`utama@${D}`)).toBe(null);
    expect(await deliver(`utama+apa@${D}`)).toBe(null);
    expect(await emailCount()).toBe(4);
  });
  it("hapus alamat → email ke alamat itu ditolak lagi", async () => {
    const cookie = await loggedIn();
    await mode(cookie, true);
    await allow(cookie, "dmarc");
    const r = await req(`/api/allowlist/${encodeURIComponent("dmarc@" + D)}`, { method: "DELETE", cookie });
    expect(r.status).toBe(200);
    expect((await r.json()).addresses).toEqual([]);
    expect(await deliver(`dmarc@${D}`)).toBe("Alamat tujuan tidak dikenal.");
  });
  it("validasi input alamat", async () => {
    const cookie = await loggedIn();
    for (const bad of ["", "ada spasi", "../x", "x@gmail.com", "-awal", "akhir.", "dua..titik", "a+b", "x".repeat(65), 123, null]) {
      expect((await allow(cookie, bad)).status).toBe(400);
    }
    const ok = await allow(cookie, "Promo.Toko_1@EXAMPLE.COM");
    expect(ok.status).toBe(200);
    expect((await ok.json()).addresses.map((a) => a.addr)).toEqual([`promo.toko_1@${D}`]);
    expect((await allow(cookie, "promo.toko_1")).status).toBe(200);
    expect((await env.DB.prepare("SELECT COUNT(*) c FROM addresses").first()).c).toBe(1);
    expect((await mode(cookie, "ya")).status).toBe(400);
  });
  it("daftar 'belum terdaftar' berisi alamat yang pernah menerima email, tanpa alamat utama/terdaftar", async () => {
    const cookie = await loggedIn();
    await deliver(`acak123@${D}`);
    await deliver(`acak123@${D}`);
    await deliver(`mifgc0aiia@${D}`);
    await deliver(`utama@${D}`);
    await allow(cookie, "mifgc0aiia");
    const j = await (await req("/api/allowlist", { cookie })).json();
    expect(j.only).toBe(false);
    expect(j.main).toBe(`utama@${D}`);
    expect(j.unlisted).toEqual([{ addr: `acak123@${D}`, count: 2 }]);
  });
  it("tidak bisa diubah dari situs lain", async () => {
    const cookie = await loggedIn();
    expect((await req("/api/allowlist/mode", { method: "POST", body: { only: false }, cookie, headers: { Origin: "https://evil.example" } })).status).toBe(403);
  });
});

describe("tombol Acak", () => {
  it("nama acak selalu lolos validasi server dan cukup beragam", async () => {
    const html = await (await SELF.fetch(BASE + "/")).text();
    expect(html).toContain('id="addrRandom"');
    const src = html.match(/function randomLocal\(\) \{[\s\S]*?\n\}/)[0];
    const randomLocal = new Function(src + "; return randomLocal;")();
    const cookie = await loggedIn();
    const seen = new Set();
    for (let i = 0; i < 300; i++) {
      const name = randomLocal();
      expect(name).toMatch(/^[a-km-np-z][a-km-np-z2-9]{9}$/);
      seen.add(name);
    }
    expect(seen.size).toBe(300);
    for (const name of [...seen].slice(0, 5)) expect((await req("/api/allowlist", { method: "POST", body: { local: name }, cookie })).status).toBe(200);
  });
});
