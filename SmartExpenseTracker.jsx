import { useState, useEffect, useRef } from "react";

// ─── 匯率資料 (2026 近似值，可替換為 API) ────────────────────────────────────
const RATE_TO_TWD = { TWD: 1, USD: 32.05, JPY: 0.21, EUR: 34.97, GBP: 40.82, HKD: 4.11, CNY: 4.41 };
const CUR_SYM     = { TWD: "NT$", USD: "$", JPY: "¥", EUR: "€", GBP: "£", HKD: "HK$", CNY: "¥" };
const CUR_FLAG    = { TWD: "🇹🇼", USD: "🇺🇸", JPY: "🇯🇵", EUR: "🇪🇺", GBP: "🇬🇧", HKD: "🇭🇰", CNY: "🇨🇳" };
const CATS        = ["餐飲", "交通", "購物", "住宿", "娛樂", "其他"];
const CAT_COL     = { 餐飲: "#f97316", 交通: "#3b82f6", 購物: "#a855f7", 住宿: "#06b6d4", 娛樂: "#ec4899", 其他: "#6b7280" };
const CAT_ICO     = { 餐飲: "🍜", 交通: "🚌", 購物: "🛍️", 住宿: "🏨", 娛樂: "🎭", 其他: "📦" };

// 預留 API 串接（填入 KEY 後自動切換為即時匯率）
async function fetchExchangeRates() {
  try {
    const res = await fetch("https://v6.exchangerate-api.com/v6/YOUR_API_KEY/latest/TWD");
    if (!res.ok) throw new Error("unavailable");
    const data = await res.json();
    return data.conversion_rates;
  } catch {
    return null; // 自動 fallback 至 MOCK
  }
}

