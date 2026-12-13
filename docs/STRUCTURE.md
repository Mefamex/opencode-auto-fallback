# STRUCTURE

> "X nerede?" sorusunun cevabı. Klasörler ve giriş noktaları elle; dosya listeleri `git ls-files` ile istenince.

---

## 1. Folder Layout

```text
- .github/               # CI ve GitHub meta
    - workflows/         # GitHub Actions
- docs/                  # Çalışma belgeleri
    - fallback.schema.json   # fallback.json JSON şeması (upstream)
    - TODO.md            # Aktif işler
    - TODO.DONE.md       # Bitenler
    - NOTES.md           # Mühendislik hafızası (neden / vazgeçilenler)
    - STRUCTURE.md       # Bu dosya
- src/
    - v2.ts              # OpenCode V2 adaptörü (retry/context hook'ları)
    - index.ts           # Paket girişi (V1+V2 dual export)
    - adapters/          # SDK adaptörü
    - config/            # Config yükleme, tipler, sabitler
    - core/              # Karar/fallback/large-context/plugin mantığı
    - hooks/             # V1 event handler'ları
    - state/             # Oturum & sağlayıcı durumu
    - utils/             # Yardımcılar (log, model, hata...)
    - __tests__/         # Vitest testleri
- package.json           # bun + tsup + vitest
- tsup.config.ts         # dist/index.js derlemesi
```

---

## 2. Key Files

```text
- src/v2.ts              # V2 adaptörü: setupV2, handleRetry, triggerFallback, applyFallbackModel
- src/core/fallback.ts   # V1 fallback mantığı (handleRetry, tryFallbackChain...)
- src/core/decision.ts   # Hata sınıflandırma (classifyError, pattern eşleme)
- src/config/config.ts   # loadConfig, getFallbackChain, agent isimleri
- src/config/constants.ts# BACKOFF_BASE_MS, pattern listeleri, LARGE_CONTEXT_CONTINUATION
- docs/fallback.schema.json # Kullanıcı config şeması
- vitest.config.ts       # Test koşumu
```
