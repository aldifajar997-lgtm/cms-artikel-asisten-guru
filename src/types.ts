export type Bindings = {
  DB: D1Database
  DB_ANALYTICS?: D1Database
  DB_LOGS?: D1Database
  DB_POSTS?: D1Database
  DB_PRODUCTS?: D1Database
  DB_MEDIA?: D1Database
  DB_TRANSACTIONS?: D1Database
  KV: KVNamespace
  R2: R2Bucket
  JWT_SECRET: string
  SUPER_ADMIN_EMAIL?: string
  SUPER_ADMIN_PASSWORD_HASH?: string
  FRONTEND_URL?: string
  HUB_URL?: string
  BREVO_API_KEY?: string
  ALLOWED_ORIGINS?: string // Daftar origin yang diizinkan, dipisah koma
  TURNSTILE_SECRET?: string
  TURNSTILE_HOSTNAMES?: string
  HUB_PUBLIC_KEY?: string
  HUB_APP_ID?: string
  S2S_INTERNAL_SECRET?: string
  WA_GATEWAY_URL?: string
  WA_GATEWAY_KEY?: string
  MITRA_PORTAL_URL?: string
}

export interface JWTPayload {
  id: string
  email: string
  role: string
  permissions?: string[]
  jti: string
  token_version?: number
}

export type Variables = {
  user: JWTPayload
}
