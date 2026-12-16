// --------------------
// Global Değişkenler
// --------------------
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const scoreDisplay = document.getElementById('score-display');
const highScoreDisplay = document.getElementById('high-score-display');
const messageArea = document.getElementById('message-area');
const leaderboardList = document.getElementById('leaderboard-list');
const soundToggle = document.getElementById('sound-toggle');

const pauseToggle = document.getElementById('pause-toggle');

// --------------------
// BAĞLANTI TASARRUFU
// Firebase'in ücretsiz planı veritabanına aynı anda en fazla 100 bağlantıya izin verir.
// Bu yüzden oyun bağlantıyı sürekli açık tutmaz: sadece okuma/yazma yaparken açar, işi bitince kapatır.
// Skor tablosu oyun dışındayken birkaç saniyede bir ve her oyun sonunda yenilenir.
// --------------------
const REFRESH_INTERVAL_MS = 20000; // oyun oynanmıyorken skor tablosu bu aralıkla yenilenir
const CLOSE_DELAY_MS = 1500;       // iş bitince bağlantı bu kadar bekleyip kapanır (art arda işler için)
let activeDbJobs = 0;
let closeTimer = null;
database.goOffline(); // sayfa açılır açılmaz bağlantı kurulmasın

function withConnection(job) {
    activeDbJobs++;
    clearTimeout(closeTimer);
    database.goOnline();
    return Promise.resolve().then(job).finally(() => {
        activeDbJobs--;
        if (activeDbJobs === 0) closeTimer = setTimeout(() => database.goOffline(), CLOSE_DELAY_MS);
    });
}

// Aktif sezon (turnuva). Firebase'deki config/currentSeason değiştirilince tablo herkes için sıfırlanır;
// eski sezonun skorları silinmez, kendi yolunda arşiv olarak kalır.
let currentScoresPath = 'scores';

firebase.auth().signInAnonymously()
    .then(() => refreshFromServer())
    .catch((error) => console.error("Giriş Hatası:", error));

function applySeason(seasonId) {
    try { currentScoresPath = GameLogic.scoresPath(seasonId); }
    catch (e) { console.error(e); currentScoresPath = 'scores'; }
}

function myRecordRef() {
    const user = firebase.auth().currentUser;
    return user ? database.ref(currentScoresPath + '/' + user.uid) : null;
}

// Sol üstteki rekor tablodaki kayıttan okunur; böylece tabloyla hep aynıdır
function applyMyRecord(record) {
    highScore = record ? record.score : 0;
    updateHighScoreDisplay();
    if (record && !currentUsername) suggestedName = record.name; // isim kutusuna önceki isim yazılır
}

let refreshing = null;
function refreshFromServer() {
    if (refreshing) return refreshing; // aynı anda iki yenileme yapma
    refreshing = withConnection(async () => {
        const season = await database.ref('config/currentSeason').once('value').then((snap) => snap.val(), () => null);
        applySeason(season);
        const ref = myRecordRef();
        const [board, mine] = await Promise.all([
            database.ref(currentScoresPath).orderByChild('score').limitToLast(10).once('value'),
            ref ? ref.once('value') : Promise.resolve(null),
        ]);
        renderLeaderboard(board);
        if (mine) applyMyRecord(mine.val());
    }).catch((error) => console.error("Skorlar yenilenemedi:", error))
      .finally(() => { refreshing = null; });
    return refreshing;
}

// Oyun oynanmıyorken ve sayfa görünürken tabloyu ara ara yenile
setInterval(() => {
    if (!document.hidden && ['idle', 'name', 'over'].includes(state)) refreshFromServer();
}, REFRESH_INTERVAL_MS);
document.addEventListener('visibilitychange', () => {
    if (!document.hidden && ['idle', 'name', 'over'].includes(state)) refreshFromServer();
});

function updateHighScoreDisplay() {
    highScoreDisplay.textContent = `Rekorun: ${highScore}`;
}

// --------------------
// PLAYER & SETTINGS
// --------------------
const playerSprite = new Image();
playerSprite.src = 'player_sprite.png';

