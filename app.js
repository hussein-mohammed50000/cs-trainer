'use strict';
const KEY = 'cs.v1', GK = 'eng.gkey';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const defaults = () => ({ tab: 'lib', done: {}, fav: {}, hist: [], myq: {} });
let S; try { S = Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { S = defaults(); }
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
const gkey = () => localStorage.getItem(GK) || '';
const L = s => `<bdi dir="ltr" class="en">${esc(s)}</bdi>`;
let ui = { pk: null, coach: null, dt: 'call', sub: null, qo: null, cat: 'all', q: '', open: null, pr: null, busy: false, msg: '' };
function aiErr(e) {
  const m = String(e.message || e);
  const t = { NOKEY: 'حط مفتاح Gemini الأول من تبويب الإعدادات.', BADKEY: 'المفتاح مش مقبول. انسخه كامل من Google AI Studio.', QUOTA: 'خلصت الحصة المجانية دلوقتي. استنى شوية وجرب تاني.', NET: 'مفيش نت أو الخدمة مش مفتوحة من شبكتك.', MODEL: 'الموديل مش متاح بالمفتاح ده حاليا.', EMPTY: 'الرد جه غير مفهوم. جرب تاني.', NOAZ: 'حط مفتاح Azure والمنطقة الأول من الإعدادات.', BADAZ: 'مفتاح Azure أو المنطقة غلط.', NOMIC: 'المتصفح مش واخد إذن الميكروفون. اسمح له من إعدادات الموقع.', NOSPEECH: 'مسمعتش صوت واضح. قرّب من الميكروفون وجرب تاني.' }[m];
  return t || 'حصلت مشكلة: ' + m.slice(0, 120);
}

const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const NK = 'cs.notes', NO = 'cs.notesOn';
const notes = () => (localStorage.getItem(NK) || '').slice(0, 4000);
const notesOn = () => localStorage.getItem(NO) === '1' && !!notes().trim();
async function gemini(prompt, system) {
  const key = gkey(); if (!key) throw new Error('NOKEY');
  const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.7 } };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  for (const m of MODELS) {
    let r;
    try { r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) }); } catch (e) { throw new Error('NET'); }
    if (r.status === 404) continue;
    if (r.status === 400 || r.status === 403) { const j = await r.json().catch(() => ({})); throw new Error(/API key|API_KEY|permission/i.test(JSON.stringify(j)) ? 'BADKEY' : 'BAD:' + ((j.error && j.error.message) || r.status)); }
    if (r.status === 429) throw new Error('QUOTA');
    if (!r.ok) throw new Error('HTTP' + r.status);
    const j = await r.json();
    const txt = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).filter(p => !p.thought && p.text).map(p => p.text).join('');
    const c = txt.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    try { return JSON.parse(c); } catch (e) { throw new Error('EMPTY'); }
  }
  throw new Error('MODEL');
}
const NOTE_CTX = () => notesOn() ? '\n\nThe agent also gave you their OWN reference notes (they may be policy notes). Use them only to judge whether the agent reply fits those notes and to keep the role-play realistic. Never invent policy beyond them. Notes:\n<<<\n' + notes() + '\n>>>' : '';
const PRIV = 'خصوصية: أي حاجة بتكتبها أو بتقولها هنا بتتبعت لـ Google Gemini. الباقة المجانية ممكن Google تستخدم اللي بيتبعت فيها لتحسين خدماتها. متلصقش سياسة سرية للشركة ولا بيانات عملاء حقيقية (أسماء، أرقام أوردرات، كروت).';
// ---------- Gemini TTS ----------
const TTS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
const audioCache = new Map(); let player = null;
function pcmToWav(pcm, rate) {
  const b = new ArrayBuffer(44 + pcm.byteLength), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.byteLength, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.byteLength, true);
  new Uint8Array(b, 44).set(new Uint8Array(pcm)); return b;
}
async function geminiTTS(text) {
  const key = gkey(); if (!key) throw new Error('NOKEY');
  let lastErr;
  for (const m of TTS) {
    const body = { contents: [{ parts: [{ text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } } };
    let r; try { r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) }); } catch (e) { throw new Error('NET'); }
    if (r.status === 404) { lastErr = new Error('MODEL'); continue; }
    if (r.status === 429) throw new Error('QUOTA');
    if (r.status === 400 || r.status === 403) { const j = await r.json().catch(() => ({})); if (/API key|API_KEY|permission/i.test(JSON.stringify(j))) throw new Error('BADKEY'); lastErr = new Error('MODEL'); continue; }
    if (!r.ok) { lastErr = new Error('HTTP' + r.status); continue; }
    const j = await r.json();
    const part = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).find(p => p.inlineData);
    if (!part) { lastErr = new Error('EMPTY'); continue; }
    const bin = atob(part.inlineData.data), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    if (String.fromCharCode(...u.slice(0, 4)) === 'RIFF') return URL.createObjectURL(new Blob([u], { type: 'audio/wav' }));
    const rm = /rate=(\d+)/.exec(part.inlineData.mimeType || ''); const rate = rm ? +rm[1] : 24000;
    return URL.createObjectURL(new Blob([pcmToWav(u.buffer, rate)], { type: 'audio/wav' }));
  }
  throw lastErr || new Error('MODEL');
}
function browserSpeak(text) {
  if (!('speechSynthesis' in window)) return false;
  speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = 0.9;
  const v = speechSynthesis.getVoices().find(x => x.lang === 'en-US'); if (v) u.voice = v; speechSynthesis.speak(u); return true;
}
async function speak(text, noteId) {
  const note = noteId ? $('#' + noteId) : null; const say = t => { if (note) note.textContent = t; };
  if (player) { try { player.pause(); } catch (e) { } }
  if (!gkey()) { if (!browserSpeak(text)) say('مفيش صوت متاح.'); else say('صوت المتصفح (حط مفتاح Gemini لصوت أحسن).'); return; }
  say('بجهز الصوت...');
  try {
    let url = audioCache.get(text); if (!url) { url = await geminiTTS(text); audioCache.set(text, url); }
    player = new Audio(url); await player.play(); say('');
  } catch (e) { if (browserSpeak(text)) say('صوت Gemini مش شغال (' + aiErr(e) + ') فشغلت صوت المتصفح.'); else say(aiErr(e)); }
}


