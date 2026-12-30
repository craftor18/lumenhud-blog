import assert from 'node:assert/strict';
await import('../ui/lightbox.js');
const { createLightboxState, buildMarkdownSnippet, extractFilename } = globalThis.BlogLightbox;

const items = [
  { src: 'assets/sequencing-workflow.svg', alt: '测序数据处理示意', mdPath: '/images/uploads/sequencing-workflow.svg' },
  { src: 'assets/lumen-avatar.svg', alt: '站点头像', mdPath: '/images/avatar/lumen-avatar.svg' },
  { src: 'assets/lumen-logo.svg', alt: '首页场景图', mdPath: '/images/scenes/lumen-logo.svg' },
];

const lb = createLightboxState();
assert.equal(lb.snapshot.open, false);

// 1. Open and check initial state
assert.equal(lb.openWith(items, 0), true);
assert.equal(lb.snapshot.open, true);
assert.equal(lb.snapshot.index, 0);
assert.equal(lb.snapshot.mode, 'fit');
assert.equal(lb.currentMarkdown(), '![测序数据处理示意](/images/uploads/sequencing-workflow.svg)');

// 2. Fit-to-window dimension calculation
lb.setDimensions(2400, 1600, 1440, 900);
assert.ok(lb.snapshot.fitScale < 1.0 && lb.snapshot.fitScale >= 0.25);
assert.equal(lb.snapshot.zoom, lb.snapshot.fitScale);

// 3. Double-click toggles between fit and 100%
const r1 = lb.toggleFitOr100();
assert.equal(r1.mode, 'custom');
assert.equal(r1.zoom, 1.0);
const r2 = lb.toggleFitOr100();
assert.equal(r2.mode, 'fit');
assert.equal(r2.zoom, lb.snapshot.fitScale);

// 4. Wheel zoom bounds (0.25 .. 5.0)
for (let i = 0; i < 30; i++) lb.zoomBy(1.3);
assert.equal(lb.snapshot.zoom, 5.0);
for (let i = 0; i < 30; i++) lb.zoomBy(0.7);
assert.equal(lb.snapshot.zoom, 0.25);

// 5. Drag pan & reset on next/prev
lb.panBy(120, -45);
assert.equal(lb.snapshot.panX, 120);
assert.equal(lb.snapshot.panY, -45);
lb.next();
assert.equal(lb.snapshot.index, 1);
assert.equal(lb.snapshot.panX, 0);
assert.equal(lb.snapshot.panY, 0);
assert.equal(lb.snapshot.mode, 'fit');
assert.equal(lb.currentMarkdown(), '![站点头像](/images/avatar/lumen-avatar.svg)');

// 6. Wrap-around prev
lb.prev();
assert.equal(lb.snapshot.index, 0);
lb.prev();
assert.equal(lb.snapshot.index, 2);

// 7. Close & filename extraction
lb.close();
assert.equal(lb.snapshot.open, false);
assert.equal(extractFilename('/images/uploads/fig1.png?v=2'), 'fig1.png');
assert.equal(buildMarkdownSnippet({ src: '/images/test.png' }), '![test](/images/test.png)');

console.log('ALL LIGHTBOX UNIT TESTS PASSED (7 assertions groups)');
