const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');

const [filePath, objectKey, contentType] = process.argv.slice(2);
if (!filePath || !objectKey || !contentType) {
  console.error('Usage: node scripts/publish-download.cjs <file> <object-key> <content-type>');
  process.exit(2);
}
const supabaseUrl = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const uploadToken = process.env.DOWNLOAD_UPLOAD_TOKEN;
if (!supabaseUrl || !anonKey || !uploadToken) {
  console.error('Missing SUPABASE_URL, SUPABASE_ANON_KEY or DOWNLOAD_UPLOAD_TOKEN.');
  process.exit(2);
}
const bucket = 'barkalmo-community-downloads';
const absolutePath = path.resolve(filePath);
const bytes = fs.readFileSync(absolutePath);
const supabase = createClient(supabaseUrl, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});
(async () => {
  const signed = await fetch(supabaseUrl + '/functions/v1/community-download-upload', {
    method: 'POST',
    headers: {
      apikey: anonKey,
      authorization: `Bearer ${uploadToken}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ key: objectKey })
  });
  const signedData = await signed.json().catch(() => ({}));
  if (!signed.ok || !signedData.token) {
    throw new Error(signedData.error || `Could not request upload permission (HTTP ${signed.status}).`);
  }
  const { error } = await supabase.storage.from(bucket).uploadToSignedUrl(
    objectKey,
    signedData.token,
    bytes,
    { contentType, cacheControl: '300', upsert: true }
  );
  if (error) throw error;
  console.log(`Published ${objectKey} (${bytes.length} bytes)`);
})().catch(error => {
  console.error('Download publishing failed:', error.message);
  process.exit(1);
});
