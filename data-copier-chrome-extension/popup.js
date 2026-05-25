document.addEventListener('DOMContentLoaded', () => {
    refreshUI();

    document.getElementById('btnPickSource').addEventListener('click', () => triggerPicker('source'));
    document.getElementById('btnPickTarget').addEventListener('click', () => triggerPicker('target'));
    document.getElementById('btnCopy').addEventListener('click', triggerCopy);
    document.getElementById('btnPaste').addEventListener('click', triggerPaste);
    document.getElementById('btnReset').addEventListener('click', resetConfig);
    
    // New Event Listener for Clear Button
    document.getElementById('btnClearClipboard').addEventListener('click', clearClipboard);
});

function refreshUI() {
    // Check Clipboard
    chrome.storage.local.get(['seoData'], (result) => {
        const el = document.getElementById('clipState');
        const btn = document.getElementById('btnClearClipboard');
        
        if (result.seoData && Array.isArray(result.seoData) && result.seoData.length > 0) {
            el.innerText = `${result.seoData.length} Fields Loaded`;
            el.classList.add('loaded');
            el.style.color = ""; // Reset color
            btn.style.display = 'inline-block'; // Show Clear Button
        } else {
            el.innerText = "Empty";
            el.classList.remove('loaded');
            el.style.color = "#d9534f";
            btn.style.display = 'none'; // Hide Clear Button
        }
    });

    // Check Domain Config counts
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        if(!tabs[0]) return;
        const url = new URL(tabs[0].url);
        const domain = url.hostname;

        chrome.storage.local.get(['domainConfigs'], (result) => {
            const config = result.domainConfigs?.[domain];
            const sourceCount = config?.source?.length || 0;
            const targetCount = config?.target?.length || 0;

            document.getElementById('sourceCount').innerText = `${sourceCount} Configured`;
            document.getElementById('targetCount').innerText = `${targetCount} Configured`;
        });
    });
}

// New Function to Clear Data
function clearClipboard() {
    chrome.storage.local.remove('seoData', () => {
        refreshUI();
    });
}

function triggerPicker(mode) {
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        const tabId = tabs[0].id;
        chrome.scripting.executeScript({
            target: {tabId: tabId},
            files: ['content.js']
        }, () => {
            chrome.tabs.sendMessage(tabId, { action: "startPicking", mode: mode });
            window.close();
        });
    });
}

function triggerCopy() {
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        chrome.scripting.executeScript({ target: {tabId: tabs[0].id}, files: ['content.js'] }, () => {
            chrome.tabs.sendMessage(tabs[0].id, { action: "copyData" }, (res) => {
                if(res?.status === 'success') refreshUI();
            });
        });
    });
}

function triggerPaste() {
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        chrome.scripting.executeScript({ target: {tabId: tabs[0].id}, files: ['content.js'] }, () => {
            chrome.tabs.sendMessage(tabs[0].id, { action: "pasteData" }, (res) => {
                if (res?.status === 'success') {
                    // Update UI immediately to show paste success
                    const el = document.getElementById('clipState');
                    el.innerText = `Paste Complete (${res.count} fields)`;
                    el.style.color = "#007bff";
                    // Note: We keep the clear button visible because data is technically still in clipboard
                }
            });
        });
    });
}

function resetConfig() {
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        const domain = new URL(tabs[0].url).hostname;
        chrome.storage.local.get(['domainConfigs'], (result) => {
            let configs = result.domainConfigs || {};
            delete configs[domain];
            chrome.storage.local.set({ domainConfigs: configs }, () => {
                refreshUI();
            });
        });
    });
}