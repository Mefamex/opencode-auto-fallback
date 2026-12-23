# TODO — opencode-auto-fallback (Mefamex fork)

> **Context Anchor:**
> OpenCode için otomatik model fallback eklentisinin Mefamex fork'u. Hedef: upstream issue #12'yi (fallback başarılı olsa da 429 hatasının ACP katmanına sızması) düzeltmek, `fallback.json` için hot-reload eklemek ve free model listesi döndükçe zincirin senkronlanmasını sağlamak. Upstream: HyeokjaeLee/opencode-auto-fallback (MIT).

---

## Agent and Developer Rules

- **Sequential Execution:** Active Sprint'i yukarıdan aşağıya takip et.
- **No Guessing:** Doğrulanmamış varsayımla kod yazma; açık kararlar `docs/ASK.md`'ye (gerekirse), kısıtlar `docs/NOTES.md`'ye.
- **Red Lines:** `sudo` yok, istenmeyen refactor yok, açık onay olmadan `git push` yok.
- **Verification Rule:** Her iş `bun run check` + `bunx vitest run` (exit 0) ile kanıtlanmadan "bitti" sayılmaz; `docs/TODO.DONE.md`'ye komut + kısa sonuç yazılır.
- **Archiving Rule:** Biten iş `TODO.md`'den çıkar, tarih + doğrulama özetiyle `docs/TODO.DONE.md`'nin başına eklenir.

---

## 1. Developer Quick Inbox

_Normalde boş._

---

## 2. Active Sprint

- [x] **1. Upstream'e PR: issue #12 düzeltmesi** → https://github.com/HyeokjaeLee/opencode-auto-fallback/pull/13
  - [x] `Mefamex:pr/fix-12` dalından PR açıldı
  - [x] PR açıklaması: kanıt + test özeti

- [x] **2. Upstream PR #13 takibi** - 2026-12-13'te merge edildi
  - [x] Fork `main`'i upstream ile senkronla (2026-12-23, `208d0ae`)

- [ ] **3. Upstream issue #14 (V2 sonsuz fallback döngüsü)**
  - [x] Fork PR #6 merge edildi (2026-12-23)
  - [x] Upstream PR açıldı → https://github.com/HyeokjaeLee/opencode-auto-fallback/pull/15 (`Mefamex:pr/upstream-fix-14`)
  - [ ] #15 takibi: yorum gelirse yanıtla; merge edilince `pr/upstream-fix-14` dalını sil

- [ ] **4. README düzeltmeleri** (2026-12-23)
  - [x] #15'e docs commit'i (cooldown, döngü korumaları, zincir tükenmesi)
  - [x] Orta öncelik → https://github.com/HyeokjaeLee/opencode-auto-fallback/pull/16 (`Mefamex:pr/upstream-docs`)
  - [x] Düşük öncelik → https://github.com/HyeokjaeLee/opencode-auto-fallback/pull/17 (`Mefamex:pr/upstream-docs-low`); #15/#16/#17 her sırayla çakışmasız
  - [x] Fork README'ye hot-reload ve `sync-models` eklendi
  - [ ] #16 ve #17 takibi: merge edilince `pr/upstream-docs` ve `pr/upstream-docs-low` dallarını sil

---

## 3. High Priority

- [ ] `docs/fallback.schema.json`'u yeni option'larla senkronla (gerekirse)

## 4. Backlog

- [ ] Runtime auto-prune: `ctx.model.list()` ile mevcut olmayan modelleri çalışma anında atla (şu an `scripts/sync-models.ts` ile manuel/otomatik çözüm var)
- [ ] V1 adaptörüne de config hot-reload ekle (şu an sadece V2)

## 5. Future Roadmap

- [ ] V2 adaptöründe large-context desteği (V2 API'si izin verirse)
