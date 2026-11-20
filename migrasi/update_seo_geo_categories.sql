-- ====================================================================
-- MIGRASI OPTIMASI SEO & GEO DESKRIPSI DAN PILAR KEYWORD KATEGORI CMS3
-- Target Database: cms-db (Cloudflare D1 Production)
-- Total Kategori: 33 Kategori (18 Artikel + 15 Produk)
-- ====================================================================

-- 1. Administrasi Guru (Product)
UPDATE categories 
SET description = 'Paket lengkap perangkat administrasi mengajar Kurikulum Merdeka: Modul Ajar, ATP, Prota, Prosem, Jurnal Mengajar, dan Kaldik format Word & Excel siap edit.',
    target_keywords = '["perangkat ajar kurikulum merdeka","modul ajar siap pakai","atp prota prosem","administrasi guru lengkap","jurnal mengajar word"]'
WHERE id = '3cad4dc5-b2b4-4a33-85cc-e54f477d2bd2';

-- 2. Administrasi Sekolah (Product)
UPDATE categories 
SET description = 'Format dokumen resmi tata usaha, instrumen akreditasi, program kerja kepala sekolah, supervisi akademik, dan arsip kepegawaian standar Kemendikbud.',
    target_keywords = '["administrasi kepala sekolah","dokumen tata usaha sekolah","instrumen akreditasi sekolah","format supervisi akademik","sk tim kerja sekolah"]'
WHERE id = 'a599bbe1-186b-4422-8d4c-c71c42c83557';

-- 3. Aplikasi Guru (Product)
UPDATE categories 
SET description = 'Software edukasi desktop dan web siap pakai: aplikasi bel sekolah otomatis, rekap presensi, pengolah rapor, dan sistem ujian CBT lokal tanpa internet.',
    target_keywords = '["software aplikasi sekolah","bel sekolah otomatis mp3","cbt offline sekolah","aplikasi pengolah nilai rapor","aplikasi kartu ujian siswa"]'
WHERE id = '9d4d6559-673d-41cb-8aaf-109d389e7f60';

-- 4. Apps Asisten Guru (Article - Induk)
UPDATE categories 
SET description = 'Dokumentasi resmi, tutorial penggunaan, dan rilis fitur terbaru ekosistem aplikasi Asisten Guru untuk mempermudah pekerjaan pendidik di seluruh Indonesia.',
    target_keywords = '["aplikasi asisten guru","software administrasi guru","tutorial asisten guru","asisten guru indonesia","tools guru otomatis"]'
WHERE id = 'afd5c85e-7875-46e7-8f9a-fc111ca9aff0';

-- 5. Bank soal (Product)
UPDATE categories 
SET description = 'Kumpulan paket soal ulangan harian, Asesmen Sumatif Tengah/Akhir Semester (STS/SAS), dan soal HOTS lengkap dengan kunci jawaban serta kisi-kisi per mapel.',
    target_keywords = '["bank soal hots kurikulum merdeka","soal sas ganjil genap","soal sts sumatif","kisi kisi ujian sekolah","soal pilihan ganda essay"]'
WHERE id = '98bdfe09-99b8-446e-ada9-a6a0208c1147';

-- 6. Bimbingan Konseling (BK) (Product)
UPDATE categories 
SET description = 'Instrumen asesmen non-tes, program layanan BK (klasikal, kelompok, individual), format sosiometri, dan format laporan konseling komprehensif.',
    target_keywords = '["perangkat bimbingan konseling","program kerja bk","asesmen kebutuhan bk","catatan konseling siswa","instrumen sosiometri sekolah"]'
WHERE id = '18788444-fdee-4d61-a8f1-99a17f2a87f4';

-- 7. E-book & Modul (Product)
UPDATE categories 
SET description = 'E-book panduan metodologi mengajar, modul pengayaan materi, buku saku kurikulum merdeka, dan panduan praktis asesmen bagi pendidik dan siswa.',
    target_keywords = '["ebook guru kurikulum merdeka","buku panduan mengajar","modul pengayaan siswa","buku saku guru penggerak","modul materi pdf"]'
WHERE id = '0b9f246e-bc9f-4e45-8cc7-bd895bde3d79';

-- 8. Game & Kuis Interaktif (Product)
UPDATE categories 
SET description = 'Media permainan edukatif digital: kuis interaktif PowerPoint, template game edukasi, board game printable, dan ice breaking kreatif penyemangat kelas.',
    target_keywords = '["game edukasi powerpoint","kuis interaktif kelas","template board game edukasi","ice breaking belajar","gamifikasi pembelajaran"]'
WHERE id = '5659bfcb-3f89-4dc0-9b15-1486d67cb7ea';

