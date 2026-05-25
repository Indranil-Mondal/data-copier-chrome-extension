(() => {
    if (window.hasSeoCopierRun) return;
    window.hasSeoCopierRun = true;

    let pickerMode = null; 
    let selectedSelectors = []; 
    let controlPanel = null;
    let highlighter = null;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === "startPicking") {
            pickerMode = request.mode;
            selectedSelectors = []; 
            enablePicker();
        } else if (request.action === "copyData") {
            performCopy(sendResponse);
            return true; 
        } else if (request.action === "pasteData") {
            performPaste(sendResponse);
        }
    });

    // --- PICKER UI & LOGIC ---
    function enablePicker() {
        createControlPanel();
        document.addEventListener('mouseover', handleHover);
        document.addEventListener('click', handleClick, true);
        
        highlighter = document.createElement('div');
        highlighter.style.cssText = "position:absolute; background: rgba(0,123,255,0.2); border: 2px solid #007bff; pointer-events: none; z-index: 2147483646; transition: all 0.1s ease;";
        document.body.appendChild(highlighter);
    }

    function disablePicker() {
        document.removeEventListener('mouseover', handleHover);
        document.removeEventListener('click', handleClick, true);
        if (highlighter) highlighter.remove();
        if (controlPanel) controlPanel.remove();
        highlighter = null;
        controlPanel = null;
    }

    function createControlPanel() {
        controlPanel = document.createElement('div');
        controlPanel.style.cssText = `
            position: fixed; bottom: 20px; right: 20px; 
            background: #222; color: #fff; padding: 15px; 
            border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.3); 
            z-index: 2147483647; font-family: sans-serif; min-width: 200px;
        `;
        controlPanel.innerHTML = `
            <h4 style="margin:0 0 10px 0; color:#4db8ff;">${pickerMode === 'source' ? 'Source' : 'Target'} Recording</h4>
            <div style="margin-bottom:10px; font-size:13px;">Fields Selected: <span id="sc-count" style="font-weight:bold; color:#00ff00;">0</span></div>
            <div style="font-size:11px; color:#aaa; margin-bottom:10px;">Click fields in sequence order.</div>
            <button id="sc-save-btn" style="width:100%; padding:8px; background:#28a745; color:white; border:none; border-radius:4px; cursor:pointer; font-weight:bold;">Done / Save</button>
            <button id="sc-cancel-btn" style="width:100%; padding:5px; background:transparent; color:#aaa; border:none; margin-top:5px; cursor:pointer; font-size:11px;">Cancel</button>
        `;
        document.body.appendChild(controlPanel);

        document.getElementById('sc-save-btn').onclick = () => {
            saveConfiguration();
            disablePicker();
            showToast("Configuration Saved!", "#28a745");
        };
        document.getElementById('sc-cancel-btn').onclick = disablePicker;
    }

    function handleHover(e) {
        let target = getTargetElement(e.target);
        if(!target || target === controlPanel || controlPanel.contains(target)) return;

        const rect = target.getBoundingClientRect();
        highlighter.style.width = rect.width + 'px';
        highlighter.style.height = rect.height + 'px';
        highlighter.style.top = (rect.top + window.scrollY) + 'px';
        highlighter.style.left = (rect.left + window.scrollX) + 'px';
    }

    function handleClick(e) {
        if(controlPanel.contains(e.target)) return; 

        e.preventDefault();
        e.stopPropagation();

        let target = getTargetElement(e.target);
        if (!target) return;

        const selector = generateSelector(target);

        const lastSelector = selectedSelectors[selectedSelectors.length - 1];
        if (lastSelector !== selector) {
            selectedSelectors.push(selector);
            updatePanelCount();
            
            target.style.outline = "2px solid #00ff00";
            setTimeout(() => target.style.outline = "", 500);
        }
    }

    function updatePanelCount() {
        const el = document.getElementById('sc-count');
        if(el) el.innerText = selectedSelectors.length;
    }

    // --- ELEMENT DETECTION ---
    function getTargetElement(el) {
        // 1. WordPress Classic Editor (TinyMCE)
        // If clicking toolbar or container, select the main container
        if (el.closest('.mce-tinymce')) {
            return el.closest('.mce-tinymce');
        }
        if (el.closest('#wp-content-wrap')) {
            return el.closest('#wp-content-wrap');
        }

        // 2. AIOSEO / Quill Editors
        if (el.closest('.ql-editor')) return el.closest('.ql-editor'); 
        
        // 3. Standard Inputs
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return el;
        
        // 4. ContentEditable Divs
        let current = el;
        while (current && current !== document.body) {
            if (current.getAttribute('contenteditable') === 'true') return current;
            current = current.parentElement;
        }
        return el;
    }

    function generateSelector(el) {
        if (el.id) return `#${el.id}`;
        
        // TinyMCE Container
        if (el.classList.contains('mce-tinymce')) return '.mce-tinymce';
        if (el.id === 'wp-content-wrap') return '#wp-content-wrap';

        // AIOSEO specific
        if (el.classList.contains('ql-editor')) {
            if (el.closest('.aioseo-editor-single')) return '.aioseo-editor-single .ql-editor';
            if (el.closest('.aioseo-editor-description')) return '.aioseo-editor-description .ql-editor';
        }
        
        if (el.name) return `[name="${el.name}"]`;

        let path = [];
        while (el.nodeType === Node.ELEMENT_NODE) {
            let selector = el.nodeName.toLowerCase();
            if (el.className && typeof el.className === 'string') {
                const classes = Array.from(el.classList).filter(c => !c.match(/active|hover|focus|selected/));
                if(classes.length > 0) selector += "." + classes.join(".");
            }
            path.unshift(selector);
            el = el.parentNode;
        }
        return path.join(" > ");
    }

    // --- CORE LOGIC ---
    function saveConfiguration() {
        const domain = window.location.hostname;
        chrome.storage.local.get(['domainConfigs'], (result) => {
            let configs = result.domainConfigs || {};
            if (!configs[domain]) configs[domain] = {};
            
            configs[domain][pickerMode] = selectedSelectors; 
            chrome.storage.local.set({ domainConfigs: configs });
        });
    }

    function performCopy(sendResponse) {
        const domain = window.location.hostname;
        chrome.storage.local.get(['domainConfigs'], (result) => {
            const selectors = result.domainConfigs?.[domain]?.source;
            if (!selectors || selectors.length === 0) {
                alert("No fields configured. Please record Source fields first.");
                sendResponse({status: 'fail'});
                return;
            }

            let capturedData = [];
            selectors.forEach(sel => {
                const el = document.querySelector(sel);
                if(el) {
                    capturedData.push(getValue(el));
                } else {
                    capturedData.push(null); // Placeholder
                }
            });

            chrome.storage.local.set({ seoData: capturedData }, () => {
                showToast(`Copied ${capturedData.length} fields!`, "#28a745");
                sendResponse({status: 'success'});
            });
        });
    }

    function performPaste(sendResponse) {
        const domain = window.location.hostname;
        chrome.storage.local.get(['domainConfigs', 'seoData'], (result) => {
            const selectors = result.domainConfigs?.[domain]?.target;
            const data = result.seoData;

            if (!selectors || !data) {
                alert("Missing configuration or data.");
                return;
            }

            let pastedCount = 0;
            selectors.forEach((sel, index) => {
                if (index < data.length) {
                    const content = data[index];
                    // Skip if content is null (meaning it was purely dynamic tags or empty)
                    if (content !== null && content !== "__SKIP__") {
                        const el = document.querySelector(sel);
                        if (el) {
                            smartPaste(el, content);
                            pastedCount++;
                        }
                    }
                }
            });
            showToast(`Pasted ${pastedCount} fields!`, "#007bff");
            sendResponse({status: 'success', count: pastedCount});
        });
    }

    // --- VALUE EXTRACTION ---
    function getValue(el) {
        // 1. TinyMCE (WordPress Classic)
        if (el.classList.contains('mce-tinymce') || el.id === 'wp-content-wrap') {
            // Try to find the iframe inside
            const iframe = el.querySelector('iframe');
            if (iframe && iframe.contentDocument && iframe.contentDocument.body) {
                return iframe.contentDocument.body.innerHTML;
            }
        }

        // 2. AIOSEO / ContentEditable
        if (el.isContentEditable) {
            // AIOSEO Tag Handling:
            // If it contains smart tags (mentions), we only want the text, NOT the tag.
            // If it ONLY contains tags, we want to return null (SKIP) so we don't paste blank text.
            if (el.querySelector('.aioseo-tag') || el.querySelector('.mention')) {
                const clone = el.cloneNode(true);
                // Remove all tags/mentions
                clone.querySelectorAll('.aioseo-tag, .mention').forEach(tag => tag.remove());
                const text = clone.innerText.trim();
                return text === "" ? "__SKIP__" : text;
            }
            return el.innerText || el.textContent;
        }

        // 3. Standard Input
        return el.value;
    }

    // --- PASTE LOGIC ---
    function smartPaste(element, text) {
        // 1. TinyMCE (WordPress Classic)
        if (element.classList.contains('mce-tinymce') || element.id === 'wp-content-wrap') {
            const iframe = element.querySelector('iframe');
            if (iframe && iframe.contentDocument && iframe.contentDocument.body) {
                iframe.contentDocument.body.innerHTML = text;
                // Trigger change on the hidden textarea #content to ensure WP saves it
                const textArea = document.getElementById('content');
                if (textArea) {
                    textArea.value = text;
                    textArea.dispatchEvent(new Event('change', { bubbles: true }));
                    textArea.dispatchEvent(new Event('input', { bubbles: true }));
                }
            }
            return;
        }

        element.focus();

        // 2. AIOSEO / ContentEditable
        if (element.isContentEditable) {
            element.innerHTML = '';
            const success = document.execCommand('insertText', false, text);
            if (!success) {
                element.innerText = text;
                element.dispatchEvent(new Event('input', { bubbles: true }));
            }
        } 
        // 3. Standard Input
        else {
            const lastValue = element.value;
            element.value = text;
            const tracker = element._valueTracker;
            if (tracker) tracker.setValue(lastValue);
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
        }
        element.blur();
    }

    function showToast(msg, color) {
        const toast = document.createElement('div');
        toast.innerText = msg;
        toast.style.cssText = `position:fixed; top:20px; right:20px; background:${color}; color:white; padding:15px; border-radius:5px; z-index:2147483647; font-family:sans-serif; font-weight:bold; box-shadow: 0 2px 5px rgba(0,0,0,0.2);`;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 3000);
    }
})();