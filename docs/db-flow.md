Dari keseluruhan 39 tabel di skema database kamu, sistem ini memiliki **7 alur utama** (6 alur operasional bisnis dan 1 alur keamanan akses) yang saling terhubung dari hulu ke hilir.

### 1. Setup Katalog, Resep & Penetapan Harga Jual

Alur ini menyiapkan master data dapur, menghitung modal (HPP) otomatis dari komposisi resep, lalu menentukan harga katalog produk.

- **Master Satuan, Bahan, Alat & Tenaga Kerja:**
- `uom` (`name`, `symbol`, `type`) dan `uom_conversion` (`fromUomId`, `toUomId`, `conversionFactor`) menangani konversi satuan beli ke satuan takaran resep (mis. kg ke gram).
- `ingredient` (`name`, `purchaseUomId`, `standardReferencePrice`) menyimpan harga patokan bahan, sementara `ingredient_price_history` (`ingredientId`, `price`, `actualPurchasePrice`, `isDiscounted`, `priceType`) memisahkan harga belanja riil/promo agar tidak merusak HPP dasar.
- `tool` (`purchaseCost`, `usefulLife`, `costPerUse`) dan `labor_rate` (`ratePerHour`, `effectiveDate`) menghitung biaya penyusutan alat dan tarif upah per jam.

- **Registrasi Produk & Kategori:**
- `product` (`name`, `productionType`, `fulfillmentType`, `marketSegment`, `basePrice`, `isActive`) dikelompokkan melalui `product_category` dan tabel penghubung `product_category_map` (`productId`, `categoryId`).

- **Penyusunan Resep & Kalkulasi HPP:**
- `recipe` (`productId`, `version`, `preparationSteps`, `difficultyLevel`, `estimatedLaborMinutes`, `baselineCost`, `isComplete`) menghubungkan bahan di `recipe_ingredient` (`recipeId`, `ingredientId`, `quantity`, `uomId`), alat di `recipe_tool` (`recipeId`, `toolId`, `quantity`), serta foto panduan di `recipe_image` (`recipeId`, `imageUrl`).
- `product_cost` (`productId`, `materialCost`, `laborCost`, `toolDepreciation`, `complexityMultiplier`, `riskBufferPercentage`, `hpp`) menghitung 5 komponen HPP secara menyeluruh.

- **Rekomendasi & Penguncian Harga Jual:**
- `pricing_rule` (`productId`, `targetMarginPercentage`) dan `product_price` (`productId`, `hpp`, `targetMargin`, `recommendedPrice`) menghasilkan saran harga minimum, sebelum Admin menetapkan harga jual resmi ke `product.basePrice`.

---

### 2. Pemesanan Pelanggan, Screening Budget & Negosiasi Custom

Alur ini mencatat pesanan dari berbagai kanal komunikasi, mengunci versi harga saat transaksi, dan menyaring pesanan _custom_ yang budget-nya tidak sesuai.

- **Profil Pelanggan & Arsip Harga:**
- `customer` (`name`, `phone`, `email`, `address`) menyimpan riwayat pelanggan.
- `price_list_snapshot` (`version`, `snapshotData`) membekukan daftar harga katalog yang berlaku saat order dibuat agar perubahan harga di masa depan tidak mengubah nota lama.

- **Pencatatan Order & Detail Kustomisasi:**
- `customer_order` (`customerId`, `orderNumber`, `sourceChannel`, `status`, `fulfillmentDate`, `fulfillmentTime`, `quotedTotal`, `subtotal`, `total`, `negotiationStatus`, `trackingToken`, `pricelistSnapshotId`) menjadi induk transaksi.
- `order_item` (`orderId`, `productId`, `quantity`, `uomId`, `unitPrice`, `subtotal`, `statedBudget`, `customization`, `decorationType`, `complexityScore`, `sizePortion`, `tierCount`) mencatat rincian item standar maupun kue tart _custom_.

- **Saran Harga Custom, Review & Jejak Status:**
- `price_recommendation` (`orderItemId`, `complexityInput`, `materialCostInput`, `scaleInput`, `turnaroundInput`, `recommendedPrice`, `method`) menghitung saran harga khusus item _custom_.
- `order_review` (`orderId`, `reason`, `status`, `reviewedBy`, `reviewedAt`, `notes`) menahan pesanan berstatus `requires_review` hingga disetujui Admin.
- `order_status_history` (`orderId`, `oldStatus`, `newStatus`, `changedAt`, `changedBy`) mencatat setiap perpindahan status pesanan.

---

### 3. Penjadwalan Kapasitas, Produksi & Mutasi Stok Bahan

Alur ini memastikan pesanan tidak melebihi kapasitas dapur harian dan otomatis memotong stok bahan baku.

