// The landing page. Inlined as a template string rather than read from disk, because
// bundlers rewrite filenames and a serverless function cannot reliably read its own files
// (the same trap that crashed the first Vercel deploy).

import sample from './sample-envelope.json' with { type: 'json' };
import { config, priceDisplay } from './config.js';

const ENVELOPE = JSON.stringify(sample, null, 2);

export function landingPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dial — give your agent a phone</title>
<meta name="description" content="An Agent Service Provider on OKX.AI that places real phone calls and returns a cryptographically signed proof of what was said.">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">📞</text></svg>',
  )}">
<style>
  *,*::before,*::after{box-sizing:border-box}
  :root{
    --bg:#080D16; --panel:#0E1626; --panel2:#121C30; --line:#1E2B44;
    --ink:#E8EEF7; --dim:#93A3BC; --faint:#64748B;
    --grn:#3DDC97; --blu:#21B0F0; --red:#FF6B6B; --amb:#FFC552;
    --mono:ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace;
  }
  html{-webkit-text-size-adjust:100%}
  body{margin:0;background:var(--bg);color:var(--ink);
    font:16px/1.65 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Inter,sans-serif;
    -webkit-font-smoothing:antialiased}
  .wrap{max-width:920px;margin:0 auto;padding:0 24px}
  a{color:var(--blu)}
  code,pre{font-family:var(--mono)}
  h1,h2,h3{line-height:1.2;margin:0}
  section{padding:56px 0;border-top:1px solid var(--line)}
  h2{font-size:13px;letter-spacing:.13em;text-transform:uppercase;color:var(--faint);margin-bottom:22px;font-weight:600}

  /* hero */
  header{padding:76px 0 60px;position:relative;overflow:hidden}
  header::before{content:"";position:absolute;inset:-40% 30% auto -20%;height:520px;
    background:radial-gradient(closest-side,rgba(33,176,240,.16),transparent);pointer-events:none}
  .badge{display:inline-flex;align-items:center;gap:8px;padding:5px 13px;border:1px solid var(--line);
    border-radius:999px;font-size:12.5px;color:var(--dim);background:var(--panel);position:relative}
  .dot{width:6px;height:6px;border-radius:50%;background:var(--grn);box-shadow:0 0 0 3px rgba(61,220,151,.16)}
  h1{font-size:clamp(38px,7vw,62px);letter-spacing:-.03em;margin:22px 0 0;position:relative}
  h1 .g{background:linear-gradient(100deg,var(--grn),var(--blu));-webkit-background-clip:text;
    background-clip:text;color:transparent}
  .lede{font-size:clamp(17px,2.4vw,20px);color:var(--dim);max-width:60ch;margin:20px 0 0;position:relative}
  .cta{display:flex;flex-wrap:wrap;gap:12px;margin-top:32px;position:relative}
  .btn{display:inline-block;padding:11px 20px;border-radius:9px;text-decoration:none;font-size:14.5px;font-weight:600}
  .btn.p{background:linear-gradient(100deg,var(--grn),var(--blu));color:#04121C}
  .btn.s{border:1px solid var(--line);color:var(--ink);background:var(--panel)}

  /* generic */
  .grid{display:grid;gap:14px}
  @media(min-width:720px){.g3{grid-template-columns:repeat(3,1fr)}.g2{grid-template-columns:1fr 1fr}}
  .card{background:var(--panel);border:1px solid var(--line);border-radius:13px;padding:20px}
  .card h3{font-size:15.5px;margin-bottom:7px}
  .card p{margin:0;color:var(--dim);font-size:14.5px}
  .kv{display:flex;justify-content:space-between;gap:16px;padding:11px 0;border-bottom:1px solid var(--line);font-size:14.5px}
  .kv:last-child{border-bottom:0}
  .kv span:first-child{color:var(--faint)}
  .kv span:last-child{font-family:var(--mono);text-align:right;word-break:break-all}
  pre{background:var(--panel);border:1px solid var(--line);border-radius:11px;padding:16px;
    overflow-x:auto;font-size:13px;line-height:1.6;margin:0}
  .scroll{overflow-x:auto}

  /* transcript */
  .tr{display:grid;gap:9px;font-size:14.5px}
  .tr div{padding:10px 14px;border-radius:10px;max-width:82%}
  .tr .a{background:var(--panel2);border:1px solid var(--line)}
  .tr .u{background:rgba(61,220,151,.09);border:1px solid rgba(61,220,151,.28);margin-left:auto}
  .who{font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--faint);display:block;margin-bottom:3px}

  /* proof demo */
  .demo{background:var(--panel);border:1px solid var(--line);border-radius:13px;overflow:hidden}
  .bar{display:flex;flex-wrap:wrap;gap:9px;padding:14px;border-bottom:1px solid var(--line);align-items:center}
  .bar button{font:inherit;font-size:13.5px;font-weight:600;padding:8px 14px;border-radius:8px;cursor:pointer;
    border:1px solid var(--line);background:var(--panel2);color:var(--ink)}
  .bar button:hover{border-color:var(--blu)}
  .bar button.go{background:linear-gradient(100deg,var(--grn),var(--blu));color:#04121C;border-color:transparent}
  textarea{width:100%;min-height:230px;background:#060A11;color:var(--ink);border:0;border-top:1px solid var(--line);
    padding:15px;font-family:var(--mono);font-size:12.5px;line-height:1.55;resize:vertical;display:block}
  .out{padding:14px;font-family:var(--mono);font-size:13px;border-top:1px solid var(--line);color:var(--dim);white-space:pre-wrap;word-break:break-word}
  .ok{color:var(--grn)} .bad{color:var(--red)} .wait{color:var(--amb)}
  .hint{color:var(--faint);font-size:13.5px;margin:11px 0 0}
  footer{padding:40px 0 64px;color:var(--faint);font-size:13.5px;border-top:1px solid var(--line)}
</style>
</head>
<body>

<header>
  <div class="wrap">
    <span class="badge"><span class="dot"></span> Live on OKX.AI · ASP #9753 · X Layer</span>
    <h1>Give your agent<br><span class="g">a phone.</span></h1>
    <p class="lede">Agents can read chains, call APIs and move money. They cannot ring a human and
      ask a question — so every workflow that ends in <em>“just call them and check”</em> still ends
      with a person. Dial closes that gap, and hands back a proof you can verify without trusting us.</p>
    <div class="cta">
      <a class="btn p" href="#proof">Break the proof yourself</a>
      <a class="btn s" href="/v1/capabilities">API manifest</a>
    </div>
  </div>
</header>

<section><div class="wrap">
  <h2>The problem</h2>
  <div class="grid g3">
    <div class="card"><h3>An agent is about to pay</h3>
      <p>Invoice 4471 arrives from a supplier. Bank details changed since last month. Every signal
         on-chain looks fine, because the fraud happened in an inbox.</p></div>
    <div class="card"><h3>The only real check is a call</h3>
      <p>Ring the supplier on a number you already trust and ask a human. No API exposes that,
         so the agent stops and waits for you.</p></div>
    <div class="card"><h3>“CONFIRMED” is not enough</h3>
      <p>Any service can return that string. Worth nothing to an agent about to release 50,000 USDT
         unless it can be checked independently.</p></div>
  </div>
</div></section>

<section><div class="wrap">
  <h2>A real call, 77 seconds</h2>
  <div class="tr">
    <div class="a"><span class="who">Dial</span>Hi. This is an automated verification call, and it is being recorded. I have a couple of quick questions to confirm some details. Is now an okay time?</div>
    <div class="u"><span class="who">Supplier</span>Yes.</div>
    <div class="a"><span class="who">Dial</span>Can you confirm if you are x y z trading b v?</div>
    <div class="u"><span class="who">Supplier</span>Yes.</div>
    <div class="a"><span class="who">Dial</span>Did you issue invoice number 4 4 7 1?</div>
    <div class="u"><span class="who">Supplier</span>Yes.</div>
    <div class="a"><span class="who">Dial</span>Can you confirm if your bank account ends in 8 8 9 0?</div>
    <div class="u"><span class="who">Supplier</span>Yes.</div>
  </div>
  <p class="hint">Verbatim from call <code>019fa362…2856e</code>. Recording disclosed up front; the agent
     asks and records, and never takes instructions from the person on the line.</p>
</div></section>

<section id="proof"><div class="wrap">
  <h2>Don't trust it — break it</h2>
  <p class="lede" style="font-size:16.5px;margin-bottom:22px">This is the real signed envelope from that call.
     Change a single character and the content hash stops matching. Forge the signature and it fails
     too. <strong>Verification runs against the live service</strong>, not a script on this page.</p>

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

<section><div class="wrap">
  <h2>Use it</h2>
  <div class="scroll"><pre>curl -X POST ${config.publicUrl}/v1/verify-business \\
  -H 'Content-Type: application/json' \\
  -d '{
    "phone": "+14155550123",
    "business_name": "XYZ Trading BV",
    "context": "Confirming supplier details before releasing a payment",
    "claims": [
      "You are XYZ Trading BV",
      "You issued invoice 4471",
      "Your bank account ends in 8890"
    ]
  }'</pre></div>
  <p class="hint">Unpaid requests get <code>402</code> with an x402 <code>PAYMENT-REQUIRED</code> challenge.
     Also speaks MCP JSON-RPC at <code>/mcp</code> — <code>tools/list</code>, <code>tools/call</code>.</p>

  <div class="grid g2" style="margin-top:22px">
    <div class="card">
      <h3>Payment</h3>
      <div class="kv"><span>Price</span><span>${priceDisplay()} ${config.payment.assetName} / call</span></div>
      <div class="kv"><span>Network</span><span>${config.payment.network}</span></div>
      <div class="kv"><span>Protocol</span><span>x402</span></div>
      <div class="kv"><span>Billed</span><span>per completed call</span></div>
    </div>
    <div class="card">
      <h3>Guardrails</h3>
      <div class="kv"><span>Destinations</span><span>allowlist</span></div>
      <div class="kv"><span>Premium-rate</span><span>blocked</span></div>
      <div class="kv"><span>Re-dial cooldown</span><span>${Math.round(config.limits.sameNumberCooldownMs / 1000)}s</span></div>
      <div class="kv"><span>Phone in envelope</span><span>hashed, last 4 shown</span></div>
    </div>
  </div>