const PLAYER_WIDTH = 24;
const PLAYER_HEIGHT = 50;
const WIDTH = 600;
const HEIGHT = 400;
const JUMP_POWER = 3.8;
const GRAVITY = 0.25;
const PIPE_WIDTH = 50;
const PIPE_GAP = GameLogic.RULES.PIPE_GAP;
const MIN_PIPE_GAP = GameLogic.RULES.MIN_PIPE_GAP;
const GAP_SHRINK = GameLogic.RULES.GAP_SHRINK;
const BASE_PIPE_SPEED = GameLogic.RULES.BASE_PIPE_SPEED;
const SPEED_STEP = GameLogic.RULES.SPEED_STEP;
const MAX_PIPE_SPEED = GameLogic.RULES.MAX_PIPE_SPEED;
const PIPE_INTERVAL = 1800;

const COUNTDOWN_STEP_MS = 700; // 3-2-1 sayımında her sayının süresi
const CRASH_MS = 650;          // çarpışma efektinin süresi
const BANNER_MS = 1500;        // "Hız arttı!" yazısının ekranda kalma süresi
const RESTART_GUARD_MS = 600;  // oyun bitince yanlışlıkla hemen yeniden başlamayı engeller

// Her 10 puanda dağların tonu değişir; hepsi CS turuncusunun (#ff8c00) tonları
const LEVEL_COLORS = ['#ff8c00', '#f26b00', '#ffa31a', '#e0560b', '#ffb52e', '#d14800', '#ff9640', '#bf3d00', '#ffc04d', '#a83300'];

let player = { x: 50, y: HEIGHT / 2, width: PLAYER_WIDTH, height: PLAYER_HEIGHT, velocity: 0 };
let state = 'idle'; // idle | name | countdown | playing | paused | resuming | crash | over
let currentPipeSpeed = BASE_PIPE_SPEED;
let currentPipeGap = PIPE_GAP;
let score = 0;
let highScore = 0; // tablodaki kayıttan yüklenir (refreshFromServer)
let suggestedName = '';
let pausedPipeElapsed = 0; // duraklatılınca bir sonraki dağa kalan süre korunur
localStorage.removeItem('cspeak_flappy_high_score'); // eski, cihaza özel rekor artık kullanılmıyor
let pipes = [];
let lastPipeTime = 0;
let framesSinceStart = 0;
let currentUsername = null;
let flameFrames = 0; // zıpladıktan sonra jetpack alevinin kaç kare görüneceği
let stateStart = 0;  // mevcut duruma geçilen an (ms)
let banner = null;   // { text, start }
let confetti = [];
let bgOffset = 0;    // arka plan kaydırma miktarı

highScoreDisplay.textContent = 'Rekorun: …';

// --------------------
// SES EFEKTLERİ (dosya gerektirmez, tarayıcıda üretilir)
// --------------------
let soundOn = localStorage.getItem('cspeak_sound') !== 'off';
let audioCtx = null;

function getAudio() {
    if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
}

function tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
    if (!soundOn) return;
    const a = getAudio(); if (!a) return;
    const t = a.currentTime + delay;
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(a.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
}

function noise(dur, vol) {
    if (!soundOn) return;
    const a = getAudio(); if (!a) return;
    const buffer = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = a.createBufferSource();
    const filter = a.createBiquadFilter();
    const gain = a.createGain();
    src.buffer = buffer;
    filter.type = 'lowpass'; filter.frequency.value = 900;
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(a.destination);
    src.start();
}

const sfx = {
    jump: () => tone(420, 0.12, 'square', 0.05, 720),
    point: () => { tone(880, 0.08, 'sine', 0.1); tone(1320, 0.12, 'sine', 0.08, null, 0.07); },
    crash: () => { noise(0.35, 0.3); tone(170, 0.4, 'sawtooth', 0.08, 40); },
    level: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, 'triangle', 0.09, null, i * 0.08)),
    count: (last) => tone(last ? 880 : 440, 0.15, 'sine', 0.12),
    record: () => [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.16, 'triangle', 0.09, null, i * 0.09)),
};