-- 9. Insight Asisten Guru (Article - Induk)
UPDATE categories 
SET description = 'Wawasan mendalam, opini edukasi, dan tren terkini seputar dunia pendidikan Indonesia serta inovasi teknologi untuk mendukung profesionalitas guru modern.',
    target_keywords = '["wawasan pendidikan","tren edukasi indonesia","inovasi mengajar","guru profesional","kurikulum merdeka","teknologi pendidikan"]'
WHERE id = '597fbd58-de23-4c61-bdb0-466431bf1687';

-- 10. Jasa & Request (Product)
UPDATE categories 
SET description = 'Layanan kustomisasi profesional untuk kebutuhan guru: pembuatan modul ajar khusus, perapihan data nilai, desain media ajar Canva, dan pengetikan soal.',
    target_keywords = '["jasa pembuatan modul ajar","jasa olah nilai sekolah","jasa desain canva edukasi","jasa ketik soal ujian","request perangkat mengajar"]'
WHERE id = '3a6d0c53-f13f-42a0-9128-b4305d2ee8bc';

-- 11. Kursus & Pelatihan (Product)
UPDATE categories 
SET description = 'Pelatihan bersertifikat, webinar berkala, dan video tutorial intensif pemanfaatan AI, digitalisasi kelas, serta penguasaan Kurikulum Merdeka bagi pendidik.',
    target_keywords = '["pelatihan guru bersertifikat","webinar pendidikan","kursus ai untuk guru","workshop kurikulum merdeka","tutorial edtech pendidik"]'
WHERE id = '663270dc-882b-40e6-951e-e512ee96097b';

-- 12. LKPD & Lembar Kerja (Product)
UPDATE categories 
SET description = 'Lembar Kerja Peserta Didik (LKPD) berbasis problem-based learning dan aktivitas saintifik, format PDF & Word siap cetak per topik mata pelajaran.',
    target_keywords = '["lkpd kurikulum merdeka","lembar kerja siswa pdf","worksheet latihan mapel","lkpd berbasis aktivitas","lembar kerja peserta didik hots"]'
WHERE id = '9d36a285-85a2-437d-9350-8b9232ae0151';

-- 13. Mata Pelajaran (Article - Induk)
UPDATE categories 
SET description = 'Kumpulan referensi materi pelajaran terstruktur, pembahasan konsep esensial, dan modul tematik lengkap untuk jenjang SD, SMP, hingga SMA/SMK sederajat.',
    target_keywords = '["materi pelajaran sekolah","modul tematik","rangkuman materi kurikulum merdeka","perangkat ajar mapel","bank materi edukasi"]'
WHERE id = '5db8ce70-5217-4f1a-b6a2-3ba49d91d04f';

-- 14. Prompt & AI Tools (Product)
UPDATE categories 
SET description = 'Koleksi rumus prompt AI siap pakai (ChatGPT, Claude, Gemini) untuk merancang modul ajar, soal HOTS, narasi rapor, dan materi tayang dalam hitungan detik.',
    target_keywords = '["prompt ai untuk guru","template chatgpt guru","rumus prompt modul ajar","prompt narasi rapor","ai generator soal hots"]'
WHERE id = 'f088122c-7cbb-42c0-b1d7-a2dbc899a169';

-- 15. Template Excel & Spreadsheet (Product)
UPDATE categories 
SET description = 'Template Excel formula otomatis: rekap nilai, daftar hadir digital, analisis butir soal, kalkulator ketuntasan belajar, dan buku leger nilai siap pakai.',
    target_keywords = '["template excel rekap nilai","format leger nilai otomatis","analisis butir soal excel","daftar presensi siswa spreadsheet","kalkulator nilai raport"]'
WHERE id = '53e3b61e-5a98-45cd-9a6d-1c89f9bf0899';

-- 16. Template Presentasi & Desain (Product)
UPDATE categories 
SET description = 'Template slide PPT & Canva edukatif estetis: materi ajar animasi, poster dinding kelas, banner MPLS, piagam sertifikat penghargaan, dan mading sekolah.',
    target_keywords = '["template canva guru","ppt materi ajar interaktif","desain poster kelas","sertifikat penghargaan siswa","template slide presentasi edukasi"]'
WHERE id = '11410e82-9789-4705-9966-6957c5e41eb0';

-- 17. Tips Mengajar (Article - Induk)
UPDATE categories 
SET description = 'Strategi pembelajaran kreatif, teknik asesmen efektif, dan tips praktis mengajar untuk menciptakan suasana kelas yang menyenangkan, aktif, dan bermakna.',
    target_keywords = '["tips mengajar efektif","strategi pembelajaran","diferensiasi belajar","model pembelajaran aktif","kelas interaktif","ice breaking mengajar"]'
