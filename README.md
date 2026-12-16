# 🐦 CS PEAK FLAPPY 2025

### Oyunu Hemen Oyna! 🚀
Aşağıdaki QR kodu taratarak mobil cihazından anında oyuna giriş yapabilirsin:

![Oyun QR Kodu](game-qr.png)

[Veya buraya tıklayarak tarayıcıda aç](https://bedirhaneneskelekci.github.io/cs-peak-flappy-2025/)

---

## 📺 Büyük ekran skor tablosu
Salondaki projeksiyon için: [scoreboard.html](https://bedirhaneneskelekci.github.io/cs-peak-flappy-2025/scoreboard.html)
Tablo canlıdır; tarayıcıyı tam ekran yapmak (F11 / ⌃⌘F) yeterli.

## 🔄 Turnuvayı sıfırlama (yeni sezon)
Skorlar silinmez; yeni sezon boş bir tabloyla başlar, eski sezon arşivde kalır.

1. Firebase konsolu → Realtime Database → **Data**
2. Kökte `config` → `currentSeason` değerini yeni bir ad yap (ör. `cspeak-2026`).
   Sadece harf, rakam, `-` ve `_` kullan.
3. Açık olan tüm oyun ekranları ve büyük ekran birkaç saniye içinde yeni sezona geçer.

Eski tabloya dönmek için `currentSeason` değerini silmek yeterli (varsayılan tablo `scores`).
Önceki sezonların skorları `seasons/<sezon-adı>` altında durur.

## 🧪 Testler
- Tarayıcıda: `tests/index.html`
- Node ile: `node tests/run-node.js`
- GitHub'a her gönderimde testler otomatik çalışır (Actions → Testler).

Veritabanı kuralları `database.rules.json` dosyasında; değişince Firebase konsoluna da yapıştırılmalı.

## 🔌 Bağlantı sınırı (ücretsiz Spark planı)
Firebase'in ücretsiz planında veritabanına aynı anda en fazla 100 bağlantı açılabilir.
Bu yüzden oyun bağlantıyı sürekli açık tutmaz: sadece skor okurken veya kaydederken birkaç saniyeliğine bağlanır.
Oyuncuların ekranındaki tablo oyun dışındayken 20 saniyede bir ve her oyun sonunda yenilenir.
Sadece büyük ekran sayfası (scoreboard.html) sürekli bağlı kalır; o da tek bağlantıdır.
