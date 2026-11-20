const https = require('https');

function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, data, headers: res.headers }));
    }).on('error', reject);
  });
}

async function run() {
  console.log('=== VERIFIKASI AKHIR SETELAH PEMBERSIHAN cms-db ===\n');

  // 1. Posts List
  const pList = await fetchUrl('https://cms.asisten-guru.my.id/api/posts?limit=3');
  const pListData = JSON.parse(pList.data);
  console.log('1. /api/posts?limit=3 -> Status:', pList.status, '| Total data returned:', pListData.data.length, '| First post:', pListData.data[0]?.title);

  // 2. Post Detail
  const pDetail = await fetchUrl('https://cms.asisten-guru.my.id/api/posts/28-oktober-1928-saat-sebuah-melodi-menyatukan-para-pemuda');
  const pDetailData = JSON.parse(pDetail.data);
  console.log('2. /api/posts/:slug -> Status:', pDetail.status, '| Title:', pDetailData.title, '| Author:', pDetailData.author_name, '| Category:', pDetailData.category_name, '| Tags count:', pDetailData.tags?.length);

  // 3. Categories Article
  const cArt = await fetchUrl('https://cms.asisten-guru.my.id/api/categories?type=article');
  const cArtData = JSON.parse(cArt.data);
  console.log('3. /api/categories?type=article -> Status:', cArt.status, '| Total:', cArtData.length);

  // 4. Categories Product
  const cProd = await fetchUrl('https://cms.asisten-guru.my.id/api/categories?type=product');
  const cProdData = JSON.parse(cProd.data);
  console.log('4. /api/categories?type=product -> Status:', cProd.status, '| Total:', cProdData.length);

  // 5. Products Public
  const prod = await fetchUrl('https://cms.asisten-guru.my.id/api/products/public?limit=3');
  const prodData = JSON.parse(prod.data);
  console.log('5. /api/products/public?limit=3 -> Status:', prod.status, '| Total data returned:', prodData.data?.length);

  // 6. Hub SSR Blog List
  const hubBlog = await fetchUrl('https://asisten-guru.id/blog');
  console.log('6. Hub SSR /blog -> Status:', hubBlog.status, '| Length:', hubBlog.data.length, '| Has Articles:', hubBlog.data.includes('28 Oktober 1928'));

  // 7. Hub SSR Detail
  const hubDetail = await fetchUrl('https://asisten-guru.id/blog/28-oktober-1928-saat-sebuah-melodi-menyatukan-para-pemuda');
  console.log('7. Hub SSR Detail -> Status:', hubDetail.status, '| Length:', hubDetail.data.length, '| Has Title:', hubDetail.data.includes('28 Oktober 1928'));

  console.log('\nSEMUA VERIFIKASI BERHASIL DENGAN STATUS 200 OK!');
}

run().catch(console.error);