WHERE id = 'fd914673-e519-4eec-b22e-28915e54f776';

-- 18. Video & Animasi Pembelajaran (Product)
UPDATE categories 
SET description = 'Video animasi konsep materi, bumper pembuka video kelas, dan media audio-visual menarik untuk mempermudah penjelasan materi abstrak pada siswa.',
    target_keywords = '["video animasi pembelajaran","media ajar visual","video konsep materi","animasi edukasi mp4","aset video pembelajaran guru"]'
WHERE id = '091963e6-0e79-4e80-a5ff-6485f086cf76';

-- 19. media ajar (Product)
UPDATE categories 
SET description = 'Paket media pembelajaran multimodal: kartu kilas (flashcards), infografis ringkasan materi, audio podcast edukasi, dan alat peraga digital interaktif.',
    target_keywords = '["media pembelajaran digital","flashcard edukasi printable","infografis materi pelajaran","alat peraga digital","media ajar interaktif"]'
WHERE id = '17ce259d-1de8-4f7d-b87d-7d402233de47';

-- 20. Informasi Seputar Guru (Article - Sub Insight Asisten Guru)
UPDATE categories 
SET description = 'Informasi resmi dan panduan terkini seputar sertifikasi guru, PPG, seleksi PPPK/PNS, pengelolaan kinerja PMM, serta kebijakan Kemendikbudristek untuk pendidik.',
    target_keywords = '["informasi ppg guru","info pppk guru","sertifikasi pendidik","pmm kemendikbud","pns guru","kenaikan pangkat guru","tunjangan profesi"]'
WHERE id = 'abc43155-9fb3-41c2-b16a-87dc02d4c295';

-- 21. Insight kependidikan (Article - Sub Insight Asisten Guru)
UPDATE categories 
SET description = 'Analisis kebijakan pendidikan nasional, telaah kurikulum, isu ketenagakerjaan pendidik, serta solusi peningkatan mutu sekolah dan kualitas pembelajaran.',
    target_keywords = '["kebijakan pendidikan nasional","mutu pendidikan","telaah kurikulum merdeka","isu pendidikan indonesia","kepemimpinan sekolah"]'
WHERE id = '3c8cee04-9621-4367-97e5-55b7f3f94810';

-- 22. TKA (Article - Sub Insight Asisten Guru)
UPDATE categories 
SET description = 'Panduan lengkap Tes Kesiapan Akademik (TKA), kisi-kisi materi, contoh latihan soal literasi-numerasi, dan strategi persiapan siswa menghadapi asesmen standar.',
    target_keywords = '["tes kesiapan akademik","tka 2026","soal literasi numerasi","asesmen standar","kisi-kisi tka","persiapan tka sma smk"]'
WHERE id = 'cd920934-57af-4a01-90cc-f47f7b098f34';

-- 23. Teknologi (Article - Sub Insight Asisten Guru)
UPDATE categories 
SET description = 'Eksplorasi pemanfaatan teknologi digital, kecerdasan buatan (AI), aplikasi edtech, dan tools modern untuk efisiensi mengajar serta administrasi guru.',
    target_keywords = '["ai untuk guru","teknologi pembelajaran","tools edtech","aplikasi mengajar digital","otomasi administrasi guru","kecerdasan buatan edukasi"]'
WHERE id = '2c257dcc-c17d-4cc9-8f75-804e036e4f0c';

-- 24. SD (Article - Sub Mata Pelajaran)
UPDATE categories 
SET description = 'Kumpulan materi pelajaran Sekolah Dasar (SD/MI) fase A, B, dan C yang disajikan secara interaktif, visual, dan mudah dipahami siswa pendidikan dasar.',
    target_keywords = '["materi sd kurikulum merdeka","pembelajaran tematik sd","modul ajar sd fase a b c","materi ipas sd","matematika sd","bahasa indonesia sd"]'
WHERE id = 'ceabe751-5d9c-401c-82e7-293a7b92d2c0';

-- 25. SMA (Article - Sub Mata Pelajaran)
UPDATE categories 
SET description = 'Panduan materi ajar, modul konsep lanjutan, dan persiapan ujian untuk siswa SMA/MA/SMK (Fase E dan F) lintas peminatan sains, sosial, dan humaniora.',
    target_keywords = '["materi sma kurikulum merdeka","modul ajar fase e f","fisika sma","biologi sma","kimia sma","matematika tingkat lanjut","ekonomi sosiologi sma"]'
