// 全局状态
let isQuerying = false;
let conversationHistory = [];

// DOM 元素
const chatContainer = document.getElementById('chat-container');
const queryInput = document.getElementById('query-input');
const sendBtn = document.getElementById('send-btn');
const historyList = document.getElementById('history-list');

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    loadHistory();
    setupEventListeners();
});

// 设置事件监听
function setupEventListeners() {
    // 发送按钮
    sendBtn.addEventListener('click', handleSend);

    // 回车发送 (Shift+Enter 换行)
    queryInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    });

    // 自动调整输入框高度
    queryInput.addEventListener('input', () => {
        queryInput.style.height = 'auto';
        queryInput.style.height = Math.min(queryInput.scrollHeight, 120) + 'px';
    });
}

// 处理发送
async function handleSend() {
    const query = queryInput.value.trim();
    if (!query || isQuerying) return;

    // 添加用户消息
    addMessage('user', query);

    // 清空输入框
    queryInput.value = '';
    queryInput.style.height = 'auto';

    // 禁用发送按钮
    isQuerying = true;
    sendBtn.disabled = true;

    // 创建助手消息占位
    const assistantMsgId = addMessage('assistant', '<div class="loading-dots"><span>•</span><span>•</span><span>•</span></div>');

    try {
        // 调用 API
        await streamQuery(query, assistantMsgId);

        // 保存到历史
        saveToHistory(query);

    } catch (error) {
        updateMessage(assistantMsgId, `<p style="color: red;">错误: ${error.message}</p>`);
    } finally {
        isQuerying = false;
        sendBtn.disabled = false;
    }
}

// 流式查询
async function streamQuery(query, messageId) {
    const response = await fetch('/api/query', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query }),
    });

    if (!response.ok) {
        throw new Error('网络请求失败');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let answerText = '';
    let sources = [];

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');

        for (const line of lines) {
            if (line.startsWith('data: ')) {
                const data = JSON.parse(line.slice(6));

                if (data.type === 'sources') {
                    sources = data.data;
                } else if (data.type === 'text') {
                    answerText += data.data;
                    updateMessage(messageId, formatAnswer(answerText) + renderSources(sources));
                } else if (data.type === 'done') {
                    updateMessage(messageId, formatAnswer(answerText) + renderSources(sources));
                } else if (data.type === 'error') {
                    throw new Error(data.data);
                }
            }
        }
    }
}

// 格式化答案 (将 [文章名 | 基因名] 转换为标签)
function formatAnswer(text) {
    // 将 [文章名 | 基因名] 转换为 HTML 标签
    const formatted = text.replace(
        /\[([^\]]+)\s*\|\s*([^\]]+)\]/g,
        '<span class="source-tag">$1 | $2</span>'
    );

    // 转换段落
    const paragraphs = formatted.split('\n\n').filter(p => p.trim());
    return paragraphs.map(p => `<p>${p}</p>`).join('');
}

// 渲染来源列表
function renderSources(sources) {
    if (!sources || sources.length === 0) return '';

    const items = sources.slice(0, 10).map((source, index) => `
        <div class="source-item">
            <strong>${index + 1}. ${source.gene_name}</strong> - ${source.paper_title}
            <span style="color: #999;">(相关度: ${source.score.toFixed(3)})</span>
        </div>
    `).join('');

    return `
        <div class="sources-section">
            <div class="sources-title">📚 参考文献 (共 ${sources.length} 条):</div>
            <div class="sources-list">${items}</div>
        </div>
    `;
}

// 添加消息
function addMessage(role, content) {
    const messageId = `msg-${Date.now()}-${Math.random()}`;

    const messageDiv = document.createElement('div');
    messageDiv.className = `message message-${role}`;
    messageDiv.id = messageId;

    if (role === 'user') {
        messageDiv.innerHTML = `
            <div class="message-content">${escapeHtml(content)}</div>
        `;
    } else {
        messageDiv.innerHTML = `
            <div class="message-avatar">🧬</div>
            <div class="message-body">
                <div class="message-content">${content}</div>
            </div>
        `;
    }

    chatContainer.appendChild(messageDiv);
    chatContainer.scrollTop = chatContainer.scrollHeight;

    return messageId;
}

// 更新消息
function updateMessage(messageId, content) {
    const messageEl = document.getElementById(messageId);
    if (messageEl) {
        const contentEl = messageEl.querySelector('.message-content');
        if (contentEl) {
            contentEl.innerHTML = content;
            chatContainer.scrollTop = chatContainer.scrollHeight;
        }
    }
}

// HTML 转义
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// 保存到历史
function saveToHistory(query) {
    conversationHistory.unshift({
        query,
        timestamp: Date.now()
    });

    // 最多保存 20 条
    if (conversationHistory.length > 20) {
        conversationHistory = conversationHistory.slice(0, 20);
    }

    localStorage.setItem('conversation_history', JSON.stringify(conversationHistory));
    loadHistory();
}

// 加载历史
function loadHistory() {
    const saved = localStorage.getItem('conversation_history');
    if (saved) {
        conversationHistory = JSON.parse(saved);
    }

    historyList.innerHTML = '';

    if (conversationHistory.length === 0) {
        historyList.innerHTML = '<div class="history-loading">暂无历史记录</div>';
        return;
    }

    conversationHistory.forEach((item, index) => {
        const div = document.createElement('div');
        div.className = 'history-item';
        div.textContent = item.query.slice(0, 30) + (item.query.length > 30 ? '...' : '');
        div.onclick = () => {
            queryInput.value = item.query;
            queryInput.focus();
        };
        historyList.appendChild(div);
    });
}

// 清空历史
function clearHistory() {
    if (confirm('确定要清空所有历史记录吗？')) {
        conversationHistory = [];
        localStorage.removeItem('conversation_history');
        loadHistory();
    }
}