const PSYS = 'You are a role-play partner and coach for an Egyptian Arabic speaker who works in customer service for online orders with American customers. You play the American CUSTOMER. Stay realistic, concise (1 to 3 sentences), natural American phrasing. Do not reveal company policy; the agent may not know it. After each agent reply, give coaching feedback in simple Egyptian Arabic colloquial, keeping English phrases in English. Judge only the quality of the agent reply: empathy, clarity, tone, grammar, not whether policy is right. Reply ONLY with JSON.';
const TABS = [['lib', 'السيناريوهات'], ['top', 'الأكتر شيوعا'], ['emp', 'عبارات'], ['prac', 'تدريب'], ['me', 'الإعدادات']];
const sc = id => SC.find(x => x.id === id);
function nav() { $('#tabs').innerHTML = TABS.map(([k, n]) => `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}">${n}</button>`).join(''); }
function line(kind, en, id) { return `<div class="sl"><div class="kd">${KIND[kind] || ''}</div><div class="ex st" dir="ltr">${esc(en.replace(/\[|\]/g, m => m))}</div><div class="row2"><button class="btn sec small" data-act="say" data-t="${esc(en.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' '))}">🔊 اسمع</button></div><div class="mut say"></div></div>`; }
const GREET = ['a', "Thank you for calling [Company], my name is [Name]. How can I help you today?", 'ابدأ بتحية دافية وقول اسمك.'];
const clean = t => t.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
const subsOf = id => (typeof SUBS !== 'undefined' && SUBS[id]) || [];
function vLib() {
  const q = ui.q.toLowerCase();
  const list = SC.filter(s => (ui.cat === 'all' || s.cat === ui.cat) && (!q || (s.t + ' ' + s.ar).toLowerCase().includes(q)));
  return `<div class="card"><h2>مكتبة السيناريوهات (${SC.length})</h2><div class="note">ده تدريب عام على أفضل ممارسات خدمة العملاء. مش سياسة أي شركة. أي خطوة معتمدة على السياسة مكتوب جنبها "${POL}".</div>
  <input id="q" placeholder="دور على سيناريو" value="${esc(ui.q)}"><div class="chips" id="cats">${[['all', 'الكل']].concat(CATS).map(([k, n]) => `<button data-cat="${k}" class="${ui.cat === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
  ${list.map(s => { const n = subsOf(s.id).length; return `<div class="card it" data-act="open" data-id="${s.id}"><div class="wh"><div><div class="en-t">${L(s.t)}</div><div class="mut">${esc(s.ar)}${n ? ' · ' + n + ' أسباب' : ''}</div></div><div class="mut">${S.done[s.id] ? '✓' : ''} ${S.fav[s.id] ? '★' : ''}</div></div></div>`; }).join('') || '<div class="card mut">مفيش نتايج.</div>'}`;
}
function bub(who, en, tip) {
  const me = who === 'a';
  return `<div class="cb ${me ? 'ag' : 'cu'} sl"><div class="who">${me ? 'YOU (AGENT)' : 'CUSTOMER'}</div><button class="spk" data-act="say" data-t="${esc(clean(en))}">🔊</button><div class="tx" dir="ltr">${esc(en)}</div>${tip ? `<div class="tip">💡 ${esc(tip)}</div>` : ''}<div class="mut say"></div></div>`;
}
function qItem(q, a, k, open) {
  return `<div class="card it qi" data-act="qo" data-id="${k}"><div class="wh"><div dir="ltr" class="en-t">${esc(q)}</div><div class="mut">${open ? '▲' : '▼'}</div></div>${open ? `<div class="ex st" dir="ltr">${esc(a)}</div><div class="row2"><button class="btn sec small" data-act="say" data-t="${esc(clean(a).replace(/تأكد من سياسة الشركة\.?/g, ''))}">🔊 اسمع</button></div><div class="mut say"></div>${/تأكد من سياسة/.test(a) ? '<div class="note warnc">⚠ ' + POL + ': الجزء ده بيعتمد على سياسة شركتك.</div>' : ''}` : ''}</div>`;
}
function vDetail(s) {
  const F = FLOW[s.id] || {}, subs = subsOf(s.id), sub = ui.sub && subs.find(x => x.id === ui.sub);
  const call = sub ? [GREET].concat(sub.call) : (F.call || null);
  const qs = sub ? sub.qs : (F.qs || []);
  const gq = sub ? (F.qs || []) : [];
  const key = s.id + (sub ? ':' + sub.id : '');
  const my = (S.myq[key] || []);
  const custLines = sub ? [clean(sub.call[0][1])] : s.cust;
  return `<button class="btn sec small" data-act="back">← رجوع</button>
  <div class="card"><h2>${L(s.t)}</h2><div class="mut">${esc(s.ar)} · مزاج العميل: ${esc(s.mood)}</div>
   <div class="row2"><button class="btn sec small" data-act="fav" data-id="${s.id}">${S.fav[s.id] ? '★ في المفضلة' : '☆ ضيف للمفضلة'}</button><button class="btn sec small" data-act="done" data-id="${s.id}">${S.done[s.id] ? '✓ اتدربت' : 'علّم إني اتدربت'}</button></div></div>
  ${subs.length ? `<div class="card"><h2>اختار السبب (${subs.length})</h2><div class="subs"><button data-act="sub" data-id="" class="${!sub ? 'on' : ''}">عام</button>${subs.map(x => `<button data-act="sub" data-id="${x.id}" class="${sub && sub.id === x.id ? 'on' : ''}">${esc(x.t)}<span class="mut"> · ${esc(x.ar)}</span></button>`).join('')}</div>${sub ? `<div class="note">${esc(sub.why)}</div>` : ''}</div>` : ''}
  <div class="chips jump"><button data-act="jump" data-id="s-call">المكالمة</button><button data-act="jump" data-id="s-qs">أسئلة العميل</button><button data-act="jump" data-id="s-st">حالات الأوردر</button><button data-act="jump" data-id="s-tips">نصايح</button></div>
  <div class="card"><h2>العميل بيقول</h2>${custLines.map(c => `<div class="bubble" dir="ltr">${esc(c)}</div><div class="row2"><button class="btn sec small" data-act="say" data-t="${esc(clean(c))}">🔊 اسمع</button></div><div class="mut say"></div>`).join('')}</div>
  <div class="card"><h2>الهدف</h2><div>${esc(s.goal)}</div></div>
  <div class="card"><h2>الخطوات</h2><ol class="steps">${s.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>
  <div class="card" id="s-call"><h2>المكالمة كاملة (Call Script)</h2><div class="mut">اتبع المكالمة خطوة بخطوة. الأقواس [ ] معناها حط المعلومة الحقيقية من النظام.</div></div>
  ${call ? `<div class="chat">${call.map(c => bub(c[0], c[1], c[2])).join('')}</div>` : ''}
  <div class="card" id="s-qs"><h2>أسئلة العميل المتوقعة (Customer Questions)</h2><div class="mut">دوس على السؤال تشوف أحسن رد.</div></div>
  ${qs.map((x, i) => qItem(x[0], x[1], 'q' + i, ui.qo === 'q' + i)).join('')}${gq.length ? '<div class="mut pad">أسئلة عامة على الموقف:</div>' + gq.map((x, i) => qItem(x[0], x[1], 'g' + i, ui.qo === 'g' + i)).join('') : ''}${my.length ? '<div class="mut pad">أسئلتك:</div>' + my.map((x, i) => qItem(x[0], x[1], 'm' + i, ui.qo === 'm' + i) + `<button class="btn del small" data-act="delq" data-id="${i}">امسح السؤال ده</button>`).join('') : ''}
  <form id="qForm" class="card addq"><h2>➕ أضف سؤال جديد / Add a question</h2><input name="q" placeholder="Customer question" dir="ltr"><textarea name="a" placeholder="Your reply" dir="ltr"></textarea><button class="btn">Save / حفظ</button></form>
  <div class="card" id="s-st"><h2>حالات الأوردر (Order States)</h2>${F.focus ? `<div class="note">${esc(F.focus)}</div>` : ''}<div class="mut">الأسماء عامة، ممكن تختلف في نظام شغلك. ${POL}.</div></div>
  ${(F.states || ST_ORDER).map(x => `<div class="card sl"><div class="en-t" dir="ltr">${esc(x[0])}</div><div class="mut">${esc(x[1])}</div><div class="ex st" dir="ltr">${esc(x[2])}</div><div class="row2"><button class="btn sec small" data-act="say" data-t="${esc(clean(x[2]))}">🔊 اسمع</button></div><div class="mut say"></div></div>`).join('')}
  <div id="s-tips"></div>
  <div class="card good"><h2>اعمل</h2><ul>${s.dos.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
  <div class="card bad"><h2>متعملش</h2><ul>${s.donts.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
  <div class="card warnc"><h2>⚠ ${POL}</h2><div class="mut">الحاجات دي بتعتمد على سياسة شركتك:</div><ul>${s.pol.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
  <button class="btn" data-act="prac" data-id="${s.id}" data-sub="${sub ? sub.id : ''}">ابدأ تدريب${sub ? ' على الحالة دي' : ' على السيناريو ده'}</button>`;
}
function vTop() {
  return `<div class="card"><h2>الأسئلة والشكاوى الأكتر شيوعا</h2><div class="note">مبنية على مصادر عامة بس (صفحات مساعدة، أدلة، مراجعات عامة). مفيش سياسة داخلية لأي شركة. الأرقام تقديرات من مدونات تجارية. أي خطوة معتمدة على السياسة عليها "${POL}".</div>${THEMES.map(t => `<div class="mut" style="margin-top:8px">${esc(t)}</div>`).join('')}</div>
  ${TOP.map((x, i) => `<div class="card it" data-act="topo" data-id="${i}"><div class="wh"><div><div class="mut">#${i + 1} · ${esc(x.fr)}</div><div class="en-t" dir="ltr">${esc(x.q)}</div></div><div class="mut">${ui.top === i ? '▲' : '▼'}</div></div>${ui.top === i ? `<div class="mut" style="margin-top:10px">أفضل رد:</div><div class="ex st" dir="ltr">${esc(x.en)}</div><div class="row2"><button class="btn sec small" data-act="say" data-t="${esc(x.en.replace(/\[[^\]]*\]/g, '').replace(/\.\.\./g, '.').replace(/\s+/g, ' '))}">🔊 اسمع</button></div><div class="mut say"></div><ul>${x.pts.map(p => `<li>${esc(p)}</li>`).join('')}</ul><div class="note warnc">⚠ ${POL}: ${esc(x.pol)}</div><div class="mut">المصادر: ${x.src.split(',').map(k => `<a href="${SRC[k][1]}" target="_blank" rel="noopener" class="src">${esc(SRC[k][0])}</a>`).join(' · ')}</div>` : ''}</div>`).join('')}
  <div class="card"><h2>كل المصادر</h2>${Object.values(SRC).map(([n, u]) => `<div class="mut"><a href="${u}" target="_blank" rel="noopener" class="src">${esc(n)}</a></div>`).join('')}</div>`;
}
function vEmp() {
  return `<div class="card"><h2>جمل تعاطف وتهدئة</h2><div class="mut">تنفع في أي سيناريو.</div>${EMP.map(([en, ar]) => `<div class="sl"><div class="ex st" dir="ltr">${esc(en)}</div><div class="ar">${esc(ar)}</div><div class="row2"><button class="btn sec small" data-act="say" data-t="${esc(en)}">🔊 اسمع</button></div><div class="mut say"></div></div>`).join('')}</div>`;
}
function vCoach(c) {
  return `<div class="card"><h2>رد المدرب</h2>${c.summary_ar ? `<div>${esc(c.summary_ar)}</div>` : ''}${(c.questions || []).map(x => `<div class="sl"><div class="en-t" dir="ltr">${esc(x.q)}</div><div class="ex st" dir="ltr">${esc(x.reply)}</div><div class="row2"><button class="btn sec small" data-act="say" data-t="${esc(clean(x.reply))}">🔊 اسمع</button></div><div class="mut say"></div>${x.policy ? '<div class="note warnc">⚠ ' + POL + '</div>' : ''}</div>`).join('')}${c.tip_ar ? `<div class="note">${esc(c.tip_ar)}</div>` : ''}<div class="mut">ده ناتج AI وممكن يغلط. راجعه بنفسك.</div></div>`;
}
async function askCoach() {
  const ta = $('#coachIn'), t = (ta && ta.value || '').trim(); if (!t || ui.busy) return;
  ui.busy = true; ui.msg = 'بفكر...'; ui.coach = null; render();
  try {
    const r = await gemini('The agent describes a customer service situation:\n' + t + '\nReturn JSON {"summary_ar":"one or two short sentences in Egyptian Arabic about how to handle it","questions":[{"q":"a question the customer is likely to ask (English)","reply":"best reply the agent can say (natural American English, use [brackets] for info from the system)","policy":true or false (true if the answer depends on company policy)}] (4 to 6 items),"tip_ar":"one short Egyptian Arabic tip"}', 'You are a customer service coach for an Egyptian Arabic speaker working online-order support with American customers. Never claim any company internal policy. If something depends on policy, set policy true and say to check it. Reply ONLY with JSON.' + NOTE_CTX());
    ui.coach = r; ui.msg = '';
  } catch (e) { ui.msg = aiErr(e); }
  ui.busy = false; render();
}
function vPrac() {
  const p = ui.pr;
  if (!p) return `<div class="card"><h2>تدريب</h2><div class="mut">Gemini هيعمل دور العميل الأمريكي، وانت ترد بالإنجليزي. بعد كل رد هتاخد ملاحظات: إيه الكويس، إيه يتحسن، ورد أحسن. محتاج مفتاح Gemini.</div>${gkey() ? '' : '<div class="note">حط مفتاح Gemini من الإعدادات الأول (لو حاطه في تطبيق الإنجليزي هيشتغل هنا برضه).</div>'}
  <div class="note warnc">🔒 ${PRIV}</div>
  <div class="mut">${notesOn() ? '✓ ملاحظات السياسة بتاعتك شغالة في التدريب (من الإعدادات).' : 'ملاحظات السياسة بتاعتك مقفولة. تقدر تفتحها من الإعدادات.'}</div></div>
  <div class="card"><h2>اسأل المدرب</h2><div class="mut">اكتب حالة أو موقف بتقابله (عربي أو إنجليزي) وهتاخد أسئلة العميل المتوقعة وأحسن رد لكل واحد.</div><textarea id="coachIn" placeholder="مثال: عميل بيقول الأوردر اتسلم بس مستلمش، وهو متضايق"></textarea><div class="row2"><button class="btn" data-act="coach" ${ui.busy ? 'disabled' : ''}>${ui.busy ? '...' : 'اسأل'}</button></div><div class="mut" id="coachMsg">${esc(ui.msg)}</div></div>
  ${ui.coach ? vCoach(ui.coach) : ''}
  ${CATS.map(([k, n]) => `<div class="mut pad">${esc(n)}</div>` + SC.filter(s => s.cat === k).map(s => { const sb = subsOf(s.id); return `<div class="card it" data-act="${sb.length ? 'pk' : 'prac'}" data-id="${s.id}" data-sub=""><div class="wh"><div>${L(s.t)}<div class="mut">${esc(s.ar)}${sb.length ? ' · اختار السبب' : ''}</div></div><div class="mut">${sb.length ? (ui.pk === s.id ? '▲' : '▼') : 'ابدأ'}</div></div>${ui.pk === s.id ? `<div class="subs" style="margin-top:10px"><button data-act="prac" data-id="${s.id}" data-sub="">عام</button>${sb.map(x => `<button data-act="prac" data-id="${s.id}" data-sub="${x.id}">${esc(x.t)}<span class="mut"> · ${esc(x.ar)}</span></button>`).join('')}</div>` : ''}</div>`; }).join('')).join('')}`;
  const s = sc(p.sid);
  return `<button class="btn sec small" data-act="pend">← خروج من التدريب</button><div class="card"><h2>${L(s.t)}</h2><div class="mut">رد ${Math.min(p.turn + 1, 4)} من 4</div>
  ${p.msgs.map(m => m.r === 'c' ? `<div class="bubble" dir="ltr">${esc(m.t)}</div>` : `<div class="bubble me" dir="ltr">${esc(m.t)}</div>${m.fb ? `<div class="note"><b>كويس:</b> ${esc(m.fb.good || '')}<br><b>يتحسن:</b> ${esc(m.fb.fix || '')}${m.fb.better ? '<br><b>رد أحسن:</b><div class="ex st" dir="ltr">' + esc(m.fb.better) + '</div><button class="btn sec small" data-act="say" data-t="' + esc(m.fb.better) + '">🔊 اسمع</button><div class="mut say"></div>' : ''}</div>` : ''}`).join('')}
  ${p.done ? `<div class="note"><b>خلصنا.</b> ${esc(p.sum || '')}</div><button class="btn" data-act="prac" data-id="${s.id}">تدريب تاني</button>` : `<textarea id="prIn" dir="ltr" placeholder="Type your reply in English" ${ui.busy ? 'disabled' : ''}></textarea><div class="row2">${('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) ? '<button class="btn sec" data-act="mic">🎙 اتكلم</button>' : ''}<button class="btn" data-act="send" ${ui.busy ? 'disabled' : ''}>${ui.busy ? '...' : 'ابعت'}</button></div><div class="mut" id="prMsg">${esc(ui.msg)}</div>`}</div>`;
}
function vMe() {
  return `<div class="card"><h2>مفتاح Gemini</h2><div class="mut">للتدريب والصوت. محفوظ على موبايلك بس، وبيتشارك مع تطبيق الإنجليزي لو حاطه هناك. اكتبه هنا في التطبيق بس، مش في الشات.</div>
  <form id="gForm"><input name="k" type="password" placeholder="${gkey() ? '✓ محفوظ' : 'الصق المفتاح'}" autocomplete="off" dir="ltr"><button class="btn">احفظ</button></form><div class="row2">${gkey() ? '<button class="btn sec small" id="gTest">جرب المفتاح</button><button class="btn del" id="gDel">امسح</button>' : ''}</div><div class="mut" id="gMsg"></div></div>
  <div class="card"><h2>ملاحظات السياسة بتاعتي (اختياري)</h2><div class="mut">اكتب هنا ملاحظاتك بنفسك عن سياسة شغلك. بتتحفظ على موبايلك بس. لو شغلتها، بتتبعت لـ Gemini مع التدريب وسؤال المدرب عشان يراعيها. لو قفلتها مبتتبعتش.</div><div class="note warnc">🔒 ${PRIV}</div>
  <form id="nForm"><textarea name="n" placeholder="مثال: الاسترجاع في ... أيام" maxlength="4000">${esc(notes())}</textarea><label class="row2"><input type="checkbox" name="on" ${localStorage.getItem(NO) === '1' ? 'checked' : ''}> استخدم الملاحظات في التدريب</label><button class="btn">احفظ</button></form><div class="mut" id="nMsg">${notes() ? notes().length + ' حرف محفوظ' : ''}</div></div>
  <div class="card"><h2>عن التطبيق</h2><div class="mut">محتوى عام لأفضل الممارسات. مفيش فيه أي سياسة داخلية لأي شركة. دايما راجع سياسة شركتك. ردود التدريب من Gemini ممكن تغلط.</div></div>`;
}
function render() {
  nav();
  const open = S.tab === 'lib' && ui.open ? sc(ui.open) : null;
  $('#app').innerHTML = open ? vDetail(open) : { lib: vLib, top: vTop, emp: vEmp, prac: vPrac, me: vMe }[S.tab]();
}
async function sendReply() {
  const p = ui.pr, ta = $('#prIn'), t = (ta && ta.value || '').trim(); if (!t || ui.busy) return;
  const s = sc(p.sid); p.msgs.push({ r: 'a', t }); ui.busy = true; ui.msg = 'بفكر في ردك...'; render();
  const hist = p.msgs.map(m => (m.r === 'c' ? 'CUSTOMER: ' : 'AGENT: ') + m.t).join('\n');
  const last = p.turn + 1 >= 4;
  try {
    const r = await gemini('Scenario: ' + s.t + '. Customer mood: ' + s.mood + '. The customer opened with: ' + p.open + (p.sub ? ' (cause: ' + p.sub + ')' : '') + '\nConversation so far:\n' + hist + '\n' + (last ? 'This was the agent\'s 4th reply: end the call naturally in the customer\'s voice and set done true with a short Egyptian Arabic summary of strengths and one thing to practice.' : 'Continue as the customer: react realistically to what the agent said; if the agent was vague or cold, stay a bit upset; if they were clear and kind, calm down.') + '\nReturn JSON {"customer":"next customer line (English)","good":"what was good in the agent reply, Egyptian Arabic, one short sentence","fix":"what to improve, Egyptian Arabic, one short sentence","better":"an improved version of the agent reply in natural American English","done":' + (last ? 'true' : 'false') + ',"summary":"Egyptian Arabic, only when done"}', PSYS + NOTE_CTX());
    p.msgs[p.msgs.length - 1].fb = { good: r.good, fix: r.fix, better: r.better };
    p.turn++;
    if (r.customer) p.msgs.push({ r: 'c', t: r.customer });
    if (r.done || last) { p.done = true; p.sum = r.summary || ''; S.hist.push({ sid: p.sid, d: Date.now() }); S.hist = S.hist.slice(-50); save(); }
    ui.msg = '';
  } catch (e) { p.msgs.pop(); ui.msg = aiErr(e); }
  ui.busy = false; render();
}
function startPrac(id, subId) { ui.pk = null; const s = sc(id); const sb = subId && subsOf(id).find(x => x.id === subId); const op = sb ? clean(sb.call[0][1]) : s.cust[0]; ui.pr = { sid: id, sub: sb ? sb.t : '', open: op, msgs: [{ r: 'c', t: op }], turn: 0, done: false }; S.tab = 'prac'; ui.open = null; ui.msg = ''; save(); render(); window.scrollTo(0, 0); }
function mic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return;
  const r = new SR(); r.lang = 'en-US'; r.interimResults = false;
  $('#prMsg').textContent = 'سامعك... اتكلم بالإنجليزي.';
  r.onresult = e => { const t = $('#prIn'); t.value = (t.value + ' ' + e.results[0][0].transcript).trim(); $('#prMsg').textContent = 'راجع النص وعدّله لو لزم، وبعدين ابعت.'; };
  r.onerror = () => { $('#prMsg').textContent = 'الميكروفون مش شغال. اكتب ردك.'; };
  r.start();
}
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-tab],[data-act],[data-cat],#gTest,#gDel'); if (!t) return;
  if (t.dataset.tab) { S.tab = t.dataset.tab; ui.open = null; save(); render(); window.scrollTo(0, 0); return; }
  if (t.dataset.cat) { ui.cat = t.dataset.cat; render(); return; }
  if (t.id === 'gDel') { localStorage.removeItem(GK); render(); return; }
  if (t.id === 'gTest') { $('#gMsg').textContent = '...'; try { const r = await gemini('Reply with JSON {"ok":true}'); $('#gMsg').textContent = r && r.ok ? '✓ المفتاح شغال.' : 'اتقبل لكن الرد غريب.'; } catch (x) { $('#gMsg').textContent = aiErr(x); } return; }
  const act = t.dataset.act;
  if (act === 'open') { ui.sub = null; ui.dt = 'call'; ui.qo = null; ui.open = t.dataset.id; render(); window.scrollTo(0, 0); return; }
  if (act === 'topo') { if (e.target.closest('a,button')) return; ui.top = ui.top === +t.dataset.id ? null : +t.dataset.id; const y = window.scrollY; render(); window.scrollTo(0, y); return; }
  if (act === 'sub') { ui.sub = t.dataset.id || null; ui.dt = 'call'; ui.qo = null; render(); return; }
  if (act === 'jump') { const el = document.getElementById(t.dataset.id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (act === 'dt') { ui.dt = t.dataset.id; ui.qo = null; render(); return; }
  if (act === 'qo') { if (e.target.closest('a,button')) return; ui.qo = ui.qo === t.dataset.id ? null : t.dataset.id; const y = window.scrollY; render(); window.scrollTo(0, y); return; }
  if (act === 'delq') { const k = ui.open + (ui.sub ? ':' + ui.sub : ''); (S.myq[k] = S.myq[k] || []).splice(+t.dataset.id, 1); save(); render(); return; }
  if (act === 'back') { ui.sub = null; ui.dt = 'call'; ui.qo = null; ui.open = null; render(); window.scrollTo(0, 0); return; }
  if (act === 'fav') { S.fav[t.dataset.id] = !S.fav[t.dataset.id]; save(); render(); return; }
  if (act === 'done') { S.done[t.dataset.id] = !S.done[t.dataset.id]; save(); render(); return; }
  if (act === 'say') { const b = t.closest('.sl,.card,.note'); let el = b && b.querySelector('.say'); if (el && !el.id) el.id = 'sy' + Math.random().toString(36).slice(2, 8); return speak(t.dataset.t, el && el.id); }
  if (act === 'prac') return startPrac(t.dataset.id, t.dataset.sub);
  if (act === 'pend') { ui.pr = null; render(); return; }
  if (act === 'send') return sendReply();
  if (act === 'coach') return askCoach();
  if (act === 'pk') { ui.pk = ui.pk === t.dataset.id ? null : t.dataset.id; const y = window.scrollY; render(); window.scrollTo(0, y); return; }
  if (act === 'mic') return mic();
});
document.addEventListener('input', e => { if (e.target.id === 'q') { ui.q = e.target.value; const y = e.target.selectionStart; render(); const q = $('#q'); q.focus(); q.setSelectionRange(y, y); } });
document.addEventListener('submit', e => {
  if (e.target.id === 'qForm') { e.preventDefault(); const q = e.target.q.value.trim(), r = e.target.a.value.trim(); if (q && r) { const k = ui.open + (ui.sub ? ':' + ui.sub : ''); (S.myq[k] = S.myq[k] || []).push([q, r]); save(); render(); } return; }
  if (e.target.id === 'nForm') { e.preventDefault(); localStorage.setItem(NK, e.target.n.value.slice(0, 4000)); localStorage.setItem(NO, e.target.on.checked ? '1' : '0'); render(); const m = $('#nMsg'); if (m) m.textContent = '✓ اتحفظ على موبايلك'; return; }
  if (e.target.id === 'gForm') { e.preventDefault(); const k = e.target.k.value.trim(); if (k) { localStorage.setItem(GK, k); render(); } }
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
render();
