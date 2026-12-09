(() => {
  const el = id => document.getElementById(id);
  const dialog = el('scratchDialog'), canvas = el('scratchCover');
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  const WIDTH = canvas.width, HEIGHT = canvas.height;
  let goals, selected, ticket, activePointer = null, previousPoint, lastCheck = 0;
  let calendarDate = '';

  function node(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  }

  function season() {
    const now = new Date(Date.now() + 3 * 3600000);
    return {year: now.getUTCFullYear(), count: now.getUTCMonth() === 11 ? now.getUTCDate() : 0};
  }

  function readDay(year, day, snapshot) {
    const key = 'syrnik.advent.card.' + year + '.' + day;
    const old = snapshot?.year === year && snapshot.days?.find(entry => entry.day === day);
    const tasks = [0, 1].map(task => Boolean(old?.mask & (1 << task))
      || !!localStorage.getItem('syrnik.advent.pending.' + year + '.' + day + '.' + task)
      || !!localStorage.getItem(key + '.task' + task));
    const done = tasks.every(Boolean);
    let code = done && (old?.code || localStorage.getItem(key + '.code'));
    if (done && !code) {
      const bytes = crypto.getRandomValues(new Uint8Array(8));
      code = 'SYR-' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
      localStorage.setItem(key + '.code', code);
    }
    return {year, day, key, tasks, done, code};
  }

  function render() {
    const {year, count} = season();
    calendarDate = year + '.' + count;
    if (!selected || selected > count) selected = count;
    const snapshot = JSON.parse(localStorage.getItem('syrnik.advent.snapshot') || 'null');
    const detail = el('adventDetail'), grid = el('adventGrid');
    el('adventYear').textContent = year;
    grid.replaceChildren();
    detail.replaceChildren();
    let current;
    for (let day = 1; day <= 31; day++) {
      const entry = day <= count && readDay(year, day, snapshot);
      if (day === selected) current = entry;
      const button = node('button', String(day));
      button.disabled = !entry;
      button.setAttribute('aria-label', day + ' декабря' + (entry?.done ? ', выполнено' : ''));
      button.setAttribute('aria-pressed', String(day === selected));
      if (entry?.done) button.classList.add('finished');
      button.onclick = () => { selected = day; render(); };
      grid.append(button);
    }
    if (!current) {
      detail.append(node('p', 'Первое задание откроется 1 декабря в 00:00 по Москве.'));
      return;
    }
    detail.append(node('h3', selected + ' декабря'));
    [goals[selected - 1], goals[(selected + 12) % goals.length]].forEach((goal, i) => {
      const label = node('label', ''), box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = box.disabled = current.tasks[i];
      box.onchange = () => {
        localStorage.setItem(current.key + '.task' + i, '1');
        const updated = readDay(year, current.day, snapshot);
        render();
        if (updated.done) openTicket(updated);
      };
      label.append(box, document.createTextNode(goal));
      detail.append(label);
    });
    if (current.done) {
      const open = node('button', 'Открыть карточку');
      open.id = 'adventOpenTicket';
      open.onclick = () => openTicket(current);
      detail.append(open);
    }
  }

  function drawCover() {
    ctx.globalCompositeOperation = 'source-over';
    const color = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    color.addColorStop(0, '#554077');
    color.addColorStop(.46, '#c2b9e8');
    color.addColorStop(1, '#75679f');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.strokeStyle = 'rgba(255,255,255,.22)';
    ctx.lineWidth = 2;
    for (let x = -HEIGHT; x < WIDTH; x += 16) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + HEIGHT, HEIGHT); ctx.stroke();
    }
    ctx.fillStyle = '#211b37';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 32px system-ui';
    ctx.fillText('Сотри покрытие', WIDTH / 2, HEIGHT / 2);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = ctx.fillStyle = '#000';
  }

  function reveal() {
    localStorage.setItem(ticket.key + '.revealed', '1');
    canvas.hidden = true;
    el('scratchCode').removeAttribute('aria-hidden');
    el('scratchCopy').hidden = false;
    el('scratchHint').textContent = 'Твой промокод открыт.';
    el('scratchCopy').focus();
    activePointer = null;
  }

  function openTicket(entry) {
    ticket = entry;
    el('scratchTitle').textContent = 'Промокод за ' + entry.day + ' декабря';
    el('scratchCode').textContent = entry.code;
    el('scratchCode').setAttribute('aria-hidden', 'true');
    el('scratchMessage').textContent = '';
    el('scratchCopy').hidden = true;
    canvas.hidden = false;
    el('scratchHint').textContent = 'Зажми кнопку мыши и потри карточку. На телефоне проведи пальцем.';
    dialog.showModal();
    if (!ctx || localStorage.getItem(entry.key + '.revealed')) reveal();
    else { drawCover(); canvas.focus(); }
  }

  function erase(event) {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * WIDTH / rect.width;
    const y = (event.clientY - rect.top) * HEIGHT / rect.height;
    ctx.lineWidth = 53; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(previousPoint?.x ?? x, previousPoint?.y ?? y);
    ctx.lineTo(x, y); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 26.5, 0, 2 * Math.PI); ctx.fill();
    previousPoint = {x, y};
  }

  function checkCoverage() {
    const pixels = ctx.getImageData(0, 0, WIDTH, HEIGHT).data;
    let cleared = 0, sampled = 0;
    for (let y = 2; y < HEIGHT; y += 5) {
      for (let x = 2; x < WIDTH; x += 5) {
        sampled++;
        if (pixels[(y * WIDTH + x) * 4 + 3] < 100) cleared++;
      }
    }
    if (cleared / sampled >= .5) reveal();
  }

  canvas.onpointerdown = event => {
    if (event.button !== 0 || activePointer !== null) return;
    activePointer = event.pointerId;
    previousPoint = null;
    canvas.setPointerCapture(activePointer);
    erase(event);
  };
  canvas.onpointermove = event => {
    if (activePointer !== event.pointerId) return;
    erase(event);
    if (performance.now() - lastCheck > 90) {
      lastCheck = performance.now();
      checkCoverage();
    }
  };
  canvas.onlostpointercapture = () => {
    if (activePointer !== null && dialog.open) checkCoverage();
    activePointer = null;
  };
  canvas.onkeydown = event => {
    if (['Enter', ' '].includes(event.key)) { event.preventDefault(); reveal(); }
  };
  el('scratchCopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(ticket.code);
      el('scratchMessage').textContent = 'Промокод скопирован.';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(el('scratchCode'));
      const selection = getSelection();
      selection.removeAllRanges(); selection.addRange(range);
      el('scratchMessage').textContent = 'Код выделен. Выбери «Копировать».';
    }
  };
  el('scratchClose').onclick = () => dialog.close();
  dialog.onclose = () => { activePointer = null; el('adventOpenTicket')?.focus(); };

  async function load() {
    try {
      const response = await fetch('./advent-goals.json');
      if (!response.ok) throw Error();
      goals = await response.json();
      render();
      el('adventStatus').textContent = '';
      el('adventRetry').hidden = true;
    } catch {
      el('adventStatus').textContent = 'Не удалось открыть календарь. Попробуй ещё раз.';
      el('adventRetry').hidden = false;
    }
  }
  el('adventRetry').onclick = load;
  window.addEventListener('storage', () => { if (goals) render(); });
  function refreshDate() {
    const {year, count} = season();
    if (goals && calendarDate !== year + '.' + count) render();
  }
  document.addEventListener('visibilitychange', refreshDate);
  setInterval(refreshDate, 60000);
  load();
})();
