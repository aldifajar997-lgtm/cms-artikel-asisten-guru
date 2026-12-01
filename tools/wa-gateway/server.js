import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import pino from 'pino';
import qrcodeTerminal from 'qrcode-terminal';
import QRCode from 'qrcode';
import fs from 'node:fs';
import path from 'node:path';
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion
} from '@whiskeysockets/baileys';

dotenv.config();

const app = express();

const ALLOWED_GATEWAY_ORIGINS = new Set([
  'https://asisten-guru.id',
  'https://seo.asisten-guru.id',
  'https://mitra.asisten-guru.id',
  'https://asisten-guru.my.id',
  'https://cms.asisten-guru.my.id',
  'https://mitra.asisten-guru.my.id'
]);

app.use(
  cors({
    origin: (origin, callback) => {
      // Permintaan server-to-server dari backend CMS tidak mengirim header Origin browser
      if (!origin) return callback(null, true);
      const normalized = origin.trim().replace(/\/$/, '').toLowerCase();
      if (ALLOWED_GATEWAY_ORIGINS.has(normalized)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key']
  })
);
app.use(express.json());

const PORT = process.env.PORT || 3001;
const API_SECRET = process.env.API_SECRET;
if (!API_SECRET || API_SECRET.length < 16) {
  console.error('API_SECRET wajib diisi (minimal 16 karakter) di file .env');
  process.exit(1);
}

let sock = null;
let connectionState = 'disconnected'; // 'disconnected' | 'waiting_qr' | 'connected'
let loggedInUser = null;
let currentQrDataUrl = null;
let isRevoking = false;

// Logger
const logger = pino({ level: process.env.LOG_LEVEL || 'info' });

// Inisialisasi Baileys WhatsApp Socket
async function connectToWhatsApp() {
  const sessionDir = path.resolve('./auth_session');
  const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
  const { version, isLatest } = await fetchLatestBaileysVersion();
  logger.info(`Menggunakan Baileys versi ${version.join('.')} (terbaru: ${isLatest})`);

  sock = makeWASocket({
    version,
    auth: state,
    printQRInTerminal: false,
    logger: pino({ level: 'silent' })
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      connectionState = 'waiting_qr';
      try {
        currentQrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
      } catch (err) {
        logger.error('Gagal generate QR Data URL:', err);
      }
      console.log('\n======================================================');
      console.log('📌 SCAN QR CODE BERIKUT DENGAN WHATSAPP DI PONSEL ANDA:');
      console.log('======================================================\n');
      qrcodeTerminal.generate(qr, { small: true });
      console.log('\n(Buka WhatsApp > Perangkat Tertaut > Tautkan Perangkat)');
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = !isRevoking && statusCode !== DisconnectReason.loggedOut;
      connectionState = 'disconnected';
      loggedInUser = null;
      logger.warn(`Koneksi WA terputus (status: ${statusCode}). Reconnect: ${shouldReconnect}`);
      if (shouldReconnect) {
        setTimeout(connectToWhatsApp, 5000);
      } else {
        currentQrDataUrl = null;
        logger.warn('Sesi WhatsApp telah berakhir atau logout.');
      }
    } else if (connection === 'open') {
      connectionState = 'connected';
      currentQrDataUrl = null;
      loggedInUser = sock.user?.id || 'Connected';
      console.log('\n✅ WHATSAPP GATEWAY BERHASIL TERHUBUNG DENGAN NOMOR:', loggedInUser);
      console.log(`🚀 Siap melayani pengiriman notifikasi di http://localhost:${PORT}\n`);
    }
  });
}

// Middleware Proteksi API Key
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = (req.headers['x-api-key'] || (authHeader ? authHeader.replace(/^Bearer\s+/i, '') : '')).toString().trim();
  if (!token) {
    return res.status(401).json({ error: 'Akses ditolak: kunci API tidak ditemukan.' });
  }

  const a = Buffer.from(token);
  const b = Buffer.from(API_SECRET);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ error: 'Akses ditolak: kunci API tidak valid.' });
  }

  next();
}

