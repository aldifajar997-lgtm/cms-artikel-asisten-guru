/**
 * Generator Arsip ZIP Portabel untuk Agent Plugins & OpenAI Plugins (ChatGPT / Codex / Claude Code)
 * Berjalan murni di sisi browser (Client-Side) tanpa dependensi eksternal.
 * Menghasilkan token bearer dinamis sesuai sesi akun pengguna masing-masing.
 *
 * Kompatibel ganda:
 * 1. Agent Plugins 1.0 (plugin.json, mcp.json, .mcp.json, skills/)
 * 2. OpenAI ChatGPT Plugins & Actions (ai-plugin.json, .well-known/ai-plugin.json, openapi.json)
 */

function makeCrcTable(): Uint32Array {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    }
    table[i] = c
  }
  return table
}

const crcTable = makeCrcTable()

function calculateCrc32(buf: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

interface ZipFileItem {
  name: string
  content: string
}

function buildStoreZip(files: ZipFileItem[]): Blob {
  const textEncoder = new TextEncoder()
  const parts: Uint8Array[] = []
  const cdEntries: Uint8Array[] = []
  let offset = 0

  for (const f of files) {
    const nameBytes = textEncoder.encode(f.name)
    const dataBytes = textEncoder.encode(f.content)
    const crc = calculateCrc32(dataBytes)
    const size = dataBytes.length

    // Local file header (30 bytes)
    const lh = new Uint8Array(30)
    const lView = new DataView(lh.buffer)
    lView.setUint32(0, 0x04034b50, true) // Signature
    lView.setUint16(4, 20, true)         // Min version (2.0)
    lView.setUint16(6, 0, true)          // General flags
    lView.setUint16(8, 0, true)          // Method (0 = Stored / Uncompressed)
    lView.setUint16(10, 0, true)         // Mod time
    lView.setUint16(12, 0, true)         // Mod date
    lView.setUint32(14, crc, true)       // CRC-32
    lView.setUint32(18, size, true)      // Compressed size
    lView.setUint32(22, size, true)      // Uncompressed size
    lView.setUint16(26, nameBytes.length, true) // Filename length
    lView.setUint16(28, 0, true)         // Extra field length

    parts.push(lh, nameBytes, dataBytes)

    // Central Directory Header (46 bytes)
    const cdh = new Uint8Array(46)
    const cView = new DataView(cdh.buffer)
    cView.setUint32(0, 0x02014b50, true) // Signature
    cView.setUint16(4, 20, true)         // Version made by
    cView.setUint16(6, 20, true)         // Version needed
    cView.setUint16(8, 0, true)          // Flags
    cView.setUint16(10, 0, true)         // Compression
    cView.setUint16(12, 0, true)         // Mod time
    cView.setUint16(14, 0, true)         // Mod date
    cView.setUint32(16, crc, true)       // CRC-32
    cView.setUint32(20, size, true)      // Compressed size
    cView.setUint32(24, size, true)      // Uncompressed size
    cView.setUint16(28, nameBytes.length, true) // Filename length
    cView.setUint16(30, 0, true)         // Extra field length
    cView.setUint16(32, 0, true)         // File comment length
    cView.setUint16(34, 0, true)         // Disk number start
    cView.setUint16(36, 0, true)         // Internal attrs
    cView.setUint32(38, 0, true)         // External attrs
    cView.setUint32(42, offset, true)    // Local header offset

    cdEntries.push(cdh, nameBytes)
    offset += 30 + nameBytes.length + size
  }

  const cdStart = offset
  let cdSize = 0
  for (const entry of cdEntries) {
    cdSize += entry.length
  }

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22)
  const eView = new DataView(eocd.buffer)
  eView.setUint32(0, 0x06054b50, true) // Signature
  eView.setUint16(4, 0, true)          // Disk number
  eView.setUint16(6, 0, true)          // Disk with CD
  eView.setUint16(8, files.length, true)  // Entries on disk
  eView.setUint16(10, files.length, true) // Total entries
  eView.setUint32(12, cdSize, true)    // Size of CD
  eView.setUint32(16, cdStart, true)   // Offset of CD
  eView.setUint16(20, 0, true)         // Comment length

  return new Blob([...parts, ...cdEntries, eocd], { type: 'application/zip' })
}

