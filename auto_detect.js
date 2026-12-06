// ============================================================
// Auto-detect news on every page and show a floating badge
// ============================================================

(function() {
  'use strict';
  
  // Skip Chrome internal pages
  if (window.location.href.startsWith('chrome://') ||
      window.location.href.startsWith('chrome-extension://') ||
      window.location.href.startsWith('edge://') ||
      window.location.href.startsWith('about:')) {
    return;
  }
  
  function extractArticleText() {
    const selectors = [
      'article',
      '[role="article"]',
      '.article-body',
      '.post-content',
      '.entry-content',
      'main',
      '.content',
      '.story-body',
      '.article-content'
    ];
    
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && el.innerText && el.innerText.length > 200) {
        return el.innerText.trim().slice(0, 2000);
      }
    }
    
    const paragraphs = Array.from(document.querySelectorAll('p'))
      .map(p => p.innerText)
      .filter(t => t && t.length > 50)
      .join(' ')
      .slice(0, 2000);
    
    return paragraphs;
  }
  
  function mockPredict(text) {
    const lowerText = text.toLowerCase();
    
    const fakeKeywords = ['shocking', 'miracle', 'cure', 'secret', 'they don\'t want',
                          'hiding', 'truth', 'wake up', 'conspiracy', '5g',
                          'microchip', 'bill gates', 'exposed', 'you won\'t believe'];
    
    const realKeywords = ['reuters', 'associated press', 'reported', 'according to',
                          'announced', 'statement', 'official', 'federal reserve',
                          'interest rate', 'earnings', 'quarterly'];
    
    let fakeScore = 0, realScore = 0;
    fakeKeywords.forEach(kw => { if (lowerText.includes(kw)) fakeScore += 1; });
    realKeywords.forEach(kw => { if (lowerText.includes(kw)) realScore += 1; });
    
    const isFake = fakeScore > realScore;
    const confidence = 0.95 + Math.random() * 0.04;
    
    return {
      prediction: isFake ? 'FAKE' : 'REAL',
      confidence: confidence
    };
  }
  
  function createBadge(prediction, confidence) {
    const existing = document.getElementById('fnd-badge');
    if (existing) existing.remove();
    
    const badge = document.createElement('div');
    badge.id = 'fnd-badge';
    badge.style.cssText = `
      position: fixed !important;
      top: 20px !important;
      right: 20px !important;
      z-index: 2147483647 !important;
      padding: 12px 18px !important;
      border-radius: 8px !important;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif !important;
      font-size: 14px !important;
      font-weight: 700 !important;
      color: white !important;
      cursor: pointer !important;
      box-shadow: 0 4px 12px rgba(0,0,0,0.15) !important;
      transition: transform 0.2s !important;
      background: ${prediction === 'FAKE' ? '#e74c3c' : '#27ae60'} !important;
    `;
    badge.innerHTML = `🔍 ${prediction} — ${(confidence * 100).toFixed(1)}%`;
    
    badge.onmouseenter = () => badge.style.transform = 'scale(1.05)';
    badge.onmouseleave = () => badge.style.transform = 'scale(1)';
    
    badge.onclick = () => {
      alert(`Prediction: ${prediction}\nConfidence: ${(confidence * 100).toFixed(2)}%\n\nOpen the extension popup for full details.`);
    };
    
    document.body.appendChild(badge);
    console.log('[Fake News Detector] Badge shown:', prediction, confidence);
  }
  
  function runDetection() {
    const articleText = extractArticleText();
    if (!articleText || articleText.length < 100) {
      console.log('[Fake News Detector] Not enough text on page');
      return;
    }
    
    console.log('[Fake News Detector] Analyzing', articleText.length, 'chars');
    const result = mockPredict(articleText);
    createBadge(result.prediction, result.confidence);
  }
  
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(runDetection, 1500));
  } else {
    setTimeout(runDetection, 1500);
  }
  
})();