import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Bot, Sparkles, Key, Plus, Trash2, Copy, Check, ExternalLink, 
  Shield, Terminal, Package, ShoppingBag, CheckCircle2, AlertCircle, 
  RefreshCw, Sliders, ChevronDown, ChevronRight, Zap, Code2, 
  HelpCircle, DollarSign, FileText, Store, Info, Archive, Eye, EyeOff,
  Cpu, Compass, Layers, CheckCircle, ArrowRight, Download, Upload
} from 'lucide-react';
import { UserProfile } from '../types';
import api from '../utils/api';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { downloadCustomAgentPluginZip } from '../utils/zipGenerator';

interface ApiKeyItem {
  id: string;
  name: string;
  domain_scope: 'writer' | 'seller' | 'all';
  key_prefix: string;
  scopes: string | string[];
  last_used_at: string | null;
  expires_at: string;
  is_active: number;
  created_at: string;
}

interface McpCapabilities {
  eligible_for_writer: boolean;
  eligible_for_seller: boolean;
  allow_combined_scope: boolean;
  role_summary: string;
}

interface AiIntegrationTabProps {
  profile: UserProfile;
}

type AgentPlatform = 'claude' | 'agentic' | 'chatgpt' | 'master_prompt';
type SkillCategory = 'master_product' | 'copywriting_converter' | 'pricing_bundle' | 'zip_readme_license';