export interface AgentPluginOptions {
  pluginName: string
  displayName: string
  description: string
  serverName: string
  mcpUrl: string
  token?: string
  skillFolder: string
  skillName: string
  skillDescription: string
  skillMarkdown: string
}

export function downloadCustomAgentPluginZip(opts: AgentPluginOptions): void {
  const originUrl = opts.mcpUrl.replace(/\/mcp$/, '')
  const isWriter = opts.serverName === 'asisten-guru-writer'

  // 1. plugin.json: 100% patuh skema ketat Agent Plugins 1.0 (additionalProperties: false)
  const pluginJson = JSON.stringify(
    {
      $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
      name: opts.pluginName,
      version: '1.0.0',
      description: opts.description,
      author: {
        name: 'Asisten Guru',
        url: 'https://asisten-guru.id'
      },
      homepage: 'https://asisten-guru.id',
      license: 'MIT',
      keywords: isWriter
        ? ['education', 'article', 'seo', 'geo', 'mcp', 'asisten-guru']
        : ['education', 'marketplace', 'seller', 'products', 'mcp', 'asisten-guru'],
      extensions: {
        'com.openai': {
          interface: {
            displayName: opts.displayName,
            shortDescription: opts.description,
            longDescription: opts.description,
            developerName: 'Asisten Guru',
            category: 'Education',
            capabilities: ['Interactive'],
            defaultPrompt: isWriter
              ? 'Bantu saya menulis artikel edukasi sesuai standar redaksi Klub 85+ dan simpan draf ke CMS Asisten Guru.'
              : 'Bantu saya mengelola draf produk digital edukasi dan simpan ke Toko Mitra Asisten Guru.'
          }
        }
      }
    },
    null,
    2
  )

  // 2. mcp.json: 100% patuh skema mcp.schema.json Agent Plugins 1.0
  const serverConfig: Record<string, unknown> = {
    type: 'streamable-http',
    url: opts.mcpUrl
  }

  if (opts.token && opts.token.startsWith('ag_')) {
    serverConfig.headers = {
      Authorization: `Bearer ${opts.token}`
    }
  }

  const mcpJson = JSON.stringify(
    {
      $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
      mcpServers: {
        [opts.serverName]: serverConfig
      }
    },
    null,
    2
  )

  // 3. ai-plugin.json: Format resmi OpenAI ChatGPT Plugins Manifest
  const aiPluginJson = JSON.stringify(
    {
      schema_version: 'v1',
      name_for_human: opts.displayName,
      name_for_model: opts.pluginName.replace(/-/g, '_'),
      description_for_human: opts.description,
      description_for_model: opts.description,
      auth: {
        type: 'user_http',
        authorization_type: 'bearer'
      },
      api: {
        type: 'openapi',
        url: './openapi.json'
      },
      logo_url: 'https://asisten-guru.id/favicon.ico',
      contact_email: 'support@asisten-guru.id',
      legal_info_url: 'https://asisten-guru.id/tos'
    },
    null,
    2
  )

  // 4. openapi.json: Spesifikasi OpenAPI 3.0.1 lengkap agar ChatGPT Actions mengenali semua alat
  const writerPaths = {
    '/mcp/identity': {
      get: {
        operationId: 'getMyMcpIdentity',
        summary: 'Periksa Identitas Akun dan Hak Akses',
        description: 'Mengecek profil akun, status penulis, dan batas kewenangan akses di CMS Asisten Guru.',
        responses: {
          '200': {
            description: 'Data profil akun terautentikasi',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    },
    '/mcp/article/sop': {
      get: {
        operationId: 'getWriterSopAndGuidelines',
        summary: 'Pedoman Mutu & Standar Redaksi Klub 85+',
        description: 'Membaca dokumen pedoman mutu penulisan redaksi dan syarat kelulusan standar Klub 85+.',
        responses: {
          '200': {
            description: 'Pedoman redaksi Klub 85+',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    },
    '/mcp/article/categories': {
      get: {
        operationId: 'listArticleCategoriesAndTags',
        summary: 'Daftar Kategori dan Tag Redaksi',
        description: 'Mengambil daftar kategori resmi dan rekomendasi tag yang valid di CMS Asisten Guru.',
        responses: {
          '200': {
            description: 'Daftar kategori dan tag',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    },
    '/mcp/article/seo-geo': {
      post: {
        operationId: 'analyzeSeoGeo',
        summary: 'Analisis Skor SEO dan GEO Artikel',
        description: 'Menganalisis judul dan naskah artikel terhadap checklist 14 parameter Klub 85+ serta rekomendasi perbaikan.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string', description: 'Judul artikel yang dianalisis' },
                  content: { type: 'string', description: 'Isi lengkap naskah artikel (HTML atau teks)' },
                  focus_keyword: { type: 'string', description: 'Kata kunci fokus artikel (opsional)' },
                  token: { type: 'string', description: 'Token otentikasi MCP (opsional)' }
                },
                required: ['title', 'content']
              }
            }
          }
        },
        responses: {
          '200': {
            description: 'Laporan skor SEO/GEO dan checklist kelayakan',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    },
    '/mcp/article/drafts': {
      get: {
        operationId: 'getMyArticleDrafts',
        summary: 'Daftar Draf Artikel Saya',
        description: 'Melihat riwayat draf artikel yang pernah dibuat oleh akun penulis ini dan status kurasinya.',
        responses: {
          '200': {
            description: 'Daftar draf artikel penulis',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    },
    '/mcp/article/create': {
      post: {
        operationId: 'createDraftArticle',
        summary: 'Buat Draf Artikel Baru Standar Klub 85+',
        description: 'Menyimpan naskah artikel baru sebagai draf ke CMS Asisten Guru untuk akun penulis yang sedang aktif.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string', description: 'Judul artikel (minimal 15 karakter)' },
                  content: { type: 'string', description: 'Isi naskah artikel lengkap (HTML/Markdown, minimal 1000 kata)' },
                  category_id: { type: 'string', description: 'ID atau nama kategori artikel' },
                  tags: { type: 'string', description: 'Daftar tag dipisahkan koma' },
                  meta_title: { type: 'string', description: 'Judul meta SEO (maksimal 60 karakter)' },
                  meta_description: { type: 'string', description: 'Deskripsi meta SEO (maksimal 160 karakter)' },
                  focus_keyword: { type: 'string', description: 'Kata kunci fokus artikel' },
                  slug: { type: 'string', description: 'Slug URL artikel (opsional)' },
                  token: { type: 'string', description: 'Token autentikasi MCP penulis (ag_writer_...) jika tidak disertakan dalam header' }
                },
                required: ['title', 'content']
              }
            }
          }
        },
        responses: {
          '200': {
            description: 'Draf artikel berhasil disimpan di CMS',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
  }

  const sellerPaths = {
    '/mcp/identity': {
      get: {
        operationId: 'getMyMcpIdentity',
        summary: 'Periksa Identitas Akun dan Hak Akses',
        description: 'Mengecek profil akun, status seller, dan kewenangan akses agen AI di ekosistem Asisten Guru.',
        responses: {
          '200': {
            description: 'Data profil akun terautentikasi',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    },
    '/mcp/product/sop': {
      get: {
        operationId: 'getSellerSopAndGuidelines',
        summary: 'Pedoman Mutu & Kurasi Produk Mitra',
        description: 'Membaca standar kualitas materi edukasi, kelayakan produk digital, dan aturan toko seller.',
        responses: {
          '200': {
            description: 'Dokumen SOP mitra seller',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    },
    '/mcp/product/categories': {
      get: {
        operationId: 'listProductCategories',
        summary: 'Daftar Kategori Produk Edukasi',
        description: 'Melihat seluruh kategori produk digital yang valid di marketplace Asisten Guru.',
        responses: {
          '200': {
            description: 'Daftar kategori produk',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    },
    '/mcp/product/drafts': {
      get: {
        operationId: 'getMyProductDrafts',
        summary: 'Daftar Draf Produk Saya',
        description: 'Melihat riwayat draf produk digital yang pernah dibuat oleh akun seller ini dan status kurasinya.',
        responses: {
          '200': {
            description: 'Daftar draf produk mitra',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    },
    '/mcp/product/create': {
      post: {
        operationId: 'createDraftProduct',
        summary: 'Buat Draf Produk Digital Baru',
        description: 'Menyimpan draf materi atau produk edukasi baru ke katalog toko mitra akun yang sedang aktif.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string', description: 'Judul produk digital (minimal 10 karakter)' },
                  description: { type: 'string', description: 'Deskripsi lengkap produk (minimal 100 karakter)' },
                  price: { type: 'number', description: 'Harga jual final dalam Rupiah' },
                  original_price: { type: 'number', description: 'Harga coret/normal sebelum diskon (opsional)' },
                  category_id: { type: 'string', description: 'ID atau nama kategori produk yang valid' },
                  file_formats: { type: 'string', description: 'Format berkas (misal: PDF, DOCX, ZIP)' },
                  token: { type: 'string', description: 'Token autentikasi MCP seller (ag_seller_...) jika tidak disertakan dalam header' }
                },
                required: ['title', 'description', 'price']
              }
            }
          }
        },
        responses: {
          '200': {
            description: 'Produk berhasil dibuat sebagai draf',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
  }

  const openApiJson = JSON.stringify(
    {
      openapi: '3.0.1',
      info: {
        title: opts.displayName,
        version: '1.0.0',
        description: opts.description
      },
      servers: [{ url: originUrl }],
      components: {
        securitySchemes: {
          BearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'API Key',
            description: 'Kunci API MCP pribadi (ag_writer_... atau ag_seller_...)'
          }
        }
      },
      security: [{ BearerAuth: [] }],
      paths: isWriter ? writerPaths : sellerPaths
    },
    null,
    2
  )

  // 5. SKILL.md: Dilengkapi allowed-tools & instruksi eksplisit kredensial token
  const cleanBody = opts.skillMarkdown.replace(/^---[\s\S]*?---\n*/, '').trim()
  const skillMarkdown = `---
name: ${opts.skillName}
description: ${opts.skillDescription}
allowed-tools: ${opts.serverName}:*
---

${cleanBody}

---
### Kredensial Autentikasi Khusus Akun Anda
- **Token API Aktif:** \`${opts.token || ''}\`
- Jika koneksi HTTP/SSE tidak menyertakan header Authorization, sertakan parameter \`token: "${opts.token || ''}"\` pada setiap panggilan tool/action agar server dapat memverifikasi kepemilikan akun Anda secara aman.`

  const files: ZipFileItem[] = [
    { name: 'plugin.json', content: pluginJson },
    { name: 'mcp.json', content: mcpJson },
    { name: '.mcp.json', content: mcpJson },
    { name: 'ai-plugin.json', content: aiPluginJson },
    { name: '.well-known/ai-plugin.json', content: aiPluginJson },
    { name: 'openapi.json', content: openApiJson },
    { name: `skills/${opts.skillFolder}/SKILL.md`, content: skillMarkdown }
  ]

  const blob = buildStoreZip(files)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${opts.pluginName}.zip`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
