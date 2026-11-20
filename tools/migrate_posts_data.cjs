const { spawnSync } = require('child_process');
const fs = require('fs');

function runD1Query(dbName, sqlQuery) {
  const result = spawnSync('node', [
    './node_modules/wrangler/bin/wrangler.js',
    'd1',
    'execute',
    dbName,
    `--command=${sqlQuery}`,
    '--remote',
    '--json'
  ], { encoding: 'utf8', maxBuffer: 100 * 1024 * 1024 });

  if (result.status !== 0) {
    throw new Error(`D1 query failed:\nSTDOUT: ${result.stdout}\nSTDERR: ${result.stderr}`);
  }

  const output = result.stdout;
  const jsonStart = output.indexOf('[\n  {') !== -1 ? output.indexOf('[\n  {') : output.indexOf('[{');
  if (jsonStart === -1) {
    throw new Error(`Could not find JSON in output:\n${output}`);
  }
  const parsed = JSON.parse(output.substring(jsonStart));
  return parsed[0].results;
}

function escapeSql(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return val;
  if (typeof val === 'boolean') return val ? 1 : 0;
  return "'" + String(val).replace(/'/g, "''") + "'";
}

console.log('--- EXPORT DATA FROM cms-db ---');

// 1. Categories
const categories = runD1Query('cms-db', "SELECT id, slug, name, type, description, target_keywords, color, parent_id, created_at FROM categories WHERE type = 'article' OR type IS NULL");
console.log(`Fetched ${categories.length} categories.`);

// 2. Tags
const tags = runD1Query('cms-db', "SELECT id, slug, name, created_at FROM tags");
console.log(`Fetched ${tags.length} tags.`);

// 3. Posts with author & category snapshot
const postsQuery = `SELECT p.id, p.slug, p.title, p.excerpt, p.content, p.featured_image, p.featured_image_alt, p.featured_image_caption, p.meta_title, p.meta_description, p.focus_keyword, p.secondary_keywords, p.seo_score, p.geo_score, p.geo_original_angle, p.geo_comprehensive, p.word_count, p.reading_time_minutes, p.view_count, p.author_id, p.category_id, p.status, p.curation_notes, p.version, p.published_at, p.created_at, p.updated_at, u.name as author_name, u.avatar_url as author_avatar_url, c.name as category_name, c.slug as category_slug FROM posts p LEFT JOIN users u ON p.author_id = u.id LEFT JOIN categories c ON p.category_id = c.id`;
const posts = runD1Query('cms-db', postsQuery);
console.log(`Fetched ${posts.length} posts.`);

// 4. Post Tags
const postTags = runD1Query('cms-db', "SELECT post_id, tag_id FROM post_tags");
console.log(`Fetched ${postTags.length} post_tags.`);

// Build SQL
let sql = '-- ==============================================================================\n';
sql += '-- SEED DATA MIGRATION: cms-db -> cms_asisten_guru\n';
sql += '-- ==============================================================================\n\n';

// Insert Categories
sql += '-- 1. CATEGORIES\n';
for (const cat of categories) {
  sql += `INSERT OR REPLACE INTO categories (id, slug, name, type, description, target_keywords, color, parent_id, created_at) VALUES (${escapeSql(cat.id)}, ${escapeSql(cat.slug)}, ${escapeSql(cat.name)}, ${escapeSql(cat.type || 'article')}, ${escapeSql(cat.description)}, ${escapeSql(cat.target_keywords)}, ${escapeSql(cat.color)}, ${escapeSql(cat.parent_id)}, ${escapeSql(cat.created_at)});\n`;
}

// Insert Tags
sql += '\n-- 2. TAGS\n';
for (const tag of tags) {
  sql += `INSERT OR REPLACE INTO tags (id, slug, name, created_at) VALUES (${escapeSql(tag.id)}, ${escapeSql(tag.slug)}, ${escapeSql(tag.name)}, ${escapeSql(tag.created_at)});\n`;
}

// Insert Posts (with Chunking to prevent SQLITE_TOOBIG on D1)
sql += '\n-- 3. POSTS (DENORMALIZED WITH CHUNKING)\n';
const CHUNK_SIZE = 25000; // 25KB chunks safe for D1 statement limit

for (const p of posts) {
  let content = p.content || '';
  let firstChunk = content;
  let remainingChunks = [];

  if (content.length > CHUNK_SIZE) {
    firstChunk = content.substring(0, CHUNK_SIZE);
    let offset = CHUNK_SIZE;
    while (offset < content.length) {
      remainingChunks.push(content.substring(offset, offset + CHUNK_SIZE));
      offset += CHUNK_SIZE;
    }
  }

  sql += `INSERT OR REPLACE INTO posts (
    id, slug, title, excerpt, content, featured_image, featured_image_alt, featured_image_caption,
    meta_title, meta_description, focus_keyword, secondary_keywords, seo_score, geo_score,
    geo_original_angle, geo_comprehensive, word_count, reading_time_minutes, view_count,
    author_id, author_name, author_avatar_url, category_id, category_name, category_slug,
    status, curation_notes, version, published_at, created_at, updated_at
  ) VALUES (
    ${escapeSql(p.id)}, ${escapeSql(p.slug)}, ${escapeSql(p.title)}, ${escapeSql(p.excerpt)}, ${escapeSql(firstChunk)},
    ${escapeSql(p.featured_image)}, ${escapeSql(p.featured_image_alt)}, ${escapeSql(p.featured_image_caption)},
    ${escapeSql(p.meta_title)}, ${escapeSql(p.meta_description)}, ${escapeSql(p.focus_keyword)}, ${escapeSql(p.secondary_keywords)},
    ${escapeSql(p.seo_score)}, ${escapeSql(p.geo_score)}, ${escapeSql(p.geo_original_angle || 0)}, ${escapeSql(p.geo_comprehensive || 0)},
    ${escapeSql(p.word_count)}, ${escapeSql(p.reading_time_minutes)}, ${escapeSql(p.view_count || 0)},
    ${escapeSql(p.author_id)}, ${escapeSql(p.author_name)}, ${escapeSql(p.author_avatar_url)},
    ${escapeSql(p.category_id)}, ${escapeSql(p.category_name)}, ${escapeSql(p.category_slug)},
    ${escapeSql(p.status)}, ${escapeSql(p.curation_notes)}, ${escapeSql(p.version || 1)},
    ${escapeSql(p.published_at)}, ${escapeSql(p.created_at)}, ${escapeSql(p.updated_at)}
  );\n`;

  // Append remaining chunks
  for (const chunk of remainingChunks) {
    sql += `UPDATE posts SET content = content || ${escapeSql(chunk)} WHERE id = ${escapeSql(p.id)};\n`;
  }
}

// Insert Post Tags
sql += '\n-- 4. POST_TAGS\n';
for (const pt of postTags) {
  sql += `INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (${escapeSql(pt.post_id)}, ${escapeSql(pt.tag_id)});\n`;
}

// Populate FTS5 Search
sql += '\n-- 5. FULL TEXT SEARCH (FTS5)\n';
sql += 'DELETE FROM posts_search;\n';
sql += 'INSERT INTO posts_search (id, title, content, excerpt) SELECT id, title, content, excerpt FROM posts;\n';

const outputFile = 'migrasi/seed_posts_to_cms_asisten_guru.sql';
fs.writeFileSync(outputFile, sql, 'utf8');
console.log(`\nGenerated migration SQL file: ${outputFile} (${Buffer.byteLength(sql)} bytes).`);
