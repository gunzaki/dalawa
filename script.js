const $ = id => document.getElementById(id);
const modeModal = $('modeModal'),
 linkModal = $('linkModal'),
 namesModal = $('namesModal'),
 viewer = $('viewer'),
 me = $('cameraVideo'),
 them = $('peerVideo');
const N = 4,
 room = new URLSearchParams(location.search).get('room'),
 DB_NAME = 'dalawa-memory-db',
 STORE = 'strips';
let stream = null,
 peer = null,
 conn = null,
 busy = false,
 shots = [],
 shareUrl = location.href,
 signalOnConnect = false,
 mode = null,
 currentDate = null,
 currentNames = ['', ''],
 activeStrip = null;
const wait = ms => new Promise(r => setTimeout(r, ms));

function show(el) { el.classList.remove('hidden');
 document.body.style.overflow = 'hidden' }

function hide(el) { el.classList.add('hidden'); if ([modeModal, linkModal, namesModal, viewer].every(x => x.classList.contains('hidden'))) document.body.style.overflow = '' }
const status = t => $('cameraStatus').textContent = t;

function openDB() { return new Promise((resolve, reject) => { const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error) }) }
async function saveHistory(item) { try { const db = await openDB();
  await new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); const req = tx.objectStore(STORE).add(item);
   req.onsuccess = () => item.id = req.result;
   tx.oncomplete = res;
   tx.onerror = () => rej(tx.error) });
  db.close() } catch (e) { item.id = Date.now(); const old = JSON.parse(localStorage.getItem('dalawa-history-fallback') || '[]');
  old.unshift(item);
  localStorage.setItem('dalawa-history-fallback', JSON.stringify(old.slice(0, 8))) } }
async function updateHistory(item) { if (!item?.id) return; try { const db = await openDB();
  await new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite');
   tx.objectStore(STORE).put(item);
   tx.oncomplete = res;
   tx.onerror = () => rej(tx.error) });
  db.close() } catch (e) { const old = JSON.parse(localStorage.getItem('dalawa-history-fallback') || '[]'); const i = old.findIndex(x => x.id === item.id); if (i >= 0) { old[i] = item;
   localStorage.setItem('dalawa-history-fallback', JSON.stringify(old)) } } }
async function getHistory() { try { const db = await openDB(); const rows = await new Promise((res, rej) => { const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
   req.onsuccess = () => res(req.result.reverse());
   req.onerror = () => rej(req.error) });
  db.close(); return rows } catch (e) { return JSON.parse(localStorage.getItem('dalawa-history-fallback') || '[]').reverse() } }
async function renderHistory() { const grid = $('historyGrid'),
  items = await getHistory();
 grid.innerHTML = ''; if (!items.length) { grid.innerHTML = '<p class="empty-history">Your saved strips will show up here.</p>'; return } items.forEach(item => { const card = document.createElement('button');
  card.className = 'history-card';
  card.type = 'button'; const img = document.createElement('img');
  img.src = item.shots[0][0] || item.shots[0][1];
  img.alt = 'Saved Dalawa strip preview'; const info = document.createElement('span');
  info.className = 'history-card-info'; const title = document.createElement('strong');
  title.textContent = item.names.filter(Boolean).join(' & ') || (item.mode === 'solo' ? 'Solo moment' : 'Our moment'); const date = document.createElement('small');
  date.textContent = item.date;
  info.append(title, date);
  card.append(img, info);
  card.addEventListener('click', () => openSavedStrip(item));
  grid.append(card) }) }
if (room) { mode = 'together';
 document.querySelector('.hero').classList.add('has-started');
 $('booth').classList.remove('hidden');
 $('peerFrame').classList.remove('hidden');
 $('soloFrame').classList.remove('hidden');
 status('You were invited. Start when you’re ready.'); }
