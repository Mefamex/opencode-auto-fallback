# TODO.DONE

> Biten işler, en yenisi başta. Rolling window: son 10-15 kayıt; eskiler `docs/archive/todo.done/YYYY-MM.md`'ye taşınır.

---

## 2026-12-30 (upstream hata avı)

- **Upstream v0.4.62'de 4 hata bulundu ve düzeltildi** (Opus alt ajan hata avı; kod ve testlerle doğrulandı): V1'de retry'ı biten yedek model zincirde tekrar seçiliyor, sonraki model hiç denenmiyordu; backoff sayacı başarılı retry'dan sonra sıfırlanmıyordu (V1+V2); V2 `session.deleted` session-state sızdırıyordu; mesajsız `session.error` (MessageOutputLengthError) V1 işleyicisini çökertiyordu. İki upstream PR: #19 (3+4) ve retry-chain (1+2). Fork'a birleştirildi; fork'a özel ayrıca bozuk `fallback.json` artık sessizce kapanmıyor (her zaman log, V1'de toast).
  - Doğrulama: her commit'te `bun run check` + vitest (upstream dalları 222/225/231; fork 280 test). Yeni testler düzeltmeden önce kalıyor. Gerçek OpenCode e2e (sahte sağlayıcı, izole dizinler): V2 2.6.7'de backoff hatası üretildi ve düzeltme doğrulandı (3 ayrı tur 2 sn retry; 403 sonrası yedekte taze retry; a→b→c→d zinciri); V1 1.19.6'da zincir hatası üretildi (b sonsuz tekrar) ve düzeltme doğrulandı (b atlandı, c cevap verdi).
  - Çapraz doğrulama: plan, kod ve PR metinleri için Opus alt ajanlar + agy-desktop (0eaf0796); bulgular (cooldown'da yok sayılan hataların sayacı bozması, immediate geçişte sıfırlanmama, cooldownMs 0, log sırası, belgeler) düzeltildi.

## 2026-12-30

- **Upstream v0.4.62 fork'a birleştirildi:** upstream #15 (#14 döngü düzeltmesi), #16 ve #17 (README) birleştirildi; repo sahibi ayrıca #18'i ekledi (V2 fallback sonrası "Continue" prompt'u gönderilmiyor, host isteği yeni modelle kendisi yeniden deniyor). Çakışmalar fork sürümü alınıp #18 elle uygulanarak çözüldü; boş kalan try/catch ve geçersiz kalan prompt testi kaldırıldı, NOTES güncellendi. `pr/upstream-fix-14`, `pr/upstream-docs`, `pr/upstream-docs-low` dalları silindi.
  - Doğrulama: `bun run check` ✅; `bun vitest run` → 26 dosya, 266 test ✅. Opus alt ajan birleştirmeyi onayladı (yalnızca iki küçük not, ikisi de düzeltildi).
  - Canlı liste kontrolü: 83 model; zincirdeki 10 modelden yalnızca `opencode/subq-savant-1.4-free` eksik. `opencode api get /api/model` ilk çağrıda boş liste döndürebiliyor (fail-open kuralı bu durumu karşılıyor).

## 2026-12-27

- **Runtime auto-prune (canlı model listesinde olmayan fallback modellerini atla):** fallback zinciri yürümeden önce OpenCode'un canlı model listesi okunuyor (V1 `client.config.providers()`, V2 `ctx.model.list()` + `enabled !== false`, `ctx.location` ile proje kapsamlı) ve listede olmayan modeller atlanıyor. Liste eklenti örneği başına (WeakMap), 5 dk önbellek, en fazla 2 sn bekleme, eksik model atlanmadan önce son deneme 30 sn'den eskiyse bir kez tazeleme, 10 sn'de takılan istek bırakılıyor. Fail-open: liste okunamaz/boşsa hiçbir şey atlanmaz. Yeni `skipUnavailableModels` ayarı (varsayılan true, hot-reload). README + schema güncellendi.
  - Doğrulama: `bun run check` ✅; `bunx vitest run` → 26 dosya, 266 test ✅; `bun run build` ✅. Yeni testler değişiklik olmadan kırmızı doğrulandı. Gerçek OpenCode v2.6.7 (`--standalone`): eklenti yeni kodla iki örnek olarak yüklendi; kullanıcının zincirindeki `opencode/subq-savant-1.4-free` canlı listede yok ve OpenCode da "Model unavailable" diyor (gerçek 429 üretilemediği için fallback uçtan uca tetiklenmedi).
  - Çapraz doğrulama: Opus alt ajan, agy-desktop (0eaf0796) ve OpenCode (ses_e4783...) iki tur; ilk turdaki bulgular (süreç geneli paylaşılan liste, yeni sağlayıcının 5 dk atlanması, asılı istek, yarış durumları, eksik testler) düzeltildi, ikinci turda üçü de onay verdi.

- **V1 config hot-reload:** `fallback.json` değişince V1 hook'larının closure'da tuttuğu config nesnesi yerinde güncelleniyor (`applyConfigInPlace`), agent kaydı yenileniyor. `createPlugin` artık `loadConfig()` kopyasıyla çalışıyor (paylaşılan `DEFAULT_CONFIG` değişmesin). Açılışta large-context modeli yoksa sonradan eklenen model yeniden başlatmaya kadar devre dışı kalıyor (native auto-compaction açıkken çift müdahale olmasın), uyarı loglanıyor. `watchConfig` artık `persistent: false` (izleyici `opencode run`'ı açık tutmaz; V2 de etkilenir). V1 testleri gerçek config'i izlemesin diye `watchConfig` mock'landı. README güncellendi. `docs/fallback.schema.json` config tipiyle karşılaştırıldı, eksik alan yok.
  - Doğrulama: `bun run check` ✅; `bunx vitest run` → 24 dosya, 243 test ✅; `bun run build` ✅. Yeni `v1-config-reload.test.ts` (10 test) düzeltme olmadan kırmızı doğrulandı. Opus alt ajan iki tur çapraz inceledi; bulgular (geç eklenen large-context modeli, anlamsız test) düzeltildi.

## 2026-12-23

- **Denetim düzeltmeleri (ana oturum listesi A-E):** cooldown koruması artık run içinde başarısız olan tüm modelleri kapsıyor (#15'e de eklendi); `cleanupSession` run temizliği düzeltildi (#15); `sync-models` boş canlı listede durur ve zinciri boşaltacak `--write`'ı reddeder; V2 testleri gerçek config dosyasını izlemiyor; V2 `session.deleted` session-state kaydını da siliyor; fork doküman başlıklarındaki uzun tireler kaldırıldı.
  - Doğrulama: `bun run check` ✅; `bunx vitest run` → main 23 dosya, 233 test ✅; `pr/upstream-fix-14` 218 test ✅. Yeni testler önce kırmızı doğrulandı.

- **Upstream issue #14 düzeltmesi (V2 sonsuz fallback döngüsü), `pr/fix-14`:**
  - Model değişikliği (eklentinin kendi geçişi dahil) artık session cooldown'unu silmiyor; cooldown yalnızca süreyle bitiyor.
  - Cooldown sırasında yalnızca az önce bırakılan modelden gelen hata yok sayılıyor (geç hata ya da başka eklentinin modeli geri dayatması); fallback modelin kendi hatası zinciri ilerletiyor.
  - Başarısız model, son görülen model yerine retry olayındaki modelden alınıyor; oturum başına denenen modeller tutuluyor ve bir run'da en fazla 10 geçiş (`MAX_V2_FALLBACK_SWITCHES`). Cooldown bitince yeni run başlıyor.
  - "Switch to an OpenCode Go model" 429 mesajı kalıcı limit kalıplarına eklendi.
  - Doğrulama: yeni `src/__tests__/v2-fallback-loop.test.ts` (7 test, önce 6'sı kırmızı doğrulandı); `bunx vitest run` → 22 dosya, 227 test ✅; `bun run check` ✅; `bun run build` ✅.

## 2026-12-13

- **Çoklu ajan doğrulaması:** 3 bağımsız alt ajan (test koşumu, #12 incelemesi, hot-reload+senkron incelemesi). Sonuçlar ana oturumla çelişmedi: testler 21 dosya/215 test, check ve build PASS; hot-reload PARTIAL, senkron PASS (risklerle).
- **Hardening PR #5:** doğrulamada bulunan boşluklar kapatıldı - bozuk JSON'da son iyi config korunur, runtime disable'da retry kararına dokunulmaz, cooldown alt sınırı 1000 ms, prompt hatası geçişi geri almaz, stale parametre temizliği, senkron aracında cost heuristic/dedupe/yedek/temiz hata. 5 yeni test → 220 test.
- **Upstream PR açıldı:** HyeokjaeLee/opencode-auto-fallback#13 - issue #12 düzeltmesi (`Mefamex:pr/fix-12`).
- **Fork PR'ları (Mefamex/opencode-auto-fallback):** #1 docs, #2 fix #12, #3 config hot-reload, #4 model chain sync - hepsi açıldı ve merge edildi. Merge sonrası içerik `backup/main-20261213` ile birebir doğrulandı.
- **Issue #12 düzeltmesi (V2):** Fallback geçişi başarılıysa retry hook artık `{ retry: true, delay: 0 }` döndürüyor; orijinal 429 hatası çağırana yayılmıyor. Geçiş başarısızsa `{ retry: false }` korunuyor.
  - Doğrulama: `bunx vitest run` → 21 dosya, 215 test ✅; `bun run check` ✅ (tsc + eslint + prettier).
  - Regresyon testi: `src/__tests__/v2-retry.test.ts` (önce kırmızı doğrulandı: `{ retry: false }` vs beklenen `{ retry: true, delay: 0 }`).
- **Config hot-reload (V2):** `fallback.json` değişince 500 ms'lik polling (`fs.watchFile`) + 100 ms debounce ile config yeniden yükleniyor; servis restart gerekmiyor.
  - Doğrulama: `src/__tests__/config-watch.test.ts` 3 ardışık koşuda kararlı ✅.
- **Zincir senkron aracı:** `scripts/sync-models.ts` (`bun run sync-models`) canlı model listesini (`opencode api get /api/model`) config ile karşılaştırıyor: ölü modelleri çıkarır, kullanılmayan yeni free modelleri raporlar (`--write`, `--add-new`).
  - Doğrulama: kuru çalıştırma canlı listede sadece `opencode` sağlayıcısını raporluyor; `src/__tests__/chain-sync.test.ts` ✅.
- **Proje altyapısı:** `docs/TODO.md`, `docs/TODO.DONE.md`, `docs/NOTES.md`, `docs/STRUCTURE.md`, `.gitattributes` (mfmx-project-conventions v3 uyarlaması).
- **Fork kurulumu:** `Mefamex/opencode-auto-fallback` → `/mnt/DiskD/SOFTWARE/Github-repos/opencode-auto-fallback` (origin=fork, upstream=HyeokjaeLee).
- **Baseline doğrulama:** `bun run check` ✅, `bunx vitest run` → 18 dosya, 207 test ✅.
