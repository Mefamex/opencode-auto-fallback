# TODO - opencode-auto-fallback (Mefamex fork)

> **Context Anchor:**
> OpenCode için otomatik model fallback eklentisinin Mefamex fork'u. Hedef: upstream issue #12'yi (fallback başarılı olsa da 429 hatasının ACP katmanına sızması) düzeltmek, `fallback.json` için hot-reload eklemek ve free model listesi döndükçe zincirin senkronlanmasını sağlamak. Upstream: HyeokjaeLee/opencode-auto-fallback (MIT).

---

## Agent and Developer Rules

- **Sequential Execution:** Active Sprint'i yukarıdan aşağıya takip et.
- **No Guessing:** Doğrulanmamış varsayımla kod yazma; açık kararlar `docs/ASK.md`'ye (gerekirse), kısıtlar `docs/NOTES.md`'ye.
- **Red Lines:** `sudo` yok, istenmeyen refactor yok. Fork'a commit/push: güçlü bir alt ajan çapraz doğruladıktan sonra serbest (2026-12-27). Upstream'e PR/yorum: kullanıcı onayıyla.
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

- [x] **3. Upstream issue #14 ve README düzeltmeleri** - #15, #16, #17 upstream'de birleştirildi (v0.4.62, 2026-12-30); fork senkronlandı, PR dalları silindi

- [ ] **4. Upstream sağlamlık ve retry düzeltmeleri** (2026-12-30)
  - [x] PR A → https://github.com/HyeokjaeLee/opencode-auto-fallback/pull/19 (`Mefamex:pr/upstream-robustness`): V2 `session.deleted` sızıntısı, mesajsız `session.error` çökmesi
  - [x] PR B → https://github.com/HyeokjaeLee/opencode-auto-fallback/pull/20 (`Mefamex:pr/upstream-retry-chain`, #19'un üstünde): V1 zincir döngüsü, backoff sıfırlanmaması
  - [ ] Takip: yorum gelirse yanıtla; merge edilince dalları sil ve fork'u upstream ile senkronla

---

## 3. High Priority

_Boş._

## 4. Backlog

## 5. Future Roadmap

- [ ] V2 adaptöründe large-context desteği (V2 API'si izin verirse)
