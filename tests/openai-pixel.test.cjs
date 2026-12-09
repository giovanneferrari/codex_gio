const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const publicPages = [
  'eventos-proposta/index.html',
  'eventos/index.html',
  'obrigado/index.html',
];

const pixelId = 'YHrjj5orvqsF5Bi99YoiTH';
const sdkUrl = 'https://bzrcdn.openai.com/sdk/oaiq.min.js';

test('OpenAI pixel is installed once on every public page', () => {
  for (const relativePath of publicPages) {
    const html = fs.readFileSync(path.join(root, relativePath), 'utf8');
    assert.equal((html.match(new RegExp(pixelId, 'g')) || []).length, 1, relativePath);
    assert.equal(html.split(sdkUrl).length - 1, 1, relativePath);
    assert.match(html, /oaiq\("init",\{pixelId:"YHrjj5orvqsF5Bi99YoiTH",debug:true\}\)/, relativePath);
  }
});

test('OpenAI pixel stays outside the administrative platform', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /bzrcdn\.openai\.com|YHrjj5orvqsF5Bi99YoiTH/);
});

test('thank-you page loads the conversion version that contains OpenAI lead tracking', () => {
  const html = fs.readFileSync(path.join(root, 'obrigado/index.html'), 'utf8');
  const conversion = fs.readFileSync(path.join(root, 'obrigado/conversion.js'), 'utf8');
  assert.match(html, /conversion\.js\?v=4/);
  assert.match(conversion, /oaiq\('measure', 'lead_created'/);
});
