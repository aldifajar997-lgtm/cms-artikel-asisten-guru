const { spawnSync } = require('child_process');

const tablesToDrop = [
  // Forms
  'form_submissions',
  // Documents
  'document_references',
  'document_permissions',
  'document_facets',
  'documents',
  'document_types',
  // Auth
  'auth_session',
  'auth_password_history',
  'auth_two_factor',
  'auth_verification',
  'auth_api_tokens',
  'auth_tenant_invitation',
  'auth_tenant_member',
  'auth_tenant_team',
  'auth_tenant',
  'auth_account',
  'auth_user'
];

console.log('Dropping legacy tables from cms_asisten_guru...');

for (const tbl of tablesToDrop) {
  const result = spawnSync('node', [
    './node_modules/wrangler/bin/wrangler.js',
    'd1',
    'execute',
    'DB_POSTS',
    `--command=DROP TABLE IF EXISTS ${tbl}`,
    '--remote',
    '--json'
  ], { encoding: 'utf8' });

  if (result.status === 0 && result.stdout.includes('"success": true')) {
    console.log(`[DROPPED] Table: ${tbl}`);
  } else {
    console.log(`[FAILED/ERROR] Table ${tbl}:\n${result.stdout}\n${result.stderr}`);
  }
}

console.log('\n--- VERIFYING REMAINING TABLES IN DB_POSTS ---');
const r = spawnSync('node', [
  './node_modules/wrangler/bin/wrangler.js',
  'd1',
  'execute',
  'DB_POSTS',
  '--command=SELECT name FROM sqlite_master WHERE type="table" ORDER BY name',
  '--remote',
  '--json'
], { encoding: 'utf8' });

const start = r.stdout.indexOf('[{') !== -1 ? r.stdout.indexOf('[{') : r.stdout.indexOf('[\n  {');
if (start !== -1) {
  const tables = JSON.parse(r.stdout.substring(start))[0].results.map(row => row.name);
  console.log('Active tables in cms_asisten_guru:');
  tables.forEach(t => console.log(' - ' + t));
}
