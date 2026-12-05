Untuk toko kue dan pastry UMKM skala satu orang (*solo operator*), rumus HPP yang paling akurat dan selaras dengan skema database kamu menghitung biaya dasar produksi, menyesuaikan bobot kerumitan pengerjaan, lalu menambahkan cadangan risiko gagal/susut:

$$\text{HPP} = \Big[\text{Material Cost} + (\text{Labor Cost} \times \text{Complexity Multiplier}) + \text{Tool Depreciation}\Big] \times (1 + \text{Risk Buffer})$$

Jika produk dibuat dalam sistem *batch* (misalnya 1 resep menghasilkan 12 pcs), maka modal per satuannya adalah:

$$\text{HPP per Pcs} = \frac{\text{HPP per Batch}}{\text{Batch Size}}$$

---

### Rincian Perhitungan Tiap Komponen

#### 1. Modal Bahan Baku & Kemasan (`materialCost`)

$$\text{Material Cost} = \sum \left( \frac{\text{Qty Resep}}{\text{Faktor Konversi Satuan}} \times \text{Standard Reference Price} \right)$$

* **Gunakan harga standar, bukan harga diskon:** Pakai `standardReferencePrice` dari tabel `ingredient` agar HPP tidak turun-naik hanya karena kamu kebetulan dapat voucher promo saat belanja (`actualPurchasePrice`).

* **Harga bahan baru di live preview:** Sebelum item AI disimpan ke inventori, total harga kemasan dibagi isi kemasan untuk mendapatkan harga per satuan beli. Satuan resep lalu dikonversi ke satuan beli bila faktor konversinya tersedia.

* **Konversi satuan otomatis:** Bagi takaran resep (misal `250 gram`) dengan `conversionFactor` dari `uom_conversion` (misal `1000` untuk `kg` ke `gram`) sebelum dikalikan harga beli per `kg`.


* **Wajib masukkan kemasan (*packaging*):** Untuk UMKM kue/pastry, dus kue, alas tart, kertas roti, plastik OPP, dan stiker harus didaftarkan sebagai item di tabel `ingredient` dan dimasukkan ke dalam resep. Tanpa ini, margin sering tergerus 5%–15% oleh biaya kemasan.

#### 2. Upah Tenaga Kerja Pemilik & Bobot Kerumitan (`laborCost × complexityMultiplier`)

$$\text{Labor Cost} = \left(\frac{\text{Estimated Labor Minutes}}{60}\right) \times \text{Rate Per Hour}$$

* **Kesalahan paling umum UMKM satu orang adalah menganggap waktu sendiri gratis.** Tetapkan gaji per jam untuk dirimu sendiri di tabel `labor_rate` (misal Rp 20.000–Rp 35.000/jam berdasarkan target gaji bulanan dibagi jam kerja efektif) agar usaha tetap sehat dan siap ketika suatu saat merekrut staf.


* **Pemetaan `difficultyLevel` ke `complexityMultiplier`:** Membuat adonan brownies aduk (`difficultyLevel = 1`) berbeda bebannya dengan melaminasi adonan *croissant* atau memoles *buttercream* tajam (`difficultyLevel = 5`). Kalikan `laborCost` dengan pengali kerumitan (minimal `1.0`), misalnya:


* Level 1 (Mudah / aduk panggang): `1.00`
* Level 2 (Sedang / butuh *proofing* atau isian): `1.10`
* Level 3 (Menengah / butuh teknik khusus): `1.20`
* Level 4 (Sulit / laminasi pastry atau dekorasi detail): `1.35`
* Level 5 (Sangat sulit / kue bertingkat atau *hand-painted*): `1.50`





#### 3. Penyusutan Alat & Utilitas Dapur (`toolDepreciation`)

$$\text{Tool Depreciation} = \sum \left( \frac{\text{Purchase Cost}}{\text{Useful Life}} \times \text{Qty Alat} \right)$$

* Setiap alat (oven, *stand mixer*, loyang) dihitung biaya per pakainya melalui kolom `costPerUse` (`purchaseCost / usefulLife`) di tabel `tool`.


* **Trik praktis untuk gas & listrik:** Karena skema kamu tidak memisahkan tabel khusus tagihan listrik/gas per produk, daftarkan **"Gas & Listrik Oven (per 1 jam panggang)"** sebagai baris di tabel `tool` (misal isi gas Rp 22.000 untuk 15 jam pemakaian = Rp 1.467/jam), lalu masukkan ke `recipe_tool` sesuai durasi panggang resep tersebut.



#### 4. Cadangan Risiko Gagal & Susut Bahan (`riskBufferPercentage`)

