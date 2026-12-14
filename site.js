/* The content, fonts and maths renderer are all served from this site. */
(() => {
  'use strict';
  const one = (s, root = document) => root.querySelector(s);
  const all = (s, root = document) => [...root.querySelectorAll(s)];
  const nav = one('.navigation');
  const toggle = one('.open-nav');
  const search = one('#search');
  const openSearch = one('.open-search');
  const field = one('input', search);
  const results = one('.results', search);
  const status = one('.status', search);
  const links = all('#pages a');
  const page = one('#pages [aria-current]').getAttribute('href');
  document.documentElement.classList.add('js');
  toggle.hidden = false;

  function mobileMenu(open) {
    nav.classList.toggle('expanded', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  }
  toggle.addEventListener('click', () => {
    const open = !nav.classList.contains('expanded');
    mobileMenu(open);
    if (open) links[0].focus();
  });
  document.addEventListener('click', e => {
    if (!nav.contains(e.target) || e.target.closest('#pages a')) mobileMenu(false);
  });
  document.addEventListener('focusin', e => {
    if (!nav.contains(e.target)) mobileMenu(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && nav.classList.contains('expanded')) {
      mobileMenu(false);
      toggle.focus();
    }
  });

  // Reflect the reader's position in the section list.
  const outline = all('.contents a');
  const sections = all('.sections section');
  const contents = one('.contents');
  const jump = document.createElement('button');
  jump.className = 'sections-toggle';
  jump.type = 'button';
  jump.textContent = 'On this page';
  jump.setAttribute('aria-expanded','false');
  contents.prepend(jump);
  jump.addEventListener('click', () => {
    jump.setAttribute('aria-expanded', String(jump.getAttribute('aria-expanded') !== 'true'));
  });
  contents.addEventListener('click', e => {
    if (e.target.closest('a')) jump.setAttribute('aria-expanded','false');
  });
  function activeSection() {
    const limit = Math.min(220, window.innerHeight * .33);
    let current = 0;
    sections.forEach((s, i) => {
      if (s.getBoundingClientRect().top < limit) current = i;
    });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
      current = sections.length - 1;
    }
    outline.forEach((a, i) => {
      if (current === i) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  }
  window.addEventListener('scroll', activeSection, {passive: true});
  window.addEventListener('resize', activeSection);
  activeSection();

  // Read the four pages when search is first opened. Changes to a page are
  // searchable immediately, with no separate index to maintain.
  function clean(s) { return s.replace(/\s+/g, ' ').trim(); }
  function fold(s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[–—−]/g, '-'); }
  function collect(doc, link) {
    const entries = [];
    const file = link.getAttribute('href');
    function add(el, id, label) {
      if (!el) return;
      el.id = id;
      let text = clean(el.textContent);
      const abstract = one('.abstract', el);
      if (el.matches('article')) text = all(':scope > h3, :scope > p', el).map(n => clean(n.textContent).replace(/\.$/, '')).join(' · ');
      if (abstract) {
        abstract.id = id + '-abstract';
        const heading = one('h3', el);
        heading.id = id + '-heading';
        one('summary', abstract).setAttribute('aria-describedby', heading.id);
      }
      if (el.matches('.facts > div')) text = clean(one('dt', el).textContent) + ' · ' + clean(one('dd', el).textContent);
      const title = link.textContent + (label ? ' · ' + label : '');
      const abstractKey = abstract ? fold(clean(one('.abstract-body', abstract).textContent)) : '';
      entries.push({file, id, title, text, key: fold(text), heading: fold(title), abstractKey});
    }
    add(one('.bio', doc), 'profile', '');
    for (const section of all('.sections section', doc)) {
      const title = one('h2', section).textContent;
      const rows = all(':scope > p, .paper, .entry, .reference, .facts > div, li, .year', section);
      add(one('h2', section), section.id + '-title', '');
      rows.forEach((row, i) => add(row, section.id + '-row-' + (i + 1), title));
    }
    return entries;
  }
  const here = collect(document, one('#pages [aria-current]'));
  // Index the original, editable TeX once before rendering its visual and accessible copies.
  for (const body of all('.abstract-body')) {
    if (window.renderMathInElement) {
      window.renderMathInElement(body, {
        delimiters: [
          {left:'$$', right:'$$', display:true},
          {left:'$', right:'$', display:false},
          {left:'\\[', right:'\\]', display:true},
          {left:'\\(', right:'\\)', display:false}
        ],
        throwOnError: false,
        trust: false
      });
    }
  }
  for (const abstract of all('.abstract')) abstract.addEventListener('toggle', activeSection);
  function showMatch() {
    const id = location.hash.slice(1);
    if (!id || !here.some(row => row.id === id || (row.abstractKey && row.id + '-abstract' === id))) return;
    const el = document.getElementById(id);
    if (!el) return;
    const isAbstract = el.matches('details.abstract');
    if (isAbstract) el.open = true;
    const target = isAbstract ? el.closest('article') : id === 'profile' ? one('.profile') : el;
    target.scrollIntoView({block:isAbstract ? 'start' : 'center'});
    target.classList.add('found');
    target.setAttribute('tabindex', '-1');
    target.focus({preventScroll:true});
    setTimeout(() => target.classList.remove('found'), 2400);
  }
  window.addEventListener('hashchange', showMatch);
  window.addEventListener('load', showMatch);

  let records = here;
  let ready;
  let partial = false;
  async function readPages() {
    const lists = await Promise.all(links.map(async link => {
      if (link.getAttribute('href') === page) return here;
      if (location.protocol === 'file:') { partial = true; return []; }
      try {
        const response = await fetch(link.href);
        if (!response.ok) throw Error();
        const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
        if (!one('.sections', doc)) throw Error();
        return collect(doc, link);
      } catch { partial = true; return []; }
    }));
    records = lists.flat();
  }
  function render() {
    const q = fold(field.value.trim());
    const scope = partial ? (location.protocol === 'file:' ? 'Searching this page only while offline. ' : 'Some pages could not be searched. ') : '';
    results.replaceChildren();
    if (!q) {
      status.textContent = scope + 'Search by name, paper, course, institution or keyword.';
      return;
    }
    const terms = q.split(/\s+/);
    const hits = [];
    for (const r of records) {
      if (terms.every(t => r.key.includes(t) || r.heading.includes(t)) && terms.some(t => r.key.includes(t))) {
        hits.push(r);
      } else if (r.abstractKey && terms.some(t => r.abstractKey.includes(t))
        && terms.every(t => r.abstractKey.includes(t) || r.key.includes(t) || r.heading.includes(t))) {
        hits.push({...r, id: r.id + '-abstract', title: 'Research · Abstract'});
      }
    }
    hits.sort((a, b) => Number(b.key.startsWith(q)) - Number(a.key.startsWith(q)));
    status.textContent = scope + (hits.length ? hits.length + (hits.length === 1 ? ' result' : ' results') : 'No results. Try a shorter search.');
    for (const hit of hits) {
      const link = document.createElement('a');
      link.href = (hit.file === page ? '' : hit.file) + '#' + hit.id;
      const heading = document.createElement('small');
      heading.textContent = hit.title;
      link.append(heading);
      const at = hit.key.indexOf(q);
      if (at === -1) link.append(hit.text);
      else {
        const match = document.createElement('mark');
        match.textContent = hit.text.slice(at, at + q.length);
        link.append(hit.text.slice(0, at), match, hit.text.slice(at + q.length));
      }
      link.addEventListener('click', () => {
        search.close();
        if (hit.file === page && location.hash === '#' + hit.id) showMatch();
      });
      results.append(link);
    }
    results.scrollTop = 0;
  }
  if (typeof search.showModal !== 'function') return;
  openSearch.hidden = false;
  openSearch.addEventListener('click', async () => {
    mobileMenu(false);
    field.value = '';
    render();
    search.showModal();
    field.focus();
    ready ||= readPages();
    await ready;
    render();
  });
  field.addEventListener('input', render);
  field.addEventListener('keydown', e => {
    if (e.key === 'Enter') one('a', results)?.click();
  });
  one('.close-search').addEventListener('click', () => search.close());
  search.addEventListener('click', e => {
    if (e.target !== search) return;
    const rect = search.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) search.close();
  });
})();
