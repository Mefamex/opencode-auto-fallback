# NOTES - Engineering Memory

> Kod "nasıl"ı, git "ne zaman"ı anlatır; bu dosya "neden"i ve "denenip vazgeçilenleri" saklar.

---

## Purpose and Scope

1. Görünmez kısıtları kaydet (API davranışı, platform tuhaflığı, ölçülen limitler).
2. Çıkmaz sokakları kaydet - sonraki oturum aynı yolu tekrar denemesin.
3. Verilen mimari kararların gerekçesini koru.

---

## Platform Constraints (OpenCode V2)

- **Retry hook kararı:** `decision: { retry: false }` → hata üst katmana (ACP/kullanıcı) YAYILIR; `{ retry: true, delay }` → istek yeniden denenir. SDK'da "hatayı yut" seçeneği YOK. Bu yüzden issue #12'nin çözümü geçiş sonrası retry istemekten geçiyor. Host retry'da güncel modeli yeniden çözer; bu yüzden upstream #18 (v0.4.62) ile `applyFallbackModel`'deki "Continue" prompt'u kaldırıldı (ikinci, istenmeyen bir tur açıyordu).
- **Hook zamanlaması:** Retry hook'u OpenCode hata sınıflandırmasını yaptıktan SONRA, retry planlanmadan ÖNCE çalışır. OpenCode'un sonraki denemeyi içeride nasıl yaptığını göstermez.
- **Config yükleme:** `loadConfig()` plugin `setup` sırasında çağrılır. `autoUpdate: true` config dosyasını İZLEMEZ. Fork'ta `watchConfig()` eklendi: `fs.watchFile` (500 ms polling) + 100 ms debounce ile atomic save'ler de yakalanır; V2 adaptörü değişiklikte config'i tazeler ve agent kayıtlarını yeniler. `enabled:false` iken başlatılan servis yeniden etkinleştirmeyi görmez (hook'lar o anda kayıtsız) - restart gerekir.
- **`opencode service restart`** çalışan shell'i öldürür (komut "aborted" döner) ama servis yeniden başlar; sonucu `fallback.log`'dan doğrula.
- **`fs.watchFile` ilk stat'ı almadan dosya değişirse değişiklik görülmez** - testlerde izleyici başladıktan sonra 150 ms bekleniyor.
- **Bozuk/yarım JSON:** `watchConfig` parse edilemeyen snapshot'ta callback çağırmaz; son iyi config korunur (hardening PR #5).
- **Runtime disable:** `config.enabled` false olursa V2 retry hook karara dokunmaz, OpenCode'un kendi retry politikası geçerli olur. `enabled:false` iken başlayan servis sonradan enable'ı görmez (hook'lar kayıtsız) - restart gerekir.
- **Cooldown alt sınırı:** fallback yolunda `cooldownMs` en az 1000 ms; 0 verilirse retry döngüsü koruması devre dışı kalırdı.
- **Kısmi hata:** `switchModel` düşerse aktif fallback parametreleri temizlenir ve fallback başarısız sayılır; başarılıysa prompt gönderilmez, host başarısız isteği yeni modelle yeniden dener.
- **Retry `attempt` numarası (V2, 2.6.7'de ölçüldü):** istek başına sayılır; her yeni isteğin ilk retry event'i `attempt: 2`. Aynı istekte `switchModel` sonrası büyümeye devam eder (2,3 → 5,6 → 8,9). Backoff sıfırlama buna dayanıyor (`trackRetryAttempt`): attempt büyümüyorsa yeni istek. Başarılı `http.response` sinyal olarak KULLANILMADI: 200 sonrası akış koparsa her denemede sıfırlanıp sonsuz retry olur.
- **V1'de `session.idle`, `session.error`'dan hemen sonra gelir** (1.19.6'da ölçüldü): backoff beklerken tetiklendiği için başarı sinyali olamaz; V1 sıfırlaması `message.updated` (assistant, `time.completed`, `error` yok) ile.
- **V1 kendi içinde 429'u ~70 sn yeniden dener**, sonra `session.error` gelir; V1 e2e testleri dakikalar sürer. `opencode run` oturum idle olunca çıkar: eklentinin kendi retry'larını görmek için kalıcı `opencode serve` + `opencode run --attach` (V1) / `--server` (V2) gerekir.
- **E2E düzeneği:** sahte OpenAI-uyumlu sağlayıcı (plan.json ile model başına 429/503/ok/length) + izole `XDG_CONFIG_HOME`/`XDG_DATA_HOME`; V1 için resmi `opencode-ai@1.19.6` izole klasöre kurulur. `finish_reason: length` V1'de `MessageOutputLengthError` üretmez.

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