function updateSoundButton() {
    soundToggle.textContent = soundOn ? '🔊' : '🔇';
    soundToggle.setAttribute('aria-label', soundOn ? 'Sesi kapat' : 'Sesi aç');
}
soundToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    soundOn = !soundOn;
    localStorage.setItem('cspeak_sound', soundOn ? 'on' : 'off');
    updateSoundButton();
    if (soundOn) tone(660, 0.1);
});
updateSoundButton();

// --------------------
// ARKA PLAN: yıldızlar ve iki katman kayan dağ silueti
// --------------------
const stars = Array.from({ length: 70 }, () => ({
    x: Math.random() * WIDTH,
    y: Math.random() * HEIGHT * 0.7,
    r: Math.random() * 1.3 + 0.3,
    phase: Math.random() * Math.PI * 2,
    speed: Math.random() * 0.002 + 0.001,
}));

// Yan yana döşenebilen (kesintisiz kayan) dağ şeridi çizer
function makeMountainLayer(tileWidth, baseY, minH, maxH, color, snowColor) {
    const layer = document.createElement('canvas');
    layer.width = tileWidth; layer.height = HEIGHT;
    const g = layer.getContext('2d');
    const points = [[0, baseY - minH]];
    let x = 0;
    while (x < tileWidth - 120) {
        x += 60 + Math.random() * 80;
        const peak = points.length % 2 === 1;
        points.push([x, baseY - (peak ? minH + Math.random() * (maxH - minH) : minH * (0.4 + Math.random() * 0.4))]);
    }
    points.push([tileWidth, baseY - minH]); // başı ve sonu aynı yükseklikte: kesintisiz döşenir
    g.fillStyle = color;
    g.beginPath(); g.moveTo(0, HEIGHT);
    points.forEach(([px, py]) => g.lineTo(px, py));
    g.lineTo(tileWidth, HEIGHT); g.closePath(); g.fill();
    if (snowColor) {
        // Tepelere kar örtüsü
        g.fillStyle = snowColor;
        for (let i = 1; i < points.length - 1; i++) {
            const [px, py] = points[i], [ax, ay] = points[i - 1], [bx, by] = points[i + 1];
            if (py >= ay || py >= by) continue; // sadece zirveler
            const k = 0.22;
            g.beginPath();
            g.moveTo(px, py);
            g.lineTo(px + (bx - px) * k, py + (by - py) * k);
            g.lineTo(px + (bx - px) * k * 0.5, py + (by - py) * k * 0.75);
            g.lineTo(px, py + (Math.min(ay, by) - py) * k * 0.9);
            g.lineTo(px + (ax - px) * k * 0.5, py + (ay - py) * k * 0.75);
            g.lineTo(px + (ax - px) * k, py + (ay - py) * k);
            g.closePath(); g.fill();
        }
    }
    return layer;
}

const farMountains = makeMountainLayer(1200, HEIGHT, 90, 200, '#14234a', 'rgba(220,230,255,0.35)');
const nearMountains = makeMountainLayer(1200, HEIGHT + 10, 50, 120, '#1c3366', 'rgba(240,245,255,0.6)');

function drawBackground(now) {
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, '#040814');
    sky.addColorStop(1, '#0c1d45');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    stars.forEach(s => {
        const x = ((s.x - bgOffset * 0.05) % WIDTH + WIDTH) % WIDTH;
        ctx.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(now * s.speed + s.phase));
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;

    [[farMountains, 0.15], [nearMountains, 0.4]].forEach(([layer, factor]) => {
        const x = -((bgOffset * factor) % layer.width);
        ctx.drawImage(layer, x, 0);
        ctx.drawImage(layer, x + layer.width, 0);
    });
}

// --------------------
// DAĞ ENGELLER (çarpışma kutusu dikdörtgenin aynısı; çizim dikdörtgenin dışına taşmaz)
// --------------------
function shade(hex, percent) {
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(c + (percent / 100) * 255)));
    return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

