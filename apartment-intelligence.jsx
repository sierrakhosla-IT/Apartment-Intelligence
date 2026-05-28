import { useState, useRef, useEffect, useCallback } from "react";

// ── Design Tokens ──────────────────────────────────────────
const C = {
  bg: "#F9F8F4", white: "#FFFFFF", alt: "#F3F2EE",
  lav: "#8B82D6", lavSoft: "#EDEAF9", lavMid: "#C2BCE9", lavDeep: "#6961C0",
  lime: "#BAD96C", limeSoft: "#EEF5CF", limeDark: "#2A3D00",
  ink: "#18181C", mid: "#4A4A54", muted: "#9A9AA6",
  line: "#E6E5EC", lineSoft: "#F3F2F8",
  em: "#30C863", emSoft: "#E6F9ED",
  gold: "#F5A020", goldSoft: "#FFF4E0",
  rose: "#F43F3F", roseSoft: "#FEF0F0",
  amber: "#E8960A", amberSoft: "#FFF8E6",
};

const FONTS = "https://fonts.googleapis.com/css2?family=DM+Serif+Display:ital@0;1&family=Plus+Jakarta+Sans:wght@300;400;500;600;700&display=swap";

// ── Utilities ──────────────────────────────────────────────
const fmt = (n) => (n != null && !isNaN(n) && n > 0) ? `$${Math.round(n).toLocaleString()}` : "—";
const num = (v) => parseFloat(v) || 0;

const fitConfig = (fit) => ({
  "Strong Fit": { color: C.em, bg: C.emSoft, dot: C.em },
  "Moderate Fit": { color: C.gold, bg: C.goldSoft, dot: C.gold },
  "Tight Fit": { color: C.rose, bg: C.roseSoft, dot: C.rose },
}[fit] || { color: C.muted, bg: C.lineSoft, dot: C.muted });

const tourConfig = (rec) => ({
  "Tour Recommended": { color: C.em, bg: C.emSoft },
  "Worth Verifying": { color: C.gold, bg: C.goldSoft },
  "Probably Skip": { color: C.rose, bg: C.roseSoft },
}[rec] || { color: C.muted, bg: C.lineSoft });

const bufferConfig = (buf) => {
  if (buf == null) return { color: C.muted, bg: C.lineSoft };
  if (buf >= 400) return { color: C.em, bg: C.emSoft };
  if (buf >= 150) return { color: C.gold, bg: C.goldSoft };
  return { color: C.rose, bg: C.roseSoft };
};

const confConfig = (c) => ({
  "High Confidence":    { color: C.em,    bg: C.emSoft,    label: "High Confidence" },
  "Medium Confidence":  { color: C.gold,  bg: C.goldSoft,  label: "Medium Confidence" },
  "Needs Verification": { color: C.amber, bg: C.amberSoft, label: "Needs Verification" },
}[c] || { color: C.muted, bg: C.lineSoft, label: c });

const computeFit = (yourShare, budget) => {
  if (!budget) return "Moderate Fit";
  const buf = budget - yourShare;
  if (buf >= 400) return "Strong Fit";
  if (buf >= 150) return "Moderate Fit";
  return "Tight Fit";
};

const computeTour = (fit) => ({
  "Strong Fit": "Tour Recommended",
  "Moderate Fit": "Tour Recommended",
  "Tight Fit": "Worth Verifying",
}[fit] || "Worth Verifying");