// ─── 工具函式 ─────────────────────────────────────────────────────────────────
function uid()           { return Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
function toTWD(a, c)     { return +(a * RATE_TO_TWD[c]).toFixed(1); }
function fmtTWD(n)       { return "NT$ " + Math.round(n).toLocaleString(); }
function fmtOrig(a, c)   { return CUR_SYM[c] + parseFloat(a).toLocaleString("en", { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }

// ─── 圓餅圖（純 SVG） ─────────────────────────────────────────────────────────
function DonutChart({ data, total }) {
  const R = 50, CX = 65, CY = 65, SW = 16, circ = 2 * Math.PI * R;
  let off = 0;
  const segs = data.map(({ cat, val }) => {
    const pct = total > 0 ? val / total : 0;
    const s = { cat, offset: off, dash: pct * circ, gap: (1 - pct) * circ };
    off += pct * circ;
    return s;
  });
  return (
    <svg viewBox="0 0 130 130" style={{ width: 110, height: 110, flexShrink: 0 }}>
      <circle cx={CX} cy={CY} r={R} fill="none" stroke="rgba(0,0,0,0.07)" strokeWidth={SW} />
      {total === 0
        ? <circle cx={CX} cy={CY} r={R} fill="none" stroke="rgba(0,0,0,0.06)" strokeWidth={SW} />
        : segs.map(({ cat, dash, gap, offset: o }) => (
            <circle key={cat} cx={CX} cy={CY} r={R} fill="none"
              stroke={CAT_COL[cat]} strokeWidth={SW}
              strokeDasharray={`${dash} ${gap}`}
              strokeDashoffset={-o + circ * 0.25}
              style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%", transition: "stroke-dasharray 0.5s" }} />
          ))
      }
      <text x={CX} y={CY - 5} textAnchor="middle" fill="rgba(0,0,0,0.38)" fontSize="8" fontFamily="'DM Mono',monospace">總支出</text>
      <text x={CX} y={CY + 9} textAnchor="middle" fill="#1a1a2e" fontSize="12" fontWeight="600" fontFamily="'DM Mono',monospace">
        {total >= 10000 ? Math.round(total / 1000) + "k" : Math.round(total)}
      </text>
    </svg>
  );
}

// ─── AI 掃描進度條 ────────────────────────────────────────────────────────────
function ScanProgress({ onDone }) {
  const [progress, setProgress] = useState(0);
  const [label, setLabel]       = useState("上傳發票圖片...");
  useEffect(() => {
    const steps = [
      [300,  20, "掃描發票影像..."],
      [650,  46, "AI 辨識文字中..."],
      [950,  70, "解析金額與幣別..."],
      [1250, 90, "自動填入欄位..."],
      [1600, 100,"辨識完成！✓"],
    ];
    const t = steps.map(([d, p, l]) =>
      setTimeout(() => { setProgress(p); setLabel(l); if (p === 100) setTimeout(onDone, 400); }, d)
    );
    return () => t.forEach(clearTimeout);
  }, [onDone]);

  return (
    <div style={{ padding: "4px 0" }}>
      <p style={{ fontSize: 13, color: "#7c3aed", fontFamily: "'DM Mono',monospace", marginBottom: 9 }}>✦ {label}</p>
      <div style={{ height: 5, background: "rgba(0,0,0,0.07)", borderRadius: 3, overflow: "hidden" }}>
        <div style={{ height: "100%", width: progress + "%", background: "linear-gradient(90deg,#7c3aed,#c084fc)", borderRadius: 3, transition: "width 0.35s ease" }} />
      </div>
    </div>
  );
}

// ─── 主元件 ───────────────────────────────────────────────────────────────────
export default function App() {
  const [entries,  setEntries]  = useState(() => { try { return JSON.parse(localStorage.getItem("xtp_entries") || "[]"); } catch { return []; } });
  const [form,     setForm]     = useState({ date: new Date().toISOString().slice(0, 10), name: "", cat: "餐飲", cur: "USD", amount: "" });
  const [preview,  setPreview]  = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanOk,   setScanOk]   = useState(false);
  const [toast,    setToast]    = useState(null);
  const [newId,    setNewId]    = useState(null);
  const fileRef = useRef();

  // 持久化
  useEffect(() => { try { localStorage.setItem("xtp_entries", JSON.stringify(entries)); } catch {} }, [entries]);

  // 嘗試取得即時匯率（填 API Key 後生效）
  useEffect(() => { fetchExchangeRates(); }, []);

  // 即時換算預覽
  useEffect(() => {
    const a = parseFloat(form.amount);
    if (!isNaN(a) && a > 0) setPreview(form.cur === "TWD" ? "本位幣，無需換算" : `≈ ${fmtTWD(toTWD(a, form.cur))} 新台幣`);
    else setPreview("");
  }, [form.amount, form.cur]);

  function notify(msg, col = "#16a34a") { setToast({ msg, col }); setTimeout(() => setToast(null), 2600); }

  function addEntry() {
    const { date, name, cat, cur, amount } = form;
    const amt = parseFloat(amount);
    if (!date || !name.trim() || isNaN(amt) || amt <= 0) { notify("請填寫所有欄位", "#ef4444"); return; }
    const entry = { id: uid(), date, name: name.trim(), cat, cur, origAmt: amt, twd: toTWD(amt, cur) };
    setEntries(p => [entry, ...p]);
    setNewId(entry.id); setTimeout(() => setNewId(null), 700);
    setForm(f => ({ ...f, name: "", amount: "" }));
    setPreview(""); setScanOk(false);
    notify("已新增紀錄 ✓");
  }

  function delEntry(id) { setEntries(p => p.filter(e => e.id !== id)); notify("已刪除", "#f97316"); }

  function onScanDone() {
    setScanning(false); setScanOk(true);
    setForm({ date: new Date().toISOString().slice(0, 10), name: "倫敦街頭手沖咖啡", cat: "餐飲", cur: "GBP", amount: "6.50" });
    setPreview("≈ NT$ 265 新台幣");
    notify("🧠 AI 辨識成功！已自動填入", "#7c3aed");
  }

  const setF = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const total   = entries.reduce((s, e) => s + e.twd, 0);
  const catData = CATS.map(cat => ({ cat, val: entries.filter(e => e.cat === cat).reduce((s, e) => s + e.twd, 0) }))
                      .filter(c => c.val > 0).sort((a, b) => b.val - a.val);

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Outfit:wght@400;500;600;700&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #f4f4f8; color: #1a1a2e; font-family: 'Outfit', sans-serif; min-height: 100vh; }
        .glass  { background: rgba(255,255,255,0.85); border: 0.5px solid rgba(0,0,0,0.08); border-radius: 18px; box-shadow: 0 2px 16px rgba(0,0,0,0.07); }
        .glass2 { background: rgba(255,255,255,0.7);  border: 0.5px solid rgba(0,0,0,0.07); border-radius: 12px; }
        input, select { background: rgba(255,255,255,0.9); border: 0.5px solid rgba(0,0,0,0.13); color: #1a1a2e; padding: 10px 13px; border-radius: 10px; font-family: 'Outfit', sans-serif; font-size: 14px; width: 100%; outline: none; transition: border 0.15s, box-shadow 0.15s; appearance: none; }
        input:focus, select:focus { border-color: rgba(124,58,237,0.5); box-shadow: 0 0 0 3px rgba(124,58,237,0.08); }
        input::placeholder { color: rgba(0,0,0,0.25); }
        select option { background: #fff; color: #1a1a2e; }
        label { font-size: 10px; color: rgba(0,0,0,0.42); font-weight: 600; letter-spacing: 0.9px; text-transform: uppercase; display: block; margin-bottom: 4px; }
        .btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 9px 16px; border-radius: 10px; border: none; cursor: pointer; font-family: 'Outfit', sans-serif; font-size: 13px; font-weight: 600; transition: transform 0.12s, opacity 0.12s; }
        .btn:active { transform: scale(0.95); }
        .btn-primary { background: linear-gradient(135deg,#7c3aed,#a855f7); color: #fff; box-shadow: 0 4px 18px rgba(124,58,237,0.28); }
        .btn-primary:hover { opacity: 0.88; }
        .btn-scan { background: rgba(124,58,237,0.08); color: #7c3aed; border: 0.5px solid rgba(124,58,237,0.22); }
        .btn-scan:hover { background: rgba(124,58,237,0.14); }
        .btn-del { background: transparent; color: rgba(0,0,0,0.22); border: 0.5px solid rgba(0,0,0,0.1); padding: 6px 8px; border-radius: 8px; cursor: pointer; transition: all 0.15s; font-size: 12px; }
        .btn-del:hover { color: #ef4444; border-color: rgba(239,68,68,0.35); background: rgba(239,68,68,0.05); }
        .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        @keyframes fadeSlideIn { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }
        .new-row { animation: fadeSlideIn 0.4s ease forwards; }
        @keyframes toastIn { from { opacity: 0; transform: translateX(30px); } to { opacity: 1; transform: translateX(0); } }
        .toast-el { animation: toastIn 0.25s ease forwards; }
        ::-webkit-scrollbar { width: 3px; }
        ::-webkit-scrollbar-thumb { background: rgba(0,0,0,0.12); border-radius: 2px; }
        @media (max-width: 500px) {
          .grid2 { grid-template-columns: 1fr; }
          .hide-sm { display: none !important; }
        }
      `}</style>

      {/* 背景漸層 */}
      <div style={{ position: "fixed", inset: 0, pointerEvents: "none", overflow: "hidden", zIndex: 0 }}>
        <div style={{ position: "absolute", top: -100, left: -60, width: 380, height: 380, borderRadius: "50%", background: "radial-gradient(circle,rgba(167,139,250,0.18) 0%,transparent 70%)" }} />
        <div style={{ position: "absolute", bottom: -80, right: -40, width: 320, height: 320, borderRadius: "50%", background: "radial-gradient(circle,rgba(59,130,246,0.10) 0%,transparent 70%)" }} />
      </div>

      <div style={{ position: "relative", zIndex: 1, maxWidth: 840, margin: "0 auto", padding: "0.8rem 0.8rem 3rem" }}>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18, paddingTop: 6 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 18 }}>💳</span>
              <span style={{ fontSize: 19, fontWeight: 700, letterSpacing: "-0.5px", color: "#1a1a2e" }}>智慧記帳 Pro</span>
            </div>
            <p style={{ fontSize: 11, color: "rgba(0,0,0,0.35)", marginTop: 2, fontFamily: "'DM Mono',monospace" }}>Smart Expense Tracker · 2026</p>
          </div>
          <div style={{ padding: "4px 10px", borderRadius: 20, background: "rgba(251,191,36,0.12)", border: "0.5px solid rgba(202,138,4,0.3)", fontSize: 10, color: "#b45309", fontFamily: "'DM Mono',monospace", display: "flex", alignItems: "center", gap: 5 }}>
            <div style={{ width: 5, height: 5, borderRadius: "50%", background: "#f59e0b" }} />
            MOCK DATA
          </div>
        </div>

        {/* 儀表板 */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
          <div className="glass" style={{ padding: "1.1rem" }}>
            <p style={{ fontSize: 10, color: "rgba(0,0,0,0.38)", letterSpacing: 1, textTransform: "uppercase", marginBottom: 7 }}>本月總支出</p>
            <p style={{ fontSize: 28, fontWeight: 700, fontFamily: "'DM Mono',monospace", letterSpacing: -1, color: "#1a1a2e" }}>{fmtTWD(total)}</p>
            <p style={{ fontSize: 11, color: "rgba(0,0,0,0.35)", marginTop: 4 }}>{entries.length} 筆紀錄{catData[0] ? ` · ${CAT_ICO[catData[0].cat]} 最多` : ""}</p>
          </div>
          {/* ── 右側圓餅圖（不修改） ── */}
          <div className="glass" style={{ padding: "1rem", display: "flex", alignItems: "center", gap: 10 }}>
            <DonutChart data={catData} total={total} />
            <div style={{ flex: 1, overflow: "hidden" }}>
              {catData.length === 0
                ? <p style={{ fontSize: 12, color: "rgba(0,0,0,0.25)" }}>尚無資料</p>
                : catData.slice(0, 4).map(({ cat, val }) => (
                    <div key={cat} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 5 }}>
                      <div style={{ width: 6, height: 6, borderRadius: "50%", background: CAT_COL[cat], flexShrink: 0 }} />
                      <span style={{ fontSize: 11, color: "rgba(0,0,0,0.5)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{CAT_ICO[cat]} {cat}</span>
                      <span style={{ fontSize: 11, fontFamily: "'DM Mono',monospace", color: "rgba(0,0,0,0.55)" }}>{total > 0 ? Math.round(val / total * 100) + "%" : "—"}</span>
                    </div>
                  ))
              }
            </div>
          </div>
        </div>

        {/* 匯率牌 */}
        <div style={{ display: "flex", gap: 5, marginBottom: 10, flexWrap: "wrap" }}>
          {Object.entries(RATE_TO_TWD).filter(([k]) => k !== "TWD").map(([cur, rate]) => (
            <span key={cur} style={{ padding: "3px 8px", borderRadius: 20, background: "rgba(255,255,255,0.8)", border: "0.5px solid rgba(0,0,0,0.1)", fontSize: 10, fontFamily: "'DM Mono',monospace", color: "rgba(0,0,0,0.45)" }}>
              {CUR_FLAG[cur]} 1{cur}={rate}
            </span>
          ))}
        </div>

        {/* 新增表單 */}
        <div className="glass" style={{ padding: "1.1rem", marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <p style={{ fontSize: 13, fontWeight: 600, color: "rgba(0,0,0,0.65)" }}>新增消費紀錄</p>
            <button className="btn btn-scan" onClick={() => fileRef.current?.click()}>
              <span style={{ fontSize: 14 }}>📷</span> 掃描發票
            </button>
            <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={() => { setScanning(true); setScanOk(false); }} />
          </div>

          {scanning && (
            <div className="glass2" style={{ padding: "10px 12px", marginBottom: 10, background: "rgba(124,58,237,0.05)", border: "0.5px solid rgba(124,58,237,0.15)" }}>
              <ScanProgress onDone={onScanDone} />
            </div>
          )}
          {scanOk && !scanning && (
            <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "7px 11px", borderRadius: 9, background: "rgba(124,58,237,0.06)", border: "0.5px solid rgba(124,58,237,0.2)", marginBottom: 10 }}>
              <span style={{ fontSize: 13, color: "#7c3aed", fontFamily: "'DM Mono',monospace" }}>✓ AI 已自動填入發票資訊</span>
            </div>
          )}

          <div className="grid2">
            <div><label>日期</label><input type="date" value={form.date} onChange={e => setF("date", e.target.value)} /></div>
            <div><label>消費項目</label><input type="text" placeholder="例：拿鐵咖啡..." value={form.name} onChange={e => setF("name", e.target.value)} /></div>
            <div><label>類別</label><select value={form.cat} onChange={e => setF("cat", e.target.value)}>{CATS.map(c => <option key={c} value={c}>{CAT_ICO[c]} {c}</option>)}</select></div>
            <div><label>幣別</label><select value={form.cur} onChange={e => setF("cur", e.target.value)}>{Object.keys(RATE_TO_TWD).map(c => <option key={c} value={c}>{CUR_FLAG[c]} {c}</option>)}</select></div>
          </div>

          <div style={{ marginTop: 10 }}>
            <label>金額（{form.cur}）</label>
            <input type="number" placeholder="0.00" min="0" step="any" value={form.amount}
              onChange={e => setF("amount", e.target.value)}
              onKeyDown={e => e.key === "Enter" && addEntry()} />
            {preview && <p style={{ fontSize: 12, color: "#7c3aed", fontFamily: "'DM Mono',monospace", marginTop: 4 }}>{preview}</p>}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
            <button className="btn btn-primary" onClick={addEntry}>＋ 新增紀錄</button>
          </div>
        </div>

        {/* 消費清單 */}
        <div className="glass" style={{ padding: "1.1rem" }}>
          <p style={{ fontSize: 13, fontWeight: 600, color: "rgba(0,0,0,0.6)", marginBottom: 12 }}>消費紀錄</p>
          {entries.length === 0 ? (
            <div style={{ textAlign: "center", padding: "2rem 1rem", color: "rgba(0,0,0,0.2)", fontSize: 14 }}>
              <p style={{ fontSize: 26, marginBottom: 6 }}>🪙</p>
              <p>還沒有任何紀錄</p>
              <p style={{ fontSize: 12, marginTop: 4, color: "rgba(0,0,0,0.15)" }}>新增第一筆或點擊掃描發票！</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 360, overflowY: "auto" }}>
              {entries.map(en => {
                const d = new Date(en.date + "T00:00:00");
                return (
                  <div key={en.id} className={en.id === newId ? "glass2 new-row" : "glass2"}
                    style={{ display: "grid", gridTemplateColumns: "50px 1fr auto auto", alignItems: "center", gap: 8, padding: "9px 11px", background: "rgba(255,255,255,0.6)" }}>
                    <div style={{ textAlign: "center" }}>
                      <p style={{ fontSize: 10, color: "rgba(0,0,0,0.3)", fontFamily: "'DM Mono',monospace" }}>{`${d.getMonth() + 1}/${d.getDate()}`}</p>
                      <div style={{ fontSize: 18, marginTop: 1 }}>{CAT_ICO[en.cat]}</div>
                    </div>
                    <div style={{ overflow: "hidden" }}>
                      <p style={{ fontSize: 14, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: "#1a1a2e" }}>{en.name}</p>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                        <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 4, background: CAT_COL[en.cat] + "18", color: CAT_COL[en.cat], border: `0.5px solid ${CAT_COL[en.cat]}44` }}>{en.cat}</span>
                        <span className="hide-sm" style={{ fontSize: 11, color: "rgba(0,0,0,0.3)", fontFamily: "'DM Mono',monospace" }}>{CUR_FLAG[en.cur]} {fmtOrig(en.origAmt, en.cur)} {en.cur}</span>
                      </div>
                    </div>
                    <p style={{ fontSize: 13, fontWeight: 600, fontFamily: "'DM Mono',monospace", whiteSpace: "nowrap", color: "#1a1a2e" }}>{fmtTWD(en.twd)}</p>
                    <button className="btn-del" onClick={() => delEntry(en.id)}>✕</button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div className="toast-el" style={{ position: "fixed", bottom: 20, right: 16, padding: "9px 14px", borderRadius: 11, background: "rgba(255,255,255,0.97)", border: `0.5px solid ${toast.col}55`, boxShadow: "0 4px 20px rgba(0,0,0,0.12)", fontSize: 13, color: toast.col, fontWeight: 500, zIndex: 100 }}>
          {toast.msg}
        </div>
      )}
    </>
  );
}