function drawPillar(x, y, w, h, color, isTop, seed) {
    if (h <= 0) return;
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, shade(color, 12));
    g.addColorStop(0.55, color);
    g.addColorStop(1, shade(color, -18));
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    // Kaya çatlakları
    ctx.strokeStyle = 'rgba(11, 31, 77, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0, yy = y + 22; yy < y + h - 12; i++, yy += 34) {
        const off = ((seed * 7 + i * 13) % 20) + 6;
        ctx.beginPath();
        ctx.moveTo(x + off, yy);
        ctx.lineTo(x + off + 10, yy + 6);
        ctx.lineTo(x + off + 6, yy + 14);
        ctx.stroke();
    }

    // Dış çizgi
    ctx.strokeStyle = 'rgba(11, 31, 77, 0.8)';
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

    ctx.fillStyle = '#f4f8ff';
    if (!isTop) {
        // Alttaki dağın tepesinde kar ve aşağı doğru erimiş kar damlaları
        ctx.fillRect(x, y, w, 7);
        for (let dx = 4; dx < w - 4; dx += 11) {
            const len = 4 + ((seed + dx) % 7);
            ctx.fillRect(x + dx, y + 6, 6, len);
            ctx.beginPath();
            ctx.arc(x + dx + 3, y + 6 + len, 3, 0, Math.PI);
            ctx.fill();
        }
    } else {
        // Üstteki dağın alt ucunda buz şeridi
        ctx.fillStyle = 'rgba(190, 225, 255, 0.9)';
        ctx.fillRect(x, y + h - 6, w, 6);
        for (let dx = 0; dx < w; dx += 10) {
            ctx.beginPath();
            ctx.moveTo(x + dx, y + h - 6);
            ctx.lineTo(x + dx + 5, y + h - 13);
            ctx.lineTo(x + dx + 10, y + h - 6);
            ctx.closePath(); ctx.fill();
        }
    }
}

// --------------------
// OYUNCU: beyaz konturlu maskot
// --------------------
let outlinedSprite = null;
function buildOutlinedSprite(img) {
    const t = 7; // kontur kalınlığı (görselin kendi pikseli; oyunda yaklaşık 1.7 piksel)
    const c = document.createElement('canvas');
    c.width = img.naturalWidth + t * 2;
    c.height = img.naturalHeight + t * 2;
    const g = c.getContext('2d');
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
        g.drawImage(img, t + Math.cos(a) * t, t + Math.sin(a) * t);
    }
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(img, t, t);
    return { canvas: c, pad: t };
}
playerSprite.addEventListener('load', () => { outlinedSprite = buildOutlinedSprite(playerSprite); });
if (playerSprite.complete && playerSprite.naturalWidth) outlinedSprite = buildOutlinedSprite(playerSprite);

function drawPlayer() {
    const cx = player.x + player.width / 2;
    const cy = player.y + player.height / 2;
    // Yükselirken hafif yukarı, düşerken aşağı eğil
    const angle = Math.max(-0.35, Math.min(0.5, player.velocity * 0.07));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    if (flameFrames > 0) {
        // Sırt çantasının (kalemin) ucundan aşağı doğru titreyen alev
        const fx = -player.width / 2 + 4;
        const fy = player.height * 0.30;
        const len = 8 + Math.random() * 6 + flameFrames * 0.6;
        ctx.fillStyle = '#ff6a00';
        ctx.beginPath(); ctx.moveTo(fx - 4, fy); ctx.lineTo(fx + 4, fy); ctx.lineTo(fx, fy + len); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath(); ctx.moveTo(fx - 2, fy); ctx.lineTo(fx + 2, fy); ctx.lineTo(fx, fy + len * 0.6); ctx.closePath(); ctx.fill();
        flameFrames--;
    }
    if (outlinedSprite) {
        const k = player.width / playerSprite.naturalWidth;
        const w = outlinedSprite.canvas.width * k, h = outlinedSprite.canvas.height * k;
        ctx.drawImage(outlinedSprite.canvas, -w / 2, -h / 2, w, h);
    } else {
        ctx.drawImage(playerSprite, -player.width / 2, -player.height / 2, player.width, player.height);
    }
    ctx.restore();
}

