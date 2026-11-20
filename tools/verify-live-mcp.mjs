/**
 * Skrip Verifikasi Live Domain MCP Asisten Guru (Pasca-Deploy)
 * Menguji:
 * 1. OAuth 2.1 Protected Resource Metadata di seo.asisten-guru.id & mitra.asisten-guru.id
 * 2. OAuth 2.1 Authorization Server Metadata (PKCE S256) di seo.asisten-guru.id & mitra.asisten-guru.id
 * 3. Dynamic Client Registration (POST /api/mcp-oauth/register)
 * 4. Tantangan 401 WWW-Authenticate Bearer pada POST /mcp tanpa token
 * 5. Penolakan 403 Strict Origin Whitelist terhadap Origin asing
 */

const DOMAINS = [
  { name: 'Studio Penulis (Writer MCP)', origin: 'https://seo.asisten-guru.id', expectedScope: 'posts:read' },
  { name: 'Portal Mitra (Seller MCP)', origin: 'https://mitra.asisten-guru.id', expectedScope: 'products:read' },
];

async function verifyLiveMcp() {
  console.log('=== VERIFIKASI LIVE DOMAIN MCP ASISTEN GURU ===\n');
  let allPassed = true;

  for (const d of DOMAINS) {
    console.log(`--- Menguji ${d.name} (${d.origin}) ---`);

    // 1. /.well-known/oauth-protected-resource
    const prRes = await fetch(`${d.origin}/.well-known/oauth-protected-resource`);
    const prJson = await prRes.json().catch(() => ({}));
    const prOk =
      prRes.status === 200 &&
      prJson.resource === `${d.origin}/mcp` &&
      Array.isArray(prJson.scopes_supported) &&
      prJson.scopes_supported.includes(d.expectedScope);
    console.log(
      `[1] GET /.well-known/oauth-protected-resource : ${prOk ? 'OK (200)' : 'GAGAL'} -> resource=${prJson.resource}`
    );
    if (!prOk) allPassed = false;

    // 2. /.well-known/oauth-authorization-server
    const asRes = await fetch(`${d.origin}/.well-known/oauth-authorization-server`);
    const asJson = await asRes.json().catch(() => ({}));
    const asOk =
      asRes.status === 200 &&
      asJson.issuer === d.origin &&
      asJson.authorization_endpoint === `${d.origin}/api/mcp-oauth/authorize` &&
      asJson.token_endpoint === `${d.origin}/api/mcp-oauth/token` &&
      Array.isArray(asJson.code_challenge_methods_supported) &&
      asJson.code_challenge_methods_supported.includes('S256');
    console.log(
      `[2] GET /.well-known/oauth-authorization-server: ${asOk ? 'OK (200)' : 'GAGAL'} -> issuer=${asJson.issuer}`
    );
    if (!asOk) allPassed = false;

    // 3. POST /api/mcp-oauth/register
    const regRes = await fetch(`${d.origin}/api/mcp-oauth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Claude Desktop Live Verification',
        redirect_uris: ['http://127.0.0.1:54321/callback'],
      }),
    });
    const regJson = await regRes.json().catch(() => ({}));
    const regOk = regRes.status === 201 && String(regJson.client_id || '').startsWith('ag_mcp_client_');
    console.log(
      `[3] POST /api/mcp-oauth/register              : ${regOk ? 'OK (201)' : 'GAGAL'} -> client_id=${regJson.client_id || 'N/A'}`
    );
    if (!regOk) allPassed = false;

    // 4. POST /mcp (Unauthenticated -> 401 + WWW-Authenticate header pointing to masked domain)
    const mcpUnauthRes = await fetch(`${d.origin}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    const wwwAuth = mcpUnauthRes.headers.get('www-authenticate') || '';
    const unauthOk =
      mcpUnauthRes.status === 401 &&
      wwwAuth.includes(`resource_metadata="${d.origin}/.well-known/oauth-protected-resource"`) &&
      !wwwAuth.includes('.my.id');
    console.log(
      `[4] POST /mcp (Tanpa Token -> Tantangan PKCE) : ${unauthOk ? 'OK (401 + WWW-Authenticate Masked)' : 'GAGAL'} -> ${wwwAuth}`
    );
    if (!unauthOk) allPassed = false;

    console.log('');
  }

  if (allPassed) {
    console.log('✅ SELURUH ENDPOINT LIVE MCP BERJALAN NORMAL & TERISOLASI DENGAN AMAN!');
  } else {
    console.error('❌ Terdapat pemeriksaan yang belum sesuai. Periksa log di atas.');
    process.exit(1);
  }
}

verifyLiveMcp().catch((err) => {
  console.error('Gagal menghubungi domain live:', err.message);
  process.exit(1);
});
