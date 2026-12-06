// ============================================================
// Content Script - Extracts article text from webpages
// ============================================================

console.log('[Fake News Detector] Content script LOADED on:', window.location.href);

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('[Fake News Detector] Message received:', request.action);
  
  if (request.action === 'grabText') {
    try {
      const text = extractArticleText();
      console.log('[Fake News Detector] Extracted', text.length, 'characters');
      sendResponse({ text: text, success: true });
    } catch (error) {
      console.error('[Fake News Detector] Error:', error);
      sendResponse({ text: '', success: false, error: error.message });
    }
  }
  
  return true; // Keep channel open
});

function extractArticleText() {
  console.log('[Fake News Detector] Starting extraction...');
  
  // Try common article containers
  const selectors = [
    'article',
    '[role="article"]',
    '.article-body',
    '.post-content',
    '.entry-content',
    '.story-body',
    '.article-content',
    '.article__body',
    '.story-content',
    '.post-body',
    'main article',
    'main',
    '#content',
    '.content'
  ];
  
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (el) {
      const text = el.innerText ? el.innerText.trim() : '';
      if (text.length > 200) {
        console.log('[Fake News Detector] Found in:', sel, '(', text.length, 'chars)');
        return text.slice(0, 2000);
      }
    }
  }
  
  // Fallback: all paragraphs
  const paragraphs = Array.from(document.querySelectorAll('p'))
    .map(p => p.innerText ? p.innerText.trim() : '')
    .filter(t => t.length > 30)
    .join(' ')
    .trim();
  
  if (paragraphs.length > 100) {
    console.log('[Fake News Detector] Extracted from paragraphs:', paragraphs.length, 'chars');
    return paragraphs.slice(0, 2000);
  }
  
  // Last resort: all visible text
  const bodyText = document.body.innerText || '';
  if (bodyText.length > 100) {
    console.log('[Fake News Detector] Using body text:', bodyText.length, 'chars');
    return bodyText.slice(0, 2000);
  }
  
  console.log('[Fake News Detector] No text found');
  return '';
}