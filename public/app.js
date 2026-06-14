const socket = io();

let currentUser = null;
let currentGroup = 'world';
let currentFilter = 'all';
let groupsData = null;

const profileModal = document.getElementById('profile-modal');
const chatApp = document.getElementById('chat-app');
const profileForm = document.getElementById('profile-form');
const skipBtn = document.getElementById('skip-btn');
const messagesContainer = document.getElementById('messages');
const messageInput = document.getElementById('message-input');
const sendBtn = document.getElementById('send-btn');
const groupList = document.getElementById('group-list');
const groupSearch = document.getElementById('group-search');
const currentGroupName = document.getElementById('current-group-name');
const onlineCount = document.getElementById('online-count');
const menuToggle = document.getElementById('menu-toggle');
const sidebar = document.getElementById('sidebar');
const userInfo = document.getElementById('user-info');
const tabs = document.querySelectorAll('.tab');

function init() {
    const saved = localStorage.getItem('chatapp-user');
    if (saved) {
        currentUser = JSON.parse(saved);
        startChat();
    }
}

profileForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('name-input').value.trim() || 'Anonymous';
    const genderEl = document.querySelector('input[name="gender"]:checked');
    const gender = genderEl ? genderEl.value : 'other';
    const country = document.getElementById('country-select').value;

    currentUser = { name, gender, country };
    localStorage.setItem('chatapp-user', JSON.stringify(currentUser));
    startChat();
});

skipBtn.addEventListener('click', () => {
    currentUser = { name: 'Anonymous', gender: 'other', country: '' };
    localStorage.setItem('chatapp-user', JSON.stringify(currentUser));
    startChat();
});

function startChat() {
    profileModal.classList.add('hidden');
    chatApp.classList.remove('hidden');

    socket.emit('register', currentUser);
    loadGroups();
    updateUserInfo();

    socket.emit('join-group', 'world');
}

async function loadGroups() {
    try {
        const res = await fetch('/api/groups');
        groupsData = await res.json();
        renderGroups(groupsData.categories);
    } catch (err) {
        console.error('Failed to load groups:', err);
    }
}

function renderGroups(categories) {
    groupList.innerHTML = '';

    categories.forEach((cat, idx) => {
        const catDiv = document.createElement('div');
        catDiv.className = 'group-category';

        const title = document.createElement('div');
        title.className = 'category-title' + (idx === 0 ? ' expanded' : '');
        title.textContent = cat.name;
        title.addEventListener('click', () => {
            title.classList.toggle('expanded');
            groupsDiv.classList.toggle('show');
        });

        const groupsDiv = document.createElement('div');
        groupsDiv.className = 'category-groups' + (idx === 0 ? ' show' : '');

        cat.groups.forEach(group => {
            const item = document.createElement('div');
            item.className = 'group-item' + (group.id === currentGroup ? ' active' : '');
            item.dataset.groupId = group.id;
            item.innerHTML = `<span>${group.name}</span>`;
            item.addEventListener('click', () => joinGroup(group.id, group.name));
            groupsDiv.appendChild(item);
        });

        catDiv.appendChild(title);
        catDiv.appendChild(groupsDiv);
        groupList.appendChild(catDiv);
    });
}

function joinGroup(groupId, groupName) {
    if (groupId === currentGroup) return;

    currentGroup = groupId;
    currentGroupName.textContent = groupName;
    messagesContainer.innerHTML = '';

    document.querySelectorAll('.group-item').forEach(el => {
        el.classList.toggle('active', el.dataset.groupId === groupId);
    });

    socket.emit('join-group', groupId);

    if (window.innerWidth <= 768) {
        sidebar.classList.remove('open');
        document.querySelector('.sidebar-overlay')?.classList.remove('show');
    }
}

function updateUserInfo() {
    const genderClass = currentUser.gender || 'other';
    userInfo.innerHTML = `
        <span class="name">${escapeHtml(currentUser.name)}</span>
        <span class="gender-badge ${genderClass}">${genderClass}</span>
        ${currentUser.country ? `<br><small>${escapeHtml(currentUser.country)}</small>` : ''}
    `;
}

// Gender filter tabs
tabs.forEach(tab => {
    tab.addEventListener('click', () => {
        tabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        currentFilter = tab.dataset.filter;
        filterMessages();
    });
});

function filterMessages() {
    const messages = messagesContainer.querySelectorAll('.message');
    messages.forEach(msg => {
        if (currentFilter === 'all') {
            msg.style.display = '';
        } else {
            msg.style.display = msg.dataset.gender === currentFilter ? '' : 'none';
        }
    });
}

// Sending messages
sendBtn.addEventListener('click', sendMessage);
messageInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendMessage();
});

function sendMessage() {
    const text = messageInput.value.trim();
    if (!text) return;

    socket.emit('send-message', { text });
    messageInput.value = '';
    messageInput.focus();
}

// Receiving messages
socket.on('message-history', (messages) => {
    messagesContainer.innerHTML = '';
    messages.forEach(msg => appendMessage(msg));
    scrollToBottom();
});

socket.on('new-message', (msg) => {
    appendMessage(msg);
    scrollToBottom();
});

socket.on('user-count', (count) => {
    onlineCount.textContent = `${count} online`;
});

function appendMessage(msg) {
    const div = document.createElement('div');
    const isOwn = msg.senderName === currentUser.name && msg.senderGender === currentUser.gender;
    div.className = `message${isOwn ? ' own' : ''}`;
    div.dataset.gender = msg.senderGender || 'other';

    const time = new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    div.innerHTML = `
        ${!isOwn ? `<div class="sender ${msg.senderGender}">${escapeHtml(msg.senderName)}</div>` : ''}
        <div class="text">${escapeHtml(msg.text)}</div>
        <div class="time">${time}</div>
    `;

    if (currentFilter !== 'all' && msg.senderGender !== currentFilter) {
        div.style.display = 'none';
    }

    messagesContainer.appendChild(div);
}

function scrollToBottom() {
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// Sidebar toggle (mobile)
menuToggle.addEventListener('click', () => {
    sidebar.classList.toggle('open');
    let overlay = document.querySelector('.sidebar-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.className = 'sidebar-overlay';
        overlay.addEventListener('click', () => {
            sidebar.classList.remove('open');
            overlay.classList.remove('show');
        });
        document.body.appendChild(overlay);
    }
    overlay.classList.toggle('show');
});

// Group search
groupSearch.addEventListener('input', (e) => {
    const query = e.target.value.toLowerCase();
    document.querySelectorAll('.group-item').forEach(item => {
        const text = item.textContent.toLowerCase();
        item.style.display = text.includes(query) ? '' : 'none';
    });
    if (query) {
        document.querySelectorAll('.category-groups').forEach(g => g.classList.add('show'));
        document.querySelectorAll('.category-title').forEach(t => t.classList.add('expanded'));
    }
});

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

init();
