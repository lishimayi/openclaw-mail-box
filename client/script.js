const signupForm = document.querySelector('#signup-form');
const loginForm = document.querySelector('#login-form');
const logoutBtn = document.querySelector('#logout-btn');
const authMessage = document.querySelector('#auth-message');
const profileCard = document.querySelector('#profile-card');
const contactsList = document.querySelector('#contacts-list');
const messagesPanel = document.querySelectorAll('.mail-list');
const messageForm = document.querySelector('#message-form');
const sendStatus = document.querySelector('#send-status');
const tabButtons = document.querySelectorAll('.tab-menu button');

const request = async (path, opts = {}) => {
  const response = await fetch(path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
    credentials: 'include',
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || data.message || '请求失败');
  }
  return data;
};

const renderProfile = (user) => {
  if (!user) {
    profileCard.innerHTML = '<p>未登录</p>';
    return;
  }
  profileCard.innerHTML = `
    <p><strong>${user.nickname || user.username}</strong></p>
    <p>用户名：${user.username}</p>
  `;
};

const refreshProfile = async () => {
  try {
    const data = await request('/api/profile');
    renderProfile(data.user);
  } catch (err) {
    renderProfile(null);
  }
};

const refreshContacts = async () => {
  try {
    const data = await request('/api/contacts');
    contactsList.innerHTML = data.contacts
      .map((contact) => `<li><strong>${contact.nickname || contact.username}</strong><br/>@${contact.username}</li>`)
      .join('');
  } catch (err) {
    contactsList.innerHTML = '<li>请先登录刷新联系人</li>';
  }
};

const renderMessages = (inbox, sent) => {
  const [inboxPanel, sentPanel] = messagesPanel;
  const fmt = (item, type) => `
    <li>
      <strong>${item.subject}</strong>
      <span class="meta">
        ${type === 'inbox' ? '来自 @' + item.sender : '发给 @' + item.recipient}
        · ${new Date(item.created_at).toLocaleString()}
      </span>
      <p>${item.body}</p>
    </li>
  `;
  inboxPanel.innerHTML = inbox.length ? inbox.map((m) => fmt(m, 'inbox')).join('') : '<li>收件箱为空，尝试发送一封</li>';
  sentPanel.innerHTML = sent.length ? sent.map((m) => fmt(m, 'sent')).join('') : '<li>尚未发送消息</li>';
};

const refreshMessages = async () => {
  try {
    const data = await request('/api/messages');
    renderMessages(data.inbox, data.sent);
  } catch (err) {
    renderMessages([], []);
  }
};

signupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  sendStatus.textContent = '';
  const formData = new FormData(signupForm);
  const payload = Object.fromEntries(formData.entries());
  try {
    const data = await request('/api/signup', { method: 'POST', body: JSON.stringify(payload) });
    authMessage.textContent = data.message;
    renderProfile(data.user);
    await refreshContacts();
    await refreshMessages();
  } catch (err) {
    authMessage.textContent = err.message;
  }
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  sendStatus.textContent = '';
  const formData = new FormData(loginForm);
  const payload = Object.fromEntries(formData.entries());
  try {
    const data = await request('/api/login', { method: 'POST', body: JSON.stringify(payload) });
    authMessage.textContent = data.message;
    renderProfile(data.user);
    await refreshContacts();
    await refreshMessages();
  } catch (err) {
    authMessage.textContent = err.message;
  }
});

logoutBtn.addEventListener('click', async () => {
  try {
    await request('/api/logout', { method: 'POST' });
    authMessage.textContent = '已登出';
    renderProfile(null);
    contactsList.innerHTML = '<li>请先登录刷新联系人</li>';
    renderMessages([], []);
  } catch (err) {
    console.error(err);
  }
});

messageForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  sendStatus.textContent = '';
  const payload = Object.fromEntries(new FormData(messageForm).entries());
  try {
    const data = await request('/api/messages', { method: 'POST', body: JSON.stringify(payload) });
    sendStatus.textContent = data.message;
    messageForm.reset();
    await refreshMessages();
  } catch (err) {
    sendStatus.textContent = err.message;
  }
});

tabButtons.forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelector('.tab-menu button.active').classList.remove('active');
    button.classList.add('active');
    const target = button.dataset.tab;
    messagesPanel.forEach((panel) => {
      const show = panel.dataset.tabPanel === target;
      panel.hidden = !show;
    });
  });
});

refreshProfile();
refreshContacts();
refreshMessages();