* Dalam produksi kue dan pastry, selalu ada adonan yang menempel di *mixing bowl*, krim terbuang di *piping bag*, atau risiko kue bantat/gosong.
* Terapkan `riskBufferPercentage` sebesar **3%–5%** (`0.03`–`0.05`) untuk produk *batch* harian (cookies, brownies, bolu) dan **7%–10%** (`0.07`–`0.10`) untuk pastry sensitif suhu (*choux*, *croissant*, *macaron*) atau kue tart dekorasi.



---

### Rumus Harga Jual Rekomendasi (`recommendedPrice`)

Setelah mendapatkan `HPP`, hitung harga jual minimum berdasarkan target margin bersih (`targetMarginPercentage` di `pricing_rule`):

$$\text{Recommended Price} = \frac{\text{HPP}}{1 - \text{Target Margin}}$$

* **Kenapa dibagi $(1 - \text{Margin})$, bukan dikali $(1 + \text{Margin})$?** Karena di laporan keuangan, persentase margin dihitung dari **harga jual**, bukan dari modal. Jika HPP Rp 60.000 dan kamu ingin margin 40% (`0.40`), maka $\frac{60.000}{1 - 0.40} = \text{Rp } 100.000$ (laba Rp 40.000 adalah tepat 40% dari Rp 100.000). Jika dikali $1 + 0.40$, harganya hanya Rp 84.000 dan margin riilmu di laporan laba rugi cuma 28,5%.

---

### Contoh Simulasi Hitungan (1 Batch = 12 Pcs Cinnamon Roll)

Misalkan data input dari resep adalah sebagai berikut:

1. **Bahan & Kemasan (`materialCost`):** Tepung, ragi, butter, gula palem, kayu manis, *cream cheese glaze*, ditambah 2 dus isi 6 = **Rp 54.000**.
2. **Tenaga Kerja (`laborCost`):** Total waktu aktif (uleni, gilas, gulung, panggang, *glazing*) = 90 menit (`1,5 jam`) × Rp 25.000/jam = **Rp 37.500**.
3. **Bobot Kerumitan (`complexityMultiplier`):** Level 3 (butuh kontrol *proofing* dan gulungan rapi) = **`1.2`**.
* Tenaga kerja disesuaikan: $\text{Rp } 37.500 \times 1.2 = \text{Rp } 45.000$.


4. **Penyusutan Alat & Gas (`toolDepreciation`):** Mixer (Rp 1.500) + Loyang (Rp 500) + Gas/Listrik Oven 1 jam (Rp 2.000) = **Rp 4.000**.
5. **Subtotal Biaya Produksi:** $\text{Rp } 54.000 + \text{Rp } 45.000 + \text{Rp } 4.000 = \text{Rp } 103.000$.
6. **Risk Buffer (`5%`):** $\text{Rp } 103.000 \times 1.05 = \mathbf{\text{Rp } 108.150}$ (**HPP per batch**), atau **Rp 9.013 per pcs**.
7. **Harga Jual Rekomendasi (Target Margin `40%`):**

$$\frac{\text{Rp } 108.150}{1 - 0.40} = \text{Rp } 180.250 \text{ per batch (atau Rp } 15.020\text{/pcs)}$$



Kamu kemudian membulatkan harga final di katalog menjadi **Rp 180.000 / box isi 12** (atau **Rp 15.000 / pcs**).

---

### Sumber Keputusan

* **Akuntansi Biaya & Standar Entitas Keuangan UMKM (SAK EMKM — Ikatan Akuntan Indonesia; *Cost Accounting*, Horngren & Mulyadi):** Dasar penentuan tiga pilar utama harga pokok produksi (bahan baku langsung, tenaga kerja langsung, dan overhead penyusutan alat berbasis unit pemakaian), serta penerapan *Economic Entity Concept* yang mewajibkan perhitungan gaji pemilik usaha sebagai beban produksi meskipun bisnis dijalankan sendirian.
* **Praktik Standar Industri Bakery & Culinary Food Costing (*Professional Baking*, Wayne Gisslen; *Culinary Math*):** Penggunaan *Standard Recipe Costing* (harga acuan tetap agar diskon belanja sesaat tidak mendistorsi harga jual), penyertaan kemasan langsung ke dalam komponen material, serta penambahan *spoilage/waste factor* (3%–10%) untuk mengompensasi susut adonan dan risiko kegagalan pemanggangan.
* **Spesifikasi Kebutuhan & Arsitektur Sistem Proyek (`srs.md`, `finance.ts`, `recipe.ts`):** Penyesuaian langsung terhadap lima komponen HPP wajib pada `FR-FBA-02` (`materialCost`, `laborCost`, `toolDepreciation`, `complexityMultiplier`, `riskBufferPercentage`), penggunaan `standardReferencePrice` pada `FR-PIM-01/02`, serta formula margin penjualan `FR-FBA-04`.