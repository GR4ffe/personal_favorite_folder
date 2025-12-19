const state = {
  items: [],
  tags: [],
  filters: {
    q: localStorage.getItem('kb.search') || '',
    type: '',
    favorite: '',
    tagIds: new Set(),
  },
  view: localStorage.getItem('kb.view') || 'grid',
  theme: localStorage.getItem('kb.theme') || 'dark',
  selection: new Set(),
  editingId: null,
  selectedTagsForForm: new Set(),
};

const els = {
  search: document.querySelector('#searchInput'),
  clearSearch: document.querySelector('#clearSearch'),
  tagList: document.querySelector('#tagList'),
  addTagBtn: document.querySelector('#addTagBtn'),
  typeFilters: document.querySelector('#typeFilters'),
  favoriteFilters: document.querySelector('#favoriteFilters'),
  itemsGrid: document.querySelector('#itemsGrid'),
  viewToggle: document.querySelector('#viewToggle'),
  themeToggle: document.querySelector('#themeToggle'),
  exportBtn: document.querySelector('#exportBtn'),
  addBtn: document.querySelector('#addBtn'),
  fab: document.querySelector('#fab'),
  modal: document.querySelector('#modal'),
  modalTitle: document.querySelector('#modalTitle'),
  closeModal: document.querySelector('#closeModal'),
  itemForm: document.querySelector('#itemForm'),
  cancelBtn: document.querySelector('#cancelBtn'),
  submitBtn: document.querySelector('#submitBtn'),
  tagOptions: document.querySelector('#tagOptions'),
  bulkBar: document.querySelector('#bulkBar'),
  selectedCount: document.querySelector('#selectedCount'),
  bulkDelete: document.querySelector('#bulkDelete'),
  bulkTag: document.querySelector('#bulkTag'),
  bulkFavorite: document.querySelector('#bulkFavorite'),
  snackbar: document.querySelector('#snackbar'),
  urlField: document.querySelector('#urlField'),
  contentField: document.querySelector('#contentField'),
};

// Theme init
applyTheme(state.theme);
if (state.filters.q) els.search.value = state.filters.q;

bindEvents();
closeForm(); // ensure modal starts hidden
initChips();
refreshTags();
refreshItems();
registerSW();

function bindEvents() {
  els.search.addEventListener('input', debounce((e) => {
    state.filters.q = e.target.value.trim();
    localStorage.setItem('kb.search', state.filters.q);
    refreshItems();
  }, 250));

  els.clearSearch.addEventListener('click', () => {
    els.search.value = '';
    state.filters.q = '';
    localStorage.setItem('kb.search', '');
    refreshItems();
  });

  els.typeFilters.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    state.filters.type = btn.dataset.type;
    setActiveChip(els.typeFilters, btn);
    refreshItems();
  });

  els.favoriteFilters.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    state.filters.favorite = btn.dataset.fav;
    setActiveChip(els.favoriteFilters, btn);
    refreshItems();
  });

  els.viewToggle.addEventListener('click', () => {
    state.view = state.view === 'grid' ? 'list' : 'grid';
    localStorage.setItem('kb.view', state.view);
    applyView();
  });

  els.themeToggle.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('kb.theme', state.theme);
    applyTheme(state.theme);
  });

  els.exportBtn.addEventListener('click', () => openExportMenu());
  els.addBtn.addEventListener('click', () => openForm());
  els.fab.addEventListener('click', () => openForm());
  els.closeModal.addEventListener('click', closeForm);
  els.cancelBtn.addEventListener('click', closeForm);

  els.itemForm.addEventListener('change', (e) => {
    if (e.target.name === 'type') toggleTypeFields();
  });

  els.itemForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    await submitForm();
  });

  els.tagOptions.addEventListener('click', (e) => {
    const chip = e.target.closest('.tag-option');
    if (!chip) return;
    const tagId = Number(chip.dataset.id);
    if (state.selectedTagsForForm.has(tagId)) {
      state.selectedTagsForForm.delete(tagId);
    } else {
      state.selectedTagsForForm.add(tagId);
    }
    renderTagOptions();
  });

  els.addTagBtn.addEventListener('click', async () => {
    const name = prompt('新标签名称');
    if (!name) return;
    await createTag({ name });
    await refreshTags();
    toast('标签已创建');
  });

  els.bulkDelete.addEventListener('click', () => bulkDelete());
  els.bulkFavorite.addEventListener('click', () => bulkToggleFavorite());
  els.bulkTag.addEventListener('click', () => bulkAddTag());

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== els.search) {
      e.preventDefault();
      els.search.focus();
    }
    if (e.key === 'Escape') {
      closeForm();
    }
    if (e.key.toLowerCase() === 's' && (e.metaKey || e.ctrlKey)) {
      if (!els.modal.hidden) {
        e.preventDefault();
        els.submitBtn.click();
      }
    }
  });
}

function initChips() {
  const typeDefault = els.typeFilters.querySelector('[data-type=""]');
  if (typeDefault) setActiveChip(els.typeFilters, typeDefault);
  const favDefault = els.favoriteFilters.querySelector('[data-fav=""]');
  if (favDefault) setActiveChip(els.favoriteFilters, favDefault);
  applyView();
}

function applyTheme(theme) {
  document.documentElement.classList.toggle('light', theme === 'light');
}

function applyView() {
  if (state.view === 'list') {
    els.itemsGrid.classList.add('list-view');
  } else {
    els.itemsGrid.classList.remove('list-view');
  }
}

function setActiveChip(container, activeBtn) {
  container.querySelectorAll('.chip').forEach((chip) => chip.classList.remove('active'));
  activeBtn.classList.add('active');
}

async function refreshTags() {
  const res = await fetch('/api/tags');
  const data = await res.json();
  state.tags = data;
  renderTags();
  renderTagOptions();
}

async function refreshItems() {
  const params = new URLSearchParams();
  if (state.filters.q) params.append('q', state.filters.q);
  if (state.filters.type) params.append('type', state.filters.type);
  if (state.filters.favorite) params.append('favorite', state.filters.favorite);
  if (state.filters.tagIds.size) {
    [...state.filters.tagIds].forEach((id) => params.append('tag_id', id));
  }
  const res = await fetch(`/api/items?${params.toString()}`);
  const data = await res.json();
  state.items = data;
  state.selection.clear();
  renderItems();
  updateBulkBar();
  applyView();
}

function renderTags() {
  els.tagList.innerHTML = '';
  state.tags.forEach((tag) => {
    const btn = document.createElement('div');
    btn.className = 'tag-pill';
    btn.dataset.id = tag.id;
    btn.innerHTML = `<span class="tag-color" style="background:${tag.color || '#7c4dff'}"></span><span>${tag.name}</span>`;
    if (state.filters.tagIds.has(tag.id)) btn.classList.add('active');
    btn.addEventListener('click', () => {
      if (state.filters.tagIds.has(tag.id)) state.filters.tagIds.delete(tag.id);
      else state.filters.tagIds.add(tag.id);
      refreshItems();
      renderTags();
    });
    els.tagList.appendChild(btn);
  });
}

function renderTagOptions() {
  els.tagOptions.innerHTML = '';
  state.tags.forEach((tag) => {
    const opt = document.createElement('button');
    opt.type = 'button';
    opt.className = 'tag-option' + (state.selectedTagsForForm.has(tag.id) ? ' active' : '');
    opt.dataset.id = tag.id;
    opt.textContent = tag.name;
    els.tagOptions.appendChild(opt);
  });
}

function renderItems() {
  els.itemsGrid.innerHTML = '';
  state.items.forEach((item) => {
    const card = document.createElement('article');
    card.className = 'card';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'select-box';
    checkbox.checked = state.selection.has(item.id);
    checkbox.addEventListener('change', (e) => {
      if (e.target.checked) state.selection.add(item.id);
      else state.selection.delete(item.id);
      updateBulkBar();
    });
    card.appendChild(checkbox);

    const favorite = document.createElement('button');
    favorite.className = 'icon-btn favorite' + (item.is_favorite ? ' active' : '');
    favorite.innerHTML = '★';
    favorite.addEventListener('click', async () => {
      await updateItem(item.id, { is_favorite: !item.is_favorite });
      toast(item.is_favorite ? '已取消收藏' : '已收藏');
      await refreshItems();
    });
    card.appendChild(favorite);

    const titleRow = document.createElement('div');
    titleRow.className = 'title-row';
    const icon = document.createElement('img');
    icon.className = 'favicon';
    if (item.url) {
      const domain = new URL(item.url).origin;
      icon.src = `${domain}/favicon.ico`;
      icon.loading = 'lazy';
      icon.onerror = () => (icon.style.opacity = '0');
    }
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = item.title;
    titleRow.append(icon, title);
    card.appendChild(titleRow);

    if (item.url) {
      const domain = document.createElement('div');
      domain.className = 'domain';
      try {
        domain.textContent = new URL(item.url).hostname;
      } catch {
        domain.textContent = item.url;
      }
      card.appendChild(domain);
    }

    if (item.content) {
      const preview = document.createElement('div');
      preview.className = 'content-preview';
      preview.textContent = item.content;
      card.appendChild(preview);
    }

    const tagsWrap = document.createElement('div');
    tagsWrap.className = 'tags';
    item.tags.forEach((tag) => {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = tag.name;
      badge.style.borderColor = tag.color || undefined;
      badge.style.color = tag.color || undefined;
      tagsWrap.appendChild(badge);
    });
    card.appendChild(tagsWrap);

    const actions = document.createElement('div');
    actions.className = 'actions';
    if (item.url) {
      const open = document.createElement('button');
      open.className = 'btn ghost small';
      open.textContent = '打开';
      open.addEventListener('click', () => window.open(item.url, '_blank'));
      actions.appendChild(open);
    }

    const edit = document.createElement('button');
    edit.className = 'btn ghost small';
    edit.textContent = '编辑';
    edit.addEventListener('click', () => openForm(item));

    const del = document.createElement('button');
    del.className = 'btn danger small';
    del.textContent = '删除';
    del.addEventListener('click', async () => {
      if (!confirm('确定删除该条目？')) return;
      await deleteItem(item.id);
      toast('已删除');
      refreshItems();
    });

    actions.append(edit, del);
    card.appendChild(actions);

    card.addEventListener('dblclick', () => {
      if (item.url) window.open(item.url, '_blank');
      else openForm(item);
    });

    els.itemsGrid.appendChild(card);
  });
}

