# TODO.DONE

> Biten işler, en yenisi başta. Rolling window: son 10-15 kayıt; eskiler `docs/archive/todo.done/YYYY-MM.md`'ye taşınır.

---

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