// --------------------
// GAME MECHANICS
// --------------------
function createPipe() {
    const minHeight = 50;
    const maxHeight = HEIGHT - currentPipeGap - 50;
    const topHeight = Math.floor(Math.random() * (maxHeight - minHeight + 1)) + minHeight;
    const level = Math.min(Math.floor(score / 10), LEVEL_COLORS.length - 1);
    pipes.push({
        x: WIDTH, topHeight, bottomY: topHeight + currentPipeGap, passed: false,
        color: LEVEL_COLORS[level], seed: Math.floor(Math.random() * 100),
    });
}

function checkCollision() {
    return GameLogic.collides(player, pipes, PIPE_WIDTH, HEIGHT);
}

function onPointScored() {
    score++;
    scoreDisplay.textContent = `Skor: ${score}`;
    // Puan yazısı bir anlığına büyüsün
    scoreDisplay.classList.remove('pop');
    void scoreDisplay.offsetWidth;
    scoreDisplay.classList.add('pop');

    // Zorluk: 10'un katlarında hız artar, 20'nin katlarında boru arası oransal küçülür
    const next = GameLogic.difficultyAfterPoint(score, currentPipeSpeed, currentPipeGap);
    currentPipeSpeed = next.speed;
    currentPipeGap = next.gap;
    const messages = next.messages;
    if (messages.length) {
        banner = { text: messages.join(' '), start: performance.now() };
        sfx.level();
    } else {
        sfx.point();
    }
}

function update(now) {
    if (state === 'idle' || state === 'name' || state === 'countdown' || state === 'over') {
        bgOffset += BASE_PIPE_SPEED * 0.6;
    }

    if (state === 'idle' || state === 'name' || state === 'countdown') {
        // Başlamadan önce maskot olduğu yerde hafifçe süzülür
        player.y = HEIGHT / 2 - player.height / 2 + Math.sin(now / 300) * 6;
        player.velocity = Math.cos(now / 300) * -0.8;
    }

    if (state === 'countdown' && now - stateStart >= COUNTDOWN_STEP_MS * 3) {
        state = 'playing';
        stateStart = now;
        player.velocity = 0;
        framesSinceStart = 0;
        lastPipeTime = Date.now();
    }

    if (state === 'resuming' && now - stateStart >= COUNTDOWN_STEP_MS * 3) {
        state = 'playing';
        stateStart = now;
        player.velocity = -1; // kaldığı yerden hafif bir zıplamayla devam eder
        lastPipeTime = Date.now() - pausedPipeElapsed;
    }

    if (state === 'playing') {
        framesSinceStart++;
        if (framesSinceStart > 15) player.velocity += GRAVITY;
        player.y += player.velocity;
        bgOffset += currentPipeSpeed;

        pipes.forEach(pipe => {
            pipe.x -= currentPipeSpeed;
            if (!pipe.passed && pipe.x + PIPE_WIDTH < player.x) {
                pipe.passed = true;
                onPointScored();
            }
        });
        pipes = pipes.filter(pipe => pipe.x + PIPE_WIDTH > 0);

        if (Date.now() - lastPipeTime > PIPE_INTERVAL) {
            createPipe();
            lastPipeTime = Date.now();
        }

        if (checkCollision()) startCrash(now);
    }

    if (state === 'crash') {
        // Çarpışmadan sonra maskot düşmeye devam eder (ekranın altında durur)
        player.velocity += GRAVITY;
        player.y = Math.min(HEIGHT - player.height, player.y + player.velocity);
        if (now - stateStart >= CRASH_MS) finishGame(now);
    }

    confetti.forEach(p => {
        p.vy += 0.08; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
    });
    confetti = confetti.filter(p => p.y < HEIGHT + 20);
}

