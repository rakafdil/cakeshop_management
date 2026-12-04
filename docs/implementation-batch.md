### Batch 1: Fondasi Akses, Katalog, Resep & Kalkulasi HPP (Alur 7 + Alur 1)

Fokus fase pertama adalah membuat dapur punya "otak" perhitungan modal dan daftar harga yang rapi.

* **Cakupan:** Login Admin (`user`, `session`), master satuan & bahan (`uom`, `uom_conversion`, `ingredient`, `ingredient_price_history`, `tool`, `labor_rate`), katalog produk (`product`, `product_category`, `product_category_map`), penyusunan resep (`recipe`, `recipe_ingredient`, `recipe_tool`, `recipe_image`), serta kalkulasi HPP & margin (`product_cost`, `pricing_rule`, `product_price`).


* **Kenapa harus pertama:** Semua alur lain bergantung pada data `product` dan `recipe`. Tanpa ini, pesanan dan stok tidak punya acuan.
* **Status siap pakai setelah deploy:** Sudah bisa dipakai langsung untuk mendigitalkan semua resep, mencatat belanja bahan baku, dan menghitung harga jual ideal secara otomatis.



---

### Batch 2: Pencatatan Order, Screening Custom & Arus Kas (Alur 2 + Awal Alur 5)

Begitu katalog dan harga siap, aplikasi sudah bisa dipakai mencatat pesanan harian menggantikan catatan chat manual.

* **Cakupan:** Data pelanggan & order (`customer`, `customer_order`, `order_item`, `price_list_snapshot`, `order_status_history`), rekomendasi harga kue *custom* & review budget (`price_recommendation`, `order_review`), halaman lacak pesanan pelanggan via `trackingToken`, serta verifikasi pembayaran & buku kas (`payment`, `financial_transaction`).


* **Trik agar langsung jalan tanpa menunggu Batch 3:**
* Biarkan pengisian `order_production_slot` bersifat opsional dulu agar order tetap bisa masuk sebelum fitur slot kapasitas dibangun.
* Sebelum integrasi WhatsApp otomatis siap, sediakan tombol **"Salin Link Tracking"** pada detail order agar Admin bisa langsung menempelkannya ke chat WhatsApp pelanggan secara manual.


* **Status siap pakai setelah deploy:** Seluruh pesanan masuk, status pengerjaan, bukti transfer, dan laporan laba/rugi dasar sudah tercatat terpusat.



---

### Batch 3: Kontrol Kapasitas, Stok Otomatis, Role Staff & Notifikasi (Alur 3 + Alur 4)

Fase ini fokus pada efisiensi operasional saat pesanan mulai ramai dan butuh bantuan staf sementara.

* **Cakupan:** Manajemen kuota harian & jadwal produksi (`production_slot`, `order_production_slot`, `production`), pemotongan stok otomatis & peringatan stok menipis (`stock_transaction`, `stock_alert`), pembatasan akses akun staf dapur (`user.role = 'staff'`), serta integrasi gateway notifikasi & pengingat otomatis (`notification_log`, `order_reminder`).


* **Kenapa ditaruh di Batch 3:** Integrasi pihak ketiga (WhatsApp API/gateway) dan *cron job* untuk pengingat otomatis atau pembatalan slot butuh konfigurasi server dan pengujian ekstra yang tidak perlu menghambat pemakaian inti di Batch 1–2.



---

### Batch 4: Prediksi Produksi & Pemasaran Konten (Sisa Alur 5 + Alur 6)

Fase penyempurnaan untuk analitik dan *branding* produk artisan.

* **Cakupan:** Prediksi kebutuhan *ready stock* harian (`sales_forecast`), kalender konten (`content`), galeri portofolio karya (`portfolio`), dan template *value proposition* untuk produk segmen `premium_artisan` (`value_proposition_template`, `product_value_proposition`).


* **Kenapa paling akhir:** Sesuai spesifikasi di SRS (`FR-FBA-06` dan asumsi `A-04`), fitur *forecasting* membutuhkan akumulasi histori penjualan minimal 30 hari dari sistem sendiri agar hasil prediksinya akurat. Jadi sambil kamu mengerjakan Batch 3, pemakaian Batch 2 di dunia nyata otomatis mengumpulkan data untuk Batch 4.