async function ready() { if (stream) return true; if (!navigator.mediaDevices?.getUserMedia) { status('Open this through HTTPS or localhost to use the camera.'); return false } try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 1280 } }, audio: false }) } catch (e) { status(e.name === 'NotAllowedError' ? 'Camera blocked — allow it in browser settings.' : 'Could not open the camera.'); return false } me.srcObject = stream;
 $('meWait').classList.add('hidden'); if (mode === 'solo') return true; if (!window.Peer) { status('Camera is on. Live connection could not load.'); return true } peer = new Peer();
 peer.on('open', id => { if (room) { joinRoom(); return } shareUrl = location.origin + location.pathname + '?room=' + id;
  $('pageUrl').value = shareUrl;
  status('Camera on. Send the link to your person.') });
 peer.on('call', c => { c.answer(stream);
  c.on('stream', showThem) });
 peer.on('connection', c => useConn(c));
 peer.on('error', e => { if (e.type === 'peer-unavailable') { status('Waiting for your person to open the link…');
   setTimeout(joinRoom, 3000) } }); return true }

function joinRoom() { if (!peer) return;
 useConn(peer.connect(room)); const c = peer.call(room, stream);
 c?.on('stream', showThem) }

function showThem(s) { them.srcObject = s;
 $('themWait').classList.add('hidden');
 status('You’re connected ♡') }

function useConn(c) { conn = c;
 c.on('open', () => { if (signalOnConnect) { c.send({ t: 'go' });
   signalOnConnect = false } });
 c.on('data', d => { if (d?.t === 'go') shoot() });
 c.on('close', () => { conn = null;
  them.srcObject = null;
  $('themWait').classList.remove('hidden');
  $('themWait').textContent = 'they left…' }) }

function snap(v, mirror) { if (!v.videoWidth) return null; const c = document.createElement('canvas');
 c.width = 540;
 c.height = 720; const x = c.getContext('2d'),
  r = v.videoWidth / v.videoHeight,
  t = 3 / 4; let sw = v.videoWidth,
  sh = v.videoHeight; if (r > t) sw = sh * t;
 else sh = sw / t; if (mirror) { x.translate(c.width, 0);
  x.scale(-1, 1) } x.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .86) }
async function shoot() { if (busy || !stream) return; if (mode === 'together' && !room && !conn?.open) { status('Send the link and wait for them to join before taking photos.'); return } busy = true;
 shots = [];
 $('startBtn').disabled = true;
 $('booth').scrollIntoView({ behavior: 'smooth', block: 'center' });
 await wait(450); for (let i = 0; i < N; i++) { $('shotCount').textContent = `${i+1}/${N}`;
  status(`Photo ${i+1} of ${N}`); for (let n = 3; n > 0; n--) { $('countdown').textContent = n;
   $('countdown').classList.remove('hidden');
   await wait(800) } $('countdown').classList.add('hidden'); const first = snap(me, true),
   second = mode === 'together' ? snap(them, false) : null;
  shots.push([first, second]);
  $('shotFlash').classList.remove('hidden');
  setTimeout(() => $('shotFlash').classList.add('hidden'), 130);
  await wait(450) } busy = false;
 $('startBtn').disabled = false;
 $('shotCount').textContent = `1/${N}`;
 status('All four shots are ready!');
 $('nameOne').value = '';
 $('nameTwo').value = '';
 $('nameTwoLabel').classList.toggle('hidden', mode !== 'together');
 show(namesModal) }
async function start() { if (!stream && !(await ready())) return; if (mode === 'together') { if (room) { if (conn?.open) conn.send({ t: 'go' });
   else signalOnConnect = true;
   shoot(); return } if (conn?.open) conn.send({ t: 'go' }); } shoot() }

function chooseMode(next) { mode = next;
 document.querySelector('.hero').classList.add('has-started');
 $('booth').classList.remove('hidden');
 $('boothFrames').classList.toggle('solo-layout', next === 'solo');
 $('soloFrame').classList.remove('hidden');
 $('peerFrame').classList.toggle('hidden', next === 'solo');
 $('openLinkBtn').classList.toggle('hidden', next !== 'together');
 $('shotCount').textContent = `1/${N}`;
 status(next === 'solo' ? 'Solo mode · just you.' : 'With someone · invite your person.');
 hide(modeModal);
 requestAnimationFrame(() => $('booth').scrollIntoView({ behavior: 'smooth', block: 'center' })); if (next === 'solo') { if (stream) { stream.getTracks().forEach(t => t.stop());
   stream = null } peer?.destroy();
  peer = null;
  conn = null;
  them.srcObject = null;
  ready() } else { ready() } }