function draw(now) {
    ctx.save();
    if (state === 'crash') {
        // Ekran sallanması: zamanla azalır
        const t = 1 - (now - stateStart) / CRASH_MS;
        const amp = 9 * Math.max(0, t);
        ctx.translate((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp);
    }

    drawBackground(now);
    pipes.forEach(pipe => {
        drawPillar(pipe.x, 0, PIPE_WIDTH, pipe.topHeight, pipe.color, true, pipe.seed);
        drawPillar(pipe.x, pipe.bottomY, PIPE_WIDTH, HEIGHT - pipe.bottomY, pipe.color, false, pipe.seed);
    });
    drawPlayer();
    ctx.restore();

    if (state === 'crash') {
        // Kısa beyaz parlama
        const flash = Math.max(0, 1 - (now - stateStart) / 250);
        if (flash > 0) {
            ctx.fillStyle = `rgba(255, 255, 255, ${0.75 * flash})`;
            ctx.fillRect(0, 0, WIDTH, HEIGHT);
        }
    }

    if (state === 'countdown' || state === 'resuming') {
        const step = Math.floor((now - stateStart) / COUNTDOWN_STEP_MS);
        const t = ((now - stateStart) % COUNTDOWN_STEP_MS) / COUNTDOWN_STEP_MS;
        if (step < 3) drawBigText(String(3 - step), 1.6 - t * 0.6, 1 - t * 0.6);
    }

    if (state === 'paused') {
        ctx.fillStyle = 'rgba(4, 8, 20, 0.55)';
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    if (banner) {
        const t = (now - banner.start) / BANNER_MS;
        if (t >= 1) {
            banner = null;
        } else {
            const alpha = t < 0.15 ? t / 0.15 : t > 0.75 ? (1 - t) / 0.25 : 1;
            const scale = t < 0.15 ? 0.6 + (t / 0.15) * 0.5 : 1.1 - Math.min(t, 0.3) * 0.33;
            drawBigText(banner.text, scale * 0.45, alpha, HEIGHT * 0.25, '#ff8c00');
        }
    }

    confetti.forEach(p => {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
    });
}

function drawBigText(text, scale, alpha, y = HEIGHT / 2, color = '#ffffff') {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(WIDTH / 2, y);
    ctx.scale(scale, scale);
    ctx.font = 'bold 80px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
}

// Tek bir çizim döngüsü her zaman çalışır; oyunun durumu neyin çizileceğini belirler
let lastCountShown = -1;
function frame(now) {
    if (state === 'countdown' || state === 'resuming') {
        const step = Math.floor((now - stateStart) / COUNTDOWN_STEP_MS);
        if (step !== lastCountShown && step < 3) { lastCountShown = step; sfx.count(step === 2); }
    }
    update(now);
    draw(now);
    requestAnimationFrame(frame);
}

function startGame() {
    if (!['idle', 'name', 'over'].includes(state)) return;
    if (currentUsername === null) {
        // Bazı tarayıcılar prompt() penceresini engeller; ismi oyunun içindeki kutudan al
        showNameForm();
        return;
    }
    score = 0;
    player.velocity = 0;
    pipes = [];
    confetti = [];
    banner = null;
    currentPipeSpeed = BASE_PIPE_SPEED;
    currentPipeGap = PIPE_GAP;
    scoreDisplay.textContent = 'Skor: 0';
    messageArea.style.display = 'none';
    lastCountShown = -1;
    state = 'countdown';
    stateStart = performance.now();
}

function showNameForm() {
    state = 'name';
    messageArea.replaceChildren();
    const form = document.createElement('form');
    form.id = 'name-form';
    const label = document.createElement('div');
    label.className = 'go-title';
    label.textContent = 'Adın ne?';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 30; // veritabanı kuralları en fazla 30 karaktere izin veriyor
    input.placeholder = 'Ad Soyad';
    input.value = suggestedName; // daha önce oynadıysa ismi hazır gelir
    input.autocomplete = 'name';
    const button = document.createElement('button');
    button.type = 'submit';
    button.textContent = 'Başla';
    form.append(label, input, button);
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = GameLogic.cleanName(input.value);
        if (!name) { input.focus(); return; }
        currentUsername = name;
        state = 'idle';
        startGame();
    });
    messageArea.appendChild(form);
    messageArea.style.display = 'block';
    setTimeout(() => input.focus(), 0);
}

