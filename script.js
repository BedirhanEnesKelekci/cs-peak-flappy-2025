// --------------------
// Global Değişkenler
// --------------------
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const scoreDisplay = document.getElementById('score-display');
const highScoreDisplay = document.getElementById('high-score-display');
const messageArea = document.getElementById('message-area');
const leaderboardList = document.getElementById('leaderboard-list'); 

firebase.auth().signInAnonymously()
    .then(() => { fetchLeaderboard(); })
    .catch((error) => console.error("Giriş Hatası:", error));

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
const PIPE_GAP = 120; // başlangıçtaki boru arası boşluk
const MIN_PIPE_GAP = 85; // boşluk bundan daha fazla küçülmez
const GAP_SHRINK = 0.92; // her 20 puanda boşluk %8 küçülür
const BASE_PIPE_SPEED = 2.5;
const SPEED_STEP = 0.5; // her 10 puanda hız artışı
const MAX_PIPE_SPEED = 7; // hız bundan daha fazla artmaz (90 puanda ulaşılır)
const PIPE_INTERVAL = 1800; 

let player = { x: 50, y: HEIGHT / 2, width: PLAYER_WIDTH, height: PLAYER_HEIGHT, velocity: 0 };
let currentPipeSpeed = BASE_PIPE_SPEED;
let currentPipeGap = PIPE_GAP;
let isPlaying = false;
let score = 0;
let highScore = localStorage.getItem('cspeak_flappy_high_score') || 0;
let pipes = [];
let lastPipeTime = 0;
let animationFrameId; // iOS akıcılığı için setInterval yerine bu kullanılacak
let framesSinceStart = 0;
let currentUsername = null;
let flameFrames = 0; // zıpladıktan sonra jetpack alevinin kaç kare görüneceği

highScoreDisplay.textContent = `En Yüksek Skor: ${highScore}`;

// --------------------
// GAME MECHANICS
// --------------------
function createPipe() {
    const minHeight = 50;
    const maxHeight = HEIGHT - currentPipeGap - 50;
    const topHeight = Math.floor(Math.random() * (maxHeight - minHeight + 1)) + minHeight;
    pipes.push({ x: WIDTH, topHeight, bottomY: topHeight + currentPipeGap, passed: false });
}

// iOS ve Modern Tarayıcılar için Akıcı Döngü
function gameLoop() {
    if (!isPlaying) return;

    framesSinceStart++;
    if (framesSinceStart > 15) player.velocity += GRAVITY;
    player.y += player.velocity;

    pipes.forEach(pipe => {
        pipe.x -= currentPipeSpeed;
        if (!pipe.passed && pipe.x + PIPE_WIDTH < player.x) {
            score++;
            scoreDisplay.textContent = `Skor: ${score}`;
            pipe.passed = true;
            // Zorluk: 10'un katlarında hız artar, 20'nin katlarında boru arası oransal küçülür
            if (score % 10 === 0) currentPipeSpeed = Math.min(MAX_PIPE_SPEED, currentPipeSpeed + SPEED_STEP);
            if (score % 20 === 0) currentPipeGap = Math.max(MIN_PIPE_GAP, Math.round(currentPipeGap * GAP_SHRINK));
        }
    });

    pipes = pipes.filter(pipe => pipe.x + PIPE_WIDTH > 0);
    const now = Date.now();
    if (now - lastPipeTime > PIPE_INTERVAL) {
        createPipe();
        lastPipeTime = now;
    }

    if (checkCollision()) { gameOver(); return; }

    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    pipes.forEach(pipe => {
        ctx.fillStyle = '#ff8c00';
        ctx.fillRect(pipe.x, 0, PIPE_WIDTH, pipe.topHeight);
        ctx.fillRect(pipe.x, pipe.bottomY, PIPE_WIDTH, HEIGHT - pipe.bottomY);
    });
    drawPlayer();

    animationFrameId = requestAnimationFrame(gameLoop);
}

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
    ctx.drawImage(playerSprite, -player.width / 2, -player.height / 2, player.width, player.height);
    ctx.restore();
}