$('startBtn').addEventListener('click', () => { if (room) { mode = 'together';
  start(); return } if (!mode) { show(modeModal); return } start() });
$('soloBtn').addEventListener('click', () => chooseMode('solo'));
$('inviteBtn').addEventListener('click', () => chooseMode('together'));

$('createBtn')?.addEventListener('click', () => show(modeModal));
$('openLinkBtn').addEventListener('click', openLinkModal);
async function openLinkModal() { $('pageUrl').value = shareUrl;
 $('copyStatus').textContent = '';
 show(linkModal); if (!stream) { $('copyStatus').textContent = 'Turning on your camera to make your link…';
  await ready();
  $('copyStatus').textContent = '' } }
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => hide(b.closest('.modal'))));
[modeModal, linkModal].forEach(m => m.addEventListener('click', e => { if (e.target === m) hide(m) }));
document.addEventListener('keydown', e => { if (e.key === 'Escape') {
  [modeModal, linkModal, namesModal, viewer].forEach(hide) } });
$('copyLinkBtn').addEventListener('click', async () => { const i = $('pageUrl'); try { await navigator.clipboard.writeText(i.value) } catch (e) { i.select();
  document.execCommand('copy') } $('copyStatus').textContent = 'Link copied!' });
$('skipNamesBtn').addEventListener('click', () => finishStrip(['', '']));
$('finishNamesBtn').addEventListener('click', () => finishStrip([$('nameOne').value.trim(), mode === 'together' ? $('nameTwo').value.trim() : '']));
async function finishStrip(names) { currentNames = names;
 currentDate = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
 hide(namesModal); const item = { date: currentDate, mode, names, shots: shots.map(pair => [...pair]), coverColor: '#fffdf8', stickers: [], createdAt: Date.now() };
 await saveHistory(item);
 activeStrip = item;
 renderStrip(item);
 show(viewer);
 renderHistory() }

function renderStrip(item) { const s = $('photoStrip');
 s.innerHTML = '';
 s.classList.toggle('solo-strip', item.mode === 'solo');
 item.coverColor = item.coverColor || '#fffdf8';
 item.stickers = item.stickers || [];
 s.style.backgroundColor = item.coverColor; const head = document.createElement('div');
 head.className = 'strip-header'; const deco = document.createElement('div');
 deco.className = 'strip-stickers';
 item.stickers.forEach(st => { const span = document.createElement('span');
  span.className = 'strip-sticker';
  span.textContent = st;
  deco.append(span) }); const title = document.createElement('div');
 title.textContent = item.names.filter(Boolean).join('  &  ') || 'little moments';
 head.append(deco, title);
 s.append(head);
 item.shots.forEach((pair, i) => { const row = document.createElement('div');
  row.className = 'strip-row'; const sources = item.mode === 'solo' ? [pair[0]] : [pair[0], pair[1]];
  sources.forEach((src, j) => { if (src) { const img = new Image();
    img.className = 'strip-photo';
    img.src = src;
    img.alt = `Photo ${i+1}`;
    row.append(img) } else { const blank = document.createElement('div');
    blank.className = 'strip-photo blank-photo';
    row.append(blank) } });
  s.append(row) }); const foot = document.createElement('div');
 foot.className = 'strip-footer'; const d = document.createElement('span');
 d.textContent = item.date; const brand = document.createElement('img');
 brand.className = 'strip-watermark';
 brand.src = 'images/dalawa.png';
 brand.alt = 'dalawa';
 foot.append(d, brand);
 s.append(foot);
 syncCustomizer(item);
 $('stripCaption').textContent = item.mode === 'solo' ? 'a little moment, just for you.' : 'a little moment, together.';
 $('stripHeading').innerHTML = item.mode === 'solo' ? 'your little <em>moments.</em>' : 'our little <em>moments.</em>' }

function syncCustomizer(item) { document.querySelectorAll('.cover-swatch').forEach(b => b.classList.toggle('selected', b.dataset.cover === (item.coverColor || '#fffdf8')));
 $('stickerCount').textContent = item.stickers?.length ? `${item.stickers.length} sticker${item.stickers.length===1?'':'s'} added` : 'No stickers yet';
 $('removeStickerBtn').disabled = !(item.stickers?.length) }