function pauseGame() {
    if (state !== 'playing' && state !== 'resuming') return;
    if (state === 'playing') pausedPipeElapsed = Date.now() - lastPipeTime;
    state = 'paused';
    stateStart = performance.now();
    messageArea.replaceChildren();
    const title = document.createElement('div');
    title.className = 'go-title';
    title.textContent = '⏸ Duraklatıldı';
    const hint = document.createElement('div');
    hint.className = 'go-hint';
    hint.textContent = 'Devam etmek için dokun';
    messageArea.append(title, hint);
    messageArea.style.display = 'block';
    pauseToggle.textContent = '▶';
    pauseToggle.setAttribute('aria-label', 'Devam et');
}

function resumeGame() {
    if (state !== 'paused') return;
    messageArea.style.display = 'none';
    lastCountShown = -1;
    state = 'resuming';
    stateStart = performance.now();
    pauseToggle.textContent = '⏸';
    pauseToggle.setAttribute('aria-label', 'Duraklat');
}

pauseToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state === 'paused') resumeGame(); else pauseGame();
});

// Telefon kilitlenince, sekme değişince ya da pencere arka plana geçince oyun kendiliğinden durur
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
window.addEventListener('blur', pauseGame);

function startCrash(now) {
    state = 'crash';
    stateStart = now;
    flameFrames = 0;
    sfx.crash();
    // Telefon kısa bir süre titrer (Android tarayıcılarında; iPhone Safari bu özelliği desteklemiyor)
    if (navigator.vibrate) navigator.vibrate([70, 40, 140]);
}

function finishGame(now) {
    state = 'over';
    stateStart = now;

    const isNewRecord = score > highScore && score > 0;
    if (isNewRecord) {
        highScore = score;
        updateHighScoreDisplay();
        launchConfetti();
        sfx.record();
    }

    const rankLine = showGameOver(isNewRecord);
    saveScoreAndShowRank(rankLine);
}

function launchConfetti() {
    const colors = ['#ff8c00', '#ff8c00', '#ffb52e', '#ffffff', '#0b2a6b'];
    for (let i = 0; i < 140; i++) {
        confetti.push({
            x: WIDTH / 2 + (Math.random() - 0.5) * 80,
            y: HEIGHT * 0.35,
            vx: (Math.random() - 0.5) * 9,
            vy: -Math.random() * 6 - 2,
            rot: Math.random() * Math.PI,
            vr: (Math.random() - 0.5) * 0.4,
            size: 6 + Math.random() * 6,
            color: colors[i % colors.length],
        });
    }
}

function showGameOver(isNewRecord) {
    messageArea.replaceChildren();
    const add = (text, className) => {
        const el = document.createElement('div');
        el.textContent = text;
        el.className = className;
        messageArea.appendChild(el);
        return el;
    };
    add(isNewRecord ? '🎉 Yeni rekor!' : 'Bitti!', isNewRecord ? 'go-title go-record' : 'go-title');
    add(`Skor: ${score}`, 'go-score');
    add(`Rekorun: ${highScore}`, 'go-line');
    const rankLine = add('', 'go-line');
    add('Tekrar oynamak için dokun', 'go-hint');
    messageArea.style.display = 'block';
    return rankLine;
}

function saveScoreAndShowRank(rankLine) {
    const user = firebase.auth().currentUser;
    if (!user || !currentUsername) return;
    rankLine.textContent = 'Sıralaman hesaplanıyor…';
    const newScore = score;

    withConnection(async () => {
        const ref = myRecordRef();
        const path = currentScoresPath;
        // Sadece oyuncunun önceki rekorundan yüksekse kaydet; düşük skor rekoru silmesin
        const record = newScore > 0
            ? (await ref.transaction((current) => {
                if (!GameLogic.shouldReplaceRecord(current, newScore)) return; // undefined: değişiklik yok
                return { name: currentUsername, score: newScore, timestamp: Date.now() };
            })).snapshot.val()
            : (await ref.once('value')).val();

        if (!record) { rankLine.textContent = ''; }
        else {
            if (record.score > highScore) { highScore = record.score; updateHighScoreDisplay(); }
            // Tablodaki sıra: senden yüksek skoru olan oyuncu sayısı + 1
            const higher = await database.ref(path).orderByChild('score').startAt(record.score + 1).once('value');
            rankLine.textContent = `Tablodaki sıran: #${GameLogic.rankFromHigherCount(higher.numChildren())} (en iyin: ${record.score})`;
        }
        renderLeaderboard(await database.ref(path).orderByChild('score').limitToLast(10).once('value'));
    }).catch((error) => {
        console.error("Skor kaydedilemedi:", error);
        rankLine.textContent = '';
    });
}