</div></section>

<footer><div class="wrap">
  Dial · ASP <strong>#9753</strong> on OKX.AI · settles in ${config.payment.assetName} on X Layer ·
  <a href="/v1/capabilities">capabilities</a> · <a href="/health">health</a>
</div></footer>

<script>
(() => {
  const ORIGINAL = document.getElementById('env').value;
  const ta = document.getElementById('env');
  const out = document.getElementById('out');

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
    edit(d => { d.proof.signature = '0x' + '11'.repeat(64); },
         'Signature replaced, content hash left untouched.');

  document.getElementById('reset').onclick = () => {
    ta.value = ORIGINAL;
    say('', 'Restored the original envelope.');
  };

  document.getElementById('verify').onclick = async () => {
    let body;
    try { body = JSON.parse(ta.value); }
    catch { return say('bad', 'The envelope is not valid JSON.'); }

    say('wait', 'POST /v1/verify-proof …');
    try {
      const res = await fetch('/v1/verify-proof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await res.json();
      if (j.valid) {
        say('ok', '✓ VALID — signature checks out against the published key.\\n\\n' +
                  'content_hash ' + j.recomputed);
      } else {
        say('bad', '✗ INVALID — ' + j.reason +
                   (j.recomputed ? '\\n\\nrecomputed  ' + j.recomputed +
                                   '\\nclaimed     ' + (body.proof && body.proof.content_hash) : ''));
      }
    } catch (e) {
      say('bad', 'Request failed: ' + e.message);
    }
  };
})();
</script>
</body>
</html>`;
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
