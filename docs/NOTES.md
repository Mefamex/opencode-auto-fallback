# NOTES - Engineering Memory

> Kod "nasıl"ı, git "ne zaman"ı anlatır; bu dosya "neden"i ve "denenip vazgeçilenleri" saklar.

---

## Purpose and Scope

1. Görünmez kısıtları kaydet (API davranışı, platform tuhaflığı, ölçülen limitler).
2. Çıkmaz sokakları kaydet - sonraki oturum aynı yolu tekrar denemesin.
3. Verilen mimari kararların gerekçesini koru.

---

## Platform Constraints (OpenCode V2)

- **Retry hook kararı:** `decision: { retry: false }` → hata üst katmana (ACP/kullanıcı) YAYILIR; `{ retry: true, delay }` → istek yeniden denenir. SDK'da "hatayı yut" seçeneği YOK. Bu yüzden issue #12'nin çözümü geçiş sonrası retry istemekten geçiyor. Retry'ın hangi modelle koşacağı API'de belgelenmemiş - bu yüzden `applyFallbackModel`'deki "Continue" prompt'u korundu (çift tur riski kabul edildi; retry veto edilirse oturum yine devam eder).
- **Hook zamanlaması:** Retry hook'u OpenCode hata sınıflandırmasını yaptıktan SONRA, retry planlanmadan ÖNCE çalışır. OpenCode'un sonraki denemeyi içeride nasıl yaptığını göstermez.
- **Config yükleme:** `loadConfig()` plugin `setup` sırasında çağrılır. `autoUpdate: true` config dosyasını İZLEMEZ. Fork'ta `watchConfig()` eklendi: `fs.watchFile` (500 ms polling) + 100 ms debounce ile atomic save'ler de yakalanır; V2 adaptörü değişiklikte config'i tazeler ve agent kayıtlarını yeniler. `enabled:false` iken başlatılan servis yeniden etkinleştirmeyi görmez (hook'lar o anda kayıtsız) - restart gerekir.
- **`opencode service restart`** çalışan shell'i öldürür (komut "aborted" döner) ama servis yeniden başlar; sonucu `fallback.log`'dan doğrula.
- **`fs.watchFile` ilk stat'ı almadan dosya değişirse değişiklik görülmez** - testlerde izleyici başladıktan sonra 150 ms bekleniyor.
- **Bozuk/yarım JSON:** `watchConfig` parse edilemeyen snapshot'ta callback çağırmaz; son iyi config korunur (hardening PR #5).
- **Runtime disable:** `config.enabled` false olursa V2 retry hook karara dokunmaz, OpenCode'un kendi retry politikası geçerli olur. `enabled:false` iken başlayan servis sonradan enable'ı görmez (hook'lar kayıtsız) - restart gerekir.
- **Cooldown alt sınırı:** fallback yolunda `cooldownMs` en az 1000 ms; 0 verilirse retry döngüsü koruması devre dışı kalırdı.
- **Kısmi hata:** `switchModel` başarılıysa sonraki "Continue" prompt'u düşse bile fallback başarılı sayılır (model zaten değişti); switchModel düşerse aktif fallback parametreleri temizlenir.

## Model Ecosystem Constraints

- OpenCode Console'un free model listesi sık döner: 2026-11-08'de 7 model düştü, 2026-12-13'te 5 model daha döndü (beam, crouton, inkling, glm-5.3-flash, flint-40b) ve 5 yenisi geldi (muse-ember-1.1, subq-savant-1.4, flint-v1.1, tidepool-alpha, hy4-flash). 2026-12-13 sonrası tekrar döndü: deepseek, subq, flint, muse-ember, nemotron-super-vl, big-pickle, mimo, hy4, iceman, lightning aktif.
- Canlı model listesi: `opencode api get /api/model` → `data[]`; her kayıtta `cost[]` var, free = tüm tier'larda input/output 0.
- `tidepool-alpha-free` model listesinde görünmeye devam ediyor ama 26 Kasım'dan beri sıfır kullanım - listede olmak "yaşıyor" demek değil.
- Benchmark sürümleri karışık (Terminal-Bench 2.1 / 4.1-AA, farklı harness'ler) - sıralamalar ±1-2 oynayabilir.
- Stealth modellerde resmi skor yok; kullanım verisi popülerlik göstergesi, kalite kanıtı değil.

## Discarded Approaches

- **Config değişikliğini restart ile uygulamak** → işliyor ama kullanıcı deneyimi kötü; hot-reload için `fs.watch` denenecek (Active Sprint 2).
- **`tidepool-alpha-free`'yi zincirde tutmak** → 26 Kasım'dan beri hiç kullanım yok, terk edilmiş; 2026-12-13'te zincirden çıkarıldı.

## Architectural Trade-offs

- Fork'u lokal plugin kaydı (`file://`) ile kullanmak npm sürümüyle çakışabilir; `autoUpdate`'i kapatmadan lokal değişiklikleri test etme.
- Upstream'e PR altın kural: davranış değişikliği + test aynı commit'te.
