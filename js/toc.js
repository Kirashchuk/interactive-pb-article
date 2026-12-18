/**
 * Навігація по статті: кнопка «Зміст» з назвою поточного розділу та
 * випадна панель з усіма розділами. Активний розділ визначається за
 * останнім заголовком h2, що перетнув верхню третину екрана.
 */
export function initToc() {
  const heads = [...document.querySelectorAll('main section h2[id]')]
    .filter((h) => h.closest('section') && h.textContent.trim());
  if (heads.length < 3) return;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'toc-toggle';
  btn.id = 'toc-toggle';
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', 'toc-panel');
  btn.setAttribute('aria-label', 'Зміст статті');
  btn.title = 'Зміст статті';
  const icon = document.createElement('span');
  icon.className = 'toc-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = '☰';
  const label = document.createElement('span');
  label.className = 'toc-current';
  label.textContent = 'Зміст';
  btn.append(icon, label);

  const panel = document.createElement('nav');
  panel.className = 'toc-panel';
  panel.id = 'toc-panel';
  panel.setAttribute('aria-label', 'Зміст статті');
  panel.hidden = true;
  const title = document.createElement('p');
  title.className = 'toc-title';
  title.textContent = 'Зміст статті';
  const list = document.createElement('ol');
  const links = heads.map((h, i) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = `#${h.id}`;
    const n = document.createElement('span');
    n.className = 'toc-n';
    n.textContent = String(i + 1).padStart(2, '0');
    const t = document.createElement('span');
    t.textContent = h.textContent.trim();
    a.append(n, t);
    li.append(a);
    list.append(li);
    return a;
  });
  const extra = document.createElement('p');
  extra.className = 'toc-extra';
  const pres = document.createElement('a');
  pres.href = './presentation/';
  pres.textContent = 'Презентація ↗';
  const pdf = document.createElement('a');
  pdf.href = 'Стаття_Бюджети_участі_2015-2025.pdf';
  pdf.target = '_blank';
  pdf.rel = 'noopener';
  pdf.textContent = 'PDF ↗';
  extra.append(pres, pdf);
  panel.append(title, list, extra);
  document.body.append(btn, panel);

  const open = (v) => {
    panel.hidden = !v;
    btn.setAttribute('aria-expanded', String(v));
    if (v) (links[current] || links[0]).focus({ preventScroll: true });
  };
  btn.addEventListener('click', () => open(panel.hidden));
  links.forEach((a) => a.addEventListener('click', () => open(false)));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) { open(false); btn.focus(); }
  });
  document.addEventListener('click', (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) open(false);
  });

  const hero = document.querySelector('.hero-sheet');
  let current = -1;
  const update = () => {
    const vh = window.innerHeight;
    const past = hero ? hero.getBoundingClientRect().bottom < vh * 0.4 : true;
    btn.classList.toggle('is-visible', past);
    let idx = -1;
    for (let i = 0; i < heads.length; i++) {
      if (heads[i].getBoundingClientRect().top < vh * 0.34) idx = i; else break;
    }
    if (idx !== current) {
      current = idx;
      links.forEach((a, i) => {
        if (i === idx) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
      label.textContent = idx >= 0 ? heads[idx].textContent.trim() : 'Зміст';
    }
  };
  let raf = 0;
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  update();
}
