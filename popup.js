// ============================================================
// FINAL WORKING popup.js
// ============================================================

const NGROK_API_URL = "https://fake-news-backend-2-d64e.onrender.com/predict";
const GOOGLE_API_KEY = "AIzaSyAF3AxzSwepea8lDUsCnVy0jPW4nRmXT2Y";

let lastResult = null;
let lastText = '';

async function checkBackendStatus() {
    const statusEl = document.getElementById('statusBackend');
    try {
        const res = await fetch(NGROK_API_URL.replace('/predict', '/health'), { method: 'GET' });
        if (res.ok) {
            statusEl.textContent = "🟢 Connected";
            statusEl.style.color = "#2ecc71";
        } else {
            throw new Error("Not 200");
        }
    } catch (e) {
        statusEl.textContent = "🔴 Disconnected (Waking up...)";
        statusEl.style.color = "#e74c3c";
    }
}

async function realPredict(text) {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 50000); 
        const response = await fetch(NGROK_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: text }),
            signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (!response.ok) return null;
        return await response.json();
    } catch (error) {
        console.error("Backend error:", error);
        return null;
    }
}

async function realFactCheck(query) {
    const url = `https://factchecktools.googleapis.com/v1alpha1/claims:search?query=${encodeURIComponent(query.slice(0, 200))}&key=${GOOGLE_API_KEY}&languageCode=en&pageSize=3`;
    try {
        const response = await fetch(url);
        if (!response.ok) return [];
        const data = await response.json();
        if (!data.claims) return [];
        return data.claims.slice(0, 3).map(claim => {
            const review = claim.claimReview ? claim.claimReview[0] : null;
            if (!review) return null;
            return {
                verdict: review.textualRating || 'Unknown',
                publisher: review.publisher ? review.publisher.name : 'Unknown',
                claim: claim.text || ''
            };
        }).filter(Boolean);
    } catch (error) { return []; }
}

function updateDashboard() {
    chrome.storage.local.get(['scanCount'], (data) => {
        const count = data.scanCount || 0;
        const totalEl = document.getElementById('statusTotalScans');
        if (totalEl) totalEl.textContent = count;
    });
}

function recordScan() {
    chrome.storage.local.get(['scanCount'], (data) => {
        chrome.storage.local.set({ scanCount: (data.scanCount || 0) + 1 });
        updateDashboard();
    });
}

function renderResult(result) {
    lastResult = result;
    lastText = document.getElementById('articleInput').value.trim();

    document.getElementById('predictionBox').className = 'prediction-box ' + result.prediction.toLowerCase();
    document.getElementById('predictionText').textContent = result.prediction;
    document.getElementById('confidenceText').textContent = `Confidence: ${(result.confidence * 100).toFixed(2)}%`;

    const entitiesBox = document.getElementById('entitiesBox');
    entitiesBox.innerHTML = '';
    if (result.entities && result.entities.length > 0) {
        result.entities.forEach(e => {
            const tag = document.createElement('span');
            tag.className = 'entity-tag';
            tag.textContent = `${e.label}: ${e.value}`;
            entitiesBox.appendChild(tag);
        });
    } else {
        entitiesBox.innerHTML = '<span style="color:#95a5a6;font-size:11px">No entities detected</span>';
    }

    const shapBox = document.getElementById('shapBox');
    shapBox.innerHTML = '';
    if (result.shap_words && result.shap_words.length > 0) {
        result.shap_words.forEach(w => {
            const item = document.createElement('div');
            item.className = 'shap-item ' + (w.direction === 'FAKE' ? 'fake' : 'real');
            item.innerHTML = `<span class="shap-word">${w.word}</span><span class="shap-value">${parseFloat(w.value) > 0 ? '+' : ''}${parseFloat(w.value).toFixed(4)} → ${w.direction}</span>`;
            shapBox.appendChild(item);
        });
    }

    const factCheckBox = document.getElementById('factCheckBox');
    factCheckBox.innerHTML = '';
    if (result.fact_checks && result.fact_checks.length > 0) {
        result.fact_checks.forEach(fc => {
            const item = document.createElement('div');
            item.className = 'fact-check-item';
            item.innerHTML = `<div class="fact-check-verdict">Verdict: ${fc.verdict}</div><div class="fact-check-publisher">Source: ${fc.publisher}</div>`;
            factCheckBox.appendChild(item);
        });
    } else {
        factCheckBox.innerHTML = '<span style="color:#95a5a6;font-size:11px">No fact-checks found for this claim</span>';
    }

    document.getElementById('result').classList.remove('hidden');
}

function exportReport() {
    if (!lastResult) { alert('Run an analysis first'); return; }
    const r = lastResult;
    const lines = [
        'FAKE NEWS DETECTION REPORT',
        '--------------------------',
        'Date: ' + new Date().toLocaleString(),
        'Article: ' + lastText.slice(0, 300),
        'Prediction: ' + r.prediction + ' (' + (r.confidence * 100).toFixed(2) + '%)',
        'Entities: ' + (r.entities && r.entities.length ? r.entities.map(e => e.value).join(', ') : 'None'),
        'SHAP: ' + (r.shap_words ? r.shap_words.map(w => `"${w.word}" (${w.direction})`).join('; ') : 'None'),
        'Fact-Checks: ' + (r.fact_checks ? r.fact_checks.map(f => `${f.publisher} (${f.verdict})`).join(', ') : 'None')
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'fake_news_report_' + Date.now() + '.txt';
    a.click();
}

document.addEventListener('DOMContentLoaded', () => {
    updateDashboard();
    checkBackendStatus(); 

    document.getElementById('exportBtn').addEventListener('click', exportReport);
    
    document.getElementById('comparisonBtn').addEventListener('click', () => {
        chrome.tabs.create({ url: chrome.runtime.getURL('comparison.html') });
    });

    document.getElementById('checkBtn').addEventListener('click', async () => {
        const text = document.getElementById('articleInput').value.trim();
        
        // Alert if text box is empty
        if (!text) {
            alert("Please paste a news article or claim before clicking Check News!");
            return;
        }

        const btn = document.getElementById('checkBtn');
        btn.textContent = 'Analyzing...';
        btn.disabled = true;

        try {
            const mlResult = await realPredict(text);
            if (!mlResult) { 
                alert("Could not connect to backend. Server might still be waking up. Please wait 50 seconds and try again."); 
                return; 
            }
            
            mlResult.fact_checks = await realFactCheck(text);
            renderResult(mlResult);
            recordScan();
        } catch (error) {
            console.error('Error:', error);
        } finally {
            btn.textContent = 'Check News';
            btn.disabled = false;
            checkBackendStatus();
        }
    });

    document.getElementById('grabBtn').addEventListener('click', () => {
        chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
            if (!tabs[0] || !tabs[0].id) return;
            chrome.tabs.sendMessage(tabs[0].id, {action: 'grabText'}, (response) => {
                if (chrome.runtime.lastError) {
                    alert('Please refresh the webpage (F5) and try grabbing again.');
                    return;
                }
                if (response && response.text) {
                    document.getElementById('articleInput').value = response.text.slice(0, 2000);
                } else {
                    alert('Could not grab text from page. Try pasting manually.');
                }
            });
        });
    });
});