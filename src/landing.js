// The landing page. Inlined as a template string rather than read from disk, because
// bundlers rewrite filenames and a serverless function cannot reliably read its own files
// (the same trap that crashed the first Vercel deploy).

import sample from './sample-envelope.json' with { type: 'json' };
import { config, priceDisplay } from './config.js';

const ENVELOPE = JSON.stringify(sample, null, 2);
const SHORT = (h) => `${h.slice(0, 10)}…${h.slice(-6)}`;

const LOGO = `<svg viewBox="0 0 512 512" aria-hidden="true">
  <rect width="512" height="512" rx="112" fill="url(#lg1)"/>
  <g fill="none" stroke="url(#lg2)" stroke-linecap="round">
    <path d="M330 196 a 58 58 0 0 1 0 82" stroke-width="17"/>
    <path d="M366 166 a 104 104 0 0 1 0 142" stroke-width="17" opacity=".6"/>
    <path d="M402 136 a 150 150 0 0 1 0 202" stroke-width="17" opacity=".3"/>
  </g>
  <path d="M150 132 c 22 -14 46 -8 58 12 l 26 44 c 11 19 6 36 -11 47 l -20 13 c -5 4 -7 10 -4 16 12 27 34 49 61 61 6 3 12 1 16 -4 l 13 -20 c 11 -17 28 -22 47 -11 l 44 26 c 20 12 26 36 12 58 c -18 28 -50 42 -84 36 C 258 397 115 254 114 216 c -6 -34 8 -66 36 -84 z" fill="#F5FAFF"/>
  <circle cx="372" cy="372" r="74" fill="#0B1220"/>
  <circle cx="372" cy="372" r="60" fill="url(#lg2)"/>
  <path d="M344 373 l 20 21 l 37 -44" fill="none" stroke="#0B1220" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

export function landingPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dial — give your agent a phone</title>
<meta name="description" content="An Agent Service Provider on OKX.AI that places real phone calls and returns a cryptographically signed proof of what was said.">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">📞</text></svg>')}">
<style>
  *,*::before,*::after{box-sizing:border-box}
  :root{
    --bg:#070B12; --raise:#0D1523; --raise2:#121C2E; --line:#1C2942; --line2:#243350;
    --ink:#EAF0F8; --dim:#94A5BE; --faint:#5E6E88;
    --grn:#3DDC97; --blu:#21B0F0; --red:#FF6B6B; --amb:#FFC552;
    --mono:ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace;
    --grad:linear-gradient(100deg,var(--grn),var(--blu));
  }
  html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
  body{margin:0;background:var(--bg);color:var(--ink);
    font:16px/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Inter,sans-serif;
    -webkit-font-smoothing:antialiased;overflow-x:hidden}
  a{color:inherit}
  code,pre{font-family:var(--mono)}
  h1,h2,h3,h4{line-height:1.15;margin:0;letter-spacing:-.02em}
  .wrap{max-width:1060px;margin:0 auto;padding:0 22px}
  .eyebrow{font-size:11.5px;letter-spacing:.16em;text-transform:uppercase;color:var(--faint);font-weight:650}

  /* ---- nav ---- */
  nav{position:sticky;top:0;z-index:50;backdrop-filter:blur(14px);
    background:rgba(7,11,18,.82);border-bottom:1px solid var(--line)}
  .nav{display:flex;align-items:center;gap:12px;height:60px}
  .brand{display:flex;align-items:center;gap:10px;font-weight:700;letter-spacing:-.02em;text-decoration:none}
  .brand svg{width:28px;height:28px;border-radius:8px;display:block}
  .nav .sp{flex:1}
  .nav a.lnk{color:var(--dim);text-decoration:none;font-size:14px}
  .nav a.lnk:hover{color:var(--ink)}
  @media(max-width:620px){.nav a.lnk{display:none}}
  .pill{display:inline-flex;align-items:center;gap:7px;padding:5px 11px;border:1px solid var(--line2);
    border-radius:999px;font-size:12px;color:var(--dim);background:var(--raise);white-space:nowrap}
  .dot{width:6px;height:6px;border-radius:50%;background:var(--grn);
    box-shadow:0 0 0 3px rgba(61,220,151,.15);animation:pulse 2.4s ease-in-out infinite}
  @keyframes pulse{50%{box-shadow:0 0 0 6px rgba(61,220,151,0)}}

  /* ---- hero ---- */
  header{position:relative;padding:66px 0 54px;overflow:hidden}
  header::before{content:"";position:absolute;left:-10%;top:-55%;width:70%;height:120%;
    background:radial-gradient(closest-side,rgba(33,176,240,.18),transparent 70%);pointer-events:none}
  header::after{content:"";position:absolute;right:-5%;top:-20%;width:50%;height:100%;
    background:radial-gradient(closest-side,rgba(61,220,151,.10),transparent 70%);pointer-events:none}
  .hero{position:relative;display:grid;gap:44px;align-items:center}
  @media(min-width:900px){.hero{grid-template-columns:1.05fr .95fr;gap:52px}}
  h1{font-size:clamp(40px,6.4vw,64px);margin:18px 0 0}
  h1 .g{background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
  .lede{font-size:clamp(16.5px,1.6vw,18.5px);color:var(--dim);max-width:54ch;margin:18px 0 0}
  .cta{display:flex;flex-wrap:wrap;gap:11px;margin-top:28px}
  .btn{display:inline-flex;align-items:center;gap:8px;padding:12px 20px;border-radius:10px;
    text-decoration:none;font-size:14.5px;font-weight:650;border:1px solid transparent}
  .btn.p{background:var(--grad);color:#04121C}
  .btn.p:hover{filter:brightness(1.08)}
  .btn.s{border-color:var(--line2);background:var(--raise);color:var(--ink)}
  .btn.s:hover{border-color:var(--blu)}

  /* ---- hero proof card ---- */
  .pcard{background:linear-gradient(180deg,var(--raise2),var(--raise));border:1px solid var(--line2);
    border-radius:16px;overflow:hidden;box-shadow:0 24px 60px -24px rgba(0,0,0,.85)}
  .pc-top{display:flex;align-items:center;gap:9px;padding:13px 16px;border-bottom:1px solid var(--line);
    font-size:12.5px;color:var(--dim)}
  .wave{display:flex;align-items:center;gap:3px;margin-left:auto}
  .wave i{width:3px;height:9px;border-radius:2px;background:var(--grn);opacity:.85;
    animation:w 1.05s ease-in-out infinite}
  .wave i:nth-child(2){animation-delay:.13s}.wave i:nth-child(3){animation-delay:.26s}
  .wave i:nth-child(4){animation-delay:.39s}.wave i:nth-child(5){animation-delay:.52s}
  @keyframes w{0%,100%{height:7px;opacity:.5}50%{height:19px;opacity:1}}
  .pc-body{padding:17px 16px}
  .verdict{display:flex;align-items:center;gap:11px;margin-bottom:15px}
  .vtag{font-size:12px;font-weight:750;letter-spacing:.09em;padding:5px 11px;border-radius:7px;
    background:rgba(61,220,151,.13);color:var(--grn);border:1px solid rgba(61,220,151,.32)}
  .vmeta{font-size:12.5px;color:var(--faint)}
  .clm{display:flex;align-items:flex-start;gap:9px;padding:8px 0;font-size:13.5px;border-top:1px solid var(--line)}
  .tick{flex:none;width:16px;height:16px;border-radius:50%;background:rgba(61,220,151,.15);
    color:var(--grn);font-size:10px;display:grid;place-items:center;margin-top:2px;font-weight:800}
  .hsh{border-top:1px solid var(--line);margin-top:13px;padding-top:12px;display:grid;gap:5px}
  .hrow{display:flex;justify-content:space-between;gap:12px;font-size:11.5px;font-family:var(--mono);color:var(--faint)}
  .hrow b{color:var(--dim);font-weight:500}
  .sig{display:flex;align-items:center;gap:7px;margin-top:11px;font-size:12px;color:var(--grn)}

  /* ---- stats ---- */
  .stats{display:grid;grid-template-columns:repeat(2,1fr);gap:1px;background:var(--line);
    border:1px solid var(--line);border-radius:14px;overflow:hidden;margin-top:46px;position:relative}
  @media(min-width:760px){.stats{grid-template-columns:repeat(4,1fr)}}
  .stat{background:var(--bg);padding:18px 16px}
  .stat b{display:block;font-size:23px;letter-spacing:-.02em}
  .stat span{font-size:12.5px;color:var(--faint)}

  /* ---- sections ---- */
  section{padding:64px 0;border-top:1px solid var(--line)}
  .shead{margin-bottom:26px}
  .shead h2{font-size:clamp(25px,3.4vw,33px);margin-top:9px}
  .shead p{color:var(--dim);margin:11px 0 0;max-width:62ch}

  .grid{display:grid;gap:14px}
  @media(min-width:760px){.g3{grid-template-columns:repeat(3,1fr)}.g2{grid-template-columns:1fr 1fr}}
  .card{background:var(--raise);border:1px solid var(--line);border-radius:14px;padding:20px;position:relative}
  .card .n{font-family:var(--mono);font-size:12px;color:var(--faint);border:1px solid var(--line2);
    width:26px;height:26px;border-radius:8px;display:grid;place-items:center;margin-bottom:13px}
  .card h3{font-size:16px;margin-bottom:7px}
  .card p{margin:0;color:var(--dim);font-size:14.5px}
  .card.hl{border-color:rgba(61,220,151,.3);background:linear-gradient(180deg,rgba(61,220,151,.05),var(--raise))}

  /* ---- demo ---- */
  .demo{background:var(--raise);border:1px solid var(--line2);border-radius:15px;overflow:hidden}
  .bar{display:flex;flex-wrap:wrap;gap:8px;padding:13px;border-bottom:1px solid var(--line);align-items:center}
  .bar button{font:inherit;font-size:13.5px;font-weight:600;padding:8px 14px;border-radius:9px;cursor:pointer;
    border:1px solid var(--line2);background:var(--raise2);color:var(--ink);transition:border-color .15s}
  .bar button:hover{border-color:var(--blu)}
  .bar button.go{background:var(--grad);color:#04121C;border-color:transparent}
  .bar button.go:hover{filter:brightness(1.08)}
  textarea{width:100%;min-height:212px;background:#05080E;color:var(--ink);border:0;border-top:1px solid var(--line);
    padding:15px;font-family:var(--mono);font-size:12.5px;line-height:1.55;resize:vertical;display:block}
  .out{padding:14px;font-family:var(--mono);font-size:12.5px;border-top:1px solid var(--line);
    color:var(--dim);white-space:pre-wrap;word-break:break-word;min-height:58px}
  .ok{color:var(--grn)}.bad{color:var(--red)}.wait{color:var(--amb)}
  .hint{color:var(--faint);font-size:13.5px;margin:12px 0 0}

  pre{background:var(--raise);border:1px solid var(--line);border-radius:12px;padding:16px;
    overflow-x:auto;font-size:13px;line-height:1.6;margin:0}
  .kv{display:flex;justify-content:space-between;gap:16px;padding:10px 0;border-bottom:1px solid var(--line);font-size:14px}
  .kv:last-child{border-bottom:0}
  .kv span:first-child{color:var(--faint)}
  .kv span:last-child{font-family:var(--mono);text-align:right;word-break:break-all}
  footer{padding:34px 0 56px;color:var(--faint);font-size:13.5px;border-top:1px solid var(--line)}
  footer a{color:var(--dim)}
  svg defs{display:none}
</style>
</head>
<body>
<svg width="0" height="0" style="position:absolute"><defs>
  <linearGradient id="lg1" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#0B1220"/><stop offset="55%" stop-color="#12233F"/><stop offset="100%" stop-color="#0E3B4A"/>
  </linearGradient>
  <linearGradient id="lg2" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#3DDC97"/><stop offset="100%" stop-color="#21B0F0"/>
  </linearGradient>
</defs></svg>

<nav><div class="wrap nav">
  <a class="brand" href="/">${LOGO}<span>Dial</span></a>
  <span class="sp"></span>
  <a class="lnk" href="#how">How it works</a>
  <a class="lnk" href="#proof">Proof</a>
  <a class="lnk" href="#use">API</a>
  <span class="pill"><span class="dot"></span> ASP #9753</span>
</div></nav>

<header><div class="wrap hero">
  <div>
    <span class="eyebrow">Agent Service Provider · OKX.AI · X Layer</span>
    <h1>Give your agent<br><span class="g">a phone.</span></h1>
    <p class="lede">Every agent on OKX.AI eventually hits the same wall: the step that needs a
      human voice. Dial is the endpoint on the other side of it. One call, priced per result, and
      it hands back a <strong>signed proof of what was said</strong> — so the agent that hired it
      can act on the answer without trusting us.</p>
    <div class="cta">
      <a class="btn p" href="#proof">Break the proof yourself</a>
      <a class="btn s" href="#use">Read the API</a>
    </div>
  </div>

  <div class="pcard">
    <div class="pc-top">
      <span>dial.verify_business</span>
      <span class="wave"><i></i><i></i><i></i><i></i><i></i></span>
    </div>
    <div class="pc-body">
      <div class="verdict">
        <span class="vtag">CONFIRMED</span>
        <span class="vmeta">answered by human · 77s</span>
      </div>
      <div class="clm"><span class="tick">✓</span><span>You are XYZ Trading BV</span></div>
      <div class="clm"><span class="tick">✓</span><span>You issued invoice 4471</span></div>
      <div class="clm"><span class="tick">✓</span><span>Your bank account ends in 8890</span></div>
      <div class="hsh">
        <div class="hrow"><b>transcript</b><span>${SHORT(sample.evidence.transcript_hash)}</span></div>
        <div class="hrow"><b>recording</b><span>${SHORT(sample.evidence.recording_hash)}</span></div>
        <div class="hrow"><b>content</b><span>${SHORT(sample.proof.content_hash)}</span></div>
      </div>
      <div class="sig">🔐 secp256k1 signed · ${sample.self_checks_passed}/${sample.self_checks_total} self-checks passed</div>
    </div>
  </div>
</div>

<div class="wrap"><div class="stats">
  <div class="stat"><b>77s</b><span>real call, human answered</span></div>
  <div class="stat"><b>${priceDisplay()}</b><span>${config.payment.assetName} per completed call</span></div>
  <div class="stat"><b>6/6</b><span>ground-truth self-checks</span></div>
  <div class="stat"><b>x402</b><span>settles on X Layer</span></div>
</div></div>
</header>

<section id="how"><div class="wrap">
  <div class="shead">
    <span class="eyebrow">For the marketplace</span>
    <h2>The capability no other agent has</h2>
    <p>Dial is registered as an <strong>A2MCP service</strong>, so any agent on OKX.AI can call it
       today — no integration, no permission, no partnership. It is a primitive, not a product:
       wherever a workflow currently stops and waits for a person, it becomes one more tool call.</p>
  </div>
  <div class="grid g2" style="margin-bottom:32px">
    <div class="card"><h3>Finance agents</h3>
      <p>Confirm a treasury signer really approved the withdrawal, or that the counterparty owns the
         address you are about to pay — before it settles, not after.</p></div>
    <div class="card"><h3>Compliance agents</h3>
      <p>Know-your-business by actually speaking to the business, and keep a recording hash and a
         signed transcript commitment for the file.</p></div>
    <div class="card"><h3>Lifestyle agents</h3>
      <p>Book the table, chase the appointment, confirm the reservation exists — and return evidence
         it happened rather than an optimistic "done".</p></div>
    <div class="card"><h3>Software &amp; ops agents</h3>
      <p>Escalate to a human when a deploy, a refund or a limit override needs sign-off, and capture
         the decision and the spoken reason.</p></div>
  </div>

  <div class="shead">
    <span class="eyebrow">How it works</span>
    <h2>Three steps, one signed artifact</h2>
    <p>An agent asks something it cannot answer from a chain or an API. Dial asks a human out loud,
       then commits the answer to something anyone can check.</p>
  </div>
  <div class="grid g3">
    <div class="card"><div class="n">1</div><h3>Send claims</h3>
      <p>A phone number in E.164 and up to eight short statements to confirm out loud. Plain
         language — no schema to learn, no integration to build.</p></div>
    <div class="card"><div class="n">2</div><h3>Dial speaks to a person</h3>
      <p>It announces itself, discloses recording, asks each claim explicitly, and never takes
         instructions from the person on the line.</p></div>
    <div class="card hl"><div class="n">3</div><h3>Get a signed proof</h3>
      <p>Per-claim verdict, spoken quotes, transcript and recording hashes, and a signature over a
         hash anyone can recompute.</p></div>
  </div>
</div></section>

<section id="proof"><div class="wrap">
  <div class="shead">
    <span class="eyebrow">Worked example</span>
    <h2>Catching a poisoned address</h2>
    <p>Address poisoning works because the attacker grinds a vanity address matching the
       <em>first and last</em> characters of the real one. Every automated check passes, and a
       human reading it back over the phone would confirm it too. So Dial asks for the
       <strong>middle</strong> — the part too expensive to grind — and the lookalike collapses.</p>
    <p style="margin-top:14px">Below is a real signed envelope from a live call. Change one
       character and the content hash stops matching. Forge the signature and it fails too.
       <strong>Verification runs against the live service</strong>, not a script on this page.</p>
  </div>
  <div class="demo">
    <div class="bar">
      <button class="go" id="verify">Verify</button>
      <button id="flip">Flip verdict → DENIED</button>
      <button id="forge">Forge signature</button>
      <button id="reset">Reset</button>
    </div>
    <textarea id="env" spellcheck="false" aria-label="Proof envelope">${escapeHtml(ENVELOPE)}</textarea>
    <div class="out" id="out">Press <strong>Verify</strong> — then tamper with it and try again.</div>
  </div>
  <p class="hint">Recompute it yourself: drop the <code>proof</code> field, sort every object key
     recursively, JSON-encode, SHA-256. That is <code>content_hash</code>. Then check the secp256k1
     signature over it with the published public key.</p>
</div></section>

<section id="use"><div class="wrap">
  <div class="shead">
    <span class="eyebrow">API</span>
    <h2>Call it</h2>
  </div>
  <pre>curl -X POST ${config.publicUrl}/v1/verify-business \\
  -H 'Content-Type: application/json' \\
  -d '{
    "phone": "+14155550123",
    "business_name": "XYZ Trading BV",
    "claims": [
      "You are XYZ Trading BV",
      "You issued invoice 4471",
      "Your bank account ends in 8890"
    ]
  }'</pre>
  <p class="hint">Unpaid requests return <code>402</code> with an x402 <code>PAYMENT-REQUIRED</code>
     challenge. Also speaks MCP JSON-RPC at <code>/mcp</code>.</p>

  <div class="grid g2" style="margin-top:20px">
    <div class="card"><h3>Payment</h3>
      <div class="kv"><span>Price</span><span>${priceDisplay()} ${config.payment.assetName}</span></div>
      <div class="kv"><span>Network</span><span>${config.payment.network}</span></div>
      <div class="kv"><span>Protocol</span><span>x402</span></div>
      <div class="kv"><span>Billed</span><span>per completed call</span></div>
    </div>
    <div class="card"><h3>Guardrails</h3>
      <div class="kv"><span>Destinations</span><span>allowlist</span></div>
      <div class="kv"><span>Premium-rate</span><span>blocked</span></div>
      <div class="kv"><span>Re-dial cooldown</span><span>${Math.round(config.limits.sameNumberCooldownMs / 1000)}s</span></div>
      <div class="kv"><span>Phone number</span><span>hashed, last 4 shown</span></div>
    </div>
  </div>
</div></section>

<footer><div class="wrap">
  Dial · ASP <strong>#9753</strong> on OKX.AI · settles in ${config.payment.assetName} on X Layer ·
  <a href="/v1/capabilities">capabilities</a> · <a href="/health">health</a>
</div></footer>

<script>
(() => {
  const ta = document.getElementById('env');
  const out = document.getElementById('out');
  const ORIGINAL = ta.value;
  const say = (cls, msg) => { out.className = 'out ' + cls; out.innerHTML = msg; };

  const edit = (fn, label) => {
    let d;
    try { d = JSON.parse(ta.value); }
    catch { return say('bad', 'The envelope is not valid JSON right now.'); }
    fn(d);
    ta.value = JSON.stringify(d, null, 2);
    say('wait', label + ' Now press <strong>Verify</strong>.');
  };

  document.getElementById('flip').onclick = () =>
    edit(d => { d.result.verdict = 'DENIED'; }, 'Verdict changed to DENIED — one field, nothing else.');
  document.getElementById('forge').onclick = () =>
    edit(d => { d.proof.signature = '0x' + '11'.repeat(64); }, 'Signature replaced, content hash untouched.');
  document.getElementById('reset').onclick = () => { ta.value = ORIGINAL; say('', 'Restored the original envelope.'); };

  document.getElementById('verify').onclick = async () => {
    let body;
    try { body = JSON.parse(ta.value); }
    catch { return say('bad', 'The envelope is not valid JSON.'); }
    say('wait', 'POST /v1/verify-proof …');
    try {
      const res = await fetch('/v1/verify-proof', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const j = await res.json();
      if (j.valid) {
        say('ok', '✓ VALID — signature checks out against the published key.\\n\\ncontent_hash ' + j.recomputed);
      } else {
        say('bad', '✗ INVALID — ' + j.reason + (j.recomputed
          ? '\\n\\nrecomputed  ' + j.recomputed + '\\nclaimed     ' + (body.proof && body.proof.content_hash) : ''));
      }
    } catch (e) { say('bad', 'Request failed: ' + e.message); }
  };
})();
</script>
</body>
</html>`;
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