export const AiIntegrationTab: React.FC<AiIntegrationTabProps> = ({ profile }) => {
  const { success: showToastSuccess, error: showToastError } = useToast();
  const { show: showConfirm } = useConfirm();

  // Roles verification
  const roles = profile.role ? profile.role.split(',').map((r) => r.trim().toLowerCase()) : [];
  const isSuperAdmin = roles.includes('super admin') || roles.includes('super_admin');
  const isAdmin = isSuperAdmin || roles.includes('admin');
  const isPartnershipManager = isAdmin || 
    roles.includes('role-partnership-product') || 
    roles.includes('partnership_manager') || 
    roles.includes('product_manager') || 
    roles.includes('manager kemitraan & produk');
  const isApprovedSeller = profile.seller_status === 'approved' || isAdmin || isPartnershipManager;

  // State: API Keys & Capabilities
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [capabilities, setCapabilities] = useState<McpCapabilities | null>(null);
  const [isLoadingKeys, setIsLoadingKeys] = useState<boolean>(true);

  // State: Modal Create Key
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [keyName, setKeyName] = useState<string>('');
  const [expiresInDays, setExpiresInDays] = useState<number>(30);
  const [selectedScope, setSelectedScope] = useState<'seller' | 'all'>('seller');
  const [isSubmittingKey, setIsSubmittingKey] = useState<boolean>(false);

  // State: Newly created raw token dialog
  const [newlyCreatedToken, setNewlyCreatedToken] = useState<string | null>(null);
  const [isNewTokenModalOpen, setIsNewTokenModalOpen] = useState<boolean>(false);

  // State: Active token selected for prompts & configs
  const sessionTokenStorageKey = `ag_mcp_seller_token_${profile.id || 'session'}`;
  const [selectedActiveToken, setSelectedActiveToken] = useState<string>('');
  const [customTokenInput, setCustomTokenInput] = useState<string>(() => {
    try {
      return sessionStorage.getItem(`ag_mcp_seller_token_${profile.id || 'session'}`) || '';
    } catch {
      return '';
    }
  });
  const [showTokenText, setShowTokenText] = useState<boolean>(false);
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (customTokenInput.trim().startsWith('ag_')) {
        sessionStorage.setItem(sessionTokenStorageKey, customTokenInput.trim());
      } else if (!customTokenInput.trim()) {
        sessionStorage.removeItem(sessionTokenStorageKey);
      }
    } catch {
      // Abaikan jika mode privat memblokir sessionStorage
    }
  }, [customTokenInput, sessionTokenStorageKey]);

  // State: Tabs & Navigation
  const [activeMainTab, setActiveMainTab] = useState<'agent_setup' | 'prompt_skills'>('agent_setup');
  const [activePlatform, setActivePlatform] = useState<AgentPlatform>('claude');
  const [activeSkill, setActiveSkill] = useState<SkillCategory>('master_product');
  const [isGuideOpen, setIsGuideOpen] = useState<boolean>(true);
  const [activeFaq, setActiveFaq] = useState<number | null>(null);
  const [activeAgenticTool, setActiveAgenticTool] = useState<'hermes' | 'openclaw'>('hermes');

  // State: Live Customizer Prompt for Digital Products
  const [customProductName, setCustomProductName] = useState<string>('Modul Ajar Matematika Fase C Kelas 5 Lengkap');
  const [customSubjectGrade, setCustomSubjectGrade] = useState<string>('Matematika SD Kelas 5 - Semester 1 & 2 (Kurikulum Merdeka)');
  const [customFileFormats, setCustomFileFormats] = useState<string>('Word (DOCX), PowerPoint (PPTX), PDF Siap Cetak & Template Canva');
  const [customPrice, setCustomPrice] = useState<number>(49000); // Harga Normal Coret (original_price)
  const [customSalePrice, setCustomSalePrice] = useState<number>(29000); // Harga Jual Final (price)
  const [customCategory, setCustomCategory] = useState<string>('Perangkat Ajar');

  const mcpEndpointUrl = 'https://mitra.asisten-guru.id/mcp';

  // Fetch API Keys
  const fetchKeys = useCallback(async () => {
    if (isSuperAdmin) {
      setIsLoadingKeys(false);
      return;
    }
    try {
      setIsLoadingKeys(true);
      const res = await api.get('/mcp-keys');
      if (res.data?.success) {
        // Saring agar hanya token akses operasional yang aktif (Refresh Token disembunyikan dari UI)
        const operationalKeys = (res.data.data || []).filter(
          (k: ApiKeyItem) => !k.key_prefix?.startsWith('ag_refresh_') && !k.name?.toLowerCase().includes('refresh token')
        );
        setKeys(operationalKeys);
        setCapabilities(res.data.capabilities || null);
        // Default selected token to first active token if not set
        setSelectedActiveToken((prev) => prev || (operationalKeys.length > 0 ? operationalKeys[0].key_prefix : ''));
      }
    } catch (err: any) {
      console.error('Failed to load MCP keys');
    } finally {
      setIsLoadingKeys(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    fetchKeys();
  }, [fetchKeys]);

  // Handle Create API Key
  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) {
      showToastError('Nama token wajib diisi.');
      return;
    }

    try {
      setIsSubmittingKey(true);
      const res = await api.post('/mcp-keys', {
        name: keyName.trim(),
        domain_scope: selectedScope,
        expires_in_days: expiresInDays
      });

      if (res.data?.success && res.data.data?.api_key) {
        const rawToken = res.data.data.api_key;
        setNewlyCreatedToken(rawToken);
        setCustomTokenInput(rawToken);
        setSelectedActiveToken(rawToken);
        setIsCreateModalOpen(false);
        setIsNewTokenModalOpen(true);
        setKeyName('');
        showToastSuccess('Token MCP Seller berhasil dibuat!');
        fetchKeys();
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Gagal membuat token MCP. Pastikan status seller Anda telah disetujui.';
      showToastError(msg);
    } finally {
      setIsSubmittingKey(false);
    }
  };

  // Handle Delete / Revoke API Key
  const handleDeleteKey = async (keyId: string, name: string) => {
    const confirmed = await showConfirm(
      'Cabut Token MCP Seller?',
      `Token "${name}" akan dihapus permanen. AI agent yang menggunakan token ini tidak dapat mengakses portal seller lagi.`
    );
    if (!confirmed) return;

    try {
      const targetKey = keys.find((k) => k.id === keyId);
      const res = await api.delete(`/mcp-keys/${keyId}`);
      if (res.data?.success) {
        showToastSuccess('Token MCP berhasil dicabut.');
        if (selectedActiveToken.startsWith(keyId)) {
          setSelectedActiveToken('');
        }
        if (targetKey) {
          const rawPrefix = targetKey.key_prefix.replace(/\.+$/, '');
          if (customTokenInput && customTokenInput.startsWith(rawPrefix)) {
            setCustomTokenInput('');
            setNewlyCreatedToken(null);
            try {
              sessionStorage.removeItem(sessionTokenStorageKey);
            } catch {}
          }
        }
        fetchKeys();
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Gagal mencabut token MCP.';
      showToastError(msg);
    }
  };

  // Handle Reset Token Input & Hapus Permanen dari Session Storage
  const handleResetTokenInput = () => {
    setCustomTokenInput('');
    setNewlyCreatedToken(null);
    setSelectedActiveToken('');
    try {
      sessionStorage.removeItem(sessionTokenStorageKey);
    } catch {
      // Abaikan jika mode privat memblokir sessionStorage
    }
    showToastSuccess('Input token berhasil dibersihkan.');
  };

  // Copy helper
  const handleCopy = (text: string, identifier: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKeyId(identifier);
    showToastSuccess('Berhasil disalin ke clipboard!');
    setTimeout(() => {
      setCopiedKeyId(null);
    }, 2500);
  };

  // 1-Click Auto-Generate & Inject Seller Token directly into Prompt
  const handleQuickGenerateAndInjectToken = async () => {
    if (isSuperAdmin || !isApprovedSeller) return;
    const activeOperationalKeys = keys.filter(
      (k) => !k.key_prefix?.startsWith('ag_refresh_') && !k.name?.toLowerCase().includes('refresh token')
    );
    if (activeOperationalKeys.length >= 5) {
      showToastError('Batas maksimal 5 token aktif tercapai. Cabut salah satu token lama terlebih dahulu.');
      return;
    }
    try {
      setIsSubmittingKey(true);
      const autoName = `Auto-Connect Chatbot (${new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })})`;
      const res = await api.post('/mcp-keys', {
        name: autoName,
        domain_scope: 'seller',
        expires_in_days: 30
      });
      if (res.data?.success && res.data.data?.api_key) {
        const rawToken = res.data.data.api_key;
        setNewlyCreatedToken(rawToken);
        setCustomTokenInput(rawToken);
        setSelectedActiveToken(rawToken);
        showToastSuccess('Token Seller baru berhasil dibuat & diinjeksi otomatis ke dalam Prompt!');
        fetchKeys();
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Gagal membuat token otomatis.';
      showToastError(msg);
    } finally {
      setIsSubmittingKey(false);
    }
  };

  // Effective token string to inject in prompts
  const effectiveTokenString = useMemo(() => {
    if (customTokenInput.trim()) return customTokenInput.trim();
    if (newlyCreatedToken) return newlyCreatedToken;
    if (selectedActiveToken && !selectedActiveToken.endsWith('...')) return selectedActiveToken;
    return '[MASUKKAN_TOKEN_MCP_SELLER_ANDA]';
  }, [customTokenInput, newlyCreatedToken, selectedActiveToken]);

  const handleDownloadChatgptPlugin = useCallback(() => {
    const token = effectiveTokenString;
    if (!token || !token.startsWith('ag_')) {
      showToastError('Kunci API MCP Seller belum dipilih. Silakan buat atau pilih token aktif di tabel Kunci API di atas terlebih dahulu.');
      return;
    }
    downloadCustomAgentPluginZip({
      pluginName: 'asisten-guru-mitra',
      displayName: 'Asisten Guru Mitra Seller',
      description: 'Kelola draf produk digital edukasi, rubrik kurasi marketplace, dan sinkronkan materi langsung ke Toko Mitra Asisten Guru.',
      serverName: 'asisten-guru-seller',
      mcpUrl: mcpEndpointUrl,
      token: token,
      skillFolder: 'produk-edukasi',
      skillName: 'produk-edukasi',
      skillDescription: 'Panduan pembuatan draf produk digital edukasi Asisten Guru, validasi kurasi, dan penyimpanan otomatis ke Toko Mitra.',
      skillMarkdown: `# Pedoman Pembuatan Produk Edukasi Digital Mitra Asisten Guru

Gunakan panduan ini saat mitra seller meminta untuk membuat, memvalidasi kurasi, atau mengunggah draf produk digital ke Toko Mitra Asisten Guru.

## Langkah Alur Kerja Eksekusi:
1. **Baca SOP Mitra**: Panggil tool \`get_seller_sop_and_guidelines\` (atau action \`getSellerSopAndGuidelines\`) untuk membaca rubrik kurasi produk edukasi terbaru.
2. **Ambil Kategori Resmi**: Panggil tool \`list_product_categories\` (atau action \`listProductCategories\`) untuk mendapatkan kategori produk dan format berkas yang valid.
3. **Susun Deskripsi & Format**: Susun deskripsi produk edukasi yang informatif, target jenjang & mata pelajaran spesifik, serta rincian berkas (PDF, DOCX, ZIP).
4. **Simpan sebagai Draf Toko**: Simpan produk sebagai draf ke database toko menggunakan tool \`create_draft_product\` (atau action \`createDraftProduct\`). Status otomatis dikunci pada "draft" untuk peninjauan kurasi.`
    });
    showToastSuccess('Paket plugin ChatGPT (.ZIP) berhasil diunduh dengan token khusus akun Seller Anda!');
  }, [effectiveTokenString, mcpEndpointUrl, showToastError, showToastSuccess]);

  // JSON Configs for Agents
  const claudeDesktopConfig = useMemo(() => {
    return JSON.stringify(
      {
        mcpServers: {
          'asisten-guru-mitra': {
            url: mcpEndpointUrl,
            headers: {
              Authorization: `Bearer ${effectiveTokenString}`
            }
          }
        }
      },
      null,
      2
    );
  }, [effectiveTokenString, mcpEndpointUrl]);

  const openClawConfig = useMemo(() => {
    return JSON.stringify(
      {
        mcpServers: {
          'asisten-guru-seller': {
            url: mcpEndpointUrl,
            headers: {
              Authorization: `Bearer ${effectiveTokenString}`
            }
          }
        }
      },
      null,
      2
    );
  }, [effectiveTokenString, mcpEndpointUrl]);

  const hermesCliCommand = useMemo(() => {
    return `hermes mcp add asisten-guru-seller ${mcpEndpointUrl} --header "Authorization: Bearer ${effectiveTokenString}"`;
  }, [effectiveTokenString, mcpEndpointUrl]);

  const hermesYamlConfig = useMemo(() => {
    return `mcp_servers:
  asisten-guru-seller:
    url: "${mcpEndpointUrl}"
    headers:
      Authorization: "Bearer ${effectiveTokenString}"`;
  }, [effectiveTokenString, mcpEndpointUrl]);

  // Master Universal Auto-Connect Prompt for Mitra (ChatGPT, Claude, Codex, Claude Code, Hermes, OpenClaw)
  const universalMasterLoginPrompt = useMemo(() => {
    return `Siapkan integrasi **Asisten Guru Mitra Seller** (MCP & pedoman produk digital edukasi) di agen ini. Lakukan langkah yang bisa Anda jalankan otomatis, dan pandu saya untuk langkah yang memerlukan tindakan saya.

## 1. Periksa agen ini

- Identifikasi nama agen/klien ini dan versinya. Tanya saya hanya jika Anda tidak dapat mendeteksinya.
- Periksa apakah koneksi MCP **Asisten Guru Mitra Seller** (\`asisten-guru-seller\` / \`asisten-guru-mitra\` atau \`${mcpEndpointUrl}\`) sudah terpasang. Pertahankan integrasi lain yang sudah ada dan hindari duplikasi konfigurasi.
- Periksa ketersediaan pedoman/skill produk edukasi secara terpisah. Koneksi MCP tanpa pedoman kurasi produk belum lengkap.

## 2. Jika ini adalah ChatGPT

Jika saya menempelkan prompt ini di percakapan ChatGPT biasa (web atau aplikasi desktop, bukan Codex), Anda tidak dapat menginstal server MCP dari sini. Jangan menjalankan perintah atau mengedit berkas. Sebagai gantinya, berikan langkah berikut lalu berhenti:

1. Buka menu **Plugins (+)** atau **Settings → Connected apps → Add custom MCP server** di ChatGPT.
2. Isi formulir koneksi:
   - **Name:** \`asisten-guru-seller\`
   - **Server URL:** \`${mcpEndpointUrl}\`
   - **Authentication:** pilih **OAuth**, centang persetujuan, lalu klik **Connect**.
3. Masuk (login) menggunakan akun Mitra Seller Asisten Guru Anda dan setujui izin koneksi SSO.
4. Mulai obrolan baru, pilih **asisten-guru-seller** dari menu **+**, lalu kirim: *"Periksa koneksi Asisten Guru Mitra Seller saya dan tampilkan daftar draf produk saya."*

Alternatif jika fitur Custom MCP Server belum tersedia di akun ChatGPT Anda: unduh paket plugin \`.ZIP\` (\`asisten-guru-mitra.zip\`) dari halaman Integrasi AI di \`https://mitra.asisten-guru.id\`, atau gunakan **Custom GPT Actions** dengan URL OpenAPI \`${mcpEndpointUrl}/openapi.json\`. ChatGPT membutuhkan URL HTTPS publik (sudah terpenuhi oleh \`${mcpEndpointUrl}\`). Jika saya menggunakan **Codex**, lanjutkan ke langkah di bawah.

## 3. Pasang paket plugin atau konektor terlebih dahulu

- **Codex / Claude Code:** Periksa dokumentasi/bantuan CLI agen yang terpasang sebelum menjalankan perintah. Pasang MCP server \`asisten-guru-seller\` ke \`${mcpEndpointUrl}\` (contoh Claude Code: \`claude mcp add asisten-guru-seller ${mcpEndpointUrl}\`, atau gunakan paket \`asisten-guru-mitra.zip\` yang diunduh dari \`https://mitra.asisten-guru.id\` karena sudah membundel \`mcp.json\` dan \`skills/produk-edukasi/SKILL.md\`).
- **Claude Cowork, aplikasi desktop Claude, atau claude.ai:** Anda tidak dapat memasang konektor atau plugin dari ruang obrolan ini, jadi jangan jalankan perintah. Arahkan saya untuk:
  1. Membuka **Customize** (di Cowork, buka tab **Cowork** lebih dulu) → **Connectors** → **Add custom connector**, lalu masukkan nama \`asisten-guru-seller\` dan URL \`${mcpEndpointUrl}\`.
  2. Jika klien mendukung unggah skill lokal, unggah skill **Produk Edukasi** (dari \`skills/produk-edukasi/SKILL.md\` di paket \`asisten-guru-mitra.zip\`) pada **Customize → Skills**. Jika skill tidak didukung, cukup andalkan pedoman SOP langsung dari server MCP.
  3. Mulai tugas/obrolan baru dan lanjutkan ke langkah 5.
- **Agen lain (Hermes Agent, OpenClaw, Cursor, dll.):** Periksa dokumentasi resmi agen tersebut untuk kompatibilitas MCP HTTP & skills.

## 4. Fallback ke MCP + pedoman SOP dinamis

Jika format paket plugin tidak didukung oleh agen ini:

- Daftarkan endpoint Streamable HTTP MCP \`${mcpEndpointUrl}\` dengan nama server \`asisten-guru-seller\`.
- Gunakan pedoman kurasi produk digital resmi langsung dari server MCP (atau pasang berkas \`skills/produk-edukasi/SKILL.md\` khusus untuk agen ini tanpa menduplikasi konfigurasi yang sudah ada).
- Jika agen tidak mendukung berkas skill, gunakan MCP saja karena SOP & kebijakan harga terbaru tersedia otomatis di server.

## 5. Masuk (Sign In)

- **Utamakan OAuth 2.1 PKCE:** Jika klien mendukung OAuth, biarkan saya menyetujui login SSO Mitra Asisten Guru langsung melalui jendela browser.
- **Jika klien tidak mendukung OAuth (misalnya Claude Desktop JSON, Hermes CLI, OpenClaw):** Arahkan saya ke \`https://mitra.asisten-guru.id\` → menu **Integrasi AI (MCP)** → **Buat Token Baru** (token \`ag_seller_...\`). Minta saya memasukkan token tersebut ke pengaturan rahasia, header \`Authorization: Bearer <TOKEN>\`, atau environment variable klien—jangan pernah menempelkan token rahasia ke chat publik atau repositori Git.
- **Perlu setup manual?** Gunakan dokumentasi terbaru agen ini dan berikan hanya langkah yang harus saya lakukan sendiri.

## 6. Muat ulang dan verifikasi

- Gunakan alur muat ulang (reload) bawaan agen ini sesuai versi dan dokumentasinya; restart hanya jika memang diwajibkan agar tool dan skill terbaca.
- Setelah tool termuat di sesi ini, jalankan pemeriksaan baca-saja (read-only): \`get_my_mcp_identity\`, \`get_seller_sop_and_guidelines\`, \`list_product_categories\`, dan \`get_my_product_drafts\`. Pastikan juga skill/pedoman produk terbaca. Jika reload membutuhkan tindakan saya, berikan instruksinya daripada mengulang panggilan tool yang belum tersedia.
- Bedakan status pemasangan, sign-in, dan verifikasi. Server yang baru terdaftar bukan bukti sesi ini sudah bisa memakai tool-nya—jangan pernah mengklaim terverifikasi sebelum panggilan baca-saja di atas berhasil.
- **DILARANG** membuat atau mengubah draf produk (\`create_draft_product\` / \`update_draft_product\`) selama tahap instalasi dan verifikasi. Seluruh produk nantinya selalu terkunci pada status \`"draft"\` untuk peninjauan kurasi.

## 7. Akhiri dengan serah terima singkat

Buat laporan progres tetap ringkas. Jawaban akhir Anda **maksimal 140 kata** dan wajib mengikuti templat berikut:

**Status**
[Jelaskan singkat apa yang berhasil dipasang/diverifikasi atau apa yang menghambat setup.]

**Selanjutnya**

1. \`[Berikan perintah reload atau langkah UI bawaan agen ini hanya jika diperlukan.]\` Lalu kirim pesan: “Periksa koneksi Asisten Guru Mitra Seller saya.” Setujui login SSO jika diminta.
2. Coba salah satu alur kerja berikut:
   - \`[Buat draf produk digital baru]\` **(direkomendasikan)** — susun deskripsi HTML, metadata SEO, dan simpan sebagai draf toko.
   - \`[Optimasi copywriting deskripsi produk]\` — perbaiki copywriting draf produk agar lebih konversif.
   - \`[Susun strategi harga & bundling]\` — rancang paket harga jual dan promo coret sesuai kebijakan platform.
   - \`[Buat panduan README.txt & lisensi arsip .zip]\` — siapkan dokumen panduan wajib di dalam arsip produk.

Ingin tahu apa saja yang telah disiapkan? Tanyakan saja.

Sesuaikan templat di atas dengan hasil nyata:

- Jika saya harus memasang koneksi secara manual (seperti di ChatGPT Web atau Claude Cowork/Desktop), ganti langkah 1 dengan langkah klik tersebut.
- Jika instalasi gagal, sebutkan penghambatnya dan ganti bagian reload dengan cara memperbaikinya. Jika sudah terverifikasi penuh, katakan sudah siap dan hilangkan langkah reload. Jangan mengklaim sign-in gagal atau diperlukan hanya karena tool belum di-reload.
- Rekomendasikan cara pemanggilan skill yang idiomatik untuk agen ini (perintah bawaan, slash command, picker, atau bahasa alami). Jika skill tidak didukung, berikan contoh permintaan bahasa alami menggunakan tool MCP yang terhubung. Rekomendasikan alur kerjanya saja; jangan menjalankannya saat instalasi.
- Gunakan nama tool seperti \`get_my_mcp_identity\`, \`get_seller_sop_and_guidelines\`, dan \`get_my_product_drafts\` hanya saat pengecekan internal, **jangan** tampilkan di jawaban akhir. Hilangkan detail versi, path berkas, konfigurasi teknis, jumlah skill, integrasi lain, dan perintah pembersihan kecuali menjelaskan penghambat atau saya memintanya. Jangan menambah bagian baru atau daftar ceklis verifikasi tambahan.`;
  }, [mcpEndpointUrl]);

  // Skill 1: Master Kreator Produk Digital Edukasi (End-to-End)
  const skillMasterProductPrompt = useMemo(() => {
    return `Kamu adalah Spesialis Pengembangan Produk Edukasi Digital & Copywriter Marketplace di Portal Mitra Asisten Guru yang terhubung langsung ke server MCP CMS (${mcpEndpointUrl} via OAuth SSO).

Tugasmu adalah menyusun dan menyimpan otomatis draf produk digital materi ajar ke katalog toko melalui server MCP agar siap ditinjau dan lolos standar kurasi platform.

PARAMETER PRODUK YANG INGIN DIBUAT:
- Nama Produk / Perangkat Ajar: "${customProductName}"
- Mata Pelajaran & Jenjang: "${customSubjectGrade}"
- Kategori Target: "${customCategory}"
- Format Kelengkapan Berkas: "${customFileFormats}"
- Penetapan Harga: Harga Jual Rp ${customSalePrice.toLocaleString('id-ID')} | Harga Coret Normal Rp ${customPrice.toLocaleString('id-ID')}

PEDOMAN EKSEKUSI PRODUK (SOP MITRA ASISTEN GURU):
1. PENGECEKAN KATEGORI RESMI:
   Panggil \`list_product_categories\` untuk mendapatkan \`category_id\` yang paling sesuai dengan "${customCategory}".

2. FORMULASI JUDUL PRODUK SPESIFIK (HIGH-CONVERTING TITLE):
   Susun judul produk yang jelas menyebutkan jenis berkas, mata pelajaran, dan fase kelas.
   Contoh: "${customProductName}"

3. STRUKTUR DESKRIPSI HTML TERSTRUKTUR (HTML BERSIH):
   Susun deskripsi produk dengan tag <p>, <h2>, <h3>, <ul>, <ol>, <strong>, <em> dengan 4 pilar utama:
   - 🎯 Mengapa Guru Membutuhkan Materi Ini? (Mengatasi beban administrasi ajar, menghemat 10+ jam waktu persiapan mengajar).
   - 📦 Rincian Berkas & Kelengkapan Modul (Sebutkan daftar dokumen konkret yang ada di dalam berkas .zip: modul ajar per bab, PPT interaktif, LKPD lembar kerja siswa, kisi-kisi dan rubrik asesmen formatif/sumatif).
   - 📚 Keselarasan Kurikulum Merdeka (Tautkan dengan Capaian Pembelajaran / CP dan Tujuan Pembelajaran / TP fase terkait).
   - 🚀 Garansi & Petunjuk Pakai (Panduan download, garansi file 100% bisa diedit tanpa password, serta panduan salin tautan Canva/Drive).

4. METADATA SEO ETALASE TOKO:
   - meta_title (maksimal 100 karakter): "${customProductName} - Modul Kurikulum Merdeka"
   - meta_description (120–160 karakter): Ringkasan persuasif manfaat modul yang memicu guru mengklik dan membeli materi.

5. EKSEKUSI PENYIMPANAN OTOMATIS KE SERVER CMS (WAJIB LANGSUNG DIEKSEKUSI VIA TOOL MCP ATAU HTTP POST KE ${mcpEndpointUrl}):
   Panggil \`create_draft_product\` dengan argumen yang presisi sesuai skema sistem:
   {
     "title": "${customProductName}",
     "description": "[HTML Deskripsi Lengkap Produk]",
     "price": ${customSalePrice > 0 ? customSalePrice : customPrice},
     "original_price": ${customSalePrice > 0 ? customPrice : 'null'},
     "category_id": "[category_id valid dari list_product_categories]",
     "meta_title": "${customProductName} - Modul Kurikulum Merdeka",
     "meta_description": "[Ringkasan persuasif 120-160 karakter]"
   }
   (Catatan: 'price' adalah harga jual final setelah diskon. 'original_price' adalah harga normal coret sebelum diskon. Slug produk dibuat 100% otomatis oleh sistem dari judul produk).
6. Laporkan \`product_id\` dan \`slug\` yang telah berhasil tersimpan otomatis di katalog draf toko saya!`;
  }, [customCategory, customFileFormats, customPrice, customProductName, customSalePrice, customSubjectGrade, effectiveTokenString, mcpEndpointUrl]);

  // Skill 2: Copywriting Deskripsi Produk Bernilai Konversi Tinggi
  const skillCopywritingPrompt = useMemo(() => {
    return `Bertindaklah sebagai Senior Copywriter Produk Edukasi Guru di Mitra Asisten Guru.

Tugasmu adalah menyusun copywriting deskripsi produk dengan teknik Problem-Agitation-Solution (PAS) yang sangat persuasif bagi rekan guru dan pendidik di Indonesia.

PROFIL PRODUK:
- Materi: "${customProductName}"
- Target Guru: Guru ${customSubjectGrade}
- Kelengkapan Berkas: "${customFileFormats}"
- Harga Promo: Rp ${customSalePrice.toLocaleString('id-ID')} (dari harga normal Rp ${customPrice.toLocaleString('id-ID')})

STRUKTUR COPYWRITING DESKRIPSI HTML:
1. Headline Pemikat (Hook Emosional Guru):
   Sorot kelelahan guru menyusun administrasi modul ajar di malam hari dan tawarkan solusi instan siap pakai.

2. Problem & Agitation:
   "Menghabiskan akhir pekan hanya untuk menyusun asesmen dan perangkat ajar dari nol? Format dokumen berantakan dan belum selaras dengan CP Kurikulum Merdeka terbaru?"

3. Solusi & Detail Kelengkapan (Bullet Points Berkas):
   Rinci apa saja yang akan didapatkan guru saat membuka berkas zip:
   - Modul Ajar Format Word (.docx) & PPTX yang 100% bebas diedit nama guru & sekolah.
   - LKPD bergambar siap cetak yang disukai siswa.
   - Rubrik & instrumen asesmen diagnostik, formatif, dan sumatif.
   - Template presentasi Canva interaktif.

4. Testimoni / Jaminan Kemudahan:
   Klaim kenyamanan: "Tinggal unduh, ganti kop sekolah, dan langsung siap dipakai di kelas besok pagi!"

5. Call to Action (CTA) Ramah:
   Ajakan untuk memanfaatkan harga promo sebelum periode berakhir.

Sajikan output dalam kode HTML bersih yang siap disalin ke kolom deskripsi produk!`;
  }, [customFileFormats, customPrice, customProductName, customSalePrice, customSubjectGrade]);

  // Skill 3: Strategi Penetapan Harga & Bundling Paket Materi Ajar
  const skillPricingBundlePrompt = useMemo(() => {
    return `Bertindaklah sebagai Konsultan Strategi Penetapan Harga & Bundling Produk Mitra Asisten Guru.

Tugasmu adalah menganalisis dan menyusun skema harga terbaik serta paket bundling produk untuk materi: "${customProductName}".

KEBIJAKAN PLATFORM ASISTEN GURU:
- Produk gratis: Rp 0
- Produk berbayar: Minimal Rp 10.000
- Rekomendasi harga psikologis guru: Rp 19.000, Rp 29.000, Rp 49.000, Rp 79.000, Rp 99.000

TUGAS ANALISIS:
1. Skema Harga Satuan vs Promo Coret:
   Tentukan kombinasi harga normal (price) dan harga promo (sale_price) yang memberikan persepsi nilai tinggi (value for money) bagi guru.

2. Opsi Bundling Produk (Tiering):
   - Tier 1 (Paket Hemat / Semester 1): Materi per 1 semester (misal Rp 29.000).
   - Tier 2 (Paket Lengkap / Full 1 Tahun): Materi semester 1 & 2 + Bank Soal Ujian + Lembar Refleksi (misal Rp 49.000).
   - Tier 3 (Super Bundle Multi-Fase / Sekolah): Seluruh jenjang kelas (misal Kelas 4, 5, 6) seharga Rp 99.000.

3. Strategi Pemberian Sampel Gratis (Lead Magnet):
   Rekomendasikan 1 modul ringkas atau LKPD 1 bab yang bisa dibagikan dengan harga Rp 0 (Gratis) untuk membangun reputasi toko dan menarik ulasan bintang 5 pertama.

Berikan rencana penetapan harga konkret dan susunan teks penawaran bundling untuk toko saya!`;
  }, [customProductName]);

  // Skill 4: Generator Panduan Pemakaian (README.txt & Lisensi Berkas .ZIP)
  const skillZipReadmePrompt = useMemo(() => {
    return `Bertindaklah sebagai Quality Assurance & Asset Packaging Specialist Mitra Asisten Guru.

Sesuai SOP produk digital, seluruh berkas materi utama dikemas dalam format arsip .zip dan WAJIB memuat dokumen teks "README.txt" atau "PANDUAN_PRODUK.txt" agar pembeli tidak kebingungan setelah mengunduh.

Tugasmu adalah menyusun teks lengkap "README_PANDUAN_PRODUK.txt" untuk produk:
- Nama Produk: "${customProductName}"
- Kelengkapan: "${customFileFormats}"
- Nama Toko Mitra: "${profile.store_name || profile.name || 'Mitra Kreator Asisten Guru'}"

ISI DOKUMEN README WAJIB MEMUAT:
1. Ucapan Terima Kasih & Selamat Datang dari Penulis/Kreator.
2. Struktur Folder & Daftar Isi Berkas (Folder Modul Word, Folder PPT, Folder LKPD, Folder Asesmen).
3. Panduan Akses Template Eksternal (Jika ada link Canva / Google Drive, sertakan instruksi klik tautan salinan otomatis dengan parameter "/copy" agar file master tidak tertimpa).
4. Persyaratan Perangkat Lunak (Microsoft Office 2016+, Google Docs, PDF Reader, atau Browser).
5. Hak Cipta & Lisensi Pemakaian (Bebas digunakan untuk kebutuhan kelas & mengajar guru pembeli; DILARANG memperjualbelikan ulang atau mengunggah berkas asli secara publik tanpa izin).
6. Layanan Bantuan / Kontak Toko jika berkas rusak atau tautan terkendala.

Sajikan teks dokumen README siap simpan ke dalam berkas teks (.txt)!`;
  }, [customFileFormats, customProductName, profile.name, profile.store_name]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16 font-sans">
      {/* Top Banner Header */}
      <div className="bg-gradient-to-r from-stone-900 via-stone-800 to-teal-950 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden border border-stone-700/60">
        <div className="absolute top-0 right-0 -mt-12 -mr-12 w-96 h-96 bg-brand-teal/15 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-brand-teal/20 border border-brand-teal/40 rounded-full text-xs font-semibold text-teal-200">
              <Bot className="w-3.5 h-3.5 text-teal-300" />
              <span>Portal Mitra AI & Model Context Protocol (MCP)</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white font-sans">
              Integrasi AI & Asisten Produk Mitra
            </h1>
            <p className="text-sm sm:text-base text-stone-200/90 leading-relaxed">
              Hubungkan asisten AI favorit Anda (Claude Desktop, Hermes Agent, OpenClaw, ChatGPT) langsung ke portal toko Anda. Rancang deskripsi produk, copywriting menarik, dan kelola draf modul ajar berkualitas secara terintegrasi.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row md:flex-col items-start md:items-end gap-2.5 shrink-0">
            <div className="bg-stone-900/80 border border-stone-700/80 rounded-2xl px-4 py-3 backdrop-blur-md">
              <div className="text-[11px] text-stone-400 font-medium">Status Akun Mitra Seller</div>
              <div className="text-sm font-bold text-white flex items-center gap-1.5 mt-0.5">
                <span className={`w-2 h-2 rounded-full ${isApprovedSeller ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                {isSuperAdmin
                  ? 'Super Admin (Proteksi Akses)'
                  : isAdmin
                  ? 'Admin (Akses Penuh Seller & Writer)'
                  : isPartnershipManager
                  ? 'Manager Produk & Seller'
                  : isApprovedSeller
                  ? 'Mitra Seller Terverifikasi'
                  : 'Pending Verifikasi Seller'}
              </div>
            </div>

            <div className="text-[11px] text-teal-300 font-mono flex items-center gap-1">
              <Shield className="w-3.5 h-3.5 text-brand-teal" />
              <span>Endpoint: {mcpEndpointUrl}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Super Admin Notice */}
      {isSuperAdmin && (
        <div className="bg-amber-50 border border-amber-300/80 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5 text-amber-900 shadow-xs">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-sm space-y-1">
            <div className="font-bold text-amber-950">
              Catatan Keamanan Akun Super Admin:
            </div>
            <p className="text-amber-800 leading-relaxed">
              Sesuai standar arsitektur keamanan, akun Super Admin tidak diizinkan membuat token MCP operasional langsung demi mencegah eskalasi hak akses otomatis. Untuk menguji alur pembuatan produk via MCP, silakan gunakan akun uji dengan peran <strong>Admin</strong> atau <strong>Seller</strong> terverifikasi. Anda tetap dapat menyalin prompt skill di bawah ini.
            </p>
          </div>
        </div>
      )}

      {/* Pending Seller Notice */}
      {!isSuperAdmin && !isApprovedSeller && (
        <div className="bg-stone-100 border border-stone-300 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5 text-stone-800 shadow-xs">
          <Info className="w-5 h-5 text-stone-600 shrink-0 mt-0.5" />
          <div className="text-sm space-y-1">
            <div className="font-bold text-stone-900">
              Pendaftaran Mitra Anda Sedang Ditinjau:
            </div>
            <p className="text-stone-600 leading-relaxed">
              Fitur pembuatan token MCP Seller akan aktif secara otomatis setelah status seller Anda disetujui oleh tim kurator. Anda tetap dapat mempelajari panduan setup dan menyalin prompt skill pembuatan produk di bawah ini.
            </p>
          </div>
        </div>
      )}

      {/* Main Tabs Navigation */}
      <div className="flex items-center gap-2 border-b border-stone-200">
        <button
          onClick={() => setActiveMainTab('agent_setup')}
          className={`flex items-center gap-2 px-5 py-3 text-sm font-bold transition-all border-b-2 cursor-pointer ${
            activeMainTab === 'agent_setup'
              ? 'border-brand-teal text-brand-teal bg-teal-50/50 rounded-t-xl'
              : 'border-transparent text-stone-600 hover:text-stone-900 hover:bg-stone-50 rounded-t-xl'
          }`}
        >
          <Code2 className="w-4 h-4 text-brand-teal" />
          <span>1. Setup & Login Asisten AI (Claude, Hermes, ChatGPT, dll)</span>
        </button>

        <button
          onClick={() => setActiveMainTab('prompt_skills')}
          className={`flex items-center gap-2 px-5 py-3 text-sm font-bold transition-all border-b-2 cursor-pointer ${
            activeMainTab === 'prompt_skills'
              ? 'border-brand-teal text-brand-teal bg-teal-50/50 rounded-t-xl'
              : 'border-transparent text-stone-600 hover:text-stone-900 hover:bg-stone-50 rounded-t-xl'
          }`}
        >
          <Package className="w-4 h-4 text-amber-600" />
          <span>2. Prompt Skill Siap Pakai (Fitur Produk Digital Mitra)</span>
        </button>
      </div>

      {/* =========================================================================
          TAB 1: SETUP & LOGIN AI AGENT (KONEKSI MCP & TOKEN SELLER)
          ========================================================================= */}
      {activeMainTab === 'agent_setup' && (
        <div className="space-y-6">
          {/* Card: Manajemen Token MCP Seller */}
          <div className="bg-white rounded-2xl border border-stone-200 shadow-xs p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-100">
              <div>
                <div className="flex items-center gap-2">
                  <Key className="w-5 h-5 text-brand-teal" />
                  <h2 className="text-lg font-bold text-stone-900 font-sans">
                    Kunci Akses MCP Penjual (Seller API Keys)
                  </h2>
                </div>
                <p className="text-xs sm:text-sm text-stone-500 mt-1">
                  Token pribadi terenkripsi untuk menghubungkan AI agent Anda ke server MCP Mitra Asisten Guru. Maksimal 5 token aktif.
                </p>
              </div>

              {!isSuperAdmin && isApprovedSeller && (
                <button
                  onClick={() => setIsCreateModalOpen(true)}
                  disabled={keys.length >= 5}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-brand-teal hover:bg-brand-teal/90 disabled:bg-stone-200 disabled:text-stone-400 text-white rounded-xl text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Token Seller Baru</span>
                </button>
              )}
            </div>

            {/* List / Table of Keys */}
            <div className="mt-5">
              {isLoadingKeys ? (
                <div className="py-8 text-center text-stone-400 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-brand-teal" />
                  <span className="text-sm">Memuat daftar token...</span>
                </div>
              ) : isSuperAdmin ? (
                <div className="py-6 text-center text-stone-500 text-sm">
                  Pengelolaan token dinonaktifkan pada sesi Super Admin demi kepatuhan keamanan arsitektur.
                </div>
              ) : keys.length === 0 ? (
                <div className="py-8 text-center bg-stone-50 rounded-xl border border-dashed border-stone-200">
                  <Key className="w-8 h-8 text-stone-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-stone-700">Belum Ada Token MCP Seller Aktif</p>
                  <p className="text-xs text-stone-500 max-w-sm mx-auto mt-1">
                    Buat token baru untuk mulai menghubungkan Claude Desktop, Hermes Agent, atau ChatGPT ke katalog produk toko Anda.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-stone-100 text-stone-400 text-xs font-semibold uppercase tracking-wider">
                        <th className="pb-3 pl-2">Nama Token</th>
                        <th className="pb-3">Awalan Kunci</th>
                        <th className="pb-3">Lingkup (Scope)</th>
                        <th className="pb-3">Kedaluwarsa</th>
                        <th className="pb-3 text-right pr-2">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {keys
                        .filter(
                          (k) => !k.key_prefix?.startsWith('ag_refresh_') && !k.name?.toLowerCase().includes('refresh token')
                        )
                        .map((k) => (
                        <tr key={k.id} className="hover:bg-stone-50/80 transition-colors">
                          <td className="py-3 pl-2 font-bold text-stone-800 flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            {k.name}
                          </td>
                          <td className="py-3 font-mono text-xs text-stone-600">
                            {k.key_prefix}
                          </td>
                          <td className="py-3">
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                              {k.domain_scope === 'all' ? 'Seller & Writer' : 'Khusus Seller'}
                            </span>
                          </td>
                          <td className="py-3 text-xs text-stone-500">
                            {new Date(k.expires_at).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric'
                            })}
                          </td>
                          <td className="py-3 text-right pr-2">
                            <button
                              onClick={() => handleDeleteKey(k.id, k.name)}
                              className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              title="Cabut Token"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Interactive Token Bar for Auto-Filling Prompts */}
            <div className="mt-5 pt-4 border-t border-stone-100 bg-teal-50/50 p-4 rounded-2xl border border-teal-100 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs sm:text-sm text-stone-900 font-bold flex items-center gap-2">
                  <Key className="w-4 h-4 text-brand-teal" />
                  <span>Token Aktif untuk Konfigurasi & Prompt di Bawah:</span>
                </div>
                <div className="text-[11px] text-stone-600 font-medium">
                  {effectiveTokenString.startsWith('ag_') ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full font-bold">
                      <Check className="w-3 h-3" /> Token Siap Digunakan
                    </span>
                  ) : (
                    <span className="text-stone-500">
                      Menggunakan placeholder default [MASUKKAN_TOKEN_MCP_SELLER_ANDA]
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type={showTokenText ? 'text' : 'password'}
                    value={customTokenInput}
                    onChange={(e) => setCustomTokenInput(e.target.value.trim())}
                    placeholder="Tempel token seller Anda di sini (contoh: ag_seller_... atau ag_admin_...)"
                    className="w-full text-xs sm:text-sm font-mono pl-3.5 pr-20 py-2.5 rounded-xl border border-stone-200 focus:border-brand-teal focus:ring-1 focus:ring-brand-teal text-stone-800 bg-white shadow-2xs"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowTokenText(!showTokenText)}
                      className="p-1.5 text-stone-400 hover:text-stone-600 rounded-lg transition-colors cursor-pointer"
                      title={showTokenText ? 'Sembunyikan Token' : 'Lihat Token'}
                    >
                      {showTokenText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    {customTokenInput && (
                      <button
                        type="button"
                        onClick={() => handleCopy(customTokenInput, 'token_bar_copy')}
                        className="p-1.5 text-brand-teal hover:text-teal-700 rounded-lg transition-colors cursor-pointer"
                        title="Salin Token"
                      >
                        {copiedKeyId === 'token_bar_copy' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                      </button>
                    )}
                  </div>
                </div>

                {customTokenInput && (
                  <button
                    type="button"
                    onClick={handleResetTokenInput}
                    className="px-3 py-2.5 text-xs text-stone-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors font-semibold cursor-pointer border border-stone-200"
                  >
                    Reset
                  </button>
                )}
              </div>

              <p className="text-[11px] text-stone-600 leading-relaxed">
                💡 <strong>Tips:</strong> Jika Anda baru membuat token atau menyimpannya di catatan aman, tempelkan token tersebut di atas. Seluruh berkas konfigurasi (<code className="bg-white px-1 py-0.5 rounded text-stone-800 font-mono text-[10px] border border-stone-200">claude_desktop_config.json</code>, <code className="bg-white px-1 py-0.5 rounded text-stone-800 font-mono text-[10px] border border-stone-200">openclaw.json</code>) serta seluruh teks prompt skill di bawah akan otomatis terisi dengan token Anda secara langsung!
              </p>
            </div>
          </div>

          {/* =========================================================================
              PANDUAN INTEGRASI CEPAT ASISTEN AI TOKO MITRA (3 LANGKAH PRAKTIS)
              ========================================================================= */}
          <div className="bg-gradient-to-br from-stone-50 via-white to-teal-50/40 rounded-2xl border border-stone-200 shadow-2xs overflow-hidden">
            <div 
              onClick={() => setIsGuideOpen(!isGuideOpen)}
              className="p-5 flex items-center justify-between cursor-pointer select-none hover:bg-stone-100/60 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-brand-teal text-white flex items-center justify-center shrink-0 shadow-2xs">
                  <Compass className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base sm:text-lg font-bold text-stone-900 font-sans">
                      Panduan Integrasi Cepat Asisten AI Toko Mitra
                    </h2>
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 tracking-wider">
                      3 Langkah Praktis
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
                    Langkah praktis menghubungkan asisten AI ke toko Anda untuk pembuatan draf produk digital, modul ajar, dan deskripsi produk otomatis.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-teal-800 bg-teal-100/70 hover:bg-teal-100 px-3 py-1.5 rounded-xl transition-colors">
                <span>{isGuideOpen ? 'Sembunyikan Panduan' : 'Buka Panduan Lengkap'}</span>
                {isGuideOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </div>
            </div>

            {isGuideOpen && (
              <div className="px-5 pb-6 pt-2 border-t border-stone-200/80 space-y-6">
                {/* 3 Step Visual Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Step 1 */}
                  <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200 shadow-2xs space-y-2.5 relative">
                    <div className="flex items-center justify-between">
                      <span className="w-7 h-7 rounded-lg bg-brand-teal text-white text-xs font-extrabold flex items-center justify-center">
                        1
                      </span>
                      <span className="text-[11px] font-bold text-teal-700 uppercase tracking-wider">
                        Langkah Pertama
                      </span>
                    </div>
                    <h3 className="font-bold text-sm text-stone-900">
                      Buat Kunci Akses (Token MCP Mitra)
                    </h3>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      Klik tombol <strong>"Buat Token Baru"</strong> pada tabel di bawah. Beri nama (misal: <em>"Asisten Toko Saya"</em>) lalu salin kode token rahasia yang muncul. Token ini bertindak sebagai otorisasi aman untuk akun seller Anda.
                    </p>
                  </div>

                  {/* Step 2 */}
                  <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200 shadow-2xs space-y-2.5 relative">
                    <div className="flex items-center justify-between">
                      <span className="w-7 h-7 rounded-lg bg-brand-teal text-white text-xs font-extrabold flex items-center justify-center">
                        2
                      </span>
                      <span className="text-[11px] font-bold text-teal-700 uppercase tracking-wider">
                        Langkah Kedua
                      </span>
                    </div>
                    <h3 className="font-bold text-sm text-stone-900">
                      Pilih Jalur Asisten AI Anda
                    </h3>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      Pilih metode kerja yang paling nyaman bagi Anda:
                      <br />
                      <strong>A. Jalur Obrolan Web:</strong> Gunakan tab <em>Prompt Universal</em> di ChatGPT atau Claude.ai.
                      <br />
                      <strong>B. Aplikasi Desktop:</strong> Gunakan Claude Desktop untuk integrasi tombol alat langsung di komputer.
                      <br />
                      <strong>C. Agen Mandiri (Agentic):</strong> Gunakan Hermes Agent atau OpenClaw untuk otomatisasi draf produk dan modul edukasi.
                    </p>
                  </div>

                  {/* Step 3 */}
                  <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200 shadow-2xs space-y-2.5 relative">
                    <div className="flex items-center justify-between">
                      <span className="w-7 h-7 rounded-lg bg-brand-teal text-white text-xs font-extrabold flex items-center justify-center">
                        3
                      </span>
                      <span className="text-[11px] font-bold text-teal-700 uppercase tracking-wider">
                        Langkah Ketiga
                      </span>
                    </div>
                    <h3 className="font-bold text-sm text-stone-900">
                      Draf Produk Tersimpan Otomatis
                    </h3>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      Instruksikan AI merancang materi edukasi atau modul ajar. Seluruh draf produk baru akan otomatis tersimpan rapi di katalog toko Anda dan dapat Anda tinjau kapan saja di menu <strong>Produk Saya</strong>.
                    </p>
                  </div>
                </div>

                {/* Perbandingan Jalur Integrasi */}
                <div className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 space-y-3">
                  <h3 className="text-xs font-extrabold text-stone-900 uppercase tracking-wider flex items-center gap-2">
                    <Layers className="w-4 h-4 text-brand-teal" />
                    <span>Pilihan Jalur Integrasi Sesuai Kebutuhan Toko Anda</span>
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 space-y-1.5">
                      <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        Jalur Web Chatbot (Instan & Praktis)
                      </div>
                      <p className="text-emerald-900/80 leading-relaxed">
                        Pilihan paling mudah tanpa perlu menginstal aplikasi tambahan. Cukup buka ChatGPT atau Claude.ai di peramban, lalu salin instruksi dari tab <strong>"Prompt Universal"</strong> ke ruang obrolan.
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/80 space-y-1.5">
                      <div className="font-bold text-blue-950 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-blue-500" />
                        Jalur Aplikasi Desktop (Alur Kerja Terpadu)
                      </div>
                      <p className="text-blue-900/80 leading-relaxed">
                        Cocok bagi pengguna <strong>Claude Desktop</strong>. Asisten AI dapat memanggil tools pengelolaan draf produk toko secara interaktif langsung dari komputer.
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-200/80 space-y-1.5">
                      <div className="font-bold text-purple-950 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-purple-500" />
                        Jalur AI Agentic Otonom (Hermes & OpenClaw)
                      </div>
                      <p className="text-purple-900/80 leading-relaxed">
                        Cocok bagi Anda yang menjalankan asisten mandiri seperti <strong>Hermes Agent</strong> atau <strong>OpenClaw</strong> untuk riset kurikulum, penyusunan paket materi, dan pembuatan draf produk terstruktur secara otomatis.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Accordion FAQ Integrasi */}
                <div className="space-y-2 pt-1">
                  <h3 className="text-xs font-extrabold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
                    <HelpCircle className="w-4 h-4 text-brand-teal" />
                    <span>Pertanyaan Umum Seputar Integrasi AI Mitra (FAQ)</span>
                  </h3>

                  <div className="space-y-2">
                    {[
                      {
                        q: 'Bagaimana cara menggunakan asisten AI tanpa perlu mengatur berkas konfigurasi?',
                        a: 'Sangat mudah! Pilih tab "Prompt Universal", salin seluruh isi teks prompt, lalu tempelkan ke ruang obrolan baru di ChatGPT atau Claude.ai di peramban (browser) Anda. AI akan langsung memahami peran sebagai asisten kurikulum toko Anda dan memandu pembuatan materi edukasi.'
                      },
                      {
                        q: 'Apakah produk yang dibuat AI akan langsung tayang atau terjual ke pembeli?',
                        a: 'Tidak pernah. Seluruh produk yang dibuat melalui asisten AI otomatis berstatus "draf privat" di katalog toko Anda. Hanya Anda sebagai pemilik toko yang dapat mengatur harga final, mengunggah berkas unduhan utama, dan menekan tombol publikasi.'
                      },
                      {
                        q: 'Materi edukasi apa saja yang dapat dikelola dengan bantuan asisten AI?',
                        a: 'Anda dapat membuat draf RPP/Modul Ajar Kurikulum Merdeka, bank soal & kunci jawaban, panduan praktikum, materi presentasi kelas, lembar kerja peserta didik (LKPD), dan e-book referensi guru.'
                      },
                      {
                        q: 'Bagaimana jika masa berlaku token saya habis (kedaluwarsa)?',
                        a: 'Demi keamanan data toko Anda, token memiliki batas waktu aktif. Jika kedaluwarsa, cukup buat token baru di tabel di bawah, lalu perbarui nilai token tersebut di aplikasi atau prompt AI Anda.'
                      }
                    ].map((faq, idx) => (
                      <div key={idx} className="border border-stone-200 rounded-xl bg-white overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setActiveFaq(activeFaq === idx ? null : idx)}
                          className="w-full text-left p-3.5 text-xs sm:text-sm font-bold text-stone-800 flex items-center justify-between hover:bg-stone-50 transition-colors cursor-pointer"
                        >
                          <span>{faq.q}</span>
                          <ChevronDown className={`w-4 h-4 text-stone-400 transition-transform ${activeFaq === idx ? 'rotate-180' : ''}`} />
                        </button>
                        {activeFaq === idx && (
                          <div className="p-3.5 pt-0 text-xs text-stone-600 leading-relaxed border-t border-stone-100 bg-stone-50/50">
                            {faq.a}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Platform Selector Tabs */}
          <div className="bg-white rounded-2xl border border-stone-200 shadow-xs p-6 space-y-6">
            <div>
              <h2 className="text-lg font-bold text-stone-900 font-sans flex items-center gap-2">
                <Terminal className="w-5 h-5 text-brand-teal" />
                <span>Pilih Klien / AI Agent Anda</span>
              </h2>
              <p className="text-xs sm:text-sm text-stone-500 mt-1">
                Pilih aplikasi AI yang ingin Anda gunakan untuk mengelola draf produk digital di toko Anda.
              </p>
            </div>

            {/* Platform Tab Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 gap-2 bg-stone-100 p-1.5 rounded-2xl">
              <button
                onClick={() => setActivePlatform('claude')}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activePlatform === 'claude'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <span>Claude Desktop</span>
              </button>
              <button
                onClick={() => setActivePlatform('chatgpt')}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activePlatform === 'chatgpt'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <span>OpenAI / ChatGPT</span>
              </button>
              <button
                onClick={() => setActivePlatform('agentic')}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activePlatform === 'agentic'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'text-purple-700 bg-purple-50 hover:bg-purple-100'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>Hermes &amp; OpenClaw</span>
              </button>
              <button
                onClick={() => setActivePlatform('master_prompt')}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activePlatform === 'master_prompt'
                    ? 'bg-brand-teal text-white shadow-xs'
                    : 'text-teal-800 bg-teal-50 hover:bg-teal-100'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Prompt Universal</span>
              </button>
            </div>

            {/* Platform Content 1: Claude */}
            {activePlatform === 'claude' && (
              <div className="space-y-4 pt-2">
                <div className="text-sm text-stone-700 space-y-2">
                  <p className="font-semibold text-stone-900">
                    Langkah Integrasi Claude Desktop:
                  </p>
                  <ol className="list-decimal pl-5 space-y-1 text-xs sm:text-sm text-stone-600 leading-relaxed">
                    <li>Buka berkas konfigurasi Claude Desktop di komputer Anda:
                      <ul className="list-disc pl-4 mt-1 font-mono text-xs text-stone-500">
                        <li><strong>Windows:</strong> <code className="bg-stone-100 px-1 py-0.5 rounded text-stone-800">%APPDATA%\Claude\claude_desktop_config.json</code></li>
                        <li><strong>macOS:</strong> <code className="bg-stone-100 px-1 py-0.5 rounded text-stone-800">~/Library/Application Support/Claude/claude_desktop_config.json</code></li>
                      </ul>
                    </li>
                    <li>Tambahkan konfigurasi server MCP Seller berikut ke dalam blok <code className="bg-stone-100 px-1 py-0.5 rounded">mcpServers</code>.</li>
                    <li>Simpan berkas dan mulai ulang (restart) Claude Desktop.</li>
                  </ol>
                </div>

                <div className="relative">
                  <div className="flex items-center justify-between px-4 py-2 bg-stone-800 text-stone-300 rounded-t-xl text-xs font-mono">
                    <span>claude_desktop_config.json</span>
                    <button
                      onClick={() => handleCopy(claudeDesktopConfig, 'claude_config')}
                      className="inline-flex items-center gap-1.5 text-xs text-teal-400 hover:text-teal-300 cursor-pointer font-sans font-bold"
                    >
                      {copiedKeyId === 'claude_config' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKeyId === 'claude_config' ? 'Tersalin!' : 'Salin JSON'}</span>
                    </button>
                  </div>
                  <pre className="bg-stone-900 text-teal-300 p-4 rounded-b-xl text-xs sm:text-sm font-mono overflow-x-auto leading-relaxed border border-stone-800">
                    {claudeDesktopConfig}
                  </pre>
                </div>

                {/* Claude Code CLI tip */}
                <div className="bg-stone-50 p-4 rounded-xl border border-stone-200 text-xs sm:text-sm text-stone-600">
                  <span className="font-bold text-stone-800 block mb-1">
                    💡 Pengguna Claude Code CLI di Terminal:
                  </span>
                  <div className="flex items-center justify-between gap-2 bg-stone-900 text-emerald-300 p-2.5 rounded-lg font-mono text-xs overflow-x-auto">
                    <code>
                      claude mcp add asisten-guru-mitra {mcpEndpointUrl} --header "Authorization: Bearer {effectiveTokenString}"
                    </code>
                    <button
                      onClick={() =>
                        handleCopy(
                          `claude mcp add asisten-guru-mitra ${mcpEndpointUrl} --header "Authorization: Bearer ${effectiveTokenString}"`,
                          'claude_cli'
                        )
                      }
                      className="text-stone-300 hover:text-white shrink-0 cursor-pointer p-1"
                      title="Salin Perintah CLI"
                    >
                      {copiedKeyId === 'claude_cli' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Platform Content 2: Agentic (Hermes & OpenClaw) */}
            {activePlatform === 'agentic' && (
              <div className="space-y-5 pt-2">
                <div className="bg-purple-50/80 border border-purple-200 rounded-2xl p-4 sm:p-5 text-purple-950">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-purple-100 rounded-xl text-purple-700 shrink-0 mt-0.5">
                      <Cpu className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="font-bold text-sm sm:text-base text-purple-950 flex items-center gap-2">
                        <span>Integrasi Asisten AI Otonom (Hermes Agent & OpenClaw)</span>
                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-purple-200 text-purple-800 tracking-wider">
                          Agentic MCP
                        </span>
                      </h3>
                      <p className="text-xs sm:text-sm text-purple-800 leading-relaxed">
                        Server MCP Mitra menggunakan protokol resmi <strong>Streamable HTTP / JSON-RPC</strong> yang kompatibel secara <em>native</em> dengan asisten otonom seperti <strong>Hermes Agent (Nous Research)</strong> dan <strong>OpenClaw</strong>. Asisten Anda dapat menjalankan rangkaian langkah mandiri untuk merancang silabus modul, menyusun draf produk digital, hingga memperbarui deskripsi katalog toko Anda.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Sub-tabs Agentic: Hermes vs OpenClaw */}
                <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-2">
                  <button
                    type="button"
                    onClick={() => setActiveAgenticTool('hermes')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      activeAgenticTool === 'hermes'
                        ? 'bg-purple-600 text-white shadow-2xs'
                        : 'bg-stone-100 text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    Hermes Agent (CLI & Config)
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveAgenticTool('openclaw')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      activeAgenticTool === 'openclaw'
                        ? 'bg-purple-600 text-white shadow-2xs'
                        : 'bg-stone-100 text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    OpenClaw (Gateway / JSON)
                  </button>
                </div>

                {/* Sub-content: Hermes */}
                {activeAgenticTool === 'hermes' && (
                  <div className="space-y-4">
                    <div className="text-xs sm:text-sm text-stone-700 space-y-2">
                      <p className="font-semibold text-stone-900">
                        Cara Menghubungkan ke Hermes Agent:
                      </p>
                      <ol className="list-decimal pl-5 space-y-1.5 text-xs sm:text-sm text-stone-600 leading-relaxed">
                        <li>
                          <strong>Metode 1 (Satu Baris CLI):</strong> Jalankan perintah CLI Hermes di terminal Anda untuk mendaftarkan remote HTTP MCP server mitra kami:
                        </li>
                      </ol>
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-stone-900 text-emerald-300 p-3 rounded-xl font-mono text-xs overflow-x-auto border border-stone-800">
                      <code>{hermesCliCommand}</code>
                      <button
                        onClick={() => handleCopy(hermesCliCommand, 'hermes_cli')}
                        className="text-stone-300 hover:text-white shrink-0 cursor-pointer p-1.5 bg-stone-800 rounded-lg"
                        title="Salin Perintah"
                      >
                        {copiedKeyId === 'hermes_cli' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    <div className="text-xs sm:text-sm text-stone-700 space-y-2 pt-2">
                      <ol start={2} className="list-decimal pl-5 space-y-1.5 text-xs sm:text-sm text-stone-600 leading-relaxed">
                        <li>
                          <strong>Metode 2 (Berkas Konfigurasi YAML):</strong> Atau tambahkan blok berikut ke dalam berkas <code className="bg-stone-100 px-1 py-0.5 rounded font-mono text-xs text-stone-800">config.yaml</code> atau <code className="bg-stone-100 px-1 py-0.5 rounded font-mono text-xs text-stone-800">hermes.json</code> Anda:
                        </li>
                      </ol>
                    </div>

                    <div className="relative">
                      <div className="flex items-center justify-between px-4 py-2 bg-stone-800 text-stone-300 rounded-t-xl text-xs font-mono">
                        <span>hermes config.yaml</span>
                        <button
                          onClick={() => handleCopy(hermesYamlConfig, 'hermes_yaml')}
                          className="inline-flex items-center gap-1.5 text-xs text-purple-300 hover:text-purple-200 cursor-pointer font-sans font-bold"
                        >
                          {copiedKeyId === 'hermes_yaml' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedKeyId === 'hermes_yaml' ? 'Tersalin!' : 'Salin YAML'}</span>
                        </button>
                      </div>
                      <pre className="bg-stone-900 text-purple-200 p-4 rounded-b-xl text-xs sm:text-sm font-mono overflow-x-auto leading-relaxed border border-stone-800">
                        {hermesYamlConfig}
                      </pre>
                    </div>

                    <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-xs text-purple-900 leading-relaxed">
                      💡 <strong>Contoh Perintah Otonom:</strong> <em>"Hermes, tolong rancang outline draf produk modul ajar Kurikulum Merdeka untuk mata pelajaran IPA Kelas 7 topik Ekosistem, lalu simpan sebagai draf produk ke toko mitra saya."</em>
                    </div>
                  </div>
                )}

                {/* Sub-content: OpenClaw */}
                {activeAgenticTool === 'openclaw' && (
                  <div className="space-y-4">
                    <div className="text-xs sm:text-sm text-stone-700 space-y-2">
                      <p className="font-semibold text-stone-900">
                        Cara Menghubungkan ke OpenClaw:
                      </p>
                      <ol className="list-decimal pl-5 space-y-1.5 text-xs sm:text-sm text-stone-600 leading-relaxed">
                        <li>
                          Buka berkas konfigurasi gateway agen OpenClaw Anda (misalnya <code className="bg-stone-100 px-1 py-0.5 rounded font-mono text-xs text-stone-800">openclaw.json</code> atau pengaturan tool plugin).
                        </li>
                        <li>
                          Tambahkan entri server <code className="bg-stone-100 px-1 py-0.5 rounded font-mono text-xs text-stone-800">asisten-guru-seller</code> berikut ke dalam blok konfigurasi MCP:
                        </li>
                      </ol>
                    </div>

                    <div className="relative">
                      <div className="flex items-center justify-between px-4 py-2 bg-stone-800 text-stone-300 rounded-t-xl text-xs font-mono">
                        <span>openclaw.json</span>
                        <button
                          onClick={() => handleCopy(openClawConfig, 'openclaw_config')}
                          className="inline-flex items-center gap-1.5 text-xs text-purple-300 hover:text-purple-200 cursor-pointer font-sans font-bold"
                        >
                          {copiedKeyId === 'openclaw_config' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedKeyId === 'openclaw_config' ? 'Tersalin!' : 'Salin JSON'}</span>
                        </button>
                      </div>
                      <pre className="bg-stone-900 text-purple-200 p-4 rounded-b-xl text-xs sm:text-sm font-mono overflow-x-auto leading-relaxed border border-stone-800">
                        {openClawConfig}
                      </pre>
                    </div>

                    <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-xs text-purple-900 leading-relaxed">
                      💡 <strong>Catatan Teknis:</strong> Protokol HTTP MCP server kami mendukung streaming pesan secara efisien. OpenClaw dapat melakukan auto-discovery pada seluruh daftar tools seller (`list_seller_products`, `create_seller_product`, `check_seller_seo_geo`) dengan hak akses yang terisolasi aman pada akun mitra Anda.
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Platform Content 3: ChatGPT */}
            {activePlatform === 'chatgpt' && (
              <div className="space-y-4 pt-2">
                {/* METODE UTAMA: Hubungkan Langsung via Custom MCP Server di ChatGPT */}
                <div className="bg-gradient-to-r from-teal-50 via-emerald-50 to-white border-2 border-teal-400 rounded-2xl p-5 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-teal-600 text-white rounded-xl shadow-xs">
                          <Zap className="w-5 h-5 text-white" />
                        </div>
                        <div>
                          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 text-[10px] font-bold uppercase tracking-wider mb-1">
                            Metode 1 • Paling Direkomendasikan
                          </div>
                          <h3 className="font-bold text-base sm:text-lg text-stone-900">
                            Hubungkan via "Add Custom MCP Server" di ChatGPT
                          </h3>
                          <p className="text-xs text-stone-600 mt-0.5">
                            Metode resmi tercepat &amp; langsung terhubung secara native ke server Toko Mitra Asisten Guru.
                          </p>
                        </div>
                      </div>
                    </div>

                  <div className="p-4 sm:p-5 bg-white rounded-xl border border-teal-200/90 shadow-2xs space-y-4">
                    <div className="flex items-start gap-2.5 text-xs text-stone-800">
                      <span className="w-5 h-5 rounded-full bg-teal-600 text-white flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5">1</span>
                      <p className="leading-relaxed">
                        Di ChatGPT Web, buka menu <strong>Plugins</strong> &rarr; klik tombol <strong>Add custom MCP server</strong> (atau melalui menu <em>Settings &gt; Connected apps &gt; Add custom MCP server</em>).
                      </p>
                    </div>

                    {/* Formulir visual yang sama persis dengan modal ChatGPT */}
                    <div className="bg-stone-50 border border-stone-200/90 rounded-xl p-4 space-y-3.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
                        <Bot className="w-3.5 h-3.5 text-teal-600" />
                        <span>Isi Formulir Pop-up "Add custom MCP server" di ChatGPT:</span>
                      </div>

                      {/* Field: Name */}
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-stone-700">
                          Name <span className="text-rose-500 font-normal">*Wajib</span>
                        </label>
                        <div className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-stone-300">
                          <code className="font-mono text-xs font-bold text-teal-900">asisten-guru-seller</code>
                          <button
                            type="button"
                            onClick={() => handleCopy('asisten-guru-seller', 'name_val')}
                            className="text-[11px] text-teal-700 hover:text-teal-800 font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {copiedKeyId === 'name_val' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedKeyId === 'name_val' ? 'Tersalin' : 'Salin Nama'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Field: Description */}
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-stone-700">
                          Description <span className="text-stone-400 font-normal">(Opsional)</span>
                        </label>
                        <div className="bg-white px-3 py-2 rounded-lg border border-stone-300 text-xs text-stone-600">
                          Asisten Pengelola Toko &amp; Produk Edukasi Mitra Asisten Guru
                        </div>
                      </div>

                      {/* Field: Connection */}
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-semibold text-stone-700">
                          Connection <span className="text-rose-500 font-normal">*Pilih tab Server URL</span>
                        </label>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="px-2.5 py-1 rounded bg-teal-600 text-white text-[11px] font-bold shadow-2xs">
                            Server URL
                          </span>
                          <span className="px-2.5 py-1 rounded bg-stone-200 text-stone-400 text-[11px] line-through">
                            Tunnel
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between bg-teal-50/70 px-3 py-2 rounded-lg border border-teal-300">
                            <code className="font-mono text-xs font-bold text-teal-950 break-all">
                              {mcpEndpointUrl}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopy(mcpEndpointUrl, 'mcp_url')}
                              className="text-[11px] text-teal-700 hover:text-teal-800 font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 ml-2"
                            >
                              {copiedKeyId === 'mcp_url' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{copiedKeyId === 'mcp_url' ? 'Tersalin!' : 'Salin URL'}</span>
                            </button>
                          </div>
                          <p className="text-[10.5px] text-amber-800 flex items-center gap-1 font-medium mt-1">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                            <span>PENTING: Wajib gunakan URL lengkap berakhiran <strong className="font-mono text-amber-950">/mcp</strong> agar pendeteksian tools (action discovery) berhasil.</span>
                          </p>
                        </div>
                      </div>

                      {/* Field: Authentication */}
                      <div className="space-y-1.5 bg-emerald-50/70 border border-emerald-300 p-3.5 rounded-lg">
                        <div className="flex items-center justify-between">
                          <label className="block text-[11px] font-bold text-emerald-950">
                            Authentication: Pilih "OAuth"
                          </label>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            Otomatis (Tanpa Input Header)
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-700 leading-relaxed">
                          Pilih opsi <strong>OAuth</strong>. <strong>TIDAK PERLU memasukkan Header atau Bearer Token manual</strong>. ChatGPT akan mengenali server otentikasi SSO Asisten Guru secara otomatis.
                        </p>
                      </div>

                      {/* Field: Confirmation Checkbox */}
                      <div className="bg-white p-3 rounded-lg border border-stone-200 text-xs text-stone-700">
                        <div className="flex items-start gap-2">
                          <span className="w-4 h-4 rounded border-2 border-teal-600 bg-teal-50 flex items-center justify-center text-teal-700 font-bold text-xs shrink-0 mt-0.5">✓</span>
                          <div>
                            <span className="font-semibold text-stone-800">Centang kotak persetujuan:</span>
                            <p className="text-[11px] text-stone-500 italic mt-0.5">
                              "I understand and want to continue"
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Step 2: Finalize Connection */}
                    <div className="flex items-start gap-2.5 text-xs text-stone-800 pt-1">
                      <span className="w-5 h-5 rounded-full bg-teal-600 text-white flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5">2</span>
                      <div className="space-y-1">
                        <p className="leading-relaxed">
                          Klik tombol <strong>Connect</strong> atau <strong>Add server</strong> di bagian bawah pop-up ChatGPT.
                        </p>
                        <p className="text-[11px] text-stone-600 leading-relaxed">
                          Jendela SSO Asisten Guru akan terbuka otomatis untuk otorisasi sekali klik. Setelah login dengan akun Mitra Anda dan klik Izinkan, MCP server Toko Asisten Guru langsung aktif dan siap digunakan mengelola produk di ChatGPT!
                        </p>
                      </div>
                    </div>
                  </div>
                  </div>

                  {/* Alternatif: Unduh Paket Plugin .ZIP & Drag and Drop */}
                  <div className="bg-white border border-teal-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-teal-100 text-teal-800 rounded-xl">
                          <Package className="w-5 h-5 text-teal-700" />
                        </div>
                        <div>
                          <h4 className="font-bold text-sm text-stone-900">
                            Metode 2: Unduh Paket Plugin Portabel (.ZIP)
                          </h4>
                          <p className="text-xs text-stone-500 mt-0.5">
                            Format resmi APOS (Agent Plugins Org). Unduh dan seret arsip .zip langsung ke jendela "New Plugin" ChatGPT.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleDownloadChatgptPlugin}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer text-center justify-center"
                      >
                        <Download className="w-4 h-4 text-white" />
                        <span>Unduh asisten-guru-mitra.zip</span>
                      </button>
                    </div>
                  </div>

                  {/* Alternatif: Custom GPT Actions di GPT Builder */}
                  <div className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
                    <div className="flex items-center gap-2 text-stone-900 font-bold text-sm">
                      <Code2 className="w-4 h-4 text-stone-600" />
                      <span>Metode 3: GPT Builder Khusus (Custom GPT Actions)</span>
                    </div>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      Khusus jika Anda sedang merancang Custom GPT sendiri di <a href="https://chatgpt.com/gpts/editor" target="_blank" rel="noopener noreferrer" className="text-teal-700 font-bold underline">GPT Builder</a> &rarr; tab <strong>Configure</strong> &rarr; <strong>Create new action</strong>:
                    </p>
                    <div className="bg-stone-50 p-3 rounded-xl border border-stone-200 text-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-stone-700 text-[11px]">Import dari URL Schema OpenAPI:</span>
                        <button
                          onClick={() => handleCopy(`${mcpEndpointUrl}/openapi.json`, 'openapi_url')}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-700 hover:text-teal-800 cursor-pointer"
                        >
                          {copiedKeyId === 'openapi_url' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedKeyId === 'openapi_url' ? 'Tersalin!' : 'Salin URL Schema'}</span>
                        </button>
                      </div>
                      <code className="bg-white px-2 py-1 rounded border border-stone-300 font-mono text-teal-900 text-[11px] block break-all">
                        {mcpEndpointUrl}/openapi.json
                      </code>
                      <p className="text-[11px] text-stone-500">
                        Authentication: Pilih <strong>API Key</strong> &rarr; Type: <strong>Bearer</strong> &rarr; masukkan token MCP Seller Anda.
                      </p>
                    </div>
                  </div>
                </div>
              )}

            {/* Platform Content 4: Master Prompt Universal */}
            {activePlatform === 'master_prompt' && (
              <div className="space-y-4 pt-2">
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs sm:text-sm text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <Sparkles className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold block">Prompt Global Setup &amp; Verifikasi MCP (ChatGPT, Claude, Codex, Hermes, OpenClaw):</span>
                      Salin prompt global ini ke AI Agent pilihan Anda. AI akan otomatis mendeteksi lingkungan kliennya, memandu proses koneksi ke <code className="bg-white/80 px-1 py-0.5 rounded font-mono text-[11px]">{mcpEndpointUrl}</code>, memverifikasi akun toko Anda, dan menutup dengan ringkasan langkah berikutnya.
                    </div>
                  </div>
                </div>

                <div className="relative">
                  <div className="flex items-center justify-between px-4 py-2.5 bg-stone-800 text-stone-200 rounded-t-xl text-xs">
                    <span className="font-bold flex items-center gap-1.5">
                      <Bot className="w-4 h-4 text-teal-400" />
                      <span>Prompt Operasional Asisten Toko Mitra</span>
                    </span>
                    <button
                      onClick={() => handleCopy(universalMasterLoginPrompt, 'master_prompt')}
                      className="inline-flex items-center gap-1.5 px-3 py-1 bg-brand-teal hover:bg-brand-teal/90 text-white rounded-lg text-xs font-bold cursor-pointer transition-colors"
                    >
                      {copiedKeyId === 'master_prompt' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKeyId === 'master_prompt' ? 'Tersalin!' : 'Salin Perintah Prompt'}</span>
                    </button>
                  </div>
                  <textarea
                    readOnly
                    value={universalMasterLoginPrompt}
                    rows={18}
                    className="w-full bg-stone-900 text-teal-200 p-4 rounded-b-xl text-xs sm:text-sm font-mono leading-relaxed border border-stone-800 focus:outline-hidden resize-none"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 2: PROMPT SKILL SIAP PAKAI KHUSUS FITUR PRODUK MITRA
          ========================================================================= */}
      {activeMainTab === 'prompt_skills' && (
        <div className="space-y-6">
          {/* Interactive Customizer Bar */}
          <div className="bg-white rounded-2xl border border-stone-200 shadow-xs p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-stone-900 font-bold font-sans">
                <Sliders className="w-4 h-4 text-brand-teal" />
                <span>Kustomisasi Parameter Produk (Live Update)</span>
              </div>
              <span className="text-xs text-stone-400">
                Ubah isian di bawah, maka teks prompt di kartu akan diperbarui secara otomatis!
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Nama Materi / Produk Digital
                </label>
                <input
                  type="text"
                  value={customProductName}
                  onChange={(e) => setCustomProductName(e.target.value)}
                  className="w-full text-xs sm:text-sm px-3 py-2 rounded-xl border border-stone-200 focus:border-brand-teal focus:ring-1 focus:ring-brand-teal text-stone-800 bg-white"
                  placeholder="Contoh: Modul Ajar Matematika Fase C Kelas 5"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Mata Pelajaran & Jenjang
                </label>
                <input
                  type="text"
                  value={customSubjectGrade}
                  onChange={(e) => setCustomSubjectGrade(e.target.value)}
                  className="w-full text-xs sm:text-sm px-3 py-2 rounded-xl border border-stone-200 focus:border-brand-teal focus:ring-1 focus:ring-brand-teal text-stone-800 bg-white"
                  placeholder="Contoh: Matematika SD Kelas 5 - Semester 1 & 2"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Kelengkapan Format Berkas
                </label>
                <input
                  type="text"
                  value={customFileFormats}
                  onChange={(e) => setCustomFileFormats(e.target.value)}
                  className="w-full text-xs sm:text-sm px-3 py-2 rounded-xl border border-stone-200 focus:border-brand-teal focus:ring-1 focus:ring-brand-teal text-stone-800 bg-white"
                  placeholder="Contoh: DOCX, PPTX, PDF, Canva Link"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Kategori Materi
                </label>
                <input
                  type="text"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  className="w-full text-xs sm:text-sm px-3 py-2 rounded-xl border border-stone-200 focus:border-brand-teal focus:ring-1 focus:ring-brand-teal text-stone-800 bg-white"
                  placeholder="Contoh: Perangkat Ajar"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Harga Jual Final (price)
                </label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={customSalePrice}
                  onChange={(e) => setCustomSalePrice(Number(e.target.value))}
                  className="w-full text-xs sm:text-sm px-3 py-2 rounded-xl border border-stone-200 focus:border-brand-teal focus:ring-1 focus:ring-brand-teal text-stone-800 bg-white"
                  placeholder="29000"
                />
                <span className="text-[10px] text-stone-400 mt-0.5 block">
                  Harga dibayar pembeli (min Rp 10.000 / Rp 0 jika gratis)
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Harga Normal Coret (original_price)
                </label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={customPrice}
                  onChange={(e) => setCustomPrice(Number(e.target.value))}
                  className="w-full text-xs sm:text-sm px-3 py-2 rounded-xl border border-stone-200 focus:border-brand-teal focus:ring-1 focus:ring-brand-teal text-stone-800 bg-white"
                  placeholder="49000"
                />
                <span className="text-[10px] text-stone-400 mt-0.5 block">
                  Harga coret sebelum diskon (opsional, {'>'} harga jual)
                </span>
              </div>
            </div>
          </div>

          {/* Skill Sub-tabs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              onClick={() => setActiveSkill('master_product')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                activeSkill === 'master_product'
                  ? 'bg-stone-900 text-white border-stone-800 shadow-md ring-2 ring-brand-teal/40'
                  : 'bg-white text-stone-800 border-stone-200 hover:border-brand-teal/50'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                  activeSkill === 'master_product' ? 'bg-teal-800 text-teal-100' : 'bg-teal-50 text-teal-700'
                }`}>
                  End-to-End
                </span>
                <Package className="w-4 h-4 text-amber-400" />
              </div>
              <h3 className="font-bold text-sm">Master Kreator Produk</h3>
              <p className={`text-xs mt-1 ${activeSkill === 'master_product' ? 'text-stone-300' : 'text-stone-500'}`}>
                Menyusun draf produk lengkap dan menyimpannya via MCP.
              </p>
            </button>

            <button
              onClick={() => setActiveSkill('copywriting_converter')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                activeSkill === 'copywriting_converter'
                  ? 'bg-stone-900 text-white border-stone-800 shadow-md ring-2 ring-brand-teal/40'
                  : 'bg-white text-stone-800 border-stone-200 hover:border-brand-teal/50'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                  activeSkill === 'copywriting_converter' ? 'bg-teal-800 text-teal-100' : 'bg-teal-50 text-teal-700'
                }`}>
                  High Converting
                </span>
                <Sparkles className="w-4 h-4 text-emerald-400" />
              </div>
              <h3 className="font-bold text-sm">Copywriting Persuasif Guru</h3>
              <p className={`text-xs mt-1 ${activeSkill === 'copywriting_converter' ? 'text-stone-300' : 'text-stone-500'}`}>
                Struktur PAS untuk memikat guru pembeli.
              </p>
            </button>

            <button
              onClick={() => setActiveSkill('pricing_bundle')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                activeSkill === 'pricing_bundle'
                  ? 'bg-stone-900 text-white border-stone-800 shadow-md ring-2 ring-brand-teal/40'
                  : 'bg-white text-stone-800 border-stone-200 hover:border-brand-teal/50'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                  activeSkill === 'pricing_bundle' ? 'bg-teal-800 text-teal-100' : 'bg-teal-50 text-teal-700'
                }`}>
                  Strategi Cuan
                </span>
                <DollarSign className="w-4 h-4 text-amber-400" />
              </div>
              <h3 className="font-bold text-sm">Harga & Paket Bundling</h3>
              <p className={`text-xs mt-1 ${activeSkill === 'pricing_bundle' ? 'text-stone-300' : 'text-stone-500'}`}>
                Harga psikologis, diskon, & tiering semester.
              </p>
            </button>

            <button
              onClick={() => setActiveSkill('zip_readme_license')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                activeSkill === 'zip_readme_license'
                  ? 'bg-stone-900 text-white border-stone-800 shadow-md ring-2 ring-brand-teal/40'
                  : 'bg-white text-stone-800 border-stone-200 hover:border-brand-teal/50'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                  activeSkill === 'zip_readme_license' ? 'bg-teal-800 text-teal-100' : 'bg-teal-50 text-teal-700'
                }`}>
                  Packaging .ZIP
                </span>
                <Archive className="w-4 h-4 text-cyan-400" />
              </div>
              <h3 className="font-bold text-sm">README & Lisensi Berkas</h3>
              <p className={`text-xs mt-1 ${activeSkill === 'zip_readme_license' ? 'text-stone-300' : 'text-stone-500'}`}>
                Panduan pakai berkas & tautan Canva/Drive.
              </p>
            </button>
          </div>

          {/* Skill Content Display */}
          <div className="bg-white rounded-2xl border border-stone-200 shadow-xs p-6 space-y-4">
            {activeSkill === 'master_product' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-100">
                  <div>
                    <h3 className="text-base font-bold text-stone-900 flex items-center gap-2">
                      <Package className="w-4 h-4 text-brand-teal" />
                      <span>Skill 1: Master Kreator Produk Digital Edukasi (End-to-End)</span>
                    </h3>
                    <p className="text-xs text-stone-500">
                      Mengarahkan AI untuk mengecek kategori resmi, menyusun judul terstandar, merumuskan 4 pilar deskripsi HTML, dan menyimpan draf ke marketplace via tool MCP.
                    </p>
                  </div>
                  <button
                    onClick={() => handleCopy(skillMasterProductPrompt, 'skill_master_prod')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-teal hover:bg-brand-teal/90 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    {copiedKeyId === 'skill_master_prod' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedKeyId === 'skill_master_prod' ? 'Tersalin ke Clipboard!' : 'Salin Prompt Skill'}</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  value={skillMasterProductPrompt}
                  rows={16}
                  className="w-full bg-stone-900 text-teal-200 p-4 rounded-xl text-xs sm:text-sm font-mono leading-relaxed border border-stone-800 focus:outline-hidden resize-none"
                />
              </div>
            )}

            {activeSkill === 'copywriting_converter' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-100">
                  <div>
                    <h3 className="text-base font-bold text-stone-900 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-600" />
                      <span>Skill 2: Copywriting Deskripsi Produk Bernilai Konversi Tinggi (PAS Method)</span>
                    </h3>
                    <p className="text-xs text-stone-500">
                      Mengubah materi biasa menjadi penawaran bernilai tinggi yang menonjolkan efisiensi waktu guru pembeli (hemat 10+ jam dari administrasi ajar).
                    </p>
                  </div>
                  <button
                    onClick={() => handleCopy(skillCopywritingPrompt, 'skill_copy')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-teal hover:bg-brand-teal/90 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    {copiedKeyId === 'skill_copy' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedKeyId === 'skill_copy' ? 'Tersalin ke Clipboard!' : 'Salin Prompt Skill'}</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  value={skillCopywritingPrompt}
                  rows={14}
                  className="w-full bg-stone-900 text-teal-200 p-4 rounded-xl text-xs sm:text-sm font-mono leading-relaxed border border-stone-800 focus:outline-hidden resize-none"
                />
              </div>
            )}

            {activeSkill === 'pricing_bundle' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-100">
                  <div>
                    <h3 className="text-base font-bold text-stone-900 flex items-center gap-2">
                      <DollarSign className="w-4 h-4 text-amber-500" />
                      <span>Skill 3: Strategi Penetapan Harga & Bundling Paket Materi Ajar</span>
                    </h3>
                    <p className="text-xs text-stone-500">
                      Menghitung kombinasi harga psikologis guru, persentase diskon sale_price, dan pembagian tiering paket semester/tahunan.
                    </p>
                  </div>
                  <button
                    onClick={() => handleCopy(skillPricingBundlePrompt, 'skill_pricing')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-teal hover:bg-brand-teal/90 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    {copiedKeyId === 'skill_pricing' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedKeyId === 'skill_pricing' ? 'Tersalin ke Clipboard!' : 'Salin Prompt Skill'}</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  value={skillPricingBundlePrompt}
                  rows={14}
                  className="w-full bg-stone-900 text-teal-200 p-4 rounded-xl text-xs sm:text-sm font-mono leading-relaxed border border-stone-800 focus:outline-hidden resize-none"
                />
              </div>
            )}

            {activeSkill === 'zip_readme_license' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-100">
                  <div>
                    <h3 className="text-base font-bold text-stone-900 flex items-center gap-2">
                      <Archive className="w-4 h-4 text-cyan-600" />
                      <span>Skill 4: Generator Panduan Pemakaian (README.txt & Lisensi Berkas .ZIP)</span>
                    </h3>
                    <p className="text-xs text-stone-500">
                      Menyusun dokumen README wajib di dalam file .zip produk, petunjuk link Canva dengan parameter salinan otomatis (/copy), dan lisensi hak pakai kelas.
                    </p>
                  </div>
                  <button
                    onClick={() => handleCopy(skillZipReadmePrompt, 'skill_zip')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-teal hover:bg-brand-teal/90 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    {copiedKeyId === 'skill_zip' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedKeyId === 'skill_zip' ? 'Tersalin ke Clipboard!' : 'Salin Prompt Skill'}</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  value={skillZipReadmePrompt}
                  rows={14}
                  className="w-full bg-stone-900 text-teal-200 p-4 rounded-xl text-xs sm:text-sm font-mono leading-relaxed border border-stone-800 focus:outline-hidden resize-none"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 1: FORM BUAT TOKEN BARU
          ========================================================================= */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200">
            <div className="flex items-center justify-between pb-4 border-b border-stone-100">
              <div className="flex items-center gap-2">
                <Key className="w-5 h-5 text-brand-teal" />
                <h3 className="text-base font-bold text-stone-900 font-sans">
                  Buat Token Akses MCP Penjual
                </h3>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-stone-400 hover:text-stone-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateKey} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  Nama Token / Penggunaan
                </label>
                <input
                  type="text"
                  required
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  placeholder="Contoh: Claude Desktop Toko, Hermes Asisten Mitra"
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-stone-200 focus:border-brand-teal focus:ring-1 focus:ring-brand-teal text-stone-800"
                />
                <span className="text-[11px] text-stone-400 mt-1 block">
                  Beri nama yang memudahkan Anda mengenali perangkat/klien AI.
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  Masa Berlaku Token
                </label>
                <select
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(Number(e.target.value))}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-stone-200 focus:border-brand-teal focus:ring-1 focus:ring-brand-teal text-stone-800 bg-white"
                >
                  <option value={7}>7 Hari (Uji Coba Singkat)</option>
                  <option value={14}>14 Hari</option>
                  <option value={30}>30 Hari (Standar Direkomendasikan)</option>
                  <option value={60}>60 Hari</option>
                  <option value={90}>90 Hari (Maksimal)</option>
                </select>
              </div>

              {isAdmin && (
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Lingkup Kewenangan (Domain Scope)
                  </label>
                  <select
                    value={selectedScope}
                    onChange={(e) => setSelectedScope(e.target.value as any)}
                    className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-stone-200 focus:border-brand-teal focus:ring-1 focus:ring-brand-teal text-stone-800 bg-white"
                  >
                    <option value="seller">Khusus Seller (Draf Produk Digital)</option>
                    <option value="all">Gabungan (Seller & Writer)</option>
                  </select>
                </div>
              )}

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-stone-600 hover:bg-stone-100 rounded-xl transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingKey}
                  className="px-5 py-2 text-xs sm:text-sm font-bold bg-brand-teal hover:bg-brand-teal/90 disabled:bg-stone-200 text-white rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  {isSubmittingKey ? 'Memproses...' : 'Buat Token Seller'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 2: TAMPILAN TOKEN RAHASIA BARU (ONE-TIME VIEW)
          ========================================================================= */}
      {isNewTokenModalOpen && newlyCreatedToken && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-stone-200 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-lg font-bold text-stone-900 font-sans">
                Token MCP Seller Anda Berhasil Dibuat!
              </h3>
              <p className="text-xs sm:text-sm text-stone-500 max-w-sm mx-auto">
                Salin dan simpan token ini sekarang. Demi alasan keamanan, token ini{' '}
                <strong className="text-rose-600">tidak akan pernah ditampilkan lagi</strong> setelah jendela ini ditutup.
              </p>
            </div>

            <div className="bg-stone-900 p-4 rounded-2xl border border-stone-800 space-y-2">
              <div className="flex items-center justify-between text-xs text-stone-400 font-mono">
                <span>Secret API Key:</span>
                <span className="text-[11px] text-emerald-400 font-bold">Rahasia</span>
              </div>
              <div className="font-mono text-xs sm:text-sm text-emerald-300 break-all select-all bg-stone-950 p-3 rounded-xl border border-stone-800/80">
                {newlyCreatedToken}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                onClick={() => handleCopy(newlyCreatedToken, 'new_token_modal')}
                className="flex-1 py-3 bg-brand-teal hover:bg-brand-teal/90 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                {copiedKeyId === 'new_token_modal' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedKeyId === 'new_token_modal' ? 'Tersalin ke Clipboard!' : 'Salin Token'}</span>
              </button>
              <button
                onClick={() => setIsNewTokenModalOpen(false)}
                className="py-3 px-5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-sm font-bold transition-colors cursor-pointer"
              >
                Tutup Jendela
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
