(() => {
  const el = id => document.getElementById(id);
  const grid = el('adventGrid'), detail = el('adventDetail'), status = el('adventStatus');
  let state, selected, loading = false;
  let settings, goals;
  const pendingPrefix = 'syrnik.advent.pending.';
  function pendingKey(year, day, task) { return pendingPrefix + [year, day, task].join('.'); }

  function offlineState() {
    const now = new Date(Date.now() + 3 * 3600000);
    const year = now.getUTCFullYear(), count = now.getUTCMonth() === 11 ? now.getUTCDate() : 0;
    const saved = JSON.parse(localStorage.getItem('syrnik.advent.snapshot') || 'null');
    const days = Array.from({length: count}, (_, i) => {
      const day = i + 1;
      const entry = saved?.year === year && saved.days[i];
      return entry || {day, goals: [goals[i], goals[(i + 13) % goals.length]], mask: 0};
    });
    return {year, days, bot: saved?.bot};
  }

  async function request(action) {
    const origin = location.hostname === '5e1kee.github.io' ? settings.apiOrigin : location.origin;
    const remote = origin !== location.origin;
    if (!settings.apiOrigin && location.hostname === '5e1kee.github.io') throw Error();
    const headers = {};
    if (remote) {
      if (new URL(origin).protocol !== 'https:' && origin !== 'http://127.0.0.1:8765') throw Error();
      let key = localStorage.getItem('syrnik.advent.key');
      if (!key) {
        key = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
        localStorage.setItem('syrnik.advent.key', key);
      }
      headers.Authorization = 'Bearer ' + key;
    }
    if (action) headers['Content-Type'] = 'application/json';
    const response = await fetch(remote ? new URL('/api/advent', origin) : './api/advent', {
      method: action ? 'POST' : 'GET', headers, body: action && JSON.stringify(action),
      cache: 'no-store', signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw Error();
    return response.json();
  }

  function node(tag, value) {
    const item = document.createElement(tag);
    item.textContent = value;
    return item;
  }

  function render() {
    const days = state.days;
    if (!selected || selected > days.length) selected = days.length;
    el('adventYear').textContent = state.year;
    grid.replaceChildren();
    for (let day = 1; day <= 31; day++) {
      const entry = days[day - 1];
      const button = node('button', String(day));
      button.disabled = !entry;
      button.setAttribute('aria-label', day + ' декабря' + (entry?.code ? ', выполнено' : ''));
      button.setAttribute('aria-pressed', String(day === selected));
      if (entry?.code) button.classList.add('finished');
      button.onclick = () => { selected = day; render(); };
      grid.append(button);
    }
    detail.replaceChildren();
    const entry = days[selected - 1];
    if (!entry) {
      detail.append(node('p', 'Первое задание откроется 1 декабря в 00:00 по Москве.'));
      return;
    }
    detail.append(node('h3', selected + ' декабря'));
    entry.goals.forEach((goal, index) => {
      const label = node('label', ''), checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = Boolean(entry.mask & (1 << index)) || !!localStorage.getItem(pendingKey(state.year, entry.day, index));
      checkbox.disabled = checkbox.checked;
      checkbox.onchange = () => {
        localStorage.setItem(pendingKey(state.year, entry.day, index), '1');
        checkbox.disabled = true;
        sync();
      };
      label.append(checkbox, document.createTextNode(goal));
      detail.append(label);
    });
    if (entry.code) {
      detail.append(node('p', entry.redeemed ? 'Бот принял промокод.' : 'Отправь этот промокод Telegram-боту.'),
                    node('code', entry.code));
      if (!entry.redeemed) {
        const copy = node('button', 'Скопировать');
        copy.onclick = async () => {
          try { await navigator.clipboard.writeText(entry.code); copy.textContent = 'Скопировано'; }
          catch { status.textContent = 'Выдели код и скопируй вручную.'; }
        };
        detail.append(copy);
        const username = state.bot || settings.botUsername;
        if (/^[A-Za-z0-9_]{5,32}$/.test(username || '')) {
          const link = node('a', 'Открыть @' + username);
          link.href = 'https://t.me/' + username;
          detail.append(' ', link);
        }
      }
    }
  }

  async function sync() {
    if (loading) return;
    loading = true;
    detail.inert = true;
    el('adventRetry').hidden = true;
    status.textContent = 'Загрузка…';
    try {
      goals ||= await fetch('./advent-goals.json').then(r => r.json());
      settings ||= await fetch('./advent-config.json').then(r => r.json());
      if (!state) { state = offlineState(); render(); }
      let fresh = await request();
      const pending = Object.keys(localStorage).filter(key => key.startsWith(pendingPrefix + fresh.year + '.'));
      for (const key of pending) {
        const [year, day, task] = key.slice(pendingPrefix.length).split('.').map(Number);
        if (!fresh.days.some(entry => entry.day === day)) continue;
        fresh = await request({year, day, task});
        localStorage.removeItem(key);
        localStorage.setItem('syrnik.advent.snapshot', JSON.stringify(fresh));
      }
      state = fresh;
      localStorage.setItem('syrnik.advent.snapshot', JSON.stringify(state));
      render();
      status.textContent = '';
    } catch {
      if (goals) { state = offlineState(); render(); }
      status.textContent = 'Отметки сохраняются на устройстве. Для получения новых промокодов нужно соединение с сервером календаря.';
      el('adventRetry').hidden = false;
    } finally { detail.inert = false; loading = false; }
  }
  function refresh() { if (!el('adventPage').hidden && !document.hidden) sync(); }
  el('adventRetry').onclick = () => sync();
  window.addEventListener('hashchange', refresh);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('online', refresh);
  setInterval(refresh, 60000);
  refresh();
})();