function openForm(item) {
  els.modal.hidden = false;
  state.editingId = item ? item.id : null;
  els.modalTitle.textContent = item ? '编辑条目' : '新条目';
  els.itemForm.reset();
  state.selectedTagsForForm.clear();

  if (item) {
    els.itemForm.title.value = item.title;
    els.itemForm.type.value = item.type;
    els.itemForm.url.value = item.url || '';
    els.itemForm.content.value = item.content || '';
    els.itemForm.is_favorite.checked = item.is_favorite;
    item.tags.forEach((t) => state.selectedTagsForForm.add(t.id));
  } else {
    els.itemForm.type.value = 'website';
    els.itemForm.is_favorite.checked = false;
  }
  renderTagOptions();
  toggleTypeFields();
}

function closeForm() {
  els.modal.hidden = true;
  state.editingId = null;
}

function toggleTypeFields() {
  const type = els.itemForm.type.value;
  if (type === 'website') {
    els.urlField.style.display = '';
    els.contentField.querySelector('textarea').placeholder = '可选：为该网站添加备注';
  } else {
    els.urlField.style.display = 'none';
    els.contentField.querySelector('textarea').placeholder = '输入笔记内容';
  }
}

async function submitForm() {
  const formData = new FormData(els.itemForm);
  const title = formData.get('title').trim();
  if (!title) {
    toast('标题必填');
    return;
  }
  const type = formData.get('type');
  const url = formData.get('url');
  const content = formData.get('content');
  const is_favorite = formData.get('is_favorite') === 'on';

  const tagsFromInput = (formData.get('tagInput') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const tags = [
    ...tagsFromInput,
    ...state.tags
      .filter((t) => state.selectedTagsForForm.has(t.id))
      .map((t) => ({ id: t.id })),
  ];

  const payload = { title, type, url, content, is_favorite, tags };

  try {
    if (state.editingId) {
      await updateItem(state.editingId, payload);
      toast('已更新');
    } else {
      await createItem(payload);
      toast('已创建');
    }
    closeForm();
    refreshItems();
    refreshTags();
  } catch (err) {
    toast(err.message || '保存失败');
  }
}

async function createItem(data) {
  const res = await fetch('/api/items', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error((await res.json()).description || '创建失败');
  return res.json();
}

async function updateItem(id, data) {
  const res = await fetch(`/api/items/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error((await res.json()).description || '更新失败');
  return res.json();
}

async function deleteItem(id) {
  await fetch(`/api/items/${id}`, { method: 'DELETE' });
}

async function createTag(payload) {
  const res = await fetch('/api/tags', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('标签创建失败');
  return res.json();
}

function toast(message) {
  els.snackbar.textContent = message;
  els.snackbar.classList.add('show');
  setTimeout(() => els.snackbar.classList.remove('show'), 2200);
}

function debounce(fn, wait) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

function updateBulkBar() {
  const count = state.selection.size;
  els.selectedCount.textContent = count;
  els.bulkBar.hidden = count === 0;
}

async function bulkDelete() {
  if (!state.selection.size) return;
  if (!confirm(`删除 ${state.selection.size} 个条目？`)) return;
  for (const id of state.selection) {
    await deleteItem(id);
  }
  toast('批量删除完成');
  refreshItems();
}

async function bulkToggleFavorite() {
  if (!state.selection.size) return;
  const itemsMap = new Map(state.items.map((i) => [i.id, i]));
  for (const id of state.selection) {
    const current = itemsMap.get(id);
    if (!current) continue;
    await updateItem(id, { is_favorite: !current.is_favorite });
  }
  toast('收藏状态已更新');
  refreshItems();
}

async function bulkAddTag() {
  if (!state.selection.size) return;
  const name = prompt('输入要添加的标签');
  if (!name) return;
  let tag = state.tags.find((t) => t.name === name);
  if (!tag) {
    tag = await createTag({ name });
    await refreshTags();
  }
  for (const id of state.selection) {
    const item = state.items.find((i) => i.id === id);
    if (!item) continue;
    const tags = [...item.tags.map((t) => ({ id: t.id })), { id: tag.id }];
    await updateItem(id, { tags });
  }
  toast('标签已批量添加');
  refreshItems();
}

async function openExportMenu() {
  const format = prompt('导出格式: json 或 csv', 'json');
  if (!format) return;
  const res = await fetch(`/api/export?format=${format}`);
  if (!res.ok) {
    toast('导出失败');
    return;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = format === 'csv' ? 'export.csv' : 'export.json';
  a.click();
  URL.revokeObjectURL(url);
}

async function registerSW() {
  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('/static/service-worker.js');
    } catch (err) {
      console.warn('SW registration failed', err);
    }
  }
}