function checkCollision() {
    if (player.y + player.height > HEIGHT || player.y < 0) return true;
    for (const pipe of pipes) {
        const left = player.x + 5, right = player.x + player.width - 2;
        const top = player.y + 10, bottom = player.y + player.height - 2;
        if (right > pipe.x && left < pipe.x + PIPE_WIDTH) {
            if (top < pipe.topHeight || bottom > pipe.bottomY) return true;
        }
    }
    return false;
}

function startGame() {
    if (isPlaying) return;
    if (currentUsername === null) {
        let name = prompt("Lütfen Ad Soyad girin (en fazla 30 karakter):", "");
        if (!name || !name.trim()) return;
        // Veritabanı kuralları 30 karakterden uzun isimleri reddeder, bu yüzden kısalt
        currentUsername = name.trim().slice(0, 30);
    }
    isPlaying = true;
    score = 0;
    player.y = HEIGHT / 2;
    player.velocity = 0;
    pipes = [];
    currentPipeSpeed = BASE_PIPE_SPEED;
    currentPipeGap = PIPE_GAP;
    scoreDisplay.textContent = 'Skor: 0';
    messageArea.style.display = 'none';
    lastPipeTime = Date.now();
    framesSinceStart = 0;
    
    cancelAnimationFrame(animationFrameId);
    gameLoop();
}

function gameOver() {
    isPlaying = false;
    cancelAnimationFrame(animationFrameId);
    
    const user = firebase.auth().currentUser;
    if (score > 0 && currentUsername && user) {
        // Sadece oyuncunun önceki rekorundan yüksekse kaydet; düşük skor rekoru silmesin
        const newScore = score;
        database.ref('scores/' + user.uid).transaction((current) => {
            if (current && current.score >= newScore) return; // undefined: değişiklik yok
            return { name: currentUsername, score: newScore, timestamp: Date.now() };
        }).then(() => fetchLeaderboard())
          .catch((error) => console.error("Skor kaydedilemedi:", error));
    }

    if (score > highScore) {
        highScore = score;
        localStorage.setItem('cspeak_flappy_high_score', highScore);
        highScoreDisplay.textContent = `En Yüksek Skor: ${highScore}`;
    }
    
    messageArea.textContent = `Bitti! Skor: ${score}. Devam Etmek İçin Dokun!`;
    messageArea.style.display = 'block';
}

// --------------------
// 🔥 GLOBAL CONTROLS (Tüm Cihazlar İçin)
// --------------------
function handleAction(e) {
    if (e.target.id === 'leaderboard-list' || e.target.tagName === 'LI') return;
    
    if (!isPlaying) {
        startGame();
    } else {
        player.velocity = -JUMP_POWER;
        flameFrames = 12;
    }
}

// Hem dokunma hem tıklama için tek kontrol
window.addEventListener('touchstart', (e) => {
    handleAction(e);
    if (isPlaying && e.cancelable) e.preventDefault();
}, { passive: false });

window.addEventListener('mousedown', (e) => {
    if (e.type === 'mousedown' && 'ontouchstart' in window) return; // Çift tetiklemeyi engelle
    handleAction(e);
});

window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); handleAction(e); }
});

// --------------------
// SCOREBOARD & RESIZE
// --------------------
function fetchLeaderboard() {
    // BURASI GÜNCELLENDİ: limitToLast(5) -> limitToLast(10)
    database.ref('scores').orderByChild('score').limitToLast(10).once('value', (snapshot) => {
        const scores = [];
        snapshot.forEach(child => {
            scores.push(child.val());
        });
        // Büyükten küçüğe sırala ve listeyi oluştur
        scores.sort((a, b) => b.score - a.score);
        leaderboardList.innerHTML = '';
        scores.forEach((item, i) => {
            const li = document.createElement('li');
            // İsim kullanıcıdan geldiği için HTML olarak değil, düz metin olarak yazılır (XSS koruması)
            const nameSpan = document.createElement('span');
            nameSpan.textContent = `${i + 1}. ${item.name}`;
            const scoreSpan = document.createElement('span');
            scoreSpan.textContent = item.score;
            li.append(nameSpan, ' ', scoreSpan);
            leaderboardList.appendChild(li);
        });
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
