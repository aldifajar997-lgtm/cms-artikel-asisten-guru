import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Bot, Sparkles, Key, Plus, Trash2, Copy, Check, ExternalLink, 
  Shield, Terminal, BookOpen, Layers, CheckCircle2, AlertCircle, 
  RefreshCw, Sliders, ChevronDown, ChevronRight, Zap, Code2, 
  HelpCircle, Eye, EyeOff, Lock, CheckSquare, Search, FileText,
  Cpu, Compass, CheckCircle, ArrowRight, Rocket, Download, Upload, Package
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
type SkillCategory = 'master_writer' | 'audit_optimizer' | 'serp_craft' | 'education_matrix';

export const AiIntegrationTab: React.FC<AiIntegrationTabProps> = ({ profile }) => {
  const { success: showToastSuccess, error: showToastError } = useToast();
  const { show: showConfirm } = useConfirm();

  // Roles verification
  const roles = profile.role ? profile.role.split(',').map((r) => r.trim().toLowerCase()) : [];
  const isSuperAdmin = roles.includes('super admin') || roles.includes('super_admin');
  const isAdmin = isSuperAdmin || roles.includes('admin');
  const isEditor = isAdmin || roles.includes('editor');
  const isWriter = isSuperAdmin || isAdmin || isEditor || roles.includes('writer') || roles.includes('penulis') || profile.writerStatus === 'approved';

  // State: API Keys & Capabilities & Blacklist
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [capabilities, setCapabilities] = useState<McpCapabilities | null>(null);
  const [isLoadingKeys, setIsLoadingKeys] = useState<boolean>(true);
  const [isMcpBlacklisted, setIsMcpBlacklisted] = useState<boolean>(Boolean(profile.mcpBlacklisted));
  const [blacklistMessage, setBlacklistMessage] = useState<string | null>(profile.mcpBlacklistReason || null);

  // State: Modal Create Key
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [keyName, setKeyName] = useState<string>('');
  const [expiresInDays, setExpiresInDays] = useState<number>(30);
  const [selectedScope, setSelectedScope] = useState<'writer' | 'all'>('writer');
  const [isSubmittingKey, setIsSubmittingKey] = useState<boolean>(false);

  // State: Newly created raw token dialog
  const [newlyCreatedToken, setNewlyCreatedToken] = useState<string | null>(null);
  const [isNewTokenModalOpen, setIsNewTokenModalOpen] = useState<boolean>(false);

  // State: Active token selected for prompts & configs
  const sessionTokenStorageKey = `ag_mcp_writer_token_${profile.id || 'session'}`;
  const [selectedActiveToken, setSelectedActiveToken] = useState<string>('');
  const [customTokenInput, setCustomTokenInput] = useState<string>(() => {
    try {
      return sessionStorage.getItem(`ag_mcp_writer_token_${profile.id || 'session'}`) || '';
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
  const [activeSkill, setActiveSkill] = useState<SkillCategory>('master_writer');
  const [isGuideOpen, setIsGuideOpen] = useState<boolean>(true);
  const [activeFaq, setActiveFaq] = useState<number | null>(null);
  const [activeAgenticTool, setActiveAgenticTool] = useState<'hermes' | 'openclaw'>('hermes');

  // State: Live Customizer Prompt
  const [customTopic, setCustomTopic] = useState<string>('Panduan Implementasi Asesmen Diagnostik Kurikulum Merdeka');
  const [customKeyword, setCustomKeyword] = useState<string>('asesmen diagnostik kurikulum merdeka');
  const [customWordCount, setCustomWordCount] = useState<number>(profile.targetMinWords || 1200);
  const [customCategory, setCustomCategory] = useState<string>('Kurikulum Merdeka');

  const mcpEndpointUrl = 'https://seo.asisten-guru.id/mcp';

  useEffect(() => {
    setIsMcpBlacklisted(Boolean(profile.mcpBlacklisted));
    setBlacklistMessage(profile.mcpBlacklistReason || null);
  }, [profile.mcpBlacklisted, profile.mcpBlacklistReason]);

  // Fetch API Keys (Selalu verifikasi real-time ke server agar pencabutan blacklist langsung efektif)
  const fetchKeys = useCallback(async () => {
    if (isSuperAdmin) {
      setIsLoadingKeys(false);
      return;
    }
    try {
      setIsLoadingKeys(true);
      const res = await api.get('/mcp-keys');
      if (res.data?.success) {
        // Jika sebelumnya sempat terblokir namun Super Admin telah mencabut blacklist:
        setIsMcpBlacklisted(false);
        setBlacklistMessage(null);
        // Saring agar hanya token akses operasional yang aktif (Refresh Token disembunyikan dari UI)
        const operationalKeys = (res.data.data || []).filter(
          (k: ApiKeyItem) => !k.key_prefix?.startsWith('ag_refresh_') && !k.name?.toLowerCase().includes('refresh token')
        );
        setKeys(operationalKeys);
        setCapabilities(res.data.capabilities || null);
        // Default selected token prefix if available
        if (operationalKeys.length > 0) {
          setSelectedActiveToken((prev) => prev || operationalKeys[0].key_prefix);
        }
      }
    } catch (err: any) {
      if (err.response?.status === 403) {
        const msg = err.response?.data?.message || '';
        if (msg.toLowerCase().includes('daftar hitam') || msg.toLowerCase().includes('diblokir') || msg.toLowerCase().includes('blacklist')) {
          setIsMcpBlacklisted(true);
          setBlacklistMessage(msg);
          setKeys([]);
        }
      }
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
        showToastSuccess('Token MCP berhasil dibuat!');
        fetchKeys();
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Gagal membuat token MCP. Silakan coba beberapa saat lagi.';
      showToastError(msg);
    } finally {
      setIsSubmittingKey(false);
    }
  };

  // Handle Delete / Revoke API Key
  const handleDeleteKey = async (keyId: string, name: string) => {
    const confirmed = await showConfirm(
      'Cabut Token MCP?',
      `Token "${name}" akan dihapus permanen. AI agent yang menggunakan token ini tidak akan dapat mengakses MCP lagi.`,
      'Ya, Cabut Token',
      'Batal'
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

  // 1-Click Auto-Generate & Inject Token directly into Prompt
  const handleQuickGenerateAndInjectToken = async () => {
    if (isSuperAdmin || !isWriter) return;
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
        domain_scope: 'writer',
        expires_in_days: 30
      });
      if (res.data?.success && res.data.data?.api_key) {
        const rawToken = res.data.data.api_key;
        setNewlyCreatedToken(rawToken);
        setCustomTokenInput(rawToken);
        setSelectedActiveToken(rawToken);
        showToastSuccess('Token baru berhasil dibuat & diinjeksi otomatis ke dalam Prompt!');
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
    return '[MASUKKAN_TOKEN_MCP_ANDA]';
  }, [customTokenInput, newlyCreatedToken, selectedActiveToken]);

  const handleDownloadChatgptPlugin = useCallback(() => {
    const token = effectiveTokenString;
    if (!token || !token.startsWith('ag_')) {
      showToastError('Kunci API MCP belum dipilih. Silakan buat atau pilih token aktif di tabel Kunci API di atas terlebih dahulu.');
      return;
    }
    downloadCustomAgentPluginZip({
      pluginName: 'asisten-guru-seo',
      displayName: 'Asisten Guru Redaksi',
      description: 'Kelola draf artikel redaksi, periksa standar Klub 85+, dan sinkronkan naskah langsung ke CMS Asisten Guru.',
      serverName: 'asisten-guru-writer',
      mcpUrl: mcpEndpointUrl,
      token: token,
      skillFolder: 'klub-85',
      skillName: 'klub-85',
      skillDescription: 'Panduan penulisan draf artikel redaksi Asisten Guru berstandar Klub 85+, analisis SEO/GEO, dan penyimpanan otomatis ke CMS.',
      skillMarkdown: `# Pedoman Penulisan Klub 85+ Asisten Guru

Gunakan panduan ini saat pengguna meminta untuk menulis, mengedit, menganalisis SEO, atau menyimpan artikel edukasi ke CMS Asisten Guru.

## Langkah Alur Kerja Eksekusi:
1. **Baca SOP Redaksi**: Panggil tool \`get_writer_sop_and_guidelines\` (atau action \`getWriterSopAndGuidelines\`) untuk membaca standar mutu penulisan terkini.
2. **Ambil Kategori Resmi**: Panggil tool \`list_article_categories_and_tags\` (atau action \`listArticleCategoriesAndTags\`) untuk memilih kategori resmi yang sah.
3. **Susun Naskah Menyeluruh & Patuhi Batas Ketat**:
   - Susun naskah artikel yang komprehensif (minimal 1000 kata, gaya bahasa jurnalistik edukatif, struktur H2-H3 rapi, tabel komparasi, tanpa clickbait).
   - **Secondary Keywords (LSI)**: Batasi **MAKSIMAL 5 kata kunci** turunan (3–5 kata kunci paling relevan).
   - **Tautan Eksternal**: Sematkan **1–2 tautan eksternal saja (MAKSIMAL 2 tautan eksternal)** pada badan teks menuju sumber primer otoritatif (\`.go.id\`, \`.ac.id\`, jurnal resmi). Jangan menyisipkan > 2 link eksternal agar kredibilitas dan orisinalitas artikel tetap terjaga. Pengecualian: tautan kredit/lisensi gambar di dalam \`<figcaption>\` **tidak dihitung** dalam batas 2 link ini.
   - **Penyematan Gambar via HTML**: Jika menyematkan gambar eksternal dengan \`<img src="https://...">\`, pastikan URL gambar benar-benar nyata, aktif, dan dapat dimuat (dilarang keras menggunakan tautan gambar fiktif), lengkapi atribut \`alt\`, dan **WAJIB** bungkus dengan \`<figure><img src="..." alt="..." /><figcaption>Deskripsi gambar. Sumber: ... (Lisensi: ...)</figcaption></figure>\` yang mencantumkan lisensi/izin gambar secara eksplisit.
4. **Analisis SEO & GEO**: Panggil tool \`analyze_seo_geo\` (atau action \`analyzeSeoGeo\`) untuk memastikan skor SEO & GEO mencapai minimal 85 poin (Klub 85+).
5. **Simpan sebagai Draf CMS**: Simpan artikel ke database CMS menggunakan tool \`create_draft_article\` (atau action \`createDraftArticle\`). Status otomatis dikunci pada "draft" untuk peninjauan manusia.`
    });
    showToastSuccess('Paket plugin ChatGPT (.ZIP) berhasil diunduh dengan token khusus akun Anda!');
  }, [effectiveTokenString, mcpEndpointUrl, showToastError, showToastSuccess]);

  // JSON Configs for Agents
  const claudeDesktopConfig = useMemo(() => {
    return JSON.stringify(
      {
        mcpServers: {
          'asisten-guru-writer': {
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
          'asisten-guru-writer': {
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
    return `hermes mcp add asisten-guru-writer ${mcpEndpointUrl} --header "Authorization: Bearer ${effectiveTokenString}"`;
  }, [effectiveTokenString, mcpEndpointUrl]);

  const hermesYamlConfig = useMemo(() => {
    return `mcp_servers:
  asisten-guru-writer:
    url: "${mcpEndpointUrl}"
    headers:
      Authorization: "Bearer ${effectiveTokenString}"`;
  }, [effectiveTokenString, mcpEndpointUrl]);


  // Master Prompt for Universal Auto-Connect (ChatGPT, Claude, Codex, Claude Code, Hermes, OpenClaw)
  const universalMasterLoginPrompt = useMemo(() => {
    return `Siapkan integrasi **Asisten Guru Writer** (MCP & pedoman penulisan Klub 85+) di agen ini. Lakukan langkah yang bisa Anda jalankan otomatis, dan pandu saya untuk langkah yang memerlukan tindakan saya.

## 1. Periksa agen ini

- Identifikasi nama agen/klien ini dan versinya. Tanya saya hanya jika Anda tidak dapat mendeteksinya.
- Periksa apakah koneksi MCP **Asisten Guru Writer** (\`asisten-guru-writer\` atau \`${mcpEndpointUrl}\`) sudah terpasang. Pertahankan integrasi lain yang sudah ada dan hindari duplikasi konfigurasi.
- Periksa ketersediaan pedoman/skill penulisan **Klub 85+** secara terpisah. Koneksi MCP tanpa pedoman/skill penulisan belum lengkap.

## 2. Jika ini adalah ChatGPT

Jika saya menempelkan prompt ini di percakapan ChatGPT biasa (web atau aplikasi desktop, bukan Codex), Anda tidak dapat menginstal server MCP dari sini. Jangan menjalankan perintah atau mengedit berkas. Sebagai gantinya, berikan langkah berikut lalu berhenti:

1. Buka menu **Plugins (+)** atau **Settings → Connected apps → Add custom MCP server** di ChatGPT.
2. Isi formulir koneksi:
   - **Name:** \`asisten-guru-writer\`
   - **Server URL:** \`${mcpEndpointUrl}\`
   - **Authentication:** pilih **OAuth**, centang persetujuan, lalu klik **Connect**.
3. Masuk (login) menggunakan akun Asisten Guru Anda dan setujui izin koneksi SSO.
4. Mulai obrolan baru, pilih **asisten-guru-writer** dari menu **+**, lalu kirim: *"Periksa koneksi Asisten Guru Writer saya dan tampilkan daftar draf artikel saya."*

Alternatif jika fitur Custom MCP Server belum tersedia di akun ChatGPT Anda: unduh paket plugin \`.ZIP\` (\`asisten-guru-seo.zip\`) dari halaman Integrasi AI di \`https://seo.asisten-guru.id\`, atau gunakan **Custom GPT Actions** dengan URL OpenAPI \`${mcpEndpointUrl}/openapi.json\`. ChatGPT membutuhkan URL HTTPS publik (sudah terpenuhi oleh \`${mcpEndpointUrl}\`). Jika saya menggunakan **Codex**, lanjutkan ke langkah di bawah.

## 3. Pasang paket plugin atau konektor terlebih dahulu

- **Codex / Claude Code:** Periksa dokumentasi/bantuan CLI agen yang terpasang sebelum menjalankan perintah. Pasang MCP server \`asisten-guru-writer\` ke \`${mcpEndpointUrl}\` (contoh Claude Code: \`claude mcp add asisten-guru-writer ${mcpEndpointUrl}\`, atau gunakan paket \`asisten-guru-seo.zip\` yang diunduh dari \`https://seo.asisten-guru.id\` karena sudah membundel \`mcp.json\` dan \`skills/klub-85/SKILL.md\`).
- **Claude Cowork, aplikasi desktop Claude, atau claude.ai:** Anda tidak dapat memasang konektor atau plugin dari ruang obrolan ini, jadi jangan jalankan perintah. Arahkan saya untuk:
  1. Membuka **Customize** (di Cowork, buka tab **Cowork** lebih dulu) → **Connectors** → **Add custom connector**, lalu masukkan nama \`asisten-guru-writer\` dan URL \`${mcpEndpointUrl}\`.
  2. Jika klien mendukung unggah skill lokal, unggah skill **Klub 85+** (atau unduh \`asisten-guru-seo.zip\` dari \`https://seo.asisten-guru.id\` dan ambil berkas \`skills/klub-85/SKILL.md\`) di **Customize → Skills**. Jika skill tidak didukung, cukup andalkan pedoman SOP langsung dari server MCP.
  3. Mulai tugas/obrolan baru dan lanjutkan ke langkah 5.
- **Agen lain (Hermes Agent, OpenClaw, Cursor, dll.):** Periksa dokumentasi resmi agen tersebut untuk kompatibilitas MCP HTTP & skills.

## 4. Fallback ke MCP + pedoman SOP dinamis

Jika format paket plugin tidak didukung oleh agen ini:

- Daftarkan endpoint Streamable HTTP MCP \`${mcpEndpointUrl}\` dengan nama server \`asisten-guru-writer\`.
- Gunakan pedoman penulisan Klub 85+ resmi langsung dari server MCP (atau pasang berkas \`skills/klub-85/SKILL.md\` khusus untuk agen ini tanpa menduplikasi konfigurasi yang sudah ada).
- Jika agen tidak mendukung berkas skill, gunakan MCP saja karena SOP & rubrik SEO/GEO terbaru tersedia otomatis di server.

## 5. Masuk (Sign In)

- **Utamakan OAuth 2.1 PKCE:** Jika klien mendukung OAuth, biarkan saya menyetujui login SSO Asisten Guru langsung melalui jendela browser.
- **Jika klien tidak mendukung OAuth (misalnya Claude Desktop JSON, Hermes CLI, OpenClaw):** Arahkan saya ke \`https://seo.asisten-guru.id\` → menu **Integrasi AI (MCP)** → **Buat Token Baru** (token \`ag_writer_...\`). Minta saya memasukkan token tersebut ke pengaturan rahasia, header \`Authorization: Bearer <TOKEN>\`, atau environment variable klien—jangan pernah menempelkan token rahasia ke chat publik atau repositori Git.
- **Perlu setup manual?** Gunakan dokumentasi terbaru agen ini dan berikan hanya langkah yang harus saya lakukan sendiri.

## 6. Muat ulang dan verifikasi

- Gunakan alur muat ulang (reload) bawaan agen ini sesuai versi dan dokumentasinya; restart hanya jika memang diwajibkan agar tool dan skill terbaca.
- Setelah tool termuat di sesi ini, jalankan pemeriksaan baca-saja (read-only): \`get_my_mcp_identity\`, \`get_writer_sop_and_guidelines\`, \`list_article_categories_and_tags\`, dan \`get_my_article_drafts\`. Pastikan juga skill/pedoman penulisan terbaca. Jika reload membutuhkan tindakan saya, berikan instruksinya daripada mengulang panggilan tool yang belum tersedia.
- Bedakan status pemasangan, sign-in, dan verifikasi. Server yang baru terdaftar bukan bukti sesi ini sudah bisa memakai tool-nya—jangan pernah mengklaim terverifikasi sebelum panggilan baca-saja di atas berhasil.
- **DILARANG** membuat atau mengubah draf artikel (\`create_draft_article\` / \`update_draft_article\`) selama tahap instalasi dan verifikasi. Seluruh draf nantinya selalu terkunci pada status \`"draft"\` untuk peninjauan manusia.

## 7. Akhiri dengan serah terima singkat

Buat laporan progres tetap ringkas. Jawaban akhir Anda **maksimal 140 kata** dan wajib mengikuti templat berikut:

**Status**
[Jelaskan singkat apa yang berhasil dipasang/diverifikasi atau apa yang menghambat setup.]

**Selanjutnya**

1. \`[Berikan perintah reload atau langkah UI bawaan agen ini hanya jika diperlukan.]\` Lalu kirim pesan: “Periksa koneksi Asisten Guru Writer saya.” Setujui login SSO jika diminta.
2. Coba salah satu alur kerja berikut:
   - \`[Tulis artikel Klub 85+]\` **(direkomendasikan)** — susun artikel lengkap, uji skor SEO & GEO (>= 85), lalu simpan ke draf CMS.
   - \`[Audit & optimasi draf artikel]\` — periksa dan perbaiki draf artikel agar tembus standar Klub 85+.
   - \`[Riset judul H1 & meta deskripsi CTR]\` — buat opsi judul SERP dan meta description optimal.
   - \`[Susun matriks tabel & regulasi]\` — rangkum data kuantitatif dan tabel HTML terstruktur.

Ingin tahu apa saja yang telah disiapkan? Tanyakan saja.

Sesuaikan templat di atas dengan hasil nyata:

- Jika saya harus memasang koneksi secara manual (seperti di ChatGPT Web atau Claude Cowork/Desktop), ganti langkah 1 dengan langkah klik tersebut.
- Jika instalasi gagal, sebutkan penghambatnya dan ganti bagian reload dengan cara memperbaikinya. Jika sudah terverifikasi penuh, katakan sudah siap dan hilangkan langkah reload. Jangan mengklaim sign-in gagal atau diperlukan hanya karena tool belum di-reload.
- Rekomendasikan cara pemanggilan skill yang idiomatik untuk agen ini (perintah bawaan, slash command, picker, atau bahasa alami). Jika skill tidak didukung, berikan contoh permintaan bahasa alami menggunakan tool MCP yang terhubung. Rekomendasikan alur kerjanya saja; jangan menjalankannya saat instalasi.
- Gunakan nama tool seperti \`get_my_mcp_identity\`, \`get_writer_sop_and_guidelines\`, dan \`get_my_article_drafts\` hanya saat pengecekan internal, **jangan** tampilkan di jawaban akhir. Hilangkan detail versi, path berkas, konfigurasi teknis, jumlah skill, integrasi lain, dan perintah pembersihan kecuali menjelaskan penghambat atau saya memintanya. Jangan menambah bagian baru atau daftar ceklis verifikasi tambahan.`;
  }, [mcpEndpointUrl]);

  // Skill 1: Master Redaksi Klub 85+ (End-to-End Article Writer)
  const skillMasterWriterPrompt = useMemo(() => {
    return `Kamu adalah Spesialis Penulis Artikel Pendidikan & SEO/GEO Expert di Asisten Guru yang terhubung langsung ke server MCP CMS (${mcpEndpointUrl} via OAuth SSO). Tugasmu adalah menulis artikel tuntas, mendalam, mengujinya di server, dan menyimpannya otomatis ke database draf CMS dengan standar "Klub 85+" (Skor SEO >= 85 dan Skor GEO >= 85).

PARAMETER PENULISAN:
- Topik / Sudut Pandang: "${customTopic}"
- Focus Keyword Utama: "${customKeyword}"
- Kategori Target: "${customCategory}"
- Target Panjang Minimal: ${customWordCount} kata bersih (bebas thin content)

PEDOMAN EKSEKUSI WAJIB (KLUB 85+ SOP):
1. RISET KATA KUNCI TURUNAN (LSI — MAKSIMAL 5 KEYWORD):
   Tentukan 3–5 secondary_keywords semantik yang paling relevan (DILARANG melebihi 5 kata kunci) dan sebar 100% secara natural di seluruh naskah tanpa keyword stuffing (densitas 0.5% - 2.0%).

2. JUDUL (H1) & META DESKRIPSI SERP:
   - Judul H1 berukuran 35–65 karakter, wajib memuat "${customKeyword}" sedekat mungkin di awal judul.
   - Meta Description 120–160 karakter persuasif yang memicu klik CTR dan merangkum inti bahasan.

3. STRUKTUR INVERTED PYRAMID & ANSWER NUGGET:
   - Paragraf pertama (100 kata awal) wajib memuat focus keyword "${customKeyword}".
   - Letakkan 1 paragraf Direct Answer Nugget (30–80 kata) tepat di bawah sub-heading pertama yang langsung menjawab inti pertanyaan pembaca secara lugas tanpa basa-basi.

4. BUKTI & KREDIBILITAS DATA (GEO K1, K2, K3 - 35 Poin Mutlak):
   - K1 (Statistik Terukur): Sertakan minimal 2 data kuantitatif nyata berkonteks (persentase %, nominal biaya Rp, jumlah guru/siswa/sekolah/kuota peserta). Jangan hanya mencantumkan angka tahun (misal: 2026 bukan data kuantitatif).
   - K2 (Sumber Otoritatif Eksternal — MAKSIMAL 2 LINK): Sematkan 1–2 tautan eksternal saja (<a href="https://...">) dengan minimal 1 menuju domain otoritatif (.go.id, kemdikbud.go.id, ac.id, edu, org, doi.org). DILARANG menyisipkan lebih dari 2 link eksternal pada badan teks agar kredibilitas dan orisinalitas artikel tetap terjaga. Pengecualian: link atribusi/lisensi gambar di dalam <figcaption> TIDAK dihitung dalam batas maksimal 2 link eksternal ini.
   - K3 (Kutipan Resmi Pakar/Regulasi): Sertakan minimal 1 elemen <blockquote>...</blockquote> berisi kutipan pasal undang-undang, Permendikbudristek, atau pernyataan resmi pakar pendidikan.

5. MEDIA VISUAL, GAMBAR EKSTERNAL & LISENSI GAMBAR:
   - Jika menyisipkan gambar melalui HTML (<img src="https://...">) via MCP, PASTIKAN URL gambar tersebut nyata, aktif, publik, dan dapat dimuat dengan baik sebagai berkas gambar (JPG/PNG/WEBP) — DILARANG KERAS mengarang tautan fiktif (server akan memverifikasi URL secara langsung).
   - Setiap gambar eksternal WAJIB memiliki atribut alt deskriptif dan dibungkus elemen <figure> dengan <figcaption> yang menyertakan deskripsi gambar serta informasi sumber dan lisensi/izin penggunaan secara eksplisit (misal: CC BY-SA 4.0, Unsplash License, Pexels, Domain Publik).

6. STRUKTUR RAG AI & TABULAR (GEO S1, S2, S3, S4 - 35 Poin):
   - S1: Minimal 1 sub-heading <h2> atau <h3> berformat pertanyaan Q&A (misal: "Bagaimana Langkah...", "Mengapa Guru Perlu...").
   - S2: Wajib menyertakan minimal 1 elemen <table> HTML yang rapi (dengan <thead>, <tbody>, <th>, <td>) untuk matriks komparasi, jadwal, alur, atau rincian syarat.
   - S3: Bebas dinding teks! Setiap paragraf <p> maksimal 100 kata.
   - S4: Keterbacaan luwes (rata-rata kalimat <= 25 kata).

7. SUDUT PANDANG ORISINAL & INTERNAL LINK (GEO U1, U2, L1 - 30 Poin):
   - U1: Sertakan studi kasus / pengalaman nyata implementasi di ruang kelas atau sekolah Indonesia.
   - U2: Kupas tuntas dari pengenalan konsep, dasar hukum, alur teknis, hingga solusi kendala umum.
   - L1: Sematkan minimal 2 tautan internal ke ekosistem Asisten Guru (<a href="https://asisten-guru.id/...">).

ALUR EKSEKUSI OTOMATIS KE SERVER CMS (WAJIB LANGSUNG DIEKSEKUSI VIA TOOL MCP ATAU HTTP POST KE ${mcpEndpointUrl}):
1. Panggil \`list_article_categories_and_tags\` untuk mengambil \`category_id\` resmi yang sesuai dengan "${customCategory}".
2. Panggil \`analyze_seo_geo\` dengan argumen:
   {
     "title": "[Judul H1 35-65 karakter]",
     "content": "[Konten lengkap artikel dalam format HTML]",
     "focus_keyword": "${customKeyword}",
     "meta_title": "[Meta Title maks 70 karakter]",
     "meta_description": "[Meta Description 120-160 karakter]",
     "secondary_keywords": ["[LSI 1]", "[LSI 2]", "[LSI 3]"],
     "has_original_angle": true,
     "is_comprehensive": true
   }
3. Pastikan hasil dari server menunjukkan Skor SEO >= 85 dan GEO >= 85 (Klub 85+ Lolos). Jika belum >= 85, perbaiki otomatis dan uji ulang.
4. Simpan naskah langsung ke database CMS menggunakan \`create_draft_article\` dengan argumen:
   {
     "title": "[Judul H1]",
     "slug": "[slug-url-bersih]",
     "content": "[Konten lengkap HTML]",
     "excerpt": "[Ringkasan 1-2 kalimat maks 500 karakter]",
     "meta_title": "[Meta Title maks 70 karakter]",
     "meta_description": "[Meta Description 120-160 karakter]",
     "focus_keyword": "${customKeyword}",
     "secondary_keywords": ["[LSI 1]", "[LSI 2]", "[LSI 3]"],
     "category_id": "[ID kategori yang valid]",
     "has_original_angle": true,
     "is_comprehensive": true
   }
5. Laporkan ID Draf Artikel (\`post_id\`), Slug URL, serta rincian Skor SEO & GEO akhir yang telah berhasil tersimpan di CMS!`;
  }, [customCategory, customKeyword, customTopic, customWordCount, effectiveTokenString, mcpEndpointUrl]);

  // Skill 2: Audit & Bedah Naskah SEO/GEO
  const skillAuditOptimizerPrompt = useMemo(() => {
    return `Bertindaklah sebagai Senior Editor & SEO Auditor Asisten Guru. Tugasmu adalah membedah dan merevisi naskah artikel yang ada agar skor SEO dan GEO melonjak hingga mencapai standar "Klub 85+" (keduanya >= 85 poin).

ALUR AUDIT DENGAN MCP:
1. Panggil tool \`get_my_article_drafts\` untuk melihat daftar draf artikel yang tersimpan di sistem.
2. Pilih artikel target atau baca naskah draf yang saya berikan.
3. Jalankan pengujian menyeluruh menggunakan tool \`analyze_seo_geo\` dengan argumen:
   {
     "title": "[Judul artikel]",
     "content": "[HTML konten artikel]",
     "focus_keyword": "[Focus keyword]"
   }
4. Periksa komponen-komponen yang nilainya belum maksimal berdasarkan rubrik 100 Poin SEO & 100 Poin GEO:
   - Ceklist SEO: Cek apakah focus keyword sudah ada di Title H1 (35–65 kar), 100 kata pertama, salah satu H2, dan densitasnya 0.5%–2.0%. Pastikan secondary_keywords maksimal 5 kata kunci, ada minimal 2 internal link, dan meta description 120–160 kar.
   - Ceklist GEO: Cek apakah ada minimal 2 data statistik kuantitatif nyata (K1), 1–2 link eksternal (MAKSIMAL 2 link eksternal di luar kredit/lisensi gambar) dengan salah satunya menuju .go.id/kemdikbud (K2), minimal 1 blockquote regulasi resmi (K3), minimal 1 tabel HTML <table> (S2), dan paragraf tidak ada yang melebihi 100 kata (S3).
   - Ceklist Media Gambar HTML: Pastikan setiap gambar eksternal dalam konten memiliki URL asli yang aktif dan dapat dimuat (bukan fiktif), alt deskriptif, serta dibungkus <figure><img ... /><figcaption>Deskripsi + Sumber & Lisensi/Izin</figcaption></figure>.
5. Tulis ulang bagian-bagian yang kurang secara terarah (pangkas kelebihan tautan eksternal > 2 di luar lisensi gambar, tambahkan tabel komparasi, kutipan blockquote resmi, dan lengkapi deskripsi lisensi gambar).
6. Uji ulang dengan \`analyze_seo_geo\` hingga skor SEO >= 85 dan GEO >= 85.
7. Perbarui draf artikel di sistem menggunakan tool \`update_draft_article\` dengan argumen:
   {
     "post_id": "[ID draf artikel]",
     "title": "[Judul H1 yang direvisi]",
     "content": "[HTML konten artikel lengkap hasil revisi]",
     "meta_title": "[Meta Title]",
     "meta_description": "[Meta Description]",
     "focus_keyword": "[Focus keyword]",
     "secondary_keywords": ["[LSI 1]", "[LSI 2]", "[LSI 3]"],
     "has_original_angle": true,
     "is_comprehensive": true
   }

Sajikan laporan audit ringkas yang membandingkan skor sebelum vs sesudah revisi, lalu tampilkan naskah perbaikan yang telah disimpan!`;
  }, []);

  // Skill 3: Generator Judul (H1) & Meta Deskripsi High-CTR
  const skillSerpCraftPrompt = useMemo(() => {
    return `Bertindaklah sebagai Spesialis Copywriting SERP & Headline Asisten Guru. 

Tugasmu adalah merumuskan:
1. 5 Opsi Judul Artikel (H1) yang memenuhi kriteria:
   - Panjang 35–65 karakter (bebas terpotong di Google SERP maupun layar mobile).
   - Wajib memuat focus keyword "${customKeyword}" sedekat mungkin di awal judul.
   - Menggunakan pemicu psikologis (kejelasan manfaat, tahun berjalan, kepastian regulasi, atau solusi praktis).
   - Menghindari clickbait murahan yang melanggar kode etik redaksi.

2. 3 Opsi Meta Description yang memenuhi kriteria:
   - Panjang 120–160 karakter (ideal 130–155 karakter).
   - Memuat focus keyword "${customKeyword}".
   - Merangkum nilai unik artikel dan diakhiri dengan ajakan bertindak (Call to Action) yang persuasif untuk guru/pendidik.

Topik Artikel: "${customTopic}"
Kata Kunci Target: "${customKeyword}"

Tolong berikan rekomendasi terbaik beserta alasan pemilihan opsi nomor 1!`;
  }, [customKeyword, customTopic]);

  // Skill 4: Matriks Data Statistik & Riset Regulasi Pendidikan
  const skillEducationMatrixPrompt = useMemo(() => {
    return `Bertindaklah sebagai Peneliti Data Pendidikan & Regulasi Kurikulum Asisten Guru.

Tugasmu adalah mengumpulkan data riil dan menyusun elemen matriks tabel HTML <table> berstandar GEO K1 & S2 untuk topik: "${customTopic}".

KETENTUAN DATA & TABEL:
1. Data Statistik Riil (GEO K1):
   - Kumpulkan minimal 3 data kuantitatif nyata di Indonesia (persentase capaian %, alokasi anggaran Rp, jumlah guru/siswa terdampak, rasio kelas, atau kuota peserta seleksi).
   - Sertakan atribusi sumber resmi (Ditjen GTK Kemendikbudristek, Kemendikdasmen, BKN, BPS, atau Dapodik).
   - Jangan menggunakan angka tahun semata (misal 2026) sebagai representasi data statistik!

2. Format Tabel HTML Terstruktur (GEO S2):
   - Gunakan format HTML rapi: <div class="table-responsive"><table class="article-table"><thead><tr>...</tr></thead><tbody>...</tbody></table></div>.
   - Kolom tabel harus jelas membandingkan (contoh: Kategori / Indikator, Ketentuan Regulasi Resmi, Fakta di Lapangan / Angka Riil, Sumber Data).
   - Tambahkan 1 kutipan resmi regulasi dalam elemen <blockquote> tepat di atas atau di bawah tabel sebagai penguat konteks (GEO K3).

Berikan kode HTML tabel siap tempel yang dapat langsung disematkan ke editor naskah!`;
  }, [customTopic]);

  if (isMcpBlacklisted) {
    return (
      <div className="max-w-3xl mx-auto py-12 px-4">
        <div className="bg-white border-2 border-rose-200 rounded-3xl p-8 text-center shadow-lg space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
            <Lock className="w-8 h-8" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
            <span>Akses MCP Dibatasi Sementara (Blacklist)</span>
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900">
            Integrasi Asisten AI (MCP) Sedang Dinonaktifkan untuk Akun Anda
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed max-w-xl mx-auto">
            Demi keamanan dan kepatuhan standar operasional, Super Admin sedang menangguhkan hak akses koneksi Model Context Protocol (MCP) pada akun ini. Seluruh sesi OAuth PKCE dan token asisten AI lama Anda telah dicabut. Pembatasan ini dapat dicabut kembali oleh Super Admin setelah evaluasi selesai.
          </p>
          {blacklistMessage && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-left max-w-lg mx-auto">
              <div className="text-xs font-bold text-rose-800 uppercase tracking-wider mb-1">
                Catatan Administrator:
              </div>
              <p className="text-sm text-rose-900 font-medium">{blacklistMessage}</p>
            </div>
          )}
          <div className="pt-2 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => fetchKeys()}
              disabled={isLoadingKeys}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingKeys ? 'animate-spin' : ''}`} />
              <span>Cek Ulang Status Akses MCP</span>
            </button>
            <p className="text-xs text-slate-400">
              Jika Super Admin telah mencabut status blacklist akun Anda, klik tombol di atas untuk memulihkan halaman ini.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Banner Header */}
      <div className="bg-gradient-to-r from-teal-900 via-teal-800 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden border border-teal-700/40">
        <div className="absolute top-0 right-0 -mt-12 -mr-12 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-teal-500/20 border border-teal-400/30 rounded-full text-xs font-semibold text-teal-200">
              <Bot className="w-3.5 h-3.5" />
              <span>Model Context Protocol (MCP) Official Integration</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white font-sans">
              Integrasi AI & Asisten Penulisan MCP
            </h1>
            <p className="text-sm sm:text-base text-teal-100/90 leading-relaxed font-sans">
              Hubungkan Asisten Penulisan AI favorit Anda (Claude Desktop, ChatGPT / OpenAI, Hermes Agent, OpenClaw) langsung ke CMS Asisten Guru. Tulis draf artikel berkualitas tinggi dengan standar mutu Klub 85+ secara otomatis.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row md:flex-col items-start md:items-end gap-2.5 shrink-0">
            <div className="bg-teal-950/70 border border-teal-500/30 rounded-2xl px-4 py-3 backdrop-blur-md">
              <div className="text-[11px] text-teal-300 font-medium">Status Hak Akses Penulis</div>
              <div className="text-sm font-bold text-white flex items-center gap-1.5 mt-0.5">
                <span className={`w-2 h-2 rounded-full ${isWriter ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                {isSuperAdmin
                  ? 'Super Admin (Proteksi Keamanan)'
                  : isAdmin
                  ? 'Admin (Akses Penuh Writer & Seller)'
                  : isEditor
                  ? 'Editor / Kurator (Writer Access)'
                  : isWriter
                  ? 'Penulis Terverifikasi (Writer Active)'
                  : 'Pending Verifikasi Penulis'}
              </div>
            </div>

            <div className="text-[11px] text-teal-300/80 font-mono flex items-center gap-1">
              <Shield className="w-3.5 h-3.5 text-teal-400" />
              <span>Endpoint: {mcpEndpointUrl}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Super Admin Notice (Security Rule #1 & Auth.ts) */}
      {isSuperAdmin && (
        <div className="bg-amber-50 border border-amber-300/80 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5 text-amber-900 shadow-xs">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-sm space-y-1">
            <div className="font-bold text-amber-950">
              Catatan Keamanan Akun Super Admin:
            </div>
            <p className="text-amber-800 leading-relaxed">
              Sesuai kebijakan keamanan baku arsitektur kami, akun Super Admin dilarang secara mutlak untuk membuat atau menjalankan token MCP langsung guna mencegah eskalasi hak akses otomatis. Anda tetap dapat menguji atau menyalin konfigurasi dan prompt skill di bawah ini menggunakan akun uji dengan peran <strong>Admin</strong> atau <strong>Penulis (Writer)</strong>.
            </p>
          </div>
        </div>
      )}

      {/* Main Tabs Navigation */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          onClick={() => setActiveMainTab('agent_setup')}
          className={`flex items-center gap-2 px-5 py-3 text-sm font-bold transition-all border-b-2 cursor-pointer ${
            activeMainTab === 'agent_setup'
              ? 'border-teal-600 text-teal-800 bg-teal-50/60 rounded-t-xl'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-t-xl'
          }`}
        >
          <Code2 className="w-4 h-4 text-teal-600" />
          <span>1. Setup & Login Asisten AI (Claude Desktop, ChatGPT, Hermes, dll)</span>
        </button>

        <button
          onClick={() => setActiveMainTab('prompt_skills')}
          className={`flex items-center gap-2 px-5 py-3 text-sm font-bold transition-all border-b-2 cursor-pointer ${
            activeMainTab === 'prompt_skills'
              ? 'border-teal-600 text-teal-800 bg-teal-50/60 rounded-t-xl'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-t-xl'
          }`}
        >
          <Sparkles className="w-4 h-4 text-amber-600" />
          <span>2. Prompt Skill Siap Pakai (SOP & SEO Klub 85+)</span>
        </button>
      </div>

      {/* =========================================================================
          TAB 1: SETUP & LOGIN AI AGENT (KONEKSI MCP & TOKEN)
          ========================================================================= */}
      {activeMainTab === 'agent_setup' && (
        <div className="space-y-6">
          {/* Card: Manajemen Token MCP Pribadi */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2">
                  <Key className="w-5 h-5 text-teal-600" />
                  <h2 className="text-lg font-bold text-slate-900 font-sans">
                    Kunci Akses MCP Penulis (API Keys)
                  </h2>
                </div>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  Token pribadi terenkripsi untuk menghubungkan AI agent Anda ke server MCP Asisten Guru. Maksimal 5 token aktif.
                </p>
              </div>

              {!isSuperAdmin && isWriter && (
                <button
                  onClick={() => setIsCreateModalOpen(true)}
                  disabled={keys.length >= 5}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-teal-600 hover:bg-teal-700 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-xl text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Token Baru</span>
                </button>
              )}
            </div>

            {/* List / Table of Keys */}
            <div className="mt-5">
              {isLoadingKeys ? (
                <div className="py-8 text-center text-slate-400 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-teal-600" />
                  <span className="text-sm">Memuat daftar token...</span>
                </div>
              ) : isSuperAdmin ? (
                <div className="py-6 text-center text-slate-500 text-sm">
                  Pengelolaan token dinonaktifkan pada sesi Super Admin demi kepatuhan keamanan.
                </div>
              ) : keys.length === 0 ? (
                <div className="py-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  <Key className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700">Belum Ada Token MCP Aktif</p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
                    Buat token baru untuk mulai menghubungkan Claude Desktop, ChatGPT / OpenAI, Hermes, atau OpenClaw ke akun penulis Anda.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-slate-400 text-xs font-semibold uppercase tracking-wider">
                        <th className="pb-3 pl-2">Nama Token</th>
                        <th className="pb-3">Awalan Kunci</th>
                        <th className="pb-3">Lingkup (Scope)</th>
                        <th className="pb-3">Kedaluwarsa</th>
                        <th className="pb-3 text-right pr-2">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {keys
                        .filter(
                          (k) => !k.key_prefix?.startsWith('ag_refresh_') && !k.name?.toLowerCase().includes('refresh token')
                        )
                        .map((k) => (
                        <tr key={k.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 pl-2 font-bold text-slate-800 flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            {k.name}
                          </td>
                          <td className="py-3 font-mono text-xs text-slate-600">
                            {k.key_prefix}
                          </td>
                          <td className="py-3">
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                              {k.domain_scope === 'all' ? 'Writer & Seller' : 'Khusus Writer'}
                            </span>
                          </td>
                          <td className="py-3 text-xs text-slate-500">
                            {new Date(k.expires_at).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric'
                            })}
                          </td>
                          <td className="py-3 text-right pr-2">
                            <button
                              onClick={() => handleDeleteKey(k.id, k.name)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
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
            <div className="mt-5 pt-4 border-t border-slate-100 bg-teal-50/50 p-4 rounded-2xl border border-teal-100 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs sm:text-sm text-teal-950 font-bold flex items-center gap-2">
                  <Key className="w-4 h-4 text-teal-600" />
                  <span>Token Aktif untuk Konfigurasi & Prompt di Bawah:</span>
                </div>
                <div className="text-[11px] text-teal-700 font-medium">
                  {effectiveTokenString.startsWith('ag_') ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full font-bold">
                      <Check className="w-3 h-3" /> Token Siap Digunakan
                    </span>
                  ) : (
                    <span className="text-slate-500">
                      Menggunakan placeholder default [MASUKKAN_TOKEN_MCP_ANDA]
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
                    placeholder="Tempel token Anda di sini (contoh: ag_writer_... atau ag_admin_...)"
                    className="w-full text-xs sm:text-sm font-mono pl-3.5 pr-20 py-2.5 rounded-xl border border-teal-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 text-slate-800 bg-white shadow-2xs"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowTokenText(!showTokenText)}
                      className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg transition-colors cursor-pointer"
                      title={showTokenText ? 'Sembunyikan Token' : 'Lihat Token'}
                    >
                      {showTokenText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    {customTokenInput && (
                      <button
                        type="button"
                        onClick={() => handleCopy(customTokenInput, 'token_bar_copy')}
                        className="p-1.5 text-teal-600 hover:text-teal-700 rounded-lg transition-colors cursor-pointer"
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
                    className="px-3 py-2.5 text-xs text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors font-semibold cursor-pointer border border-slate-200"
                  >
                    Reset
                  </button>
                )}
              </div>

              <p className="text-[11px] text-teal-800/80 leading-relaxed">
                💡 <strong>Tips:</strong> Jika Anda baru membuat token atau menyimpannya di catatan aman, tempelkan token tersebut di atas. Seluruh berkas konfigurasi (<code className="bg-white/80 px-1 py-0.5 rounded text-teal-900 font-mono text-[10px]">claude_desktop_config.json</code>) serta seluruh teks prompt skill di bawah akan otomatis terisi dengan token Anda secara langsung!
              </p>
            </div>
          </div>

          {/* =========================================================================
              PANDUAN INTEGRASI CEPAT ASISTEN AI (3 LANGKAH PRAKTIS)
              ========================================================================= */}
          <div className="bg-gradient-to-br from-teal-50 via-white to-slate-50 rounded-2xl border border-teal-200/80 shadow-2xs overflow-hidden">
            <div 
              onClick={() => setIsGuideOpen(!isGuideOpen)}
              className="p-5 flex items-center justify-between cursor-pointer select-none hover:bg-teal-50/40 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                  <Compass className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 font-sans">
                      Panduan Integrasi Cepat Asisten AI
                    </h2>
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 tracking-wider">
                      3 Langkah Praktis
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Langkah mudah menghubungkan asisten AI ke akun Anda untuk penulisan naskah artikel berkualitas standar Klub 85+.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-teal-700 bg-teal-100/60 hover:bg-teal-100 px-3 py-1.5 rounded-xl transition-colors">
                <span>{isGuideOpen ? 'Sembunyikan Panduan' : 'Buka Panduan Lengkap'}</span>
                {isGuideOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </div>
            </div>

            {isGuideOpen && (
              <div className="px-5 pb-6 pt-2 border-t border-teal-100 space-y-6">
                {/* 3 Step Visual Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Step 1 */}
                  <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-2.5 relative">
                    <div className="flex items-center justify-between">
                      <span className="w-7 h-7 rounded-lg bg-teal-600 text-white text-xs font-extrabold flex items-center justify-center">
                        1
                      </span>
                      <span className="text-[11px] font-bold text-teal-600 uppercase tracking-wider">
                        Langkah Pertama
                      </span>
                    </div>
                    <h3 className="font-bold text-sm text-slate-900">
                      Buat Kunci Akses (Token MCP)
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Klik tombol <strong>"Buat Token Baru"</strong> pada tabel di bawah. Beri nama (misal: <em>"Asisten Redaksi Saya"</em>) lalu salin kode token rahasia yang muncul. Kunci ini digunakan agar asisten AI dapat mengenali akun Anda dengan aman.
                    </p>
                  </div>

                  {/* Step 2 */}
                  <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-2.5 relative">
                    <div className="flex items-center justify-between">
                      <span className="w-7 h-7 rounded-lg bg-teal-600 text-white text-xs font-extrabold flex items-center justify-center">
                        2
                      </span>
                      <span className="text-[11px] font-bold text-teal-600 uppercase tracking-wider">
                        Langkah Kedua
                      </span>
                    </div>
                    <h3 className="font-bold text-sm text-slate-900">
                      Pilih Jalur Asisten AI Anda
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Pilih platform yang sesuai dengan kenyamanan alur kerja Anda:
                      <br />
                      <strong>A. Jalur Obrolan Web:</strong> Gunakan tab <em>Prompt Universal</em> di ChatGPT atau Claude.ai.
                      <br />
                      <strong>B. Aplikasi Desktop:</strong> Gunakan Claude Desktop untuk integrasi tombol tools langsung di komputer.
                      <br />
                      <strong>C. Agen Mandiri (Agentic):</strong> Gunakan Hermes Agent atau OpenClaw untuk riset & penulisan otomatis.
                    </p>
                  </div>

                  {/* Step 3 */}
                  <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-2.5 relative">
                    <div className="flex items-center justify-between">
                      <span className="w-7 h-7 rounded-lg bg-teal-600 text-white text-xs font-extrabold flex items-center justify-center">
                        3
                      </span>
                      <span className="text-[11px] font-bold text-teal-600 uppercase tracking-wider">
                        Langkah Ketiga
                      </span>
                    </div>
                    <h3 className="font-bold text-sm text-slate-900">
                      Lihat & Tinjau Draf Otomatis
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Perintahkan AI menyusun naskah yang Anda butuhkan. Naskah artikel berkualitas tinggi (standar Klub 85+) akan langsung tersimpan di akun Anda dan siap Anda tinjau pada tab <strong>Draf Artikel</strong>.
                    </p>
                  </div>
                </div>

                {/* Perbandingan Jalur Integrasi */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
                  <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                    <Layers className="w-4 h-4 text-teal-600" />
                    <span>Pilihan Jalur Integrasi Sesuai Kebutuhan Anda</span>
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 space-y-1.5">
                      <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        Jalur Web Chatbot (Instan & Praktis)
                      </div>
                      <p className="text-emerald-900/80 leading-relaxed">
                        Pilihan paling praktis tanpa perlu mengatur berkas tambahan. Cukup buka ChatGPT atau Claude.ai di peramban, lalu salin instruksi dari tab <strong>"Prompt Universal"</strong> ke ruang obrolan baru.
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/80 space-y-1.5">
                      <div className="font-bold text-blue-950 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-blue-500" />
                        Jalur Aplikasi Desktop (Alur Kerja Terpadu)
                      </div>
                      <p className="text-blue-900/80 leading-relaxed">
                        Cocok bagi pengguna <strong>Claude Desktop</strong>. Asisten AI dapat mengeksekusi tools pemeriksaan SEO & GEO secara interaktif langsung dari aplikasi komputer Anda.
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-200/80 space-y-1.5">
                      <div className="font-bold text-purple-950 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-purple-500" />
                        Jalur AI Agentic Otonom (Hermes & OpenClaw)
                      </div>
                      <p className="text-purple-900/80 leading-relaxed">
                        Cocok bagi pengguna yang menjalankan asisten mandiri seperti <strong>Hermes Agent</strong> atau <strong>OpenClaw</strong> untuk riset materi edukasi, evaluasi Klub 85+, dan penyusunan draf artikel terencana.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Accordion FAQ Integrasi */}
                <div className="space-y-2 pt-1">
                  <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <HelpCircle className="w-4 h-4 text-teal-600" />
                    <span>Pertanyaan Umum Seputar Integrasi (FAQ)</span>
                  </h3>

                  <div className="space-y-2">
                    {[
                      {
                        q: 'Bagaimana cara menggunakan asisten AI tanpa perlu mengatur berkas konfigurasi?',
                        a: 'Sangat mudah! Anda cukup memilih tab "Prompt Universal", salin seluruh isi teks prompt, lalu tempelkan ke kolom obrolan baru di ChatGPT atau Claude.ai di peramban (browser) Anda. Asisten AI akan otomatis mengenali identitas Anda dan langsung membantu menyusun artikel sesuai SOP redaksi.'
                      },
                      {
                        q: 'Apakah artikel yang dibuat oleh AI akan langsung terbit (publish) di website?',
                        a: 'Tidak pernah. Demi menjaga kredibilitas, etika, dan mutu konten, seluruh naskah yang dibuat oleh AI melalui MCP otomatis dikunci pada status "draf". Hanya Anda dan kurator redaksi yang berhak meninjau, menyunting, dan mengajukannya untuk diterbitkan.'
                      },
                      {
                        q: 'Apa itu "Klub 85+" yang sering disebutkan?',
                        a: 'Klub 85+ adalah standar mutu redaksi Asisten Guru di mana artikel harus memiliki Skor SEO minimal 85 dan Skor GEO (Generative Engine Optimization) minimal 85. Dengan standar ini, artikel Anda mudah ditemukan di Google dan direferensikan oleh mesin pencari AI.'
                      },
                      {
                        q: 'Bagaimana jika masa berlaku token saya habis (kedaluwarsa)?',
                        a: 'Demi alasan keamanan, setiap token memiliki masa aktif (misal 30 hari). Jika kedaluwarsa, Anda cukup membuat token baru di tabel di bawah, lalu perbarui token tersebut di aplikasi atau prompt AI Anda.'
                      }
                    ].map((faq, idx) => (
                      <div key={idx} className="border border-slate-200 rounded-xl bg-white overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setActiveFaq(activeFaq === idx ? null : idx)}
                          className="w-full text-left p-3.5 text-xs sm:text-sm font-bold text-slate-800 flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <span>{faq.q}</span>
                          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${activeFaq === idx ? 'rotate-180' : ''}`} />
                        </button>
                        {activeFaq === idx && (
                          <div className="p-3.5 pt-0 text-xs text-slate-600 leading-relaxed border-t border-slate-100 bg-slate-50/50">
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
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900 font-sans flex items-center gap-2">
                <Terminal className="w-5 h-5 text-teal-600" />
                <span>Pilih Klien / AI Agent Anda</span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Pilih aplikasi AI yang ingin Anda sambungkan untuk melihat panduan setup dan konfigurasi siap tempel.
              </p>
            </div>

            {/* Platform Tab Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 gap-2 bg-slate-100 p-1.5 rounded-2xl">
              <button
                onClick={() => setActivePlatform('claude')}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activePlatform === 'claude'
                    ? 'bg-white text-teal-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>Claude Desktop</span>
              </button>
              <button
                onClick={() => setActivePlatform('chatgpt')}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activePlatform === 'chatgpt'
                    ? 'bg-white text-teal-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>ChatGPT / OpenAI</span>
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
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-teal-700 bg-teal-50 hover:bg-teal-100'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Prompt Universal</span>
              </button>
            </div>

            {/* Platform Content 1: Claude */}
            {activePlatform === 'claude' && (
              <div className="space-y-4 pt-2">
                <div className="text-sm text-slate-700 space-y-2">
                  <p className="font-semibold text-slate-900">
                    Langkah Integrasi Claude Desktop:
                  </p>
                  <ol className="list-decimal pl-5 space-y-1 text-xs sm:text-sm text-slate-600 leading-relaxed">
                    <li>Buka berkas konfigurasi Claude Desktop di komputer Anda:
                      <ul className="list-disc pl-4 mt-1 font-mono text-xs text-slate-500">
                        <li><strong>Windows:</strong> <code className="bg-slate-100 px-1 py-0.5 rounded text-slate-800">%APPDATA%\Claude\claude_desktop_config.json</code></li>
                        <li><strong>macOS:</strong> <code className="bg-slate-100 px-1 py-0.5 rounded text-slate-800">~/Library/Application Support/Claude/claude_desktop_config.json</code></li>
                      </ul>
                    </li>
                    <li>Tambahkan konfigurasi server MCP di bawah ini ke dalam blok <code className="bg-slate-100 px-1 py-0.5 rounded">mcpServers</code>.</li>
                    <li>Simpan berkas dan mulai ulang (restart) aplikasi Claude Desktop.</li>
                  </ol>
                </div>

                <div className="relative">
                  <div className="flex items-center justify-between px-4 py-2 bg-slate-800 text-slate-300 rounded-t-xl text-xs font-mono">
                    <span>claude_desktop_config.json</span>
                    <button
                      onClick={() => handleCopy(claudeDesktopConfig, 'claude_config')}
                      className="inline-flex items-center gap-1.5 text-xs text-teal-400 hover:text-teal-300 cursor-pointer font-sans font-bold"
                    >
                      {copiedKeyId === 'claude_config' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKeyId === 'claude_config' ? 'Tersalin!' : 'Salin JSON'}</span>
                    </button>
                  </div>
                  <pre className="bg-slate-900 text-teal-300 p-4 rounded-b-xl text-xs sm:text-sm font-mono overflow-x-auto leading-relaxed border border-slate-800">
                    {claudeDesktopConfig}
                  </pre>
                </div>

                {/* Claude Code CLI tip */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-600">
                  <span className="font-bold text-slate-800 block mb-1">
                    💡 Pengguna Claude Code CLI di Terminal:
                  </span>
                  <div className="flex items-center justify-between gap-2 bg-slate-900 text-emerald-300 p-2.5 rounded-lg font-mono text-xs overflow-x-auto">
                    <code>
                      claude mcp add asisten-guru-writer {mcpEndpointUrl} --header "Authorization: Bearer {effectiveTokenString}"
                    </code>
                    <button
                      onClick={() =>
                        handleCopy(
                          `claude mcp add asisten-guru-writer ${mcpEndpointUrl} --header "Authorization: Bearer ${effectiveTokenString}"`,
                          'claude_cli'
                        )
                      }
                      className="text-slate-300 hover:text-white shrink-0 cursor-pointer p-1"
                      title="Salin Perintah CLI"
                    >
                      {copiedKeyId === 'claude_cli' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>
            )}


            {/* Platform Content 3: Agentic (Hermes & OpenClaw) */}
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
                        Server MCP Asisten Guru menggunakan standar resmi <strong>Streamable HTTP / JSON-RPC</strong> yang kompatibel secara <em>native</em> dengan asisten otonom seperti <strong>Hermes Agent (Nous Research)</strong> dan <strong>OpenClaw</strong>. Asisten dapat menjalankan langkah-langkah terencana untuk membaca SOP, menganalisis skor SEO/GEO, hingga menyusun draf artikel secara mandiri.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Sub-tabs Agentic: Hermes vs OpenClaw */}
                <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
                  <button
                    type="button"
                    onClick={() => setActiveAgenticTool('hermes')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      activeAgenticTool === 'hermes'
                        ? 'bg-purple-600 text-white shadow-2xs'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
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
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    OpenClaw (Gateway / JSON)
                  </button>
                </div>

                {/* Sub-content: Hermes */}
                {activeAgenticTool === 'hermes' && (
                  <div className="space-y-4">
                    <div className="text-xs sm:text-sm text-slate-700 space-y-2">
                      <p className="font-semibold text-slate-900">
                        Cara Menghubungkan ke Hermes Agent:
                      </p>
                      <ol className="list-decimal pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                        <li>
                          <strong>Metode 1 (Satu Baris CLI):</strong> Jalankan perintah CLI Hermes di terminal Anda untuk mendaftarkan remote HTTP MCP server kami:
                        </li>
                      </ol>
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-slate-900 text-emerald-300 p-3 rounded-xl font-mono text-xs overflow-x-auto border border-slate-800">
                      <code>{hermesCliCommand}</code>
                      <button
                        onClick={() => handleCopy(hermesCliCommand, 'hermes_cli')}
                        className="text-slate-300 hover:text-white shrink-0 cursor-pointer p-1.5 bg-slate-800 rounded-lg"
                        title="Salin Perintah"
                      >
                        {copiedKeyId === 'hermes_cli' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    <div className="text-xs sm:text-sm text-slate-700 space-y-2 pt-2">
                      <ol start={2} className="list-decimal pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                        <li>
                          <strong>Metode 2 (Berkas Konfigurasi YAML):</strong> Atau tambahkan blok berikut ke dalam berkas <code className="bg-slate-100 px-1 py-0.5 rounded font-mono text-xs text-slate-800">config.yaml</code> atau <code className="bg-slate-100 px-1 py-0.5 rounded font-mono text-xs text-slate-800">hermes.json</code> Anda:
                        </li>
                      </ol>
                    </div>

                    <div className="relative">
                      <div className="flex items-center justify-between px-4 py-2 bg-slate-800 text-slate-300 rounded-t-xl text-xs font-mono">
                        <span>config.yaml</span>
                        <button
                          onClick={() => handleCopy(hermesYamlConfig, 'hermes_yaml')}
                          className="inline-flex items-center gap-1.5 text-xs text-teal-400 hover:text-teal-300 cursor-pointer font-sans font-bold"
                        >
                          {copiedKeyId === 'hermes_yaml' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedKeyId === 'hermes_yaml' ? 'Tersalin!' : 'Salin YAML'}</span>
                        </button>
                      </div>
                      <pre className="bg-slate-900 text-teal-300 p-4 rounded-b-xl text-xs sm:text-sm font-mono overflow-x-auto leading-relaxed border border-slate-800">
                        {hermesYamlConfig}
                      </pre>
                    </div>
                  </div>
                )}

                {/* Sub-content: OpenClaw */}
                {activeAgenticTool === 'openclaw' && (
                  <div className="space-y-4">
                    <div className="text-xs sm:text-sm text-slate-700 space-y-2">
                      <p className="font-semibold text-slate-900">
                        Langkah Integrasi OpenClaw (TypeScript / Node.js Runtime):
                      </p>
                      <ol className="list-decimal pl-5 space-y-1 text-xs sm:text-sm text-slate-600 leading-relaxed">
                        <li>Buka berkas konfigurasi <code className="bg-slate-100 px-1 py-0.5 rounded text-slate-800 font-mono">openclaw.json</code> atau pengaturan MCP client pada Gateway OpenClaw Anda.</li>
                        <li>Sematkan blok konfigurasi remote HTTP berikut ke dalam <code className="bg-slate-100 px-1 py-0.5 rounded font-mono">mcpServers</code>.</li>
                        <li>Jalankan agen atau panggil via tools profil. OpenClaw akan mengenali seluruh tools penulisan dan evaluasi Klub 85+.</li>
                      </ol>
                    </div>

                    <div className="relative">
                      <div className="flex items-center justify-between px-4 py-2 bg-slate-800 text-slate-300 rounded-t-xl text-xs font-mono">
                        <span>openclaw.json</span>
                        <button
                          onClick={() => handleCopy(openClawConfig, 'openclaw_config')}
                          className="inline-flex items-center gap-1.5 text-xs text-teal-400 hover:text-teal-300 cursor-pointer font-sans font-bold"
                        >
                          {copiedKeyId === 'openclaw_config' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedKeyId === 'openclaw_config' ? 'Tersalin!' : 'Salin JSON'}</span>
                        </button>
                      </div>
                      <pre className="bg-slate-900 text-teal-300 p-4 rounded-b-xl text-xs sm:text-sm font-mono overflow-x-auto leading-relaxed border border-slate-800">
                        {openClawConfig}
                      </pre>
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
                        <h3 className="font-bold text-base sm:text-lg text-slate-900">
                          Hubungkan via "Add custom MCP server" di ChatGPT
                        </h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Metode resmi tercepat &amp; langsung terhubung secara native ke server CMS Asisten Guru.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 bg-white rounded-xl border border-teal-200/90 shadow-2xs space-y-4">
                    <div className="flex items-start gap-2.5 text-xs text-slate-800">
                      <span className="w-5 h-5 rounded-full bg-teal-600 text-white flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5">1</span>
                      <p className="leading-relaxed">
                        Di ChatGPT Web, buka menu <strong>Plugins</strong> &rarr; klik tombol <strong>Add custom MCP server</strong> (atau melalui menu <em>Settings &gt; Connected apps &gt; Add custom MCP server</em>).
                      </p>
                    </div>

                    {/* Formulir visual yang sama persis dengan modal ChatGPT */}
                    <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-4 space-y-3.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <Bot className="w-3.5 h-3.5 text-teal-600" />
                        <span>Isi Formulir Pop-up "Add custom MCP server" di ChatGPT:</span>
                      </div>

                      {/* Field: Name */}
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Name <span className="text-rose-500 font-normal">*Wajib</span>
                        </label>
                        <div className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-300">
                          <code className="font-mono text-xs font-bold text-teal-900">asisten-guru-writer</code>
                          <button
                            type="button"
                            onClick={() => handleCopy('asisten-guru-writer', 'name_val')}
                            className="text-[11px] text-teal-700 hover:text-teal-800 font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {copiedKeyId === 'name_val' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedKeyId === 'name_val' ? 'Tersalin' : 'Salin Nama'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Field: Description */}
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Description <span className="text-slate-400 font-normal">(Opsional)</span>
                        </label>
                        <div className="bg-white px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-600">
                          Asisten Penulis Konten SEO CMS Asisten Guru
                        </div>
                      </div>

                      {/* Field: Connection */}
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Connection <span className="text-rose-500 font-normal">*Pilih tab Server URL</span>
                        </label>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="px-2.5 py-1 rounded bg-teal-600 text-white text-[11px] font-bold shadow-2xs">
                            Server URL
                          </span>
                          <span className="px-2.5 py-1 rounded bg-slate-200 text-slate-400 text-[11px] line-through">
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
                        <p className="text-[11px] text-slate-700 leading-relaxed">
                          Pilih opsi <strong>OAuth</strong>. <strong>TIDAK PERLU memasukkan Header atau Bearer Token manual</strong>. ChatGPT akan mengenali server otentikasi SSO Asisten Guru secara otomatis.
                        </p>
                      </div>

                      {/* Field: Confirmation Checkbox */}
                      <div className="bg-white p-3 rounded-lg border border-slate-200 text-xs text-slate-700">
                        <div className="flex items-start gap-2">
                          <span className="w-4 h-4 rounded border-2 border-teal-600 bg-teal-50 flex items-center justify-center text-teal-700 font-bold text-xs shrink-0 mt-0.5">✓</span>
                          <div>
                            <span className="font-semibold text-slate-800">Centang kotak persetujuan:</span>
                            <p className="text-[11px] text-slate-500 italic mt-0.5">
                              "I understand and want to continue"
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Step 2: Finalize Connection */}
                    <div className="flex items-start gap-2.5 text-xs text-slate-800 pt-1">
                      <span className="w-5 h-5 rounded-full bg-teal-600 text-white flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5">2</span>
                      <div className="space-y-1">
                        <p className="leading-relaxed">
                          Klik tombol <strong>Connect</strong> atau <strong>Add server</strong> di bagian bawah pop-up ChatGPT.
                        </p>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          Jendela SSO Asisten Guru akan terbuka otomatis untuk otorisasi sekali klik. Setelah login dan klik Izinkan, MCP server Asisten Guru langsung aktif dan siap digunakan menulis artikel SEO di ChatGPT!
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
                        <h4 className="font-bold text-sm text-slate-900">
                          Metode 2: Unduh Paket Plugin Portabel (.ZIP)
                        </h4>
                        <p className="text-xs text-slate-500 mt-0.5">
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
                      <span>Unduh asisten-guru-seo.zip</span>
                    </button>
                  </div>
                </div>

                {/* Alternatif: Custom GPT Actions di GPT Builder */}
                <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
                  <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                    <Code2 className="w-4 h-4 text-slate-600" />
                    <span>Metode 3: GPT Builder Khusus (Custom GPT Actions)</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Khusus jika Anda sedang merancang Custom GPT sendiri di <a href="https://chatgpt.com/gpts/editor" target="_blank" rel="noopener noreferrer" className="text-teal-700 font-bold underline">GPT Builder</a> &rarr; tab <strong>Configure</strong> &rarr; <strong>Create new action</strong>:
                  </p>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-700 text-[11px]">Import dari URL Schema OpenAPI:</span>
                      <button
                        onClick={() => handleCopy(`${mcpEndpointUrl}/openapi.json`, 'openapi_url')}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-700 hover:text-teal-800 cursor-pointer"
                      >
                        {copiedKeyId === 'openapi_url' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedKeyId === 'openapi_url' ? 'Tersalin!' : 'Salin URL Schema'}</span>
                      </button>
                    </div>
                    <code className="bg-white px-2 py-1 rounded border border-slate-300 font-mono text-teal-900 text-[11px] block break-all">
                      {mcpEndpointUrl}/openapi.json
                    </code>
                    <p className="text-[11px] text-slate-500">
                      Authentication: Pilih <strong>API Key</strong> &rarr; Type: <strong>Bearer</strong> &rarr; masukkan token MCP Anda.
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
                      Salin prompt global ini ke AI Agent pilihan Anda. AI akan otomatis mendeteksi lingkungan kliennya, memandu proses koneksi ke <code className="bg-white/80 px-1 py-0.5 rounded font-mono text-[11px]">{mcpEndpointUrl}</code> beserta skill Klub 85+, memverifikasi sesi akun Anda, dan menutup dengan ringkasan langkah berikutnya.
                    </div>
                  </div>
                </div>

                <div className="relative">
                  <div className="flex items-center justify-between px-4 py-2.5 bg-slate-800 text-slate-200 rounded-t-xl text-xs">
                    <span className="font-bold flex items-center gap-1.5">
                      <Bot className="w-4 h-4 text-teal-400" />
                      <span>Prompt Operasional Asisten Redaksi</span>
                    </span>
                    <button
                      onClick={() => handleCopy(universalMasterLoginPrompt, 'master_prompt')}
                      className="inline-flex items-center gap-1.5 px-3 py-1 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-bold cursor-pointer transition-colors"
                    >
                      {copiedKeyId === 'master_prompt' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKeyId === 'master_prompt' ? 'Tersalin!' : 'Salin Perintah Prompt'}</span>
                    </button>
                  </div>
                  <textarea
                    readOnly
                    value={universalMasterLoginPrompt}
                    rows={18}
                    className="w-full bg-slate-900 text-teal-200 p-4 rounded-b-xl text-xs sm:text-sm font-mono leading-relaxed border border-slate-800 focus:outline-hidden resize-none"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 2: PROMPT SKILL SIAP PAKAI (SOP & CEKLIS SEO/GEO KLUB 85+)
          ========================================================================= */}
      {activeMainTab === 'prompt_skills' && (
        <div className="space-y-6">
          {/* Interactive Customizer Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-slate-900 font-bold font-sans">
                <Sliders className="w-4 h-4 text-teal-600" />
                <span>Kustomisasi Parameter Prompt (Live Update)</span>
              </div>
              <span className="text-xs text-slate-400">
                Ubah isian di bawah, maka teks prompt di kartu akan diperbarui secara otomatis!
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Topik / Judul Rencana
                </label>
                <input
                  type="text"
                  value={customTopic}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  className="w-full text-xs sm:text-sm px-3 py-2 rounded-xl border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 text-slate-800 bg-white"
                  placeholder="Contoh: Panduan PPG Guru Tertentu"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Kata Kunci Utama (Focus Keyword)
                </label>
                <input
                  type="text"
                  value={customKeyword}
                  onChange={(e) => setCustomKeyword(e.target.value)}
                  className="w-full text-xs sm:text-sm px-3 py-2 rounded-xl border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 text-slate-800 bg-white"
                  placeholder="Contoh: ppg guru tertentu 2026"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Kategori Edukasi
                </label>
                <input
                  type="text"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  className="w-full text-xs sm:text-sm px-3 py-2 rounded-xl border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 text-slate-800 bg-white"
                  placeholder="Contoh: Sertifikasi Guru"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Target Jumlah Kata Minimal
                </label>
                <input
                  type="number"
                  min={800}
                  step={100}
                  value={customWordCount}
                  onChange={(e) => setCustomWordCount(Number(e.target.value))}
                  className="w-full text-xs sm:text-sm px-3 py-2 rounded-xl border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 text-slate-800 bg-white"
                  placeholder="1200"
                />
              </div>
            </div>
          </div>

          {/* Skill Sub-tabs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              onClick={() => setActiveSkill('master_writer')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                activeSkill === 'master_writer'
                  ? 'bg-teal-900 text-white border-teal-800 shadow-md ring-2 ring-teal-500/30'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-teal-300'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                  activeSkill === 'master_writer' ? 'bg-teal-700 text-teal-100' : 'bg-teal-50 text-teal-700'
                }`}>
                  End-to-End
                </span>
                <Sparkles className="w-4 h-4 text-amber-400" />
              </div>
              <h3 className="font-bold text-sm">Master Redaksi Klub 85+</h3>
              <p className={`text-xs mt-1 ${activeSkill === 'master_writer' ? 'text-teal-200' : 'text-slate-500'}`}>
                Menulis artikel utuh dengan ceklis SEO & GEO lengkap.
              </p>
            </button>

            <button
              onClick={() => setActiveSkill('audit_optimizer')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                activeSkill === 'audit_optimizer'
                  ? 'bg-teal-900 text-white border-teal-800 shadow-md ring-2 ring-teal-500/30'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-teal-300'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                  activeSkill === 'audit_optimizer' ? 'bg-teal-700 text-teal-100' : 'bg-teal-50 text-teal-700'
                }`}>
                  Optimizer
                </span>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              </div>
              <h3 className="font-bold text-sm">Audit & Revisi Naskah</h3>
              <p className={`text-xs mt-1 ${activeSkill === 'audit_optimizer' ? 'text-teal-200' : 'text-slate-500'}`}>
                Bedah naskah yang ada dan tingkatkan skor ke 85+.
              </p>
            </button>

            <button
              onClick={() => setActiveSkill('serp_craft')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                activeSkill === 'serp_craft'
                  ? 'bg-teal-900 text-white border-teal-800 shadow-md ring-2 ring-teal-500/30'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-teal-300'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                  activeSkill === 'serp_craft' ? 'bg-teal-700 text-teal-100' : 'bg-teal-50 text-teal-700'
                }`}>
                  High CTR
                </span>
                <Zap className="w-4 h-4 text-amber-400" />
              </div>
              <h3 className="font-bold text-sm">Judul & Meta CTR</h3>
              <p className={`text-xs mt-1 ${activeSkill === 'serp_craft' ? 'text-teal-200' : 'text-slate-500'}`}>
                5 Judul H1 (35–65 kar) + Meta Description 120–160 kar.
              </p>
            </button>

            <button
              onClick={() => setActiveSkill('education_matrix')}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                activeSkill === 'education_matrix'
                  ? 'bg-teal-900 text-white border-teal-800 shadow-md ring-2 ring-teal-500/30'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-teal-300'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                  activeSkill === 'education_matrix' ? 'bg-teal-700 text-teal-100' : 'bg-teal-50 text-teal-700'
                }`}>
                  GEO K1 & S2
                </span>
                <BookOpen className="w-4 h-4 text-cyan-400" />
              </div>
              <h3 className="font-bold text-sm">Matriks Tabel & Regulasi</h3>
              <p className={`text-xs mt-1 ${activeSkill === 'education_matrix' ? 'text-teal-200' : 'text-slate-500'}`}>
                Data kuantitatif nyata & tabel HTML komparasi rapi.
              </p>
            </button>
          </div>

          {/* Skill Content Display */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
            {activeSkill === 'master_writer' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-teal-600" />
                      <span>Skill 1: Master Redaksi "Klub 85+" (Artikel Lengkap End-to-End)</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Mengarahkan AI untuk menulis naskah tuntas, menyisipkan data kuantitatif K1, sumber resmi .go.id, kutipan pakar, tabel komparasi, dan menguji skor via tool analitik.
                    </p>
                  </div>
                  <button
                    onClick={() => handleCopy(skillMasterWriterPrompt, 'skill_master')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    {copiedKeyId === 'skill_master' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedKeyId === 'skill_master' ? 'Tersalin ke Clipboard!' : 'Salin Prompt Skill'}</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  value={skillMasterWriterPrompt}
                  rows={16}
                  className="w-full bg-slate-900 text-teal-200 p-4 rounded-xl text-xs sm:text-sm font-mono leading-relaxed border border-slate-800 focus:outline-hidden resize-none"
                />
              </div>
            )}

            {activeSkill === 'audit_optimizer' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Skill 2: Audit & Bedah Naskah SEO/GEO (Instant Optimizer)</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Memerintahkan AI untuk membaca draf Anda, menjalankan pengujian via \`analyze_seo_geo\`, dan menulis ulang bagian-bagian yang belum memenuhi Klub 85+.
                    </p>
                  </div>
                  <button
                    onClick={() => handleCopy(skillAuditOptimizerPrompt, 'skill_audit')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    {copiedKeyId === 'skill_audit' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedKeyId === 'skill_audit' ? 'Tersalin ke Clipboard!' : 'Salin Prompt Skill'}</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  value={skillAuditOptimizerPrompt}
                  rows={14}
                  className="w-full bg-slate-900 text-teal-200 p-4 rounded-xl text-xs sm:text-sm font-mono leading-relaxed border border-slate-800 focus:outline-hidden resize-none"
                />
              </div>
            )}

            {activeSkill === 'serp_craft' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <Zap className="w-4 h-4 text-amber-500" />
                      <span>Skill 3: Generator Judul (H1) & Meta Deskripsi High-CTR SERP</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Menghasilkan 5 variasi judul H1 (35–65 karakter, kata kunci di depan) dan 3 meta description persuasif (120–160 karakter).
                    </p>
                  </div>
                  <button
                    onClick={() => handleCopy(skillSerpCraftPrompt, 'skill_serp')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    {copiedKeyId === 'skill_serp' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedKeyId === 'skill_serp' ? 'Tersalin ke Clipboard!' : 'Salin Prompt Skill'}</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  value={skillSerpCraftPrompt}
                  rows={14}
                  className="w-full bg-slate-900 text-teal-200 p-4 rounded-xl text-xs sm:text-sm font-mono leading-relaxed border border-slate-800 focus:outline-hidden resize-none"
                />
              </div>
            )}

            {activeSkill === 'education_matrix' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-cyan-600" />
                      <span>Skill 4: Matriks Data Statistik & Riset Regulasi Pendidikan</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Menggali data kuantitatif pendidikan Indonesia (K1) dan memformatnya menjadi elemen tabel HTML (&lt;table&gt;) rapi yang ramah model bahasa (S2).
                    </p>
                  </div>
                  <button
                    onClick={() => handleCopy(skillEducationMatrixPrompt, 'skill_matrix')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    {copiedKeyId === 'skill_matrix' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedKeyId === 'skill_matrix' ? 'Tersalin ke Clipboard!' : 'Salin Prompt Skill'}</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  value={skillEducationMatrixPrompt}
                  rows={14}
                  className="w-full bg-slate-900 text-teal-200 p-4 rounded-xl text-xs sm:text-sm font-mono leading-relaxed border border-slate-800 focus:outline-hidden resize-none"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Key className="w-5 h-5 text-teal-600" />
                <h3 className="text-base font-bold text-slate-900 font-sans">
                  Buat Token Akses MCP Penulis
                </h3>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateKey} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Token / Penggunaan
                </label>
                <input
                  type="text"
                  required
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  placeholder="Contoh: Claude Desktop Laptop, Hermes Asisten Redaksi"
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 text-slate-800"
                />
                <span className="text-[11px] text-slate-400 mt-1 block">
                  Beri nama yang mudah Anda kenali.
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Masa Berlaku Token
                </label>
                <select
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(Number(e.target.value))}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 text-slate-800 bg-white"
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
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Lingkup Kewenangan (Domain Scope)
                  </label>
                  <select
                    value={selectedScope}
                    onChange={(e) => setSelectedScope(e.target.value as any)}
                    className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 text-slate-800 bg-white"
                  >
                    <option value="writer">Khusus Writer (Draf Artikel Saja)</option>
                    <option value="all">Gabungan (Writer & Seller)</option>
                  </select>
                </div>
              )}

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingKey}
                  className="px-5 py-2 text-xs sm:text-sm font-bold bg-teal-600 hover:bg-teal-700 disabled:bg-slate-200 text-white rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  {isSubmittingKey ? 'Memproses...' : 'Buat Token'}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-lg font-bold text-slate-900 font-sans">
                Token MCP Anda Berhasil Dibuat!
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 max-w-sm mx-auto">
                Salin dan simpan token ini sekarang. Demi alasan keamanan, token ini{' '}
                <strong className="text-rose-600">tidak akan pernah ditampilkan lagi</strong> setelah jendela ini ditutup.
              </p>
            </div>

            <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
                <span>Secret API Key:</span>
                <span className="text-[11px] text-emerald-400 font-bold">Rahasia</span>
              </div>
              <div className="font-mono text-xs sm:text-sm text-emerald-300 break-all select-all bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                {newlyCreatedToken}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                onClick={() => handleCopy(newlyCreatedToken, 'new_token_modal')}
                className="flex-1 py-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                {copiedKeyId === 'new_token_modal' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedKeyId === 'new_token_modal' ? 'Tersalin ke Clipboard!' : 'Salin Token'}</span>
              </button>
              <button
                onClick={() => setIsNewTokenModalOpen(false)}
                className="py-3 px-5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-bold transition-colors cursor-pointer"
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
