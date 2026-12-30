interface ConsoleStation {
  id: string;
  label: string;
  connected: boolean;
}

interface ConsoleMessage {
  id: number;
  botId: string;
  direction: 'in' | 'out';
  text: string;
  createdAt: string;
}

export function createConsolePanel(container: HTMLElement): { open: () => void } {
  const panel = document.createElement('div');
  panel.className = 'console-panel hidden';
  panel.innerHTML = `
    <div class="console-head">
      <strong>Console</strong>
      <button type="button" class="console-close" aria-label="Fermer">×</button>
    </div>
    <label class="console-label">Station
      <select class="console-bot"></select>
    </label>
    <p class="console-status"></p>
    <div class="console-thread" aria-live="polite"></div>
    <form class="console-form">
      <textarea class="console-input" maxlength="4000" rows="3" placeholder="Message"></textarea>
      <button type="submit" class="console-send">Envoyer</button>
    </form>
  `;
  container.appendChild(panel);

  const select = panel.querySelector('.console-bot') as HTMLSelectElement;
  const status = panel.querySelector('.console-status') as HTMLElement;
  const thread = panel.querySelector('.console-thread') as HTMLElement;
  const input = panel.querySelector('.console-input') as HTMLTextAreaElement;
  const send = panel.querySelector('.console-send') as HTMLButtonElement;
  const form = panel.querySelector('.console-form') as HTMLFormElement;
  let stations: ConsoleStation[] = [];
  let pollId = 0;

  const selected = (): ConsoleStation | undefined => stations.find((station) => station.id === select.value);

  const renderStatus = () => {
    const station = selected();
    const connected = Boolean(station?.connected);
    status.textContent = connected ? 'Branché' : 'pas encore branché';
    status.classList.toggle('offline', !connected);
    send.disabled = !connected;
    input.disabled = !connected;
  };

  const renderThread = (messages: ConsoleMessage[]) => {
    thread.replaceChildren();
    if (messages.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'console-empty';
      empty.textContent = 'Aucun message';
      thread.appendChild(empty);
      return;
    }
    for (const message of messages) {
      const row = document.createElement('p');
      row.className = `console-line ${message.direction}`;
      row.textContent = message.text;
      thread.appendChild(row);
    }
    thread.scrollTop = thread.scrollHeight;
  };

  const loadStations = async () => {
    const response = await fetch('/api/console/stations', { cache: 'no-store' });
    if (!response.ok) throw new Error('stations');
    const data = await response.json();
    stations = Array.isArray(data?.stations) ? data.stations : [];
    const previous = select.value;
    select.replaceChildren();
    for (const station of stations) {
      const option = document.createElement('option');
      option.value = station.id;
      option.textContent = station.label || station.id;
      select.appendChild(option);
    }
    if (stations.some((station) => station.id === previous)) select.value = previous;
    renderStatus();
  };

  const loadThread = async () => {
    const botId = select.value;
    if (!botId) {
      renderThread([]);
      return;
    }
    const response = await fetch(`/api/console/thread?botId=${encodeURIComponent(botId)}`, { cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json();
    renderThread(Array.isArray(data?.messages) ? data.messages : []);
  };

  const open = async () => {
    panel.classList.remove('hidden');
    try {
      await loadStations();
      await loadThread();
    } catch {
      status.textContent = 'Console indisponible';
      send.disabled = true;
    }
    window.clearInterval(pollId);
    pollId = window.setInterval(() => {
      void loadThread();
    }, 5000);
  };

  const close = () => {
    panel.classList.add('hidden');
    window.clearInterval(pollId);
  };

  container.querySelector('.console-toggle')?.addEventListener('click', () => {
    if (panel.classList.contains('hidden')) void open();
    else close();
  });
  panel.querySelector('.console-close')?.addEventListener('click', close);
  select.addEventListener('change', () => {
    renderStatus();
    void loadThread();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const station = selected();
    const text = input.value.trim();
    if (!station?.connected || !text) return;
    send.disabled = true;
    void fetch('/api/console/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ botId: station.id, text }),
    }).then(async (response) => {
      if (response.ok) input.value = '';
      await loadThread();
      renderStatus();
    }).catch(() => {
      renderStatus();
    });
  });

  return { open: () => { void open(); } };
}
