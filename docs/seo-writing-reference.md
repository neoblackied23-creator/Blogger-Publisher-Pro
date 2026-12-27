# Referensi pengembangan: SEO Writing & Content Studio

**Status:** acuan requirement, belum merupakan fitur yang dirilis. Baseline: v1.6.0-rc.12.
**Sumber:** file `seowriting_feature_map_2026-12-24.json` yang diberikan pemilik proyek, observasi read-only 24 Desember 2026.
Halaman yang dipetakan: [dashboard](https://seowriting.ai/dashboard), [single article](https://seowriting.ai/tools/generation), [bulk](https://seowriting.ai/tools/bulk-generation), [rewriter](https://seowriting.ai/tools/rewriter).
Ini benchmark fungsi, bukan desain yang akan disalin atau integrasi API yang sudah dikonfirmasi.
Tidak ada transaksi kredit atau pengujian generate pada sumber. Output/export, biaya bulk, dukungan Blogger, API/MCP, dan fitur yang hanya tampak di navigasi belum terverifikasi. Tidak ada data akun atau template UI pihak ketiga yang diperlukan di repositori.

## Prinsip proyek

- Blogger Publisher Pro tetap self-hosted dan multi-akun/multi-blog, dengan database workspace lokal dan instalasi portabel; jangan hard-code path C: atau Documents.
- Muse merupakan agen eksternal melalui MCP, bukan provider generasi langsung. Semua konfigurasi editorial dan target publikasi tersedia sebagai data yang bisa dipakai Muse; tidak perlu approval dashboard tambahan untuk operasi langsung yang diotorisasi. Perintah user ke Muse menentukan brief, jadwal, kebijakan editorial, dan kapan publish.
- Boleh memakai Gemini/OpenAI/Anthropic/custom yang sudah didukung. Tidak mewajibkan akun, API key, atau kredit SEOwriting. Biaya eksternal tetap mengikuti provider yang dipilih. Jangan mengaktifkan provider baru tanpa kontrak API dan konfigurasi yang valid.
- Pertahankan autentikasi, validasi target, izin provider, perlindungan duplikasi, job idempotency, dan pemisahan kredensial dari payload MCP. Jangan otomatis mengulang publikasi dengan outcome tidak pasti.
- Target artikel dan distribusi sosial berasal dari akun yang benar-benar terhubung. Postiz opsional; jalur native resmi dipertahankan. FB profil pribadi tetap handoff manual, bukan simulasi browser.
- Desain dashboard orisinal; gunakan editor, tab dan layout Blogger Publisher Pro yang sudah ada.

## Pemetaan fitur dan backlog

| Area | Referensi observasi | Baseline RC11 | Usulan tambahan |
|---|---|---|---|
| Single article | Keyword atau deskripsi, opsi lampiran | AI Writer berbasis topik; Muse task | Brief kata kunci, referensi yang diunggah, secondary keywords dan outline |
| Pengaturan tulisan | Bahasa, tipe/panjang artikel, tone, POV, negara, readability, brand voice | Bahasa, gaya, jumlah kata | Preset per blog; audience, format, POV, tone, brand voice, instruksi khusus |
| Media | Jumlah/rasio/gaya gambar, prompt, video dan layout | Satu gambar opsional via provider/CDN | Galeri aset, cover dan gambar inline; jumlah/rasio/alt text, media yang disediakan Muse; embed video berizin |
| Struktur | Intro, kesimpulan, FAQ, TOC, key takeaways, tips, statistik, tabel | Draft Markdown, SEO lokal | Opsi struktur independen, outline editable, checklist struktur; angka/statistik harus bersumber |
| SEO dan linking | Keyword density, link internal/eksternal, web research | SEO check, internal links berdasarkan relevansi satu blog | Fokus dan variasi keyword, audit keterbacaan, sumber terverifikasi, pemilihan link internal/eksternal, metadata dan rekomendasi (bukan jaminan ranking) |
| Bulk | Tabel keyword, import Excel, template; klaim sampai 100 artikel | Batch maksimum 10 topik, jadwal generation | CSV/XLSX import, preview validasi, preset, job queue tahan restart, batas konkurensi dan resume; 100 merupakan target uji bertahap, bukan kapasitas yang sudah terbukti |
| Rewriter | Rewrite, humanize, expand, summarize | Editor draft, AI Writer | Empat operasi editorial (rewrite, naturalisasi bahasa, perluas, ringkas); perbandingan versi, sumber dipertahankan, tanpa janji lolos detektor AI |
| Outline & riset | Outline otomatis berbasis SERP (hasil tidak diuji) | Task brief, artikel Markdown | Muse dapat melakukan riset dengan sumber yang jelas dan mengirim outline/artikel; jangan mengarang SERP, statistik atau link |
| Publishing | Default simpan draft atau pilih website terintegrasi | Blogger multi-akun, draft/jadwal/publish | Preset target blog, kalender yang sudah ada; keputusan langsung dari user melalui Muse atau UI |
| Syndication | Opsi link konten | Repurpose, native social, Postiz, MCP, kalender | Gabungkan artikel + aset + caption menjadi paket kampanye, reusable preset per channel |
| Dokumen & export | Dashboard dokumen; format hasil belum dilihat | Draft, import, backup workspace | Riwayat revisi, export Markdown/HTML/CSV yang dipilih sendiri, tanpa menyalin format proprietary |
| Pemakaian | Indikator kredit dan upgrade (jumlah riil belum terverifikasi) | Provider eksternal; monitoring operasional | Catat penggunaan provider jika tersedia, estimasi biaya berlabel, batas anggaran opsional milik user; jangan mengarang saldo |

## Tahapan implementasi yang diusulkan

RC12 tetap tahap stabilisasi dan patch universal kumulatif RC1–RC12, tidak diperbesar diam-diam menjadi semua fitur di atas.
Nomor berikut adalah usulan, dapat berubah sebelum implementasi.

1. **RC13 — Editorial Engine.** Skema brief yang kompatibel dengan draft lama; template reusable per blog, keyword, tone, persona, audience dan opsi struktur; outline manual/Muse; pengaturan tersimpan pada task snapshot; UI AI Writer dan MCP konsisten. Uji input, migrasi, round-trip brief tanpa provider.
2. **RC14 — SEO & Research.** Audit on-page lokal, metadata, link relevance, sumber yang dilampirkan Muse, deteksi sumber/link bermasalah, review outline. Tidak mengklaim data volume keyword atau SERP jika provider belum tersedia. Uji tautan, penghitungan dan pemisahan blog.
3. **RC15 — Media Studio.** Aset cover/inline dengan alt text, rasio, prompt, pilihan CDN yang ada; dukung aset dari Muse dan pilihan tanpa gambar; validasi format dan lisensi/hak pakai. Adapter baru hanya jika API resmi tersedia; uji upload mock, kegagalan dan penanganan aset yang sudah ada.
4. **RC16 — Bulk & Content Calendar.** Import CSV/XLSX, preview baris, template, antrean resumable dan status job; target hingga 100 topik setelah uji beban. Tidak menjalankan semua permintaan provider sekaligus. Integrasikan scheduler yang sudah ada, bukan scheduler kedua.
5. **RC17 — Content Editor & Rewriter.** Empat mode revisi, diff dan riwayat versi, save draft, export; Muse dan provider langsung memakai kontrak revisi yang sama. Pertahankan URL, sumber, fakta dan markup yang tidak diminta untuk diubah.
6. **RC18 — Campaign Workflow.** Satu brief menghasilkan artikel, aset dan varian sosial; pakai repurpose, social calendar, native publisher/Postiz dan MCP yang ada. Pantau status aktual per kanal; publish hanya ke target yang dipilih dan diotorisasi.

7. **RC19 — Super Page.** Halaman CTA/landing page orisinal, editable, draft dan target Blogger jika didukung; tautan afiliasi yang jelas.
8. **RC20 — Brand Voice & Multi-Blog.** Preset brand, target pembaca, bahasa, kategori dan preferensi media berbeda per blog.
9. **RC21 — Muse MCP Integration audit.** Kontrak editorial/media dan publikasi terdokumentasi, tanpa approval tambahan untuk tindakan langsung yang diotorisasi; fitur MCP harus hadir sejak masing-masing RC, bukan menunggu RC21.
10. **RC22 — AI Content Rewriter & Rework.** Rewrite, ringkas, perluas, perbarui; simpan revisi tanpa mengganti publikasi otomatis.
11. **RC23 — Keyword Research, Trends & Sitemap.** Input keyword, import sitemap yang diizinkan, integrasi Trends jika jalur resmi tersedia, filter duplikasi dan topik.
12. **RC24 — Advanced Internal Linking.** Relevansi tautan asli per blog, natural anchors, audit duplikasi.
13. **RC25 — Advanced Image Processing.** Kompresi, validasi, pemeriksaan gambar, penempatan pada artikel.
14. **RC26 — Content Quality & Auto Formatting.** Analisis dan perbaikan struktur, filter kata opsional yang ditetapkan user, metadata.
15. **RC27 — Search Console & Monitoring.** Integrasi resmi jika izin tersedia; laporan dan notifikasi opsional.
16. **RC29 — Final Integration & Universal Patch.** Uji workflow dari brief sampai distribusi, migrasi, restart, perilaku provider nyata dan patch kumulatif.

Penambahan RC22–RC28 diusulkan dari review changelog Content Reborn AI Pro v1.9.2 dalam CRI.zip milik pengguna. Hanya konsep fungsi; tidak menyalin kode, aset, desain, lisensi atau runtime proprietary. Tidak menjalankan executable, tidak mengadopsi rotasi kunci untuk menghindari kuota, dan tidak mengklaim fitur dari arsip sudah teruji live.

Tidak mengadopsi sistem kredit, paywall, atau kuota komersial SEOwriting. Kuota asli provider dan keamanan operasional tetap berlaku.

## Acceptance lintas fase

- Instalasi/patch mendeteksi root aplikasi berdasarkan lokasi script atau folder yang dipilih user, bukan lokasi absolut tetap. Data, credentials, konfigurasi dan jadwal lama dipertahankan; backup/migrasi dapat diuji.
- Semua fitur editorial baru mempunyai kontrak MCP terdokumentasi jika digunakan Muse; UI bukan persyaratan untuk operasinya. Jangan memalsukan koneksi atau hasil provider.
- Default aman bagi draft lama, tidak mengubah publikasi yang sudah ada; dukung perintah publish langsung dari agen jika target dan izin valid.
- Satu test fixture untuk beberapa akun/blog; pastikan brief, aset dan target antar blog tidak tertukar.
- Test lokal/mock sebelum live test. Biaya provider, hasil riset, delivery media/sosial dan dukungan platform baru baru dinyatakan lulus setelah pengujian nyata.

Tambahan atas permintaan pengguna: **RC28 — Yield Studio Publisher** (independent AI Writer, Muse, domain, scheduler dan REST API). Final integration/universal patch bergeser ke RC29.
