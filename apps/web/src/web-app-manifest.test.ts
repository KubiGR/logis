import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// What Chrome on Android needs to offer "Install app": a linked manifest with a name, a start URL,
// a standalone display and 192 px and 512 px icons (plus a maskable one for adaptive icons).
const web = join(__dirname, '..');
const publicDir = join(web, 'public');

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

const manifest = JSON.parse(readFileSync(join(publicDir, 'manifest.webmanifest'), 'utf8')) as {
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: string;
  theme_color: string;
  background_color: string;
  icons: ManifestIcon[];
};

/** A PNG's width and height, from its IHDR chunk. */
function pngSize(file: string): [number, number] {
  const bytes = readFileSync(file);
  expect(bytes.subarray(1, 4).toString('ascii'), file).toBe('PNG');
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

describe('web app manifest', () => {
  it('describes an installable, standalone Logis', () => {
    expect(manifest).toMatchObject({
      name: 'Logis',
      short_name: 'Logis',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      theme_color: '#0b1122',
      background_color: '#0b1122',
    });
  });

  it('has 192 and 512 px icons, any and maskable, each matching its PNG', () => {
    const has = (size: string, purpose: string) =>
      manifest.icons.some((icon) => icon.sizes === size && (icon.purpose ?? 'any') === purpose);
    expect(has('192x192', 'any')).toBe(true);
    expect(has('512x512', 'any')).toBe(true);
    expect(has('512x512', 'maskable')).toBe(true);
    for (const icon of manifest.icons) {
      expect(icon.type).toBe('image/png');
      const [width, height] = pngSize(join(publicDir, icon.src));
      expect(`${String(width)}x${String(height)}`, icon.src).toBe(icon.sizes);
    }
  });

  it('is linked from index.html with credentials, as the site sits behind Cloudflare Access', () => {
    const html = readFileSync(join(web, 'index.html'), 'utf8');
    expect(html).toMatch(
      /<link rel="manifest" href="\/manifest\.webmanifest" crossorigin="use-credentials" \/>/,
    );
  });
});
