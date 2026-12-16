// Oyun kurallarının otomatik testleri.
// Aynı dosya hem tarayıcıda (tests/index.html) hem de Node'da (tests/run-node.js) çalışır.
(function (root) {
    function defineTests(G, test, eq) {
        const R = G.RULES;

        test('10 puana kadar hız ve boşluk değişmez', () => {
            for (let s = 1; s <= 9; s++) {
                const r = G.difficultyAfterPoint(s, R.BASE_PIPE_SPEED, R.PIPE_GAP);
                eq(r.speed, R.BASE_PIPE_SPEED); eq(r.gap, R.PIPE_GAP); eq(r.messages.length, 0);
            }
        });

        test('10 puanda hız 0.5 artar, boşluk aynı kalır', () => {
            const r = G.difficultyAfterPoint(10, 2.5, 120);
            eq(r.speed, 3); eq(r.gap, 120); eq(r.messages.join(' '), 'Hız arttı!');
        });

        test('20 puanda hız artar ve boşluk %8 daralır', () => {
            const r = G.difficultyAfterPoint(20, 3, 120);
            eq(r.speed, 3.5); eq(r.gap, 110); eq(r.messages.join(' '), 'Hız arttı! Dağlar daralıyor!');
        });

        test('Oyun boyunca hız 7de, boşluk 85te durur', () => {
            let speed = R.BASE_PIPE_SPEED, gap = R.PIPE_GAP;
            for (let s = 1; s <= 300; s++) ({ speed, gap } = G.difficultyAfterPoint(s, speed, gap));
            eq(speed, 7); eq(gap, 85);
        });

        test('Hız 90 puanda sınıra ulaşır', () => {
            let speed = R.BASE_PIPE_SPEED, gap = R.PIPE_GAP, reachedAt = null;
            for (let s = 1; s <= 200 && reachedAt === null; s++) {
                ({ speed, gap } = G.difficultyAfterPoint(s, speed, gap));
                if (speed === R.MAX_PIPE_SPEED) reachedAt = s;
            }
            eq(reachedAt, 90);
        });

        test('Sınırdayken "Hız arttı!" yazısı tekrar çıkmaz', () => {
            const r = G.difficultyAfterPoint(100, 7, 85);
            eq(r.messages.length, 0);
        });

        const player = { x: 50, y: 175, width: 24, height: 50 };
        test('Boşluğun ortasındaki oyuncu çarpmaz', () => {
            eq(G.collides(player, [{ x: 40, topHeight: 150, bottomY: 240 }], 50, 400), false);
        });
        test('Üst dağa değen oyuncu çarpar', () => {
            eq(G.collides({ ...player, y: 130 }, [{ x: 40, topHeight: 150, bottomY: 240 }], 50, 400), true);
        });
        test('Alt dağa değen oyuncu çarpar', () => {
            eq(G.collides({ ...player, y: 200 }, [{ x: 40, topHeight: 150, bottomY: 240 }], 50, 400), true);
        });
        test('Kafadaki sivri uçlar dağa değse de oyuncu ölmez', () => {
            // Çarpışma kutusunun üstü y+10: sivri uçlar ilk 10 pikselde
            eq(G.collides({ ...player, y: 145 }, [{ x: 40, topHeight: 150, bottomY: 240 }], 50, 400), false);
        });
        test('Ekranın altına ya da üstüne çıkan oyuncu ölür', () => {
            eq(G.collides({ ...player, y: 360 }, [], 50, 400), true);
            eq(G.collides({ ...player, y: -1 }, [], 50, 400), true);
        });

        test('İsim temizlenir ve 30 karaktere kısaltılır', () => {
            eq(G.cleanName('  Ayşe  '), 'Ayşe');
            eq(G.cleanName('x'.repeat(40)).length, 30);
            eq(G.cleanName('   '), null);
            eq(G.cleanName(null), null);
        });

        test('Rekor sadece daha yüksek skorla değişir', () => {
            eq(G.shouldReplaceRecord(null, 5), true);
            eq(G.shouldReplaceRecord({ score: 5 }, 3), false);
            eq(G.shouldReplaceRecord({ score: 5 }, 5), false);
            eq(G.shouldReplaceRecord({ score: 5 }, 7), true);
            eq(G.shouldReplaceRecord(null, 0), false);
            eq(G.shouldReplaceRecord(null, 501), false);
        });

        test('Sezon yolu doğru kurulur, geçersiz ad reddedilir', () => {
            eq(G.scoresPath(null), 'scores');
            eq(G.scoresPath('scores'), 'scores');
            eq(G.scoresPath('cspeak-2026'), 'seasons/cspeak-2026');
            let threw = false;
            try { G.scoresPath('../x'); } catch (e) { threw = true; }
            eq(threw, true);
        });

        test('Tablo büyükten küçüğe, eşitlikte önce ulaşan üstte sıralanır', () => {
            const sorted = G.sortLeaderboard([
                { name: 'b', score: 10, timestamp: 2 }, { name: 'a', score: 30, timestamp: 5 },
                { name: 'c', score: 10, timestamp: 1 },
            ]);
            eq(sorted.map(e => e.name).join(','), 'a,c,b');
        });

        test('Sıra: senden yüksek oyuncu sayısı + 1', () => {
            eq(G.rankFromHigherCount(0), 1);
            eq(G.rankFromHigherCount(19), 20);
        });
    }

    if (typeof module !== 'undefined' && module.exports) module.exports = defineTests;
    else root.defineTests = defineTests;
})(typeof window !== 'undefined' ? window : globalThis);