- **Reservasi Slot Kapasitas:**
- `production_slot` (`slotDate`, `startTime`, `endTime`, `capacity`, `reservedCapacity`, `isAvailable`) dihubungkan ke pesanan melalui `order_production_slot` (`orderId`, `productionSlotId`) untuk mengunci kuota produksi pada tanggal pengiriman.

- **Eksekusi Produksi & Pemotongan Stok:**
- `production` (`productId`, `recipeId`, `quantity`, `status`, `productionDate`) mencatat jadwal dan realisasi pembuatan kue berdasarkan versi resep tertentu.
- `stock_transaction` (`ingredientId`, `transactionType`, `quantity`, `stockBefore`, `stockAfter`, `productionId`, `orderId`) mencatat setiap barang masuk (`in`), pemakaian produksi/order (`out`), penyesuaian (`adjustment`), atau bahan rusak (`waste`), sekaligus memperbarui `ingredient.currentStock`.
- `stock_alert` (`ingredientId`, `stockLevel`, `threshold`, `isResolved`) memicu peringatan di dashboard ketika `ingredient.currentStock` turun di bawah `ingredient.minimumStock`.

---

### 4. Notifikasi Otomatis, Reminder & Pembatalan Slot

Alur ini menjaga komunikasi status pesanan ke pelanggan tanpa login serta membebaskan kapasitas dapur jika pelanggan tidak merespons.

- **Pelacakan Publik & Log Pengiriman Pesan:**
- Pelanggan memantau progres menggunakan `customer_order.trackingToken`.
- `notification_log` (`orderId`, `triggerEvent`, `channel`, `status`, `sentAt`, `retryCount`) mencatat pengiriman notifikasi otomatis (WhatsApp/email) dan percobaan ulang (_retry_) jika gagal.

- **Pengingat & Pelepasan Kuota:**
- `order_reminder` (`orderId`, `reminderNumber`, `channel`, `scheduledAt`, `sentAt`, `status`) menjadwalkan pengingat konfirmasi/pembayaran. Jika melewati batas waktu kedua tanpa respons, `customer_order.status` diubah menjadi `cancelled_no_response` dan `production_slot.reservedCapacity` dikembalikan agar bisa dipesan pelanggan lain.

---

### 5. Pembayaran, Arus Kas & Forecasting Permintaan

Alur ini mengelola verifikasi bukti transfer manual, laporan laba/rugi, dan prediksi stok harian.

- **Verifikasi Pembayaran & Buku Kas:**
- `payment` (`orderId`, `amount`, `paymentMethod`, `proofUrl`, `status`, `paidAt`) mencatat unggahan bukti bayar pelanggan hingga diverifikasi Admin.
- `financial_transaction` (`orderId`, `type`, `category`, `amount`, `transactionDate`, `description`) mencatat seluruh pemasukan (`income`) dan pengeluaran operasional (`expense`) untuk laporan arus kas dan laba/rugi.

- **Prediksi Stok Harian:**
- `sales_forecast` (`productId`, `forecastDate`, `recommendedQuantity`, `confidenceScore`, `method`) mengolah histori penjualan dari `customer_order` dan `order_item` untuk menyarankan jumlah produksi _ready stock_ harian.

---

### 6. Pemasaran Konten, Edukasi Value & Portofolio

Alur ini mendukung strategi positioning produk artisan dan perencanaan publikasi media sosial.

- **Kalender Konten & Galeri Karya:**
- `content` (`title`, `content`, `platform`, `status`, `scheduledDate`) menjadwalkan tugas publikasi konten.
- `portfolio` (`productId`, `description`, `imageUrl`, `workDate`) menyimpan dokumentasi hasil karya kue yang sudah selesai untuk etalase katalog.

- **Edukasi Nilai Produk Premium:**
- `value_proposition_template` (`title`, `content`, `isActive`) dihubungkan ke produk melalui `product_value_proposition` (`productId`, `templateId`) agar narasi kualitas bahan dan proses pembuatan otomatis tampil di katalog maupun pesan konfirmasi order segmen `premium_artisan`.

---

### 7. Autentikasi, Kontrol Akses Peran (RBAC) & Manajemen Sesi

Alur pendukung untuk membatasi hak akses antara pemilik usaha dan staf sementara.

- **Akun & Sesi Aktif:**
- `user` (`name`, `email`, `passwordHash`, `role`, `isActive`) membedakan peran `admin` (akses penuh termasuk biaya/HPP) dan `staff` (akses terbatas hanya langkah resep dan daftar produksi).
- `session` (`userId`, `tokenHash`, `expiresAt`, `lastActivityAt`, `revokedAt`) mengelola masa aktif login, pencabutan sesi saat logout, dan _auto-timeout_ setelah 30 menit tidak aktif.

Secara arsitektur, tabel `product` dan `customer_order` berperan sebagai dua titik pusat utama yang menyatukan seluruh alur operasional mulai dari perhitungan modal dapur hingga pelaporan keuangan.
