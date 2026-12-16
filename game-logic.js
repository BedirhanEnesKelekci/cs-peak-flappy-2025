// --------------------
// Oyunun saf kuralları: ekrana ve veritabanına dokunmaz.
// Hem tarayıcıda (window.GameLogic) hem de Node testlerinde (require) kullanılır.
// --------------------
(function (root) {
    const RULES = {
        PIPE_GAP: 120,        // başlangıçtaki boru arası boşluk
        MIN_PIPE_GAP: 85,     // boşluk bundan daha fazla küçülmez
        GAP_SHRINK: 0.92,     // her 20 puanda boşluk %8 küçülür
        BASE_PIPE_SPEED: 2.5,
        SPEED_STEP: 0.5,      // her 10 puanda hız artışı
        MAX_PIPE_SPEED: 7,    // hız bundan daha fazla artmaz (90 puanda ulaşılır)
        MAX_NAME_LENGTH: 30,  // veritabanı kuralları daha uzun isme izin vermez
        MAX_SCORE: 500,       // veritabanı kuralları daha yüksek skora izin vermez
    };

    // Puan alındıktan sonraki hız ve boşluk; değişiklik olduysa ekranda gösterilecek mesajlar
    function difficultyAfterPoint(score, speed, gap) {
        const messages = [];
        if (score % 10 === 0 && speed < RULES.MAX_PIPE_SPEED) {
            speed = Math.min(RULES.MAX_PIPE_SPEED, speed + RULES.SPEED_STEP);
            messages.push('Hız arttı!');
        }
        if (score % 20 === 0 && gap > RULES.MIN_PIPE_GAP) {
            gap = Math.max(RULES.MIN_PIPE_GAP, Math.round(gap * RULES.GAP_SHRINK));
            messages.push('Dağlar daralıyor!');
        }
        return { speed, gap, messages };
    }

    // Oyuncunun çarpışma kutusu: kafadaki sivri uçlar ve çanta kenarı affedilir
    function playerHitbox(player) {
        return {
            left: player.x + 5,
            right: player.x + player.width - 2,
            top: player.y + 10,
            bottom: player.y + player.height - 2,
        };
    }

    function collides(player, pipes, pipeWidth, height) {
        if (player.y + player.height > height || player.y < 0) return true;
        const box = playerHitbox(player);
        return pipes.some(pipe =>
            box.right > pipe.x && box.left < pipe.x + pipeWidth &&
            (box.top < pipe.topHeight || box.bottom > pipe.bottomY));
    }

    // İsim kutusundan gelen metni temizle; boşsa null
    function cleanName(raw) {
        const name = String(raw || '').trim().slice(0, RULES.MAX_NAME_LENGTH);
        return name || null;
    }

    // Veritabanındaki kayıt yerine yeni skor yazılmalı mı? (rekor asla düşmez)
    function shouldReplaceRecord(current, newScore) {
        if (!(newScore > 0) || newScore > RULES.MAX_SCORE) return false;
        return !current || newScore > current.score;
    }

    // Sezon kimliğinden skorların veritabanı yolu. Sezon yoksa eski 'scores' yolu kullanılır.
    function scoresPath(season) {
        if (!season || season === 'scores') return 'scores';
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(season)) throw new Error('Geçersiz sezon adı: ' + season);
        return 'seasons/' + season;
    }

    // Tablodaki sıra: senden yüksek skoru olan oyuncu sayısı + 1
    function rankFromHigherCount(higherCount) {
        return higherCount + 1;
    }

    // Veritabanından gelen kayıtları büyükten küçüğe sıralar (eşitlikte önce ulaşan üstte)
    function sortLeaderboard(entries) {
        return entries.slice().sort((a, b) => (b.score - a.score) || ((a.timestamp || 0) - (b.timestamp || 0)));
    }

    const GameLogic = { RULES, difficultyAfterPoint, playerHitbox, collides, cleanName, shouldReplaceRecord, scoresPath, rankFromHigherCount, sortLeaderboard };
    if (typeof module !== 'undefined' && module.exports) module.exports = GameLogic;
    else root.GameLogic = GameLogic;
})(typeof window !== 'undefined' ? window : globalThis);