// Format nomor HP Indonesia menjadi format WhatsApp JID (628xxx@s.whatsapp.net)
function formatToJid(phone) {
  if (!phone) return null;
  let cleaned = String(phone).replace(/\D/g, '');
  if (cleaned.startsWith('0')) {
    cleaned = '62' + cleaned.slice(1);
  } else if (!cleaned.startsWith('62')) {
    cleaned = '62' + cleaned;
  }
  return `${cleaned}@s.whatsapp.net`;
}

// 1. Endpoint Cek Status Koneksi Gateway
app.get('/status', requireAuth, (req, res) => {
  res.json({
    status: connectionState,
    phone: loggedInUser ? loggedInUser.split(':')[0] : null,
    qr: currentQrDataUrl,
    timestamp: new Date().toISOString()
  });
});

// 2. Endpoint Revoke / Logout Koneksi WhatsApp
app.post('/revoke', requireAuth, async (req, res) => {
  logger.info('Menerima permintaan pemutusan/revoke sesi WhatsApp...');
  isRevoking = true;
  try {
    if (sock) {
      try {
        await sock.logout();
      } catch (err) {
        logger.warn('Peringatan saat logout sock:', err?.message);
      }
      try {
        sock.end(new Error('Koneksi direvoke oleh admin'));
      } catch (_) {}
    }
    sock = null;
    connectionState = 'disconnected';
    loggedInUser = null;
    currentQrDataUrl = null;

    const sessionDir = path.resolve('./auth_session');
    if (fs.existsSync(sessionDir)) {
      fs.rmSync(sessionDir, { recursive: true, force: true });
      logger.info('Folder auth_session berhasil dibersihkan.');
    }

    isRevoking = false;

    // Restart pembuatan socket agar QR code baru langsung tersedia
    setTimeout(() => {
      connectToWhatsApp().catch(err => {
        logger.error('Gagal menyambung ulang Baileys:', err);
      });
    }, 1500);

    return res.json({
      success: true,
      message: 'Koneksi WhatsApp berhasil diputus. Silakan scan QR code baru.'
    });
  } catch (err) {
    isRevoking = false;
    logger.error('Gagal memutuskan sesi WhatsApp:', err);
    return res.status(500).json({
      error: 'Gagal memutuskan sesi WhatsApp.'
    });
  }
});

// 3. Endpoint Kirim Pesan Notifikasi WhatsApp
app.post(['/send', '/send-message'], requireAuth, async (req, res) => {
  const { phone, message } = req.body;

  if (!phone || !message) {
    return res.status(400).json({ error: 'Nomor telepon dan pesan wajib diisi.' });
  }

  if (connectionState !== 'connected' || !sock) {
    return res.status(503).json({
      error: 'Gateway WhatsApp belum terhubung ke ponsel. Silakan scan QR code di server terlebih dahulu.'
    });
  }

  const jid = formatToJid(phone);
  if (!jid) {
    return res.status(400).json({ error: 'Format nomor telepon tidak valid.' });
  }

  try {
    const result = await sock.sendMessage(jid, { text: message });
    logger.info(`Notifikasi WA terkirim ke ${phone}`);
    return res.json({
      success: true,
      message: 'Notifikasi WhatsApp berhasil dikirim.',
      messageId: result?.key?.id
    });
  } catch (err) {
    logger.error('Gagal mengirim pesan WhatsApp:', err);
    return res.status(500).json({
      error: 'Gagal mengirim pesan WhatsApp ke nomor tujuan.'
    });
  }
});

// Start Server & Sambungkan WA
app.listen(PORT, () => {
  logger.info(`WhatsApp Gateway Server berjalan di port ${PORT}`);
  connectToWhatsApp().catch(err => {
    logger.error('Gagal menginisialisasi Baileys WhatsApp:', err);
  });
});

