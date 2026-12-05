/** Only our bundled images have variants. Uploaded/remote SQL URLs stay untouched. */
const names = new Set([
  'bruschetta-ca-chua', 'carpaccio-bo', 'cha-gio-hai-san', 'goi-ngo-sen-tom-thit', 'salad-caesar',
  'sup-bi-do-kem', 'sup-ga-ngo-nam', 'sup-hai-san-chua-cay', 'sup-hanh-tay', 'sup-kem-nam',
  'bo-luc-lac', 'ca-hoi-sot-teriyaki', 'com-chien-hai-san', 'mi-xao-gion-hai-san', 'vit-quay-sot-cam',
  'bo-than-sot-tieu', 'ca-tuyet-bo-chanh', 'pasta-kem-nam', 'pasta-tom-ca-chua', 'uc-vit-sot-vang-do',
  'banh-tiramisu', 'kem-chay-vanilla', 'kem-vanilla', 'mochi-matcha', 'panna-cotta-dau',
  'ca-phe-espresso', 'nuoc-ep-cam', 'soda-chanh', 'tra-dao', 'tra-sen',
  'story-hero', 'story-table', 'story-cuisine', 'story-craft',
]);

export function demoImageSources(src: string): string | undefined {
  const name = /^\/images\/demo-images\/([a-z-]+)-1280\.webp$/.exec(src)?.[1];
  if (!name || !names.has(name)) return undefined;
  return [640, 1280].map(width => `/images/demo-images/${name}-${width}.webp ${width}w`).join(', ');
}