// --------------------
// 🔥 GLOBAL CONTROLS (Tüm Cihazlar İçin)
// --------------------
function handleAction(e) {
    const target = e.target;
    if (target && (target.id === 'leaderboard-list' || target.tagName === 'LI')) return;
    if (target && target.closest && target.closest('#sound-toggle, #pause-toggle, #leaderboard-container, #name-form')) return;

    getAudio(); // iOS: ses ancak kullanıcı dokunuşuyla açılabilir

    if (state === 'playing') {
        player.velocity = -JUMP_POWER;
        flameFrames = 12;
        sfx.jump();
    } else if (state === 'paused' && performance.now() - stateStart > 300) {
        resumeGame();
    } else if (state === 'idle') {
        startGame();
    } else if (state === 'over' && performance.now() - stateStart > RESTART_GUARD_MS) {
        startGame();
    }
}

// Hem dokunma hem tıklama için tek kontrol
window.addEventListener('touchstart', (e) => {
    handleAction(e);
    if (['playing', 'countdown', 'paused', 'resuming'].includes(state) && e.cancelable) e.preventDefault();
}, { passive: false });

window.addEventListener('mousedown', (e) => {
    if (e.type === 'mousedown' && 'ontouchstart' in window) return; // Çift tetiklemeyi engelle
    handleAction(e);
});

window.addEventListener('keydown', (e) => {
    if (state === 'name') return; // isim yazarken boşluk tuşu oyunu etkilemesin
    if (e.code === 'Space') { e.preventDefault(); handleAction(e); }
    if (e.code === 'KeyP' || e.code === 'Escape') { if (state === 'paused') resumeGame(); else pauseGame(); }
});

// --------------------
// SCOREBOARD & RESIZE
// --------------------
// Skor tablosu: oyun dışındayken ara ara ve her oyun sonunda yenilenir (bkz. refreshFromServer)
const MEDALS = ['🥇', '🥈', '🥉'];

function renderLeaderboard(snapshot) {
    const myUid = firebase.auth().currentUser && firebase.auth().currentUser.uid;
    const scores = [];
    snapshot.forEach(child => {
        scores.push({ ...child.val(), uid: child.key });
    });
    // Büyükten küçüğe sırala ve listeyi oluştur
    const sorted = GameLogic.sortLeaderboard(scores);
    leaderboardList.replaceChildren();
    sorted.forEach((item, i) => {
        const li = document.createElement('li');
        if (i < 3) li.classList.add('top' + (i + 1));
        if (item.uid === myUid) li.classList.add('me'); // oyuncunun kendi satırı
        // İsim kullanıcıdan geldiği için HTML olarak değil, düz metin olarak yazılır (XSS koruması)
        const nameSpan = document.createElement('span');
        nameSpan.textContent = `${MEDALS[i] || (i + 1) + '.'} ${item.name}`;
        const scoreSpan = document.createElement('span');
        scoreSpan.className = 'lb-score';
        scoreSpan.textContent = item.score;
        li.append(nameSpan, ' ', scoreSpan);
        leaderboardList.appendChild(li);
    });
}

function resizeCanvas() {
    const container = document.getElementById('game-container');
    const cw = container.clientWidth;
    if (cw < WIDTH) {
        canvas.style.width = cw + 'px';
        canvas.style.height = (cw / (WIDTH / HEIGHT)) + 'px';
    }
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
messageArea.style.display = 'block';
requestAnimationFrame(frame);