// ── Main App ────────────────────────────────────────────────
export default function App() {
  const [screen, setScreen] = useState("onboard");
  const [budget, setBudget] = useState("");
  const [splitting, setSplitting] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [imgs, setImgs] = useState([]);
  const [dragOn, setDragOn] = useState(false);
  const [apt, setApt] = useState(null);
  const [saved, setSaved] = useState([]);
  const [saved2Compare, setSaved2Compare] = useState(false);
  const [expandFees, setExpandFees] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editVals, setEditVals] = useState({});
  const fileRef = useRef(null);

  useEffect(() => {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = FONTS;
    document.head.appendChild(l);
    const m = document.createElement("meta");
    m.name = "viewport"; m.content = "width=device-width, initial-scale=1, maximum-scale=1";
    document.head.appendChild(m);
    return () => { try { document.head.removeChild(l); document.head.removeChild(m); } catch(e){} };
  }, []);

  const readImg = (file) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = (e) => {
      const full = e.target.result;
      const [h, d] = full.split(",");
      const type = h.match(/:(.*?);/)[1];
      res({ data: d, type, preview: full });
    };
    r.onerror = rej;
    r.readAsDataURL(file);
  });

  const addFiles = useCallback(async (files) => {
    const valid = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!valid.length) return;
    const parsed = await Promise.all(valid.map(readImg));
    setImgs((prev) => [...prev, ...parsed].slice(0, 4));
  }, []);

  const onDrop = useCallback((e) => { e.preventDefault(); setDragOn(false); addFiles(e.dataTransfer.files); }, [addFiles]);
  const onDragOver = useCallback((e) => { e.preventDefault(); setDragOn(true); }, []);
  const onDragLeave = useCallback(() => setDragOn(false), []);

  const hasInput = pasteText.trim().length > 0 || imgs.length > 0;

  const analyze = async () => {
    if (!hasInput) return;
    setScreen("analyzing");

    try {
      const numBudget = parseFloat(budget) || 0;
      const hasText = pasteText.trim().length > 0;
      const hasImgs = imgs.length > 0;

      const imgContent = imgs.map((i) => ({
        type: "image",
        source: { type: "base64", media_type: i.type, data: i.data },
      }));

      const sourceNote = hasText && hasImgs
        ? "The user pasted apartment text (primary source) AND uploaded screenshots (use for additional context or to fill gaps). Prioritize pasted text."
        : hasText
        ? "The user pasted apartment text. Extract all data from this text."
        : "The user uploaded apartment screenshots. Extract all visible data.";

      const sys = `You are an apartment intelligence assistant. ${sourceNote}

Extract apartment data and return ONLY raw valid JSON — no markdown, no backticks, no explanation.

JSON structure:
{
  "propertyName": string or null,
  "unitNumber": string or null,
  "baseRent": number or null,
  "totalMonthly": number (best estimate — NEVER return 0 if any rent data exists),
  "sqft": number or null,
  "beds": number or null,
  "baths": number or null,
  "availability": string or null,
  "fees": {
    "parking": number (0 if not mentioned or included free),
    "pet": number (0 if not mentioned),
    "internet": number (0 if not mentioned or included free),
    "utilitiesNote": string (describe utility situation clearly — "not stated", "included", "resident pays", etc.),
    "otherFees": [{"name": string, "amount": number}]
  },
  "deposits": {
    "security": number or 0,
    "pet": number or 0,
    "other": number or 0
  },
  "oneTimeFees": {
    "application": number or 0,
    "admin": number or 0,
    "moveIn": number or 0,
    "other": number or 0
  },
  "moveInTotal": number,
  "overallConfidence": "High Confidence" or "Medium Confidence" or "Needs Verification",
  "uncertainFields": [string] (field names that are present but unclear, e.g. ["parking", "utilities"]),
  "missingFields": [string] (readable labels of fields not found, e.g. ["Electric cost estimate", "Internet fee", "Parking details"]),
  "operationalFit": "Strong Fit" or "Moderate Fit" or "Tight Fit",
  "tourRecommendation": "Tour Recommended" or "Worth Verifying" or "Probably Skip",
  "questionsToAsk": [string],
  "thingsToConsider": [string]
}

Rules:
- totalMonthly = baseRent + parking + pet + internet + all other monthly recurring fees
- moveInTotal = totalMonthly + security deposit + pet deposit + application fee + admin fee + moveIn fee + other one-time fees
- Budget: $${numBudget > 0 ? numBudget : "not provided"}. Splitting: ${splitting ? "YES (÷2)" : "NO (solo)"}
- yourShare = splitting ? ceil(totalMonthly/2) : totalMonthly; buffer = budget - yourShare
- operationalFit: Strong if buffer ≥ $400 or (no budget, rent ≤ $1800); Moderate if $150–399; Tight if < $150
- tourRecommendation: Tour Recommended for Strong/Moderate; Worth Verifying for Tight; Probably Skip if clearly over budget
- overallConfidence: High if most fields extracted clearly; Medium if some ambiguity; Needs Verification if significant uncertainty
- uncertainFields: only fields that ARE present but unclear/estimated
- missingFields: standard apartment costs NOT mentioned at all (always check: electric, internet, parking, pet policy, trash, water)
- questionsToAsk: 5–7 specific questions based on gaps and this specific property
- thingsToConsider: 4–5 sharp, property-specific operational notes — never generic
- IMPORTANT: always return your best estimate. Never leave totalMonthly as 0 if any rent data exists.`;

      const userContent = [
        ...imgContent,
        {
          type: "text",
          text: hasText
            ? `Apartment listing information:\n\n${pasteText}\n\nReturn the JSON analysis.`
            : "Analyze these apartment screenshots and return the JSON analysis.",
        },
      ];

      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1200,
          system: sys,
          messages: [{ role: "user", content: userContent }],
        }),
      });

      const data = await res.json();
      const raw = (data.content?.[0]?.text || "").replace(/```json|```/g, "").trim();

      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (parseErr) {
        // Try to extract JSON from response even if surrounded by text
        const match = raw.match(/\{[\s\S]+\}/);
        if (match) parsed = JSON.parse(match[0]);
        else throw parseErr;
      }

      const yourShare = splitting ? Math.ceil((parsed.totalMonthly || 0) / 2) : (parsed.totalMonthly || 0);
      const buffer = numBudget > 0 ? numBudget - yourShare : null;

      const result = {
        id: Date.now(),
        ...parsed,
        yourShare,
        monthlyBuffer: buffer,
        userBudget: numBudget,
        splitting,
        sourceType: hasText && hasImgs ? "text+images" : hasText ? "text" : "images",
        screenshots: imgs.map((i) => i.preview),
        tourStatus: "Not Toured",
        userNotes: "",
        commute: "",
      };

      setApt(result);
      setEditVals({
        baseRent: result.baseRent || 0,
        parking: result.fees?.parking || 0,
        pet: result.fees?.pet || 0,
        internet: result.fees?.internet || 0,
        otherMonthly: (result.fees?.otherFees || []).reduce((s, f) => s + (f.amount || 0), 0),
        security: result.deposits?.security || 0,
        adminFee: result.oneTimeFees?.admin || 0,
        appFee: result.oneTimeFees?.application || 0,
        moveInFee: result.oneTimeFees?.moveIn || 0,
        otherOneTime: result.oneTimeFees?.other || 0,
      });
      setEditMode(false);
      setExpandFees(false);
      setScreen("analysis");

    } catch (e) {
      console.error(e);
      // NEVER fully fail — show a minimal card with what we have + edit prompt
      const fallbackApt = {
        id: Date.now(),
        propertyName: null,
        totalMonthly: 0,
        yourShare: 0,
        monthlyBuffer: null,
        userBudget: parseFloat(budget) || 0,
        splitting,
        overallConfidence: "Needs Verification",
        missingFields: ["All fields — extraction failed. Please edit manually."],
        uncertainFields: [],
        operationalFit: null,
        tourRecommendation: null,
        questionsToAsk: [],
        thingsToConsider: [],
        sourceType: imgs.length > 0 ? "images" : "text",
        screenshots: imgs.map((i) => i.preview),
        tourStatus: "Not Toured",
        userNotes: "",
        commute: "",
        parseError: true,
      };
      setApt(fallbackApt);
      setEditVals({ baseRent: 0, parking: 0, pet: 0, internet: 0, otherMonthly: 0, security: 0, adminFee: 0, appFee: 0, moveInFee: 0, otherOneTime: 0 });
      setEditMode(true); // auto-open edit panel on failure
      setScreen("analysis");
    }
  };

  const applyEdits = () => {
    if (!apt) return;
    const totalMonthly = num(editVals.baseRent) + num(editVals.parking) + num(editVals.pet) + num(editVals.internet) + num(editVals.otherMonthly);
    const moveInTotal = totalMonthly + num(editVals.security) + num(editVals.adminFee) + num(editVals.appFee) + num(editVals.moveInFee) + num(editVals.otherOneTime);
    const yourShare = apt.splitting ? Math.ceil(totalMonthly / 2) : totalMonthly;
    const buffer = apt.userBudget > 0 ? apt.userBudget - yourShare : null;
    const fit = computeFit(yourShare, apt.userBudget);
    const tour = apt.tourRecommendation || computeTour(fit);

    setApt((prev) => ({
      ...prev,
      baseRent: num(editVals.baseRent),
      totalMonthly, moveInTotal, yourShare, monthlyBuffer: buffer,
      operationalFit: fit, tourRecommendation: tour,
      overallConfidence: prev.overallConfidence === "Needs Verification" && totalMonthly > 0
        ? "Medium Confidence" : prev.overallConfidence,
      fees: {
        ...prev.fees,
        parking: num(editVals.parking),
        pet: num(editVals.pet),
        internet: num(editVals.internet),
      },
      deposits: { security: num(editVals.security), pet: 0, other: 0 },
      oneTimeFees: { admin: num(editVals.adminFee), application: num(editVals.appFee), moveIn: num(editVals.moveInFee), other: num(editVals.otherOneTime) },
      parseError: false,
    }));
    setEditMode(false);
  };

  const saveToCompare = () => {
    if (!apt) return;
    setSaved((prev) => prev.find((a) => a.id === apt.id) ? prev : [...prev, apt]);
    setSaved2Compare(true);
    setTimeout(() => setSaved2Compare(false), 2000);
  };

  const removeApt = (id) => setSaved((prev) => prev.filter((a) => a.id !== id));
  const patchApt = (id, patch) => setSaved((prev) => prev.map((a) => a.id === id ? { ...a, ...patch } : a));

  const reset = () => {
    setImgs([]); setPasteText(""); setApt(null);
    setEditMode(false); setEditVals({});
    setScreen("intake");
  };

  // ── Shared Components ──────────────────────────────────────
  const Wrap = ({ children }) => (
    <div style={{
      minHeight: "100vh", background: C.bg,
      fontFamily: "'Plus Jakarta Sans', sans-serif",
      color: C.ink, maxWidth: 430, margin: "0 auto", paddingBottom: 80,
    }}>
      <style>{`
        @keyframes fadeUp { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
        @keyframes pulse { 0%,100% { opacity:1; transform:scale(1); } 50% { opacity:0.6; transform:scale(0.95); } }
        @keyframes slideDown { from { opacity:0; transform:translateY(-6px); } to { opacity:1; transform:translateY(0); } }
        * { box-sizing: border-box; }
        input[type=number]::-webkit-inner-spin-button { -webkit-appearance: none; }
        textarea { resize: none; }
        input::placeholder, textarea::placeholder { color: #B8B8C2; }
      `}</style>
      {children}
    </div>
  );

  const TopBar = ({ title, left, right }) => (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "14px 20px", background: C.bg,
      borderBottom: `1px solid ${C.lineSoft}`,
      position: "sticky", top: 0, zIndex: 20,
    }}>
      <div style={{ width: 90 }}>{left}</div>
      <div style={{ fontSize: 15, fontWeight: 600, color: C.ink }}>{title}</div>
      <div style={{ width: 90, textAlign: "right" }}>{right}</div>
    </div>
  );

  const GhostBtn = ({ label, onClick, color = C.muted }) => (
    <button onClick={onClick} style={{
      background: "none", border: "none", padding: "8px 0",
      fontSize: 14, fontWeight: 500, color, cursor: "pointer",
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    }}>{label}</button>
  );

  const PrimaryBtn = ({ label, onClick, full, variant = "lav", disabled }) => {
    const bg = { lav: C.lav, lime: C.lime, soft: C.lavSoft }[variant];
    const fg = { lav: "#fff", lime: C.limeDark, soft: C.lav }[variant];
    return (
      <button onClick={onClick} disabled={disabled} style={{
        background: bg, color: fg, border: "none", borderRadius: 14,
        padding: "15px 20px", fontSize: 15, fontWeight: 600,
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.45 : 1, width: full ? "100%" : "auto",
        transition: "opacity 0.15s",
      }}>{label}</button>
    );
  };

  const Toggle = ({ value, onChange }) => (
    <div onClick={() => onChange(!value)} style={{
      width: 50, height: 30, borderRadius: 15,
      background: value ? C.lav : C.line,
      transition: "background 0.2s", cursor: "pointer",
      position: "relative", flexShrink: 0,
    }}>
      <div style={{
        position: "absolute", top: 4, left: value ? 24 : 4,
        width: 22, height: 22, borderRadius: "50%", background: "#fff",
        transition: "left 0.2s", boxShadow: "0 2px 6px rgba(0,0,0,0.18)",
      }} />
    </div>
  );

  const MetricCard = ({ label, value, sub, config, uncertain }) => (
    <div style={{
      background: C.white, borderRadius: 16, padding: "16px",
      border: `1.5px solid ${C.lineSoft}`,
      boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
      position: "relative",
    }}>
      {uncertain && (
        <div style={{
          position: "absolute", top: 10, right: 10,
          fontSize: 10, color: C.amber, fontWeight: 700, letterSpacing: "0.04em",
        }}>~</div>
      )}
      <div style={{ fontSize: 11, fontWeight: 600, color: C.muted, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: config ? config.color : C.ink, letterSpacing: "-0.02em" }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>{sub}</div>}
    </div>
  );

  const EditField = ({ label, field, prefix = "$" }) => (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: C.muted, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: 5 }}>{label}</div>
      <div style={{ position: "relative" }}>
        {prefix && <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: C.muted, fontSize: 14 }}>{prefix}</span>}
        <input
          type="number"
          value={editVals[field] || ""}
          placeholder="0"
          onChange={(e) => setEditVals((v) => ({ ...v, [field]: e.target.value }))}
          style={{
            width: "100%", padding: `10px 12px 10px ${prefix ? "24px" : "12px"}`,
            background: C.lineSoft, border: `1.5px solid transparent`,
            borderRadius: 10, fontSize: 14, color: C.ink, outline: "none",
            fontFamily: "'Plus Jakarta Sans', sans-serif", transition: "border-color 0.15s",
          }}
          onFocus={(e) => e.target.style.borderColor = C.lavMid}
          onBlur={(e) => e.target.style.borderColor = "transparent"}
        />
      </div>
    </div>
  );

  // ─────────────────────────────────────────────────────────────
  // SCREEN: ONBOARDING
  // ─────────────────────────────────────────────────────────────
  if (screen === "onboard") return (
    <Wrap>
      <div style={{ padding: "60px 24px 32px" }}>
        <div style={{
          width: 52, height: 52, borderRadius: 16, background: C.lavSoft,
          display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 32,
        }}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
            <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" stroke={C.lav} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M9 22V12h6v10" stroke={C.lav} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>

        <div style={{ fontFamily: "'DM Serif Display', serif", fontSize: 36, lineHeight: 1.12, marginBottom: 14, color: C.ink }}>
          Apartment<br />Intelligence.
        </div>
        <div style={{ fontSize: 15, color: C.mid, lineHeight: 1.7, marginBottom: 44 }}>
          Paste listing text or upload screenshots.<br />
          Get instant clarity on real cost, fit, and whether it's worth your time.
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8 }}>Monthly Budget</div>
          <div style={{ position: "relative" }}>
            <span style={{ position: "absolute", left: 16, top: "50%", transform: "translateY(-50%)", color: C.muted, fontSize: 16, fontWeight: 500 }}>$</span>
            <input
              type="number" placeholder="2,800" value={budget}
              onChange={(e) => setBudget(e.target.value)}
              style={{
                width: "100%", padding: "15px 16px 15px 30px",
                background: C.white, border: `1.5px solid ${C.line}`, borderRadius: 14,
                fontSize: 17, fontFamily: "'Plus Jakarta Sans', sans-serif",
                color: C.ink, outline: "none",
                transition: "border-color 0.15s",
              }}
              onFocus={(e) => e.target.style.borderColor = C.lav}
              onBlur={(e) => e.target.style.borderColor = C.line}
            />
          </div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>Used to calculate affordability and monthly buffer. Optional.</div>
        </div>

        <div onClick={() => setSplitting(!splitting)} style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "15px 16px", background: C.white, borderRadius: 14,
          border: `1.5px solid ${C.line}`, marginBottom: 36, cursor: "pointer",
        }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 500 }}>Splitting rent</div>
            <div style={{ fontSize: 12, color: C.muted, marginTop: 1 }}>With a roommate</div>
          </div>
          <Toggle value={splitting} onChange={setSplitting} />
        </div>

        <PrimaryBtn label="Start Evaluating" onClick={() => setScreen("intake")} full />
        {budget === "" && (
          <div onClick={() => setScreen("intake")} style={{ textAlign: "center", marginTop: 14, color: C.muted, fontSize: 14, cursor: "pointer", padding: "4px 0" }}>
            Skip budget for now
          </div>
        )}
      </div>
    </Wrap>
  );

  // ─────────────────────────────────────────────────────────────
  // SCREEN: INTAKE
  // ─────────────────────────────────────────────────────────────
  if (screen === "intake") {
    const settingsSummary = [budget && `$${parseInt(budget).toLocaleString()}`, splitting && "Splitting"].filter(Boolean).join(" · ");
    return (
      <Wrap>
        <TopBar
          title="New Apartment"
          left={saved.length > 0 ? <GhostBtn label={`Compare (${saved.length})`} onClick={() => setScreen("compare")} color={C.lav} /> : <span />}
          right={<GhostBtn label={settingsSummary || "Settings"} onClick={() => setScreen("onboard")} color={C.muted} />}
        />

        <div style={{ padding: "20px 20px 0" }}>

          {/* PRIMARY: Paste intake */}
          <div style={{ marginBottom: 6 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.lav, letterSpacing: "0.08em", textTransform: "uppercase" }}>Paste Listing Text</div>
              <div style={{ fontSize: 11, color: C.muted, fontWeight: 500 }}>Fastest · Most reliable</div>
            </div>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={"Paste apartment listing, pricing, fee breakdowns, or leasing details here...\n\nWorks with Apartments.com, Zillow, or any copied text."}
              rows={7}
              style={{
                width: "100%", padding: "14px 16px",
                background: pasteText ? C.white : C.white,
                border: `1.5px solid ${pasteText ? C.lavMid : C.line}`,
                borderRadius: 16, fontSize: 14, lineHeight: 1.65,
                fontFamily: "'Plus Jakarta Sans', sans-serif",
                color: C.ink, outline: "none",
                transition: "border-color 0.2s",
              }}
              onFocus={(e) => { if (!pasteText) e.target.style.borderColor = C.lavMid; }}
              onBlur={(e) => { if (!pasteText) e.target.style.borderColor = C.line; }}
            />
            {pasteText.trim().length > 0 && (
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 6 }}>
                <button onClick={() => setPasteText("")} style={{
                  background: "none", border: "none", fontSize: 12, color: C.muted, cursor: "pointer",
                  fontFamily: "'Plus Jakarta Sans', sans-serif",
                }}>Clear</button>
              </div>
            )}
          </div>

          {/* Divider */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "18px 0" }}>
            <div style={{ flex: 1, height: 1, background: C.lineSoft }} />
            <div style={{ fontSize: 11, color: C.muted, fontWeight: 500 }}>or add screenshots</div>
            <div style={{ flex: 1, height: 1, background: C.lineSoft }} />
          </div>

          {/* SECONDARY: Screenshot upload */}
          <div
            onDrop={onDrop} onDragOver={onDragOver} onDragLeave={onDragLeave}
            onClick={() => imgs.length === 0 && fileRef.current?.click()}
            style={{
              borderRadius: 16, border: `1.5px dashed ${dragOn ? C.lav : C.line}`,
              background: dragOn ? C.lavSoft : C.alt,
              padding: imgs.length ? "16px" : "28px 20px",
              textAlign: "center", cursor: imgs.length === 0 ? "pointer" : "default",
              transition: "all 0.2s", marginBottom: 20,
            }}
          >
            {imgs.length === 0 ? (
              <>
                <div style={{ fontSize: 13, fontWeight: 500, color: C.mid, marginBottom: 4 }}>
                  Drop screenshots here, or tap to choose
                </div>
                <div style={{ fontSize: 12, color: C.muted }}>
                  Listing pages · Fee breakdowns · Pricing calculators
                </div>
              </>
            ) : (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8, marginBottom: imgs.length < 4 ? 10 : 0 }}>
                  {imgs.map((img, i) => (
                    <div key={i} style={{ position: "relative" }}>
                      <img src={img.preview} alt="" style={{ width: "100%", aspectRatio: "4/3", objectFit: "cover", borderRadius: 10, display: "block" }} />
                      <button
                        onClick={(e) => { e.stopPropagation(); setImgs((p) => p.filter((_, j) => j !== i)); }}
                        style={{
                          position: "absolute", top: 5, right: 5, width: 22, height: 22,
                          borderRadius: "50%", background: "rgba(0,0,0,0.6)", border: "none",
                          color: "#fff", fontSize: 11, cursor: "pointer",
                          display: "flex", alignItems: "center", justifyContent: "center",
                        }}>✕</button>
                    </div>
                  ))}
                </div>
                {imgs.length < 4 && (
                  <button onClick={() => fileRef.current?.click()} style={{
                    background: C.white, border: "none", borderRadius: 10, padding: "7px 13px",
                    fontSize: 12, fontWeight: 500, color: C.lav, cursor: "pointer",
                    fontFamily: "'Plus Jakarta Sans', sans-serif",
                  }}>+ Add more ({4 - imgs.length} left)</button>
                )}
              </>
            )}
          </div>
          <input ref={fileRef} type="file" multiple accept="image/*" style={{ display: "none" }} onChange={(e) => addFiles(e.target.files)} />

          <PrimaryBtn
            label="Analyze Apartment"
            onClick={analyze}
            full
            disabled={!hasInput}
          />

          {!hasInput && (
            <div style={{ textAlign: "center", marginTop: 10, fontSize: 12, color: C.muted }}>
              Paste text or add screenshots above to begin
            </div>
          )}
        </div>
      </Wrap>
    );
  }

  // ─────────────────────────────────────────────────────────────
  // SCREEN: ANALYZING
  // ─────────────────────────────────────────────────────────────
  if (screen === "analyzing") return (
    <Wrap>
      <div style={{
        display: "flex", flexDirection: "column", alignItems: "center",
        justifyContent: "center", minHeight: "100vh", padding: "0 32px", textAlign: "center",
      }}>
        <div style={{
          width: 72, height: 72, borderRadius: 22, background: C.lavSoft,
          display: "flex", alignItems: "center", justifyContent: "center",
          marginBottom: 28, animation: "pulse 2s ease-in-out infinite",
        }}>
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none">
            <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" stroke={C.lav} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M9 22V12h6v10" stroke={C.lav} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div style={{ fontFamily: "'DM Serif Display', serif", fontSize: 26, color: C.ink, marginBottom: 10 }}>
          Reading the listing
        </div>
        <div style={{ fontSize: 14, color: C.muted, lineHeight: 1.7 }}>
          Extracting costs, fees, and details.<br />Building your analysis card.
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 28 }}>
          {[0, 0.3, 0.6].map((delay, i) => (
            <div key={i} style={{
              width: 7, height: 7, borderRadius: "50%", background: C.lavMid,
              animation: `pulse 1.2s ease-in-out ${delay}s infinite`,
            }} />
          ))}
        </div>
      </div>
    </Wrap>
  );

  // ─────────────────────────────────────────────────────────────
  // SCREEN: ANALYSIS RESULT
  // ─────────────────────────────────────────────────────────────
  if (screen === "analysis" && apt) {
    const fc = fitConfig(apt.operationalFit);
    const tc = tourConfig(apt.tourRecommendation);
    const bc = bufferConfig(apt.monthlyBuffer);
    const cc = confConfig(apt.overallConfidence);
    const isAlreadySaved = saved.some((a) => a.id === apt.id);
    const uncertain = apt.uncertainFields || [];
    const isUncertain = (field) => uncertain.some((u) => u.toLowerCase().includes(field.toLowerCase()));

    // Live preview of edits for button label
    const editTotal = editMode
      ? num(editVals.baseRent) + num(editVals.parking) + num(editVals.pet) + num(editVals.internet) + num(editVals.otherMonthly)
      : null;

    return (
      <Wrap>
        <TopBar
          title="Analysis"
          left={<GhostBtn label="← Back" onClick={reset} color={C.muted} />}
          right={
            saved.length > 0
              ? <GhostBtn label={`Compare (${saved.length})`} onClick={() => setScreen("compare")} color={C.lav} />
              : null
          }
        />

        <div style={{ padding: "18px 20px 0", animation: "fadeUp 0.3s ease" }}>

          {/* Property Header */}
          <div style={{
            background: C.white, borderRadius: 18, padding: "18px 18px 16px",
            border: `1px solid ${C.lineSoft}`, marginBottom: 12,
            boxShadow: "0 2px 12px rgba(0,0,0,0.04)",
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "'DM Serif Display', serif", fontSize: 21, lineHeight: 1.2, color: C.ink }}>
                  {apt.propertyName || "Unnamed Property"}
                </div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>
                  {[apt.unitNumber && `Unit ${apt.unitNumber}`, apt.availability].filter(Boolean).join(" · ") || "Review details below"}
                </div>
              </div>
              {/* Confidence badge */}
              <div style={{
                padding: "4px 10px", borderRadius: 20, background: cc.bg, color: cc.color,
                fontSize: 11, fontWeight: 600, flexShrink: 0, marginLeft: 10,
                whiteSpace: "nowrap",
              }}>{cc.label}</div>
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {[apt.beds && `${apt.beds} bed`, apt.baths && `${apt.baths} bath`, apt.sqft && `${apt.sqft?.toLocaleString()} sq ft`].filter(Boolean).map((tag, i) => (
                <span key={i} style={{ padding: "3px 9px", background: C.lineSoft, borderRadius: 8, fontSize: 12, fontWeight: 500, color: C.mid }}>{tag}</span>
              ))}
            </div>

            {apt.parseError && (
              <div style={{ marginTop: 12, padding: "10px 12px", background: C.amberSoft, borderRadius: 10, fontSize: 12, color: C.amber, lineHeight: 1.5 }}>
                Could not fully read the input. Fields are open for editing below — fill in what you know.
              </div>
            )}
          </div>

          {/* Metrics Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
            <MetricCard
              label="All-In Monthly"
              value={fmt(apt.totalMonthly)}
              sub="Rent + all monthly fees"
              uncertain={isUncertain("total")}
            />
            <MetricCard
              label={apt.splitting ? "Your Share" : "Your Total"}
              value={fmt(apt.yourShare)}
              sub={apt.splitting ? "50% split" : "Solo"}
              config={apt.monthlyBuffer != null ? bc : null}
              uncertain={isUncertain("rent") || isUncertain("total")}
            />
            <MetricCard
              label="Move-In Total"
              value={fmt(apt.moveInTotal)}
              sub="First month + deposits + fees"
              uncertain={isUncertain("deposit") || isUncertain("move")}
            />
            {apt.monthlyBuffer != null ? (
              <MetricCard
                label="Monthly Buffer"
                value={apt.monthlyBuffer >= 0 ? fmt(apt.monthlyBuffer) : `-${fmt(Math.abs(apt.monthlyBuffer))}`}
                sub={apt.monthlyBuffer >= 0 ? "After rent" : "Over budget"}
                config={bc}
              />
            ) : (
              <MetricCard label="Base Rent" value={fmt(apt.baseRent)} sub="Before fees" />
            )}
          </div>

          {/* Uncertain field note */}
          {uncertain.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 13px", background: C.amberSoft, borderRadius: 10, marginBottom: 12 }}>
              <span style={{ color: C.amber, fontWeight: 700, fontSize: 13 }}>~</span>
              <span style={{ fontSize: 12, color: C.amber, lineHeight: 1.5 }}>
                Some figures are estimated. Verify {uncertain.slice(0, 2).join(" and ")} before committing.
              </span>
            </div>
          )}

          {/* Fit + Tour */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
            {apt.operationalFit ? (
              <div style={{ background: fc.bg, borderRadius: 16, padding: "14px 16px", border: `1px solid ${fc.color}20` }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: fc.color, letterSpacing: "0.07em", textTransform: "uppercase", marginBottom: 5 }}>Operational Fit</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: fc.color }}>{apt.operationalFit}</div>
              </div>
            ) : (
              <div style={{ background: C.lineSoft, borderRadius: 16, padding: "14px 16px" }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: C.muted, letterSpacing: "0.07em", textTransform: "uppercase", marginBottom: 5 }}>Operational Fit</div>
                <div style={{ fontSize: 13, color: C.muted }}>Edit figures to calculate</div>
              </div>
            )}
            {apt.tourRecommendation ? (
              <div style={{ background: tc.bg, borderRadius: 16, padding: "14px 16px", border: `1px solid ${tc.color}20` }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: tc.color, letterSpacing: "0.07em", textTransform: "uppercase", marginBottom: 5 }}>Recommendation</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: tc.color, lineHeight: 1.3 }}>{apt.tourRecommendation}</div>
              </div>
            ) : (
              <div style={{ background: C.lineSoft, borderRadius: 16, padding: "14px 16px" }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: C.muted, letterSpacing: "0.07em", textTransform: "uppercase", marginBottom: 5 }}>Recommendation</div>
                <div style={{ fontSize: 13, color: C.muted }}>Pending figures</div>
              </div>
            )}
          </div>

          {/* Edit Figures Panel */}
          <div style={{
            background: C.white, borderRadius: 18, marginBottom: 12,
            border: `1.5px solid ${editMode ? C.lavMid : C.lineSoft}`,
            overflow: "hidden", transition: "border-color 0.2s",
            boxShadow: "0 2px 8px rgba(0,0,0,0.03)",
          }}>
            <button
              onClick={() => setEditMode(!editMode)}
              style={{
                width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "15px 18px", background: "none", border: "none", cursor: "pointer",
                fontFamily: "'Plus Jakarta Sans', sans-serif",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                  <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" stroke={editMode ? C.lav : C.muted} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" stroke={editMode ? C.lav : C.muted} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                <div style={{ fontSize: 14, fontWeight: 600, color: editMode ? C.lav : C.ink }}>
                  {editMode ? "Editing Figures" : "Edit Figures"}
                </div>
              </div>
              <div style={{ fontSize: 11, color: C.muted, transform: editMode ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.2s" }}>▾</div>
            </button>

            {editMode && (
              <div style={{ padding: "0 18px 18px", animation: "slideDown 0.2s ease" }}>
                <div style={{ fontSize: 11, color: C.muted, marginBottom: 14, lineHeight: 1.5, padding: "8px 12px", background: C.lineSoft, borderRadius: 10 }}>
                  Adjust any field. Totals and fit will recalculate when you apply.
                </div>

                <div style={{ fontSize: 12, fontWeight: 700, color: C.mid, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: 10 }}>Monthly</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 0 }}>
                  <EditField label="Base Rent" field="baseRent" />
                  <div style={{ width: 12 }} />
                  <EditField label="Parking" field="parking" />
                  <div style={{ width: 12 }} />
                  <EditField label="Pet Rent" field="pet" />
                  <div style={{ width: 12 }} />
                  <EditField label="Internet" field="internet" />
                  <div style={{ width: 12 }} />
                </div>
                <EditField label="Other Monthly Fees" field="otherMonthly" />

                {editTotal > 0 && (
                  <div style={{ padding: "10px 12px", background: C.lavSoft, borderRadius: 10, marginBottom: 14 }}>
                    <div style={{ fontSize: 12, color: C.lavDeep }}>
                      Monthly total: <strong>{fmt(editTotal)}</strong>
                      {apt.splitting && <span> · Your share: <strong>{fmt(Math.ceil(editTotal / 2))}</strong></span>}
                    </div>
                  </div>
                )}

                <div style={{ fontSize: 12, fontWeight: 700, color: C.mid, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: 10, marginTop: 4 }}>One-Time & Move-In</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 0 }}>
                  <EditField label="Security Deposit" field="security" />
                  <div style={{ width: 12 }} />
                  <EditField label="Admin Fee" field="adminFee" />
                  <div style={{ width: 12 }} />
                  <EditField label="Application Fee" field="appFee" />
                  <div style={{ width: 12 }} />
                  <EditField label="Move-In Fee" field="moveInFee" />
                  <div style={{ width: 12 }} />
                </div>
                <EditField label="Other One-Time" field="otherOneTime" />

                <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                  <button onClick={applyEdits} style={{
                    flex: 1, padding: "13px", background: C.lav, color: "#fff", border: "none",
                    borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: "pointer",
                    fontFamily: "'Plus Jakarta Sans', sans-serif",
                  }}>Apply Changes</button>
                  <button onClick={() => setEditMode(false)} style={{
                    padding: "13px 16px", background: C.lineSoft, color: C.muted, border: "none",
                    borderRadius: 12, fontSize: 14, fontWeight: 500, cursor: "pointer",
                    fontFamily: "'Plus Jakarta Sans', sans-serif",
                  }}>Cancel</button>
                </div>
              </div>
            )}
          </div>

          {/* Still Missing Section */}
          {apt.missingFields?.length > 0 && (
            <div style={{
              background: C.amberSoft, borderRadius: 18, padding: "16px 18px",
              border: `1px solid ${C.amber}25`, marginBottom: 12,
            }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: C.amber, marginBottom: 10 }}>
                Still Missing
              </div>
              {apt.missingFields.map((field, i) => (
                <div key={i} style={{
                  display: "flex", alignItems: "flex-start", gap: 9,
                  paddingBottom: i < apt.missingFields.length - 1 ? 9 : 0,
                  marginBottom: i < apt.missingFields.length - 1 ? 9 : 0,
                  borderBottom: i < apt.missingFields.length - 1 ? `1px solid ${C.amber}20` : "none",
                }}>
                  <div style={{ width: 5, height: 5, borderRadius: "50%", background: C.amber, marginTop: 5, flexShrink: 0 }} />
                  <div style={{ fontSize: 13, color: C.amber }}>{field}</div>
                </div>
              ))}
            </div>
          )}

          {/* Fee Breakdown */}
          {(apt.fees?.parking > 0 || apt.fees?.pet > 0 || apt.fees?.internet > 0 || apt.fees?.otherFees?.length > 0 || apt.fees?.utilitiesNote) && (
            <div style={{
              background: C.white, borderRadius: 18, marginBottom: 12,
              border: `1px solid ${C.lineSoft}`, overflow: "hidden",
              boxShadow: "0 2px 8px rgba(0,0,0,0.03)",
            }}>
              <button onClick={() => setExpandFees(!expandFees)} style={{
                width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "15px 18px", background: "none", border: "none", cursor: "pointer",
                fontFamily: "'Plus Jakarta Sans', sans-serif",
              }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: C.ink }}>Fee Breakdown</div>
                <div style={{ fontSize: 11, color: C.muted, transform: expandFees ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.2s" }}>▾</div>
              </button>
              {expandFees && (
                <div style={{ padding: "0 18px 16px", animation: "slideDown 0.2s ease" }}>
                  {[
                    apt.baseRent > 0 && { label: "Base Rent", val: fmt(apt.baseRent) },
                    apt.fees?.parking > 0 && { label: "Parking", val: fmt(apt.fees.parking) },
                    apt.fees?.pet > 0 && { label: "Pet Rent", val: fmt(apt.fees.pet) },
                    apt.fees?.internet > 0 && { label: "Internet", val: fmt(apt.fees.internet) },
                    ...(apt.fees?.otherFees || []).map((f) => ({ label: f.name, val: fmt(f.amount) })),
                  ].filter(Boolean).map((row, i, arr) => (
                    <div key={i} style={{
                      display: "flex", justifyContent: "space-between", alignItems: "center",
                      padding: "9px 0",
                      borderBottom: i < arr.length - 1 ? `1px solid ${C.lineSoft}` : "none",
                    }}>
                      <span style={{ fontSize: 13, color: C.mid }}>{row.label}</span>
                      <span style={{ fontSize: 13, fontWeight: 600, color: C.ink }}>{row.val}</span>
                    </div>
                  ))}
                  {apt.fees?.utilitiesNote && (
                    <div style={{ marginTop: 10, padding: "9px 12px", background: C.alt, borderRadius: 10, fontSize: 12, color: C.mid, lineHeight: 1.5 }}>
                      <strong>Utilities:</strong> {apt.fees.utilitiesNote}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Things to Consider */}
          {apt.thingsToConsider?.length > 0 && (
            <div style={{
              background: C.white, borderRadius: 18, padding: "16px 18px",
              border: `1px solid ${C.lineSoft}`, marginBottom: 12,
              boxShadow: "0 2px 8px rgba(0,0,0,0.03)",
            }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: C.ink, marginBottom: 12 }}>Things to Consider</div>
              {apt.thingsToConsider.map((note, i) => (
                <div key={i} style={{
                  display: "flex", gap: 10, alignItems: "flex-start",
                  paddingBottom: i < apt.thingsToConsider.length - 1 ? 11 : 0,
                  marginBottom: i < apt.thingsToConsider.length - 1 ? 11 : 0,
                  borderBottom: i < apt.thingsToConsider.length - 1 ? `1px solid ${C.lineSoft}` : "none",
                }}>
                  <div style={{ width: 5, height: 5, borderRadius: "50%", background: C.lavMid, marginTop: 6, flexShrink: 0 }} />
                  <div style={{ fontSize: 13, color: C.mid, lineHeight: 1.65 }}>{note}</div>
                </div>
              ))}
            </div>
          )}

          {/* Questions to Ask */}
          {apt.questionsToAsk?.length > 0 && (
            <div style={{
              background: C.lavSoft, borderRadius: 18, padding: "16px 18px",
              border: `1px solid ${C.lavMid}40`, marginBottom: 20,
            }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: C.lavDeep, marginBottom: 12 }}>Questions to Ask</div>
              {apt.questionsToAsk.map((q, i) => (
                <div key={i} style={{
                  display: "flex", gap: 9, alignItems: "flex-start",
                  paddingBottom: i < apt.questionsToAsk.length - 1 ? 11 : 0,
                  marginBottom: i < apt.questionsToAsk.length - 1 ? 11 : 0,
                  borderBottom: i < apt.questionsToAsk.length - 1 ? `1px solid ${C.lavMid}40` : "none",
                }}>
                  <div style={{ fontSize: 12, color: C.lavMid, flexShrink: 0, fontWeight: 700, marginTop: 1 }}>{i + 1}.</div>
                  <div style={{ fontSize: 13, color: C.lavDeep, lineHeight: 1.65 }}>{q}</div>
                </div>
              ))}
            </div>
          )}

          {/* Actions */}
          <div style={{ display: "flex", gap: 10, marginBottom: 10 }}>
            <PrimaryBtn
              label={saved2Compare ? "Saved!" : isAlreadySaved ? "In Compare" : "Save to Compare"}
              onClick={saveToCompare}
              variant={saved2Compare ? "lime" : isAlreadySaved ? "soft" : "lav"}
              full
            />
          </div>
          <button onClick={reset} style={{
            width: "100%", padding: "14px", background: "none", border: `1.5px solid ${C.line}`,
            borderRadius: 14, fontSize: 14, fontWeight: 500, color: C.muted,
            cursor: "pointer", fontFamily: "'Plus Jakarta Sans', sans-serif",
          }}>
            Analyze Another Apartment
          </button>
        </div>
      </Wrap>
    );
  }

  // ─────────────────────────────────────────────────────────────
  // SCREEN: COMPARE QUEUE
  // ─────────────────────────────────────────────────────────────
  if (screen === "compare") {
    const TOUR_OPTIONS = ["Not Toured", "Scheduled", "Toured", "Passed"];
    const tourColor = { "Not Toured": C.muted, Scheduled: C.gold, Toured: C.em, Passed: C.rose };

    return (
      <Wrap>
        <TopBar
          title={`Compare (${saved.length})`}
          left={<GhostBtn label="← Back" onClick={() => setScreen(apt ? "analysis" : "intake")} color={C.muted} />}
          right={<GhostBtn label="+ New" onClick={reset} color={C.lav} />}
        />
        <div style={{ padding: "16px 20px 0" }}>
          {saved.length === 0 ? (
            <div style={{ textAlign: "center", padding: "60px 0" }}>
              <div style={{ fontFamily: "'DM Serif Display', serif", fontSize: 22, color: C.ink, marginBottom: 8 }}>Nothing saved yet</div>
              <div style={{ fontSize: 14, color: C.muted, marginBottom: 24 }}>Analyze an apartment and save it to compare.</div>
              <PrimaryBtn label="Analyze an Apartment" onClick={reset} variant="soft" />
            </div>
          ) : (
            saved.map((a, idx) => {
              const fc = fitConfig(a.operationalFit);
              const cc2 = confConfig(a.overallConfidence);
              return (
                <div key={a.id} style={{
                  background: C.white, borderRadius: 20, padding: "17px",
                  border: `1px solid ${C.lineSoft}`, marginBottom: 14,
                  boxShadow: "0 2px 12px rgba(0,0,0,0.04)",
                  animation: `fadeUp 0.25s ease ${idx * 0.05}s both`,
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 11 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: "'DM Serif Display', serif", fontSize: 17, color: C.ink, lineHeight: 1.2 }}>
                        {a.propertyName || "Unnamed"}
                      </div>
                      {a.unitNumber && <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>Unit {a.unitNumber}</div>}
                    </div>
                    <button onClick={() => removeApt(a.id)} style={{ background: "none", border: "none", color: C.muted, fontSize: 16, cursor: "pointer", padding: "0 0 0 8px", flexShrink: 0 }}>✕</button>
                  </div>

                  <div style={{ display: "flex", gap: 8, marginBottom: 11 }}>
                    <div style={{ flex: 1, background: C.lineSoft, borderRadius: 12, padding: "10px 12px" }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: C.muted, letterSpacing: "0.06em", textTransform: "uppercase" }}>All-In</div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: C.ink, marginTop: 2 }}>{fmt(a.totalMonthly)}</div>
                    </div>
                    <div style={{ flex: 1, background: fc.bg, borderRadius: 12, padding: "10px 12px" }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: fc.color, letterSpacing: "0.06em", textTransform: "uppercase" }}>Fit</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: fc.color, marginTop: 2 }}>{a.operationalFit || "—"}</div>
                    </div>
                    <div style={{ flex: 1, background: cc2.bg, borderRadius: 12, padding: "10px 12px" }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: cc2.color, letterSpacing: "0.06em", textTransform: "uppercase" }}>Data</div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: cc2.color, marginTop: 2 }}>{a.overallConfidence?.replace(" Confidence","") || "—"}</div>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 11 }}>
                    {TOUR_OPTIONS.map((opt) => (
                      <button key={opt} onClick={() => patchApt(a.id, { tourStatus: opt })} style={{
                        padding: "5px 11px", borderRadius: 20,
                        background: a.tourStatus === opt ? (tourColor[opt] || C.muted) : C.lineSoft,
                        color: a.tourStatus === opt ? "#fff" : C.muted,
                        border: "none", fontSize: 11, fontWeight: 600, cursor: "pointer",
                        fontFamily: "'Plus Jakarta Sans', sans-serif", transition: "all 0.15s",
                      }}>{opt}</button>
                    ))}
                  </div>

                  <input placeholder="Commute time / distance..." value={a.commute}
                    onChange={(e) => patchApt(a.id, { commute: e.target.value })}
                    style={{
                      width: "100%", padding: "9px 12px", background: C.lineSoft,
                      border: "none", borderRadius: 10, fontSize: 13,
                      fontFamily: "'Plus Jakarta Sans', sans-serif",
                      color: C.ink, outline: "none", marginBottom: 8,
                    }}
                  />
                  <textarea placeholder="Notes..." value={a.userNotes}
                    onChange={(e) => patchApt(a.id, { userNotes: e.target.value })}
                    rows={2}
                    style={{
                      width: "100%", padding: "9px 12px", background: C.lineSoft,
                      border: "none", borderRadius: 10, fontSize: 13,
                      fontFamily: "'Plus Jakarta Sans', sans-serif",
                      color: C.ink, outline: "none",
                    }}
                  />
                  <button onClick={() => { setApt(a); setScreen("analysis"); }} style={{
                    marginTop: 10, background: "none", border: "none", padding: 0,
                    fontSize: 12, fontWeight: 600, color: C.lav, cursor: "pointer",
                    fontFamily: "'Plus Jakarta Sans', sans-serif",
                  }}>View full analysis →</button>
                </div>
              );
            })
          )}
        </div>
      </Wrap>
    );
  }

  return null;
}