WHERE id = '94f14d73-ee3b-4ecb-a4e3-d5c17c52beb5';

-- 26. SMP (Article - Sub Mata Pelajaran)
UPDATE categories 
SET description = 'Rangkuman materi, modul pembelajaran, dan panduan belajar jenjang SMP/MTs (Fase D) untuk mapel IPA, Matematika, IPS, Bahasa, dan informatika.',
    target_keywords = '["materi smp kurikulum merdeka","modul ajar fase d","ipa smp","matematika smp","bahasa indonesia smp","latihan soal smp"]'
WHERE id = '290c84e3-dca2-4d0a-aabd-997baafaa027';

-- 27. Asisten Guru SMA (Article - Sub Apps Asisten Guru)
UPDATE categories 
SET description = 'Aplikasi otomatisasi perangkat ajar dan administrasi khusus guru SMA/SMK: penyusun modul ajar, ATP, Prota, Prosem, dan bank soal berbasis AI Kurikulum Merdeka.',
    target_keywords = '["aplikasi modul ajar sma","asisten guru sma","otomatisasi rpp atp","administrasi kurikulum merdeka sma","pembuat soal hots sma"]'
WHERE id = 'c7c1eeed-dfc8-4a25-ba10-6e0e8b3dc6a3';

-- 28. Asisten Jadwal Guru (Article - Sub Apps Asisten Guru)
UPDATE categories 
SET description = 'Software cerdas penyusun jadwal pelajaran sekolah otomatis tanpa bentrok, bebas pusing, dan fleksibel menyesuaikan ketersediaan jam guru dan ruangan.',
    target_keywords = '["aplikasi jadwal pelajaran otomatis","pembuat jadwal sekolah","generator jadwal anti bentrok","jadwal roling guru","jadwal kbm sekolah"]'
WHERE id = '0a50cde6-99e1-40c3-be3a-e979f91097b3';

-- 29. Asisten Ujian (Article - Sub Apps Asisten Guru)
UPDATE categories 
SET description = 'Platform Computer Based Test (CBT) dan sistem ujian online aman untuk sekolah, mendukung integrasi Google Form, anti kecurangan, dan koreksi otomatis.',
    target_keywords = '["aplikasi cbt sekolah","ujian online android","cbt anti curang","koreksi ujian otomatis","ujian berbasis komputer sekolah"]'
WHERE id = '7399ab4e-a7d7-42c2-9533-c931e7e0ea23';

-- 30. Market Place Digital (Article - Sub Apps Asisten Guru)
UPDATE categories 
SET description = 'Pusat jual beli produk digital edukasi bagi pendidik: template administrasi, media pembelajaran Canva, modul ajar, dan instrumen asesmen terpercaya.',
    target_keywords = '["marketplace guru","toko produk digital edukasi","jual modul ajar","template canva guru","jual perangkat pembelajaran"]'
WHERE id = '484e69e6-c7dd-4665-b4df-c5e4e6405ef2';

-- 31. Tools Asisten Guru (Article - Sub Apps Asisten Guru)
UPDATE categories 
SET description = 'Kumpulan utilitas dan aplikasi web edukasi praktis yang siap digunakan langsung oleh guru untuk hitung nilai, acak kelompok, timer kelas, dan asesmen cepat.',
    target_keywords = '["tools edukasi web","kalkulator nilai guru","spinner kelompok siswa","utilitas kelas","web app guru gratis"]'
WHERE id = 'f6b9f132-2bea-4b50-80bc-068fbe3ab2c1';

-- 32. Kompetensi Guru (Article - Sub Tips Mengajar)
UPDATE categories 
SET description = 'Panduan peningkatan 4 kompetensi guru: pedagogik, kepribadian, sosial, dan profesional guna mewujudkan pendidik teladan yang unggul dan adaptif.',
    target_keywords = '["kompetensi pedagogik","kompetensi profesional guru","kompetensi kepribadian","kompetensi sosial","pengembangan keprofesian berkelanjutan","cpd guru"]'
WHERE id = 'daad7d6e-d889-4b75-84f3-773194ae3ab9';

-- 33. Pedagogik (Article - Sub Tips Mengajar)
UPDATE categories 
SET description = 'Pendekatan pedagogik modern, manajemen kelas kondusif, resolusi dinamika siswa, dan penerapan pembelajaran berdiferensiasi yang memerdekakan potensi anak.',
    target_keywords = '["pedagogik kurikulum merdeka","manajemen kelas efektif","pembelajaran berdiferensiasi","disiplin positif","dinamika kelas","psikologi belajar anak"]'
WHERE id = 'b5c91d53-61e2-41b6-8b2b-1ef3987a79a9';