function customizeCover(color) { if (!activeStrip) return;
 activeStrip.coverColor = color;
 $('photoStrip').style.backgroundColor = color;
 syncCustomizer(activeStrip);
 updateHistory(activeStrip) }

function addSticker(sticker) { if (!activeStrip) return;
 activeStrip.stickers = activeStrip.stickers || []; if (activeStrip.stickers.length >= 8) { $('stickerCount').textContent = 'Up to 8 stickers per strip'; return } activeStrip.stickers.push(sticker);
 renderStrip(activeStrip);
 updateHistory(activeStrip) }
async function openSavedStrip(item) { activeStrip = item;
 renderStrip(item);
 show(viewer) }
async function makeCanvas(item) { const solo = item.mode === 'solo',
  W = 300,
  H = 400,
  p = 30,
  g = 9,
  cols = solo ? 1 : 2,
  stripW = p * 2 + W * cols + g * (cols - 1),
  header = 94,
  footer = 76,
  w = stripW,
  h = p + header + item.shots.length * (H + g) - g + footer + p; const c = document.createElement('canvas');
 c.width = w;
 c.height = h; const x = c.getContext('2d');
 x.fillStyle = item.coverColor || '#fffdf8';
 x.fillRect(0, 0, w, h);
 x.textAlign = 'center'; const stickers = item.stickers || []; if (stickers.length) { x.font = '26px system-ui'; const gap = 34,
   total = stickers.length * gap - gap;
  stickers.forEach((st, i) => x.fillText(st, w / 2 - total / 2 + i * gap, p + 24)) } x.fillStyle = '#4b3b5e';
 x.font = '600 25px Arial'; const label = item.names.filter(Boolean).join('  &  ') || 'little moments';
 x.fillText(label, w / 2, p + 55);
 x.fillStyle = '#b6a7c4';
 x.font = '12px Arial';
 x.fillText(solo ? 'A LITTLE MOMENT FOR ME' : 'A LITTLE MOMENT TOGETHER', w / 2, p + 76); for (let i = 0; i < item.shots.length; i++)
  for (let j = 0; j < cols; j++) { const src = item.shots[i][j],
    X = p + j * (W + g),
    Y = p + header + i * (H + g); if (src) { const img = new Image();
    img.src = src;
    await img.decode();
    x.drawImage(img, X, Y, W, H) } else { x.fillStyle = '#eee6f5';
    x.fillRect(X, Y, W, H) } }
 const fy = h - p - 25;
 x.fillStyle = '#95859f';
 x.font = '13px Arial';
 x.fillText(item.date, w / 2 - 48, fy); const watermark = new Image();
 watermark.src = 'images/dalawa.png';
 await watermark.decode(); const markW = 72,
  markH = markW * (watermark.height / watermark.width);
 x.drawImage(watermark, w / 2 + 12, fy - markH + 4, markW, markH); return c }

function downloadCanvas(c) { const a = document.createElement('a');
 a.download = 'dalawa-tayo.png';
 a.href = c.toDataURL('image/png');
 a.click() }
$('saveBtn').addEventListener('click', async () => { if (activeStrip) downloadCanvas(await makeCanvas(activeStrip)) });
document.querySelectorAll('.cover-swatch').forEach(b => b.addEventListener('click', () => customizeCover(b.dataset.cover)));
document.querySelectorAll('.sticker-picker [data-sticker]').forEach(b => b.addEventListener('click', () => addSticker(b.dataset.sticker)));
$('removeStickerBtn').addEventListener('click', () => { if (!activeStrip?.stickers?.length) return;
 activeStrip.stickers.pop();
 renderStrip(activeStrip);
 updateHistory(activeStrip) });
$('againBtn').addEventListener('click', () => { hide(viewer);
 show(modeModal) });
$('closeViewer').addEventListener('click', () => hide(viewer));
$('themeBtn').addEventListener('click', () => { const r = document.documentElement,
  alt = r.dataset.theme !== 'rose';
 r.dataset.theme = alt ? 'rose' : '';
 r.style.setProperty('--bg', alt ? '#fff6fa' : '#fbf8ff');
 r.style.setProperty('--lav', alt ? '#e8aeca' : '#b99be9');
 r.style.setProperty('--lav-dark', alt ? '#c77fa8' : '#9270ca') });
renderHistory();
