(() => {
  const config = window.HambelelaPacking || {};
  const page = document.querySelector('.packing-list-page');
  const body = document.getElementById('packing-list-body');
  const labelMenu = document.getElementById('packing-label-menu');
  let priorityPopup = null;
  let priorityPopupTrigger = null;
  let priorityPopupTaskId = '';
  let statusPopup = null;
  let statusPopupTrigger = null;
  let statusPopupTaskId = '';
  let personPopup = null;
  let personPopupTrigger = null;
  let personPopupTaskId = '';
  let lastPackingModalTrigger = null;
  let labelInteractionScrollState = null;
  const panel = document.getElementById('packing-panel');
  const backdrop = document.getElementById('packing-backdrop');
  const panelTitle = document.getElementById('packing-panel-title');
  const panelItemId = document.getElementById('packing-panel-item-id');
  const panelSource = document.getElementById('packing-panel-source');
  const panelNotes = document.getElementById('packing-panel-notes');
  const panelActivity = document.getElementById('packing-panel-activity');
  const packingFileInput = document.querySelector('[data-packing-file-input]');
  const packingFileDrop = document.querySelector('[data-packing-file-drop]');
  const packingFilesList = document.querySelector('[data-packing-files-list]');
  const packingFileProgress = document.querySelector('[data-packing-file-progress]');
  const selectAll = document.querySelector('[data-packing-select-all]');
  const undoButton = document.querySelector('[data-packing-undo]');
  const countLabel = document.querySelector('[data-packing-count]');
  const createModal = document.getElementById('packing-create-modal');
  const invoiceModal = document.getElementById('packing-invoice-modal');
  const invoiceDraftBody = document.querySelector('[data-invoice-draft-body]');
  const distributionReview = document.querySelector('[data-packing-distribution-review]');
  const distributionBody = document.querySelector('[data-packing-distribution-body]');
  const distributionSummary = document.querySelector('[data-packing-distribution-summary]');
  const invoiceStatus = document.querySelector('[data-invoice-extract-status]');
  const invoiceProgress = document.querySelector('[data-invoice-progress]');
  const invoiceProgressTitle = document.querySelector('[data-invoice-progress-title]');
  const invoiceProgressText = document.querySelector('[data-invoice-progress-text]');
  const draftWorkloadSummary = document.querySelector('[data-draft-workload-summary]');
  const invoiceStepper = document.querySelector('[data-invoice-stepper]');
  const invoicePriority = document.querySelector('[data-invoice-priority]');

  if (!body || !config.dataUrl || !config.actionUrl) return;

  // Display all saved counts without changing the quantity editor or stored values.
  const packedQuantityStyle = document.createElement('style');
  packedQuantityStyle.textContent = `
    .packing-list-page .packing-group-table tr.packing-board-row:has(> td[data-column-key="quantity_packed"]),
    .packing-list-page .packing-group-table tr.packing-board-row > td[data-column-key="quantity_packed"] {
      height: auto !important;
      max-height: none !important;
    }
    .packing-list-page .packing-group-table td[data-column-key="quantity_packed"] .packing-editable-cell:not(.is-editing) {
      height: auto !important;
      max-height: none !important;
      padding-block: 4px;
    }
    .packing-list-page .packing-group-table td[data-column-key="quantity_packed"] .packing-editable-display {
      white-space: normal !important;
      overflow-wrap: anywhere;
      max-height: none !important;
    }
  `;
  document.head.append(packedQuantityStyle);

  let tasks = [];
  let packers = [];
  let currentUser = {};
  let totalRows = 0;
  let currentTask = null;
  let assignmentUnreadIds = new Set();
  let activePackingFileItemId = '';
  let packingFileListController = null;
  let packingFileRequestVersion = 0;
  let lastUndo = null;
  let invoiceDraftRows = [];
  let manualDraftRows = [];
  let manualWizardStep = 1;
  let packingCreatePending = false;
  let packingDraftMode = 'invoice';
  let invoiceImportId = '';
  const invoiceCorrectionStorageKey = 'hambelelaPackingInvoiceCorrectionsV1';
  let invoiceCorrectionDraft = null;
  let invoiceExtractionController = null;
  let invoiceExtractionVersion = 0;
  // Upload previews are page-local; discard drafts left by older versions.
  try { localStorage.removeItem(invoiceCorrectionStorageKey); } catch (_) { /* storage may be unavailable */ }
  let invoiceAutoRedistribute = true;
  let distributionReviewOpen = false;
  let monthlyReview = null, monthlyRequest = 0;
  let autoDistributionSnapshot = [];
  let packingFilesUploading = false;
  let packingFileUploadVersion = 0;
  let packingRefreshRequest = null;
  let packingRefreshVersion = 0;
  let packingRefreshTimer = null;
  let packingDataVersion = '';
  const failedPackingFiles = new Map();

  function isFrontDeskAdmin() {
    return ['front_desk_admin', 'front_desk_admin_employee'].includes(String(currentUser.role_key || ''));
  }

  function applyPackingToolbarAccess() {
    if (!isFrontDeskAdmin()) return;

    document.querySelectorAll([
      '[data-open-packing-create]',
      '[data-open-invoice]',
      '[data-find-packing-duplicates]',
      '[data-import-previous-packing]',
    ].join(',')).forEach((button) => button.remove());

    const refreshButton = document.querySelector('[data-packing-refresh]');
    const toolbar = refreshButton?.closest('.work-filter-actions');
    if (refreshButton && toolbar) toolbar.prepend(refreshButton);
  }
  let defaultPersonFilterApplied = false;
  let hasRenderedOnce = false;
  let previousTaskIds = new Set();
  let customColumns = [];
  const selected = new Set();
  const monthParts = new Intl.DateTimeFormat('en', { timeZone: 'Africa/Windhoek', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  const currentMonth = `${monthParts.find(part => part.type === 'year').value}-${monthParts.find(part => part.type === 'month').value}`;
  const state = { search: '', priority: '', status: '', person: '', website: '', sort: '', groupBy: 'month', date: currentMonth, page: 1, pageSize: 25 };

  let priorities = [
    ['top_critical', 'Top Critical', '#721B1A'],
    ['high', 'High', '#BB1B21'],
    ['medium', 'Medium', '#F07420'],
    ['low', 'Low', '#A8CA19']
  ];

  let statuses = [
    ['not_started', 'Not Started', '#C8BBB1'],
    ['packing', 'In Progress', '#F07420'],
    ['website', 'Website', '#AB3619'],
    ['done', 'Done', '#00C875'],
    ['packed_label_needed', 'Done, needs label', '#721B1A'],
    ['label_created', 'Label Created', '#6B4C3B'],
    ['correction_needed', 'Correction Needed', '#BB1B21'],
    ['done_needs_label', 'Done, needs label', '#721B1A']
  ];

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  })[char]);
  const normalize = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const completionStatusKeys = new Set(['done', 'website', 'packed_label_needed', 'done_needs_label']);
  const packingStatusIsCompleted = (value) => completionStatusKeys.has(normalize(value));
  const monthKey = (value) => String(value || '').slice(0, 7);
  const itemText = (item) => item[1] || item[0];
  const itemColor = (item) => item[2] || '#8c92a6';
  const findOption = (options, value) => options.find((item) => normalize(item[0]) === normalize(value) || normalize(itemText(item)) === normalize(value));
  const labelText = (options, value) => itemText(findOption(options, value) || [value, String(value || '').replace(/_/g, ' ')]);
  const labelColor = (options, value) => itemColor(findOption(options, value) || ['', '', '#8c92a6']);
  const packingLabelStorageKey = (field) => `hambelelaPackingLabels:${field}`;
  const baseColumnCount = 11;
  const totalColumnCount = () => baseColumnCount + customColumns.length;
  const packingColumnStoragePrefix = 'hambelelaPackingColumnWidths';
  let columnWidths = {};
  let loadedPackingColumnUser = '';

  const baseColumns = [
    { key: 'select', label: '', className: 'check-cell col-checkbox', width: 38 },
    { key: 'item', label: 'ITEM', className: 'col-item', width: 235 },
    { key: 'date_loaded', label: 'DATE LOADED', className: 'col-dateloaded', width: 130 },
    { key: 'priority', label: 'PRIORITY', className: 'col-priority', width: 140 },
    { key: 'quantity_to_pack', label: 'QUANTITY', className: 'col-qty', width: 150 },
    { key: 'person', label: 'PERSON RESPONSIBLE', className: 'col-person', width: 200, title: 'Person Responsible' },
    { key: 'quantity_packed', label: 'QUANTITY PACKED', className: 'col-qtypacked', width: 150 },
    { key: 'date_completed', label: 'DATE COMPLETED', className: 'col-datecompleted', width: 150 },
    { key: 'status', label: 'PACKING STATUS', className: 'col-packstatus', width: 140 },
    // This schema is shared by every role. Keep the stable `text` key for
    // existing widths and custom-column placement, but expose the field by
    // its actual editable name everywhere.
    { key: 'text', label: 'NOTES', className: 'col-text', width: 220 },
    { key: 'add', label: '+', className: 'add-column-cell col-add-btn', width: 48 }
  ];

  const packingColumnStorageKey = () => `${packingColumnStoragePrefix}:${String(currentUser.id || 'anonymous')}`;

  function loadPackingColumnWidths() {
    const userKey = packingColumnStorageKey();
    if (loadedPackingColumnUser === userKey) return;
    try {
      columnWidths = JSON.parse(localStorage.getItem(userKey) || '{}') || {};
    } catch (error) {
      columnWidths = {};
    }
    loadedPackingColumnUser = userKey;
  }

  function savePackingColumnWidths() {
    localStorage.setItem(packingColumnStorageKey(), JSON.stringify(columnWidths));
  }

  function packingColumnLimits(key) {
    if (key === 'item') return [160, 520];
    if (key === 'notes') return [42, 90];
    if (key === 'date_loaded') return [125, 260];
    if (key === 'priority') return [110, 220];
    if (key === 'quantity_to_pack') return [140, 420];
    if (key === 'person') return [145, 300];
    if (key === 'quantity_packed') return [140, 360];
    if (key === 'date_completed') return [130, 260];
    if (key === 'status') return [120, 240];
    if (key === 'text') return [180, 600];
    if (key.startsWith('custom_')) return [80, 400];
    return [80, 400];
  }

  function clampPackingColumnWidth(key, width) {
    const [minimum, maximum] = packingColumnLimits(key);
    return Math.min(maximum, Math.max(minimum, Math.round(Number(width) || minimum)));
  }

  function packingHeaderLabel(column) {
    return isWebsiteUpdatedColumn(column) ? 'Website Complete' : column.label;
  }

  function isWebsiteUpdatedColumn(column) {
    const identity = `${column?.col_key || ''} ${column?.col_name || ''}`
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return identity.includes('website updated') || identity.includes('website complete');
  }

  function websiteUpdatedColumns() {
    return customColumns.filter(isWebsiteUpdatedColumn);
  }

  function trailingCustomColumns() {
    return customColumns.filter((column) => !isWebsiteUpdatedColumn(column));
  }

  function columnDefinitions() {
    const addColumn = baseColumns[baseColumns.length - 1];
    const coreColumns = baseColumns.slice(0, -1);
    const customDefinition = (column) => ({
      key: column.col_key,
      label: String(column.col_name || '').toUpperCase(),
      className: 'col-custom',
      width: 140,
      customType: column.col_type,
      isCustom: true
    });
    const websiteColumns = websiteUpdatedColumns().map(customDefinition);
    const trailingColumns = trailingCustomColumns().map(customDefinition);
    const statusIndex = coreColumns.findIndex((column) => column.key === 'status');
    coreColumns.splice(statusIndex, 0, ...websiteColumns);
    return [...coreColumns, ...trailingColumns, addColumn];
  }

  function columnWidth(column) {
    const minWidth = column.key === 'select' ? 38 : column.key === 'add' ? 48 : 58;
    if (column.key === 'select') return 38;
    if (column.key === 'add') return 48;
    return clampPackingColumnWidth(column.key, columnWidths[column.key] || column.width || minWidth);
  }

  function packingColumnClass(key) {
    return ({
      select: 'col-check',
      item: 'col-item',
      notes: 'col-notes',
      date_loaded: 'col-date-loaded',
      priority: 'col-priority',
      quantity_to_pack: 'col-qty-pack',
      person: 'col-person',
      quantity_packed: 'col-packed',
      date_completed: 'col-date-completed',
      status: 'col-status',
      text: 'col-text',
      add: 'col-add'
    })[key] || 'col-custom';
  }

  function renderColGroup() {
    return `<colgroup>${columnDefinitions().map((column) => `<col class="${packingColumnClass(column.key)}" data-column-key="${esc(column.key)}" style="width:${columnWidth(column)}px">`).join('')}</colgroup>`;
  }

  function renderTableHeader(groupName = 'packing items') {
    return `
      <thead>
        <tr>
          ${columnDefinitions().map((column) => {
            if (column.key === 'select') {
              return `<th class="${esc(column.className)} packing-grid-cell--select" data-column-key="${esc(column.key)}">
                <input class="packing-selection-input packing-selection-input--all" type="checkbox" tabindex="-1" aria-hidden="true">
                <input type="checkbox" class="packing-checkbox-control" aria-checked="false" data-packing-select-all aria-label="Select all ${esc(groupName)} items">
              </th>`;
            }
            if (column.key === 'add') {
              return `<th class="${esc(column.className)}" data-column-key="${esc(column.key)}"><button type="button" data-add-packing-column>+</button></th>`;
            }
            const customAttrs = column.isCustom ? `data-custom-header="${esc(column.key)}" data-col-type="${esc(column.customType || 'text')}"` : `data-packing-column="${esc(column.key)}"`;
            const title = column.title ? ` title="${esc(column.title)}"` : '';
            const websiteClass = isWebsiteUpdatedColumn(column) ? ' packing-grid-header-cell--website-updated' : '';
            return `<th class="${esc(column.className)}${websiteClass}" data-column-key="${esc(column.key)}" ${customAttrs}${title}><span class="packing-column-heading-label">${esc(packingHeaderLabel(column))}</span></th>`;
          }).join('')}
        </tr>
      </thead>
    `;
  }

  function renderBoardMessage(message, actions = '') {
    return `
      <section class="packing-empty-panel">
        <strong>${esc(message)}</strong>
        ${actions}
      </section>
    `;
  }

  function columnKeySelector(key) {
    return String(key || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  function applyColumnWidths() {
    const variableNames = {
      select: '--col-select', item: '--col-item', notes: '--col-notes', date_loaded: '--col-date-loaded',
      priority: '--col-priority', quantity_to_pack: '--col-quantity', person: '--col-person',
      quantity_packed: '--col-packed', date_completed: '--col-date-completed',
      status: '--col-status', text: '--col-text'
    };
    document.querySelectorAll('.packing-date-group').forEach((group) => {
      columnDefinitions().forEach((column) => {
        if (variableNames[column.key]) group.style.setProperty(variableNames[column.key], `${columnWidth(column)}px`);
      });
    });
    document.querySelectorAll('.packing-group-table').forEach((table) => {
      columnDefinitions().forEach((column) => {
        const width = columnWidth(column);
        if (column.key === 'select') return;
        const selector = `[data-column-key="${columnKeySelector(column.key)}"]`;
        table.querySelectorAll(selector).forEach((cell) => {
          cell.style.setProperty('width', `${width}px`, 'important');
          cell.style.setProperty('min-width', `${width}px`, 'important');
          cell.style.setProperty('max-width', `${width}px`, 'important');
        });
      });
    });
  }

  function renderPackingDate(task, field, canEdit) {
    const value = String(task[field] || '');
    if (!canEdit) return esc(value ? formatDate(value) : '');
    const id = `packing-${field}-${task.id}`;
    return `<div class="packing-inline-date" data-portal-date-field>
      <input id="${id}-display" class="portal-date-input packing-date-display${value ? '' : ' is-empty'}" type="text" data-enable-time="true" data-submit-target="#${id}" placeholder="Set date" aria-label="${field === 'date_loaded' ? 'Date Loaded' : 'Date Completed'}">
      <input id="${id}" type="hidden" value="${esc(value ? value.slice(0, 16).replace('T', ' ') : '')}" data-packing-date-value="${esc(field)}" data-task-id="${esc(task.id)}">
      <button type="button" class="portal-date-trigger packing-date-edit-icon" aria-label="Edit date"><i data-lucide="calendar-days"></i></button>
    </div>`;
  }

  function loadStoredPackingLabels() {
    try {
      const storedStatuses = JSON.parse(localStorage.getItem(packingLabelStorageKey('packing_status')) || 'null');
      if (Array.isArray(storedStatuses) && storedStatuses.length) {
        statuses = storedStatuses
          .filter((item) => Array.isArray(item) && item.length >= 3)
          .map((item) => {
            const key = String(item[0] || normalize(item[1]));
            return [key, String(item[1] || item[0]), String(item[2] || '#8c92a6')];
          });
      }
    } catch (error) {
      localStorage.removeItem(packingLabelStorageKey('packing_status'));
    }
  }

  function labelOptionsFor(field) {
    return field === 'priority'
      ? priorities
      : field === 'assigned_employee_id'
        ? [['', 'Unassigned', '#bdbdbd'], ...packers.map((packer) => [String(packer.id), packer.full_name, '#579bfc'])]
        : statuses;
  }

  function savePackingLabels(field, options) {
    const normalizedOptions = options
      .filter((item) => String(item[1] || '').trim() !== '')
      .map((item) => [String(item[0] || normalize(item[1])), String(item[1] || item[0]), String(item[2] || '#8c92a6')]);
    if (field === 'packing_status') {
      statuses = normalizedOptions;
      localStorage.setItem(packingLabelStorageKey(field), JSON.stringify(statuses));
      render();
    }
  }

  loadStoredPackingLabels();

  async function post(action, fields = {}) {
    const form = new FormData();
    form.set('action', action);
    Object.entries(fields).forEach(([key, value]) => form.set(key, value ?? ''));
    const response = await fetch(config.actionUrl, { method: 'POST', body: form, credentials: 'same-origin' });
    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      const clean = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      throw new Error(clean || 'Server returned an invalid response.');
    }
    if (!response.ok || !data.ok) throw new Error(data.message || 'Action failed');
    return data;
  }

  async function readJson(response) {
    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      const clean = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      throw new Error(clean || 'Server returned an invalid response.');
    }
    if (!response.ok || !data.ok) {
      throw new Error(data.message || 'Could not load packing list.');
    }
    return data;
  }

  function setCount(message) {
    if (countLabel) countLabel.textContent = message;
  }

  function setMetric(name, value) {
    document.querySelectorAll(`[data-packing-metric="${name}"]`).forEach((node) => {
      node.textContent = String(value);
    });
  }

  function updateMetrics(source = tasks) {
    renderPackerWorkloadCards(source);
    const total = source.length;
    const done = source.filter((task) => packingStatusIsCompleted(task.packing_status)).length;
    const packing = source.filter((task) => normalize(task.packing_status) === 'packing').length;
    const website = source.filter((task) => Number(task.packing_website_confirmed || 0) === 1).length;
    const pending = source.filter((task) => !packingStatusIsCompleted(task.packing_status)).length;
    const unassigned = source.filter((task) => !Number(task.assigned_employee_id || 0)).length;
    setMetric('total', total);
    setMetric('packing', packing);
    setMetric('done', done);
    setMetric('website', website);
    setMetric('pending', pending);
    setMetric('unassigned', unassigned);
  }

  function setUndo(changes) {
    lastUndo = changes && changes.length ? changes : null;
    if (undoButton) undoButton.disabled = !lastUndo;
  }

  function workloadQuantity(value, receivedStock = '') {
    const totals = { weight: 0, volume: 0, count: 0, unknown: false };
    const text = String(value ?? '').trim()
      .replace(/individual\s+items?\b/gi,'units')
      .replace(/(\d+)\s*packs?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(kg|g|ml|l)\b/gi,'$2$3($1)')
      .replace(/(\d+(?:\.\d+)?)\s*(kg|g|ml|l)\s*-\s*(\d+)\s*packs?\b/gi,'$1$2($3)')
      .replace(/(\d+)\s*\(\s*(\d+(?:\.\d+)?)\s*(kg|g|ml|l)\s*\)/gi,'$2$3($1)');
    if (text === '0') return totals;
    // The received quantity carries the confirmed invoice unit. A plan's
    // package count (or a product name) is not proof the stock is count-based.
    if (/^\d+$/.test(text) && Number.isSafeInteger(Number(text)) &&
        /^\s*\d+(?:\.\d+)?\s*(?:units?|pieces?|pcs?|each|ea|individual\s+items?|labels?|bottles?|jars?|packs?|pouch(?:es)?|tea\s*bags?)\s*$/i.test(String(receivedStock))) {
      totals.count = Number(text); return totals;
    }
    const pattern = /(\d+(?:\.\d+)?)\s*(kilograms?|kgs?|grams?|g|millilitres?|ml|litres?|liters?|lt|l|pieces?|pcs?|units?)\b\s*(?:\(\s*(\d+)\s*\)|[x*]\s*(\d+))?/gi;
    const remainder = text.replace(pattern, (_, amount, unitName, bracketCount, timesCount) => {
      const unit = parsePackUnit(unitName);
      if (!unit) return _;
      totals[unit.dimension] += Number(amount) * unit.factor * Number(bracketCount ?? timesCount ?? 1);
      return '';
    }).replace(/[\s,+;]+/g, '');
    totals.unknown = !text || Boolean(remainder);
    return totals;
  }

  function packerWorkloadTotals(rows, people) {
    const empty = () => ({weight:0, volume:0, count:0, unknown:0});
    const groups = new Map(people.filter(person => person.role_key === 'packer').map(person => [String(person.id), {name:person.full_name, assigned:empty(), remaining:empty(), completed:empty(), rows:0}]));
    function add(target, quantity) {
      for (const key of ['weight','volume','count']) target[key] += quantity[key];
      if (quantity.unknown) target.unknown++;
    }
    for (const row of rows) {
      const key = String(row.assigned_employee_id || '');
      if (!groups.has(key)) continue;
      const group = groups.get(key);
      const planned = workloadQuantity(row.quantity_planned, row.received_weight);
      group.rows++;
      add(group.assigned, planned);
      if (packingStatusIsCompleted(row.packing_status)) add(group.completed, workloadQuantity(row.quantity_packed, row.received_weight));
      else add(group.remaining, planned);
    }
    return [...groups.values()];
  }

  function renderPackerWorkloadCards(rows) {
    let panel = document.querySelector('[data-packer-workload-cards]');
    if (currentUser.role_key !== 'owner_admin') { if (panel) panel.hidden = true; return; }
    if (!panel) {
      panel = document.createElement('section');
      panel.dataset.packerWorkloadCards = '';
      panel.className = 'packing-owner-workloads';
      panel.setAttribute('aria-label', 'Packer workload');
      document.getElementById('packingListViewport')?.before(panel);
      const style = document.createElement('style');
      style.textContent = '.packing-owner-workloads{margin:10px 0;color:#34433c;font:12px Jost,sans-serif}.packing-owner-workloads>p{margin:4px 0 8px;color:#68756a}.packing-owner-workload-grid{display:grid;grid-template-columns:1fr;gap:8px}.packing-owner-workloads article{border:1px solid #dfe5d8;border-left:3px solid #728159;border-radius:9px;background:#fff;padding:10px 12px;display:grid;grid-template-columns:160px minmax(0,1fr);align-items:center;gap:14px;transition:box-shadow .18s}.packing-owner-workloads article:hover{box-shadow:0 4px 14px #34433c12}.packing-owner-workloads h3{font-size:12px;margin:0;font-weight:500}.packing-owner-workloads dl{margin:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.packing-owner-workloads dl>div{padding:0 0 0 12px;border-left:1px solid #edf0e8}.packing-owner-workloads dt{color:#697560;margin-bottom:1px}.packing-owner-workloads dd{margin:0;font-variant-numeric:tabular-nums}.packing-owner-workloads small{display:block;color:#936320;margin-top:3px}.packing-owner-workloads details{font-size:11px;color:#68756a;margin:4px 0 8px}.packing-owner-workloads summary{cursor:pointer}.packing-owner-workloads details p{max-width:560px;margin:4px 0}@media(max-width:520px){.packing-owner-workload-grid{grid-template-columns:1fr;gap:6px}.packing-owner-workloads article{padding:8px;min-width:0;grid-template-columns:1fr;gap:8px}.packing-owner-workloads dl{gap:6px}.packing-owner-workloads dl>div{padding-left:6px}.packing-owner-workloads dd{font-size:11px;overflow-wrap:anywhere}}';
      document.head.append(style);
    }
    panel.hidden = false;
    const format = total => `${(total.weight/1000).toLocaleString(undefined,{maximumFractionDigits:3})} kg · ${(total.volume/1000).toLocaleString(undefined,{maximumFractionDigits:3})} L · ${total.count.toLocaleString()} pieces${total.unknown ? `<small>${total.unknown} row(s) have missing or unclear quantities; totals are partial.</small>` : ''}`;
    const period = !state.date ? 'All dates — historical totals' : /^\d{4}-\d{2}$/.test(state.date) ? monthLabel(state.date) : `Year ${state.date}`;
    panel.innerHTML = `<strong>Packer workload · ${esc(period)}</strong>${state.date !== currentMonth ? ' <button type="button" class="pk-btn" data-packing-current-month>Current month</button>' : ''}<details><summary>About these totals · all matching items, not just this page</summary><p>The period filters rows by date loaded. Still to pack shows planned quantities on unfinished rows. Completed output uses only recorded packed quantities on completed rows, grouped by current assignee—not a historical performance score. Kilograms, litres and units stay separate. Other active filters also apply.</p></details><div class="packing-owner-workload-grid">${packerWorkloadTotals(rows, packers).map(group => `<article><h3>${esc(group.name)} · ${group.rows} items</h3><dl><div><dt>Assigned plan</dt><dd>${format(group.assigned)}</dd></div><div><dt>Still to pack</dt><dd>${format(group.remaining)}</dd></div><div><dt>Completed output</dt><dd>${format(group.completed)}</dd></div></dl></article>`).join('')}</div>`;
  }

  function selectedIdsFor(taskId) {
    const id = String(taskId);
    return selected.has(id) && selected.size > 1 ? [...selected] : [id];
  }

  function taskFieldValue(task, field) {
    if (!task) return '';
    if (field === 'notes') return task.packer_notes ?? '';
    return task[field] ?? '';
  }

  async function updateTasksField(ids, field, value) {
    const changes = ids.map((id) => {
      const task = tasks.find((item) => String(item.id) === String(id));
      return { id, field, value: taskFieldValue(task, field) };
    });
    let result;
    if (ids.length > 1) {
      result = await post('bulk_update', { task_ids: ids.join(','), field, value });
    } else {
      result = await post('update_field', { task_id: ids[0], field, value });
    }
    const returnedRows = new Map((result.updated_rows || []).map((row) => [String(row.id), row]));
    tasks.forEach((task) => {
      if (ids.includes(String(task.id))) {
        if (field === 'notes') task.packer_notes = value;
        else task[field] = value;
        const returned = returnedRows.get(String(task.id));
        if (returned) {
          Object.keys(returned).forEach((key) => { if (key !== 'id') task[key] = returned[key]; });
        }
        if (field === 'assigned_employee_id') {
          const packer = packers.find((item) => String(item.id) === String(value));
          task.assigned_name = packer?.full_name || '';
        }
      }
    });
    setUndo(changes);
    return result;
  }

  function websiteInitials(name) {
    return String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join('') || '?';
  }

  function formatWebsiteDate(value) {
    const date = new Date(String(value || '').replace(' ', 'T'));
    return Number.isNaN(date.getTime()) ? String(value || '') : date.toLocaleString([], {
      day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit'
    });
  }

  function renderWebsiteConfirmation(task) {
    if (!currentUser.can_view_front_website) return;
    let websiteSection = panel.querySelector('.packing-item-website-section');
    if (!websiteSection) {
      websiteSection = document.createElement('section');
      websiteSection.className = 'packing-item-section packing-item-website-section';
      websiteSection.innerHTML = '<h2 class="packing-item-section-title">Front-desk website update</h2><p class="packing-item-section-subtitle">Update the live product information, then confirm here. This is separate from the packing-list checkbox.</p><label class="packing-panel-website-toggle packing-website-control" data-packing-website-control><input type="checkbox" data-packing-panel-website><span>Website updated</span><span data-packing-website-confirmed hidden>Confirmed</span></label><dl class="packing-panel-website-audit"><div><dt>Updated</dt><dd data-packing-website-updated-at></dd></div><div><dt>Updated by</dt><dd data-packing-website-updated-by></dd></div></dl>';
    }
    const activeTab = panel.querySelector('[data-packing-panel-tab].is-active')?.dataset.packingPanelTab;
    const destination = panel.querySelector('[data-packing-panel-name="website"]');
    destination?.append(websiteSection);
    websiteSection.hidden = false;
    const title = websiteSection.querySelector('h2');
    if (title) title.textContent = 'Front-desk website update';
    const description = websiteSection.querySelector('.packing-item-section-subtitle');
    if (description) description.textContent = 'Update the live website, then confirm here. Separate from the packing checkbox; original saved confirmation dates are retained for performance tracking.';
    const audit = task?.frontdesk_website || {};
    const confirmed = Boolean(audit.updated);
    const websiteToggle = panel.querySelector('[data-packing-panel-website]');
    const control = panel.querySelector('[data-packing-website-control]');
    const badge = panel.querySelector('[data-packing-website-confirmed]');
    const updatedAt = panel.querySelector('[data-packing-website-updated-at]');
    const updatedBy = panel.querySelector('[data-packing-website-updated-by]');
    const completedBy = panel.querySelector('[data-website-completed-by]');
    const person = audit.updated_by || {};
    const name = person.name || (confirmed ? 'User not recorded' : '');
    const role = person.role || '';
    if (websiteToggle) {
      websiteToggle.checked = confirmed;
      websiteToggle.disabled = confirmed || !currentUser.can_confirm_front_website;
    }
    control?.classList.toggle('is-locked', confirmed || !currentUser.can_confirm_front_website);
    if (badge) badge.hidden = !confirmed;
    if (updatedAt) updatedAt.textContent = confirmed
      ? (audit.updated_at ? formatWebsiteDate(audit.updated_at) : 'Updated date not recorded')
      : 'Not updated';
    if (updatedBy) updatedBy.textContent = confirmed ? name : '—';
    if (completedBy) completedBy.hidden = !confirmed;
    const nameNode = panel.querySelector('[data-website-updated-by-name]');
    const roleNode = panel.querySelector('[data-website-updated-by-role]');
    const initialsNode = panel.querySelector('[data-website-updated-by-initials]');
    if (nameNode) nameNode.textContent = name;
    if (roleNode) roleNode.textContent = role;
    if (initialsNode) initialsNode.textContent = websiteInitials(name);
  }

  function updateDateCompletedCells(ids) {
    ids.forEach((id) => {
      const task = tasks.find((item) => String(item.id) === String(id));
      if (!task) return;
      document.querySelectorAll(`tr[data-task-id="${CSS.escape(String(id))}"] [data-column-key="date_completed"]`).forEach((cell) => {
        cell.innerHTML = renderPackingDate(task, 'date_completed', canEditTask(task));
      });
      document.querySelectorAll(`[data-mobile-date-completed="${CSS.escape(String(id))}"]`).forEach((cell) => {
        cell.textContent = task.date_completed ? formatDate(task.date_completed) : '';
        cell.classList.toggle('is-empty', !task.date_completed);
      });
    });
    if (typeof window.initialisePortalDatePickers === 'function') window.initialisePortalDatePickers(body);
    if (window.lucide) window.lucide.createIcons();
  }

  async function undoLast() {
    if (!lastUndo) return;
    const changes = lastUndo;
    setUndo(null);
    for (const change of changes) {
      await post('update_field', { task_id: change.id, field: change.field, value: change.value });
    }
    await refresh();
  }

  function formatDate(value) {
    const date = new Date(String(value || '').replace(' ', 'T'));
    return Number.isNaN(date.getTime()) ? esc(value || '') : date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function monthLabel(key) {
    const date = new Date(`${key}-01T12:00:00`);
    return Number.isNaN(date.getTime()) ? key : date.toLocaleDateString([], { month: 'long', year: 'numeric' });
  }

  function duration(start, end) {
    if (!start || !end) return '';
    const startDate = new Date(String(start).replace(' ', 'T'));
    const endDate = new Date(String(end).replace(' ', 'T'));
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return '';
    const minutes = Math.max(0, Math.round((endDate - startDate) / 60000));
    return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  }

  function renderLabel(task, field, value, options) {
    if (field === 'priority') {
      return `<div class="packing-priority-component" data-priority-component data-item-id="${esc(task.id)}" data-priority="${esc(normalize(value).replace(/_/g, '-'))}" data-priority-key="${esc(normalize(value).replace(/_/g, '-'))}" style="--priority-colour:${esc(labelColor(options, value))};--priority-text-colour:${esc((findOption(options, value) || [])[3] || readablePriorityTextColour(labelColor(options, value)))}">
        <button type="button" class="packing-priority-trigger" aria-haspopup="menu" aria-expanded="false" data-packing-label="priority" data-task-id="${esc(task.id)}">
          <span class="packing-priority-trigger-label">${esc(labelText(options, value))}</span>
        </button>
      </div>`;
    }
    const kind = field === 'priority'
      ? 'packing-priority-pill'
      : field === 'packing_status'
        ? 'packing-status-pill'
        : 'packing-person-pill';
    return `<button type="button" class="board-label packing-pill ${kind}" style="--label-color:${esc(labelColor(options, value))}" data-state="${esc(normalize(value))}" data-packing-label="${esc(field)}" data-task-id="${esc(task.id)}">${esc(labelText(options, value))}</button>`;
  }

  const packingMobileViewport = window.matchMedia('(max-width: 767px)');
  let packingTouchDown = false, packingScrollUntil = 0, packingRenderTimer = null;
  const packingInteracting = () => packingMobileViewport.matches && (packingTouchDown || Date.now() < packingScrollUntil);
  document.addEventListener('pointerdown', event => {
    if (packingMobileViewport.matches && event.target.closest('.packing-month-scroll')) packingTouchDown = true;
  }, {passive:true});
  const finishPackingTouch = () => { packingTouchDown = false; packingScrollUntil = Date.now() + 250; };
  window.addEventListener('pointerup', finishPackingTouch, {passive:true});
  window.addEventListener('pointercancel', finishPackingTouch, {passive:true});
  window.addEventListener('blur', finishPackingTouch);
  window.addEventListener('scroll', () => {
    if (packingMobileViewport.matches) packingScrollUntil = Date.now() + 250;
  }, {capture:true, passive:true});

  function capturePackingScrollState(source) {
    const container = source?.closest('[data-portal-horizontal-scroll-source]')
      || source?.closest('.packing-list-viewport')
      || document.querySelector('[data-packing-list-table-scroll]');
    return { windowX: window.scrollX, windowY: window.scrollY, container, left: container?.scrollLeft || 0, top: container?.scrollTop || 0, active: document.activeElement };
  }

  function restorePackingScrollState(state, focusTarget = null) {
    if (!state) return;
    // Mobile uses normal page scrolling. Never replay a stale vertical position.
    if (packingMobileViewport.matches) {
      if (!packingInteracting()) {
        const target = focusTarget?.isConnected ? focusTarget : null;
        target?.focus?.({preventScroll:true});
      }
      return;
    }
    requestAnimationFrame(() => {
      window.scrollTo({ left: state.windowX, top: state.windowY, behavior: 'auto' });
      if (state.container?.isConnected) { state.container.scrollLeft = state.left; state.container.scrollTop = state.top; }
      const target = focusTarget?.isConnected ? focusTarget : state.active?.isConnected ? state.active : null;
      target?.focus?.({ preventScroll: true });
    });
  }

  let packingToolsData = null;
  let packingToolsTab = 'trash';
  const packingTrashSelection = new Set();
  let packingTrashBulkInFlight = false;

  function packingTrashCheckbox(id, label, checked = false, selectAll = false, mixed = false) {
    const attribute = selectAll ? 'data-trash-select-all' : `data-trash-select="${esc(id)}"`;
    const state = mixed ? 'mixed' : checked ? 'true' : 'false';
    return `<span class="packing-trash-checkbox-wrap"><input class="packing-selection-input" type="checkbox" tabindex="-1" aria-hidden="true" ${checked ? 'checked' : ''}><button type="button" class="packing-checkbox-control" role="checkbox" aria-checked="${state}" ${attribute} aria-label="${esc(label)}"><svg class="packing-checkbox-tick" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.3 6.2 4.8 8.6 9.8 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="packing-checkbox-minus" aria-hidden="true"></span></button></span>`;
  }

  function formatToolDate(value) {
    if (!value) return 'Unknown date';
    const date = new Date(String(value).replace(' ', 'T'));
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  }

  function packingActivityMarkup(row) {
    let meta = {};
    try { meta = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : (row.metadata || {}); } catch (error) { meta = {}; }
    const item = row.item_name || `Packing item #${row.packing_item_id || ''}`;
    const change = meta.field ? ` · ${meta.field}: ${meta.old_value || ''} → ${meta.new_value || ''}` : '';
    return `<article class="packing-activity-row"><div class="packing-activity-icon"><i data-lucide="history"></i></div><div class="packing-activity-content"><div class="packing-activity-heading"><strong>${esc(String(row.action || '').replace(/_/g, ' '))}</strong><time>${esc(formatToolDate(row.created_at))}</time></div><p>${esc(item + change)}</p><div class="packing-activity-meta">${esc(row.performed_by || 'System')} · Packing List</div></div></article>`;
  }

  function renderPackingTools() {
    const holder = document.querySelector('[data-packing-tools-body]');
    if (!holder || !packingToolsData) return;
    if (packingToolsTab === 'trash') {
      const rows = packingToolsData.trash || [];
      const visibleIds = rows.map((row) => String(row.id));
      [...packingTrashSelection].forEach((id) => { if (!visibleIds.includes(id)) packingTrashSelection.delete(id); });
      const selectedCount = visibleIds.filter((id) => packingTrashSelection.has(id)).length;
      const allSelected = rows.length > 0 && selectedCount === rows.length;
      const mixed = selectedCount > 0 && !allSelected;
      holder.innerHTML = rows.length ? `<div class="packing-trash-selection-toolbar">${packingTrashCheckbox('', 'Select all visible trash items', allSelected, true, mixed)}<span>Select all</span><span class="packing-trash-selection-count" aria-live="polite">${selectedCount} item${selectedCount === 1 ? '' : 's'} selected</span></div><div class="packing-trash-list">${rows.map((row) => { const checked = packingTrashSelection.has(String(row.id)); return `<article class="packing-trash-row${checked ? ' is-selected' : ''}" data-trash-id="${esc(row.id)}"><div class="packing-trash-selector">${packingTrashCheckbox(row.id, `Select ${row.item_name || 'packing item'}`, checked)}</div><div class="packing-trash-main"><strong>${esc(row.item_name)}</strong><span>Deleted by ${esc(row.deleted_by_name || 'Unknown')} · ${esc(formatToolDate(row.deleted_at))}</span><span>${Math.max(0, Number(row.days_remaining || 0))} days remaining</span></div><div class="packing-trash-meta"><span>${esc(String(row.date_loaded || '').slice(0, 7))}</span><span>${esc(row.quantity_planned || '')}</span></div>${packingToolsData.canManageTools ? `<div class="packing-trash-actions"><button type="button" class="packing-trash-action packing-trash-action--restore" data-restore-packing-item="${esc(row.id)}"><svg class="packing-trash-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8v5h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.6 12.4A7.5 7.5 0 1 0 8 6.8L4 10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Restore</span></button>${packingToolsData.canPermanentDelete ? `<button type="button" class="packing-trash-action packing-trash-action--delete" data-delete-packing-item-permanently="${esc(row.id)}"><svg class="packing-trash-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 11v5M14 11v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span>Delete forever</span></button>` : ''}</div>` : ''}</article>`; }).join('')}</div><div class="packing-trash-bulk-bar${selectedCount ? ' is-visible' : ''}" aria-hidden="${selectedCount ? 'false' : 'true'}"><strong>${selectedCount} item${selectedCount === 1 ? '' : 's'} selected.</strong><button type="button" class="pk-btn pk-btn--secondary" data-trash-bulk="restore">Restore selected</button>${packingToolsData.canPermanentDelete ? '<button type="button" class="pk-btn pk-btn--danger" data-trash-bulk="delete">Delete selected forever</button>' : ''}<button type="button" class="pk-btn pk-btn--secondary" data-trash-clear-selection>Clear selection</button><span class="packing-trash-bulk-error" data-trash-bulk-error role="alert"></span></div>` : '<div class="packing-tools-empty"><strong>Trash is empty</strong><span>Deleted Packing List items will appear here.</span></div>';
    } else if (packingToolsTab === 'archived') {
      const rows = packingToolsData.archived || [];
      holder.innerHTML = rows.length ? `<div class="packing-trash-list">${rows.map((row) => `<article class="packing-trash-row is-archived"><div class="packing-trash-main"><strong>${esc(row.item_name)}</strong><span>Archived by ${esc(row.archived_by_name || 'Unknown')} · ${esc(formatToolDate(row.archived_at))}</span></div><div class="packing-trash-meta"><span>${esc(row.quantity_planned || '')}</span></div>${packingToolsData.canManageTools ? `<div class="packing-trash-actions"><button type="button" class="pk-btn pk-btn--secondary" data-restore-archived-item="${esc(row.id)}">Restore to active</button></div>` : ''}</article>`).join('')}</div>` : '<div class="packing-tools-empty"><strong>No archived items</strong><span>Archived Packing List rows will appear here.</span></div>';
    } else if (packingToolsTab === 'activity' || packingToolsTab === 'import-history') {
      const rows = packingToolsTab === 'activity' ? packingToolsData.activity || [] : packingToolsData.syncHistory || [];
      /* Legacy inline renderer retained as a comment for this replacement.
      holder.innerHTML = `<div class="packing-tools-list-head"><strong>${packingToolsTab === 'activity' ? 'Activity log' : 'Import / sync history'}</strong></div>${rows.length ? `<div class="packing-activity-list">${rows.map((row) => { let meta={}; try{meta=typeof row.metadata==='string'?JSON.parse(row.metadata):row.metadata||{}}catch{} return `<article class="packing-activity-row"><div class="packing-activity-icon"><i data-lucide="history"></i></div><div class="packing-activity-content"><div class="packing-activity-heading"><strong>${esc(String(row.action || '').replace(/_/g, ' '))}</strong><time>${esc(formatToolDate(row.created_at))}</time></div><p>${esc(row.item_name || `Packing item #${row.packing_item_id || ''}`)}${meta.field ? ` · ${esc(meta.field)}: ${esc(meta.old_value || '')} → ${esc(meta.new_value || '')}` : ''}</p><div class="packing-activity-meta">${esc(row.performed_by || 'System')} · Packing List</div></div></article>`; }).join('')}</div>` : '<div class="packing-tools-empty"><strong>No activity found</strong><span>Meaningful Packing List changes will appear here.</span></div>';
      */
      holder.innerHTML = `<div class="packing-tools-list-head"><strong>${packingToolsTab === 'activity' ? 'Activity log' : 'Import history'}</strong></div>${rows.length ? `<div class="packing-activity-list">${rows.map(packingActivityMarkup).join('')}</div>` : '<div class="packing-tools-empty"><strong>No activity found</strong><span>Meaningful Packing List changes will appear here.</span></div>'}`;
    } else if (packingToolsTab === 'columns') {
      holder.innerHTML = `<section class="packing-tools-column-settings"><div class="packing-tools-column-settings-icon"><i data-lucide="columns-3"></i></div><div class="packing-tools-column-settings-copy"><h3>Column widths</h3><p>Restore the Packing List columns to their original widths for this account and device.</p></div><button type="button" class="pk-btn pk-btn--secondary" data-reset-packing-columns><i data-lucide="rotate-ccw"></i><span>Reset column widths</span></button></section>`;
    } else {
      holder.innerHTML = `<section class="packing-tools-bulk"><h3>Bulk actions</h3><p>${selected.size} rows currently selected.</p><div class="packing-tools-bulk-actions"><button class="pk-btn pk-btn--secondary" data-tools-bulk="archive">Archive selected</button><button class="pk-btn pk-btn--danger" data-tools-bulk="delete">Move selected to Trash</button><button class="pk-btn pk-btn--secondary" data-packing-export>Export selected rows</button></div></section>`;
    }
    if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
  }

  async function loadPackingTools() {
    packingToolsData = await post('tools_data');
    renderPackingTools();
  }

  function priorityDefinition(key) {
    return findOption(priorities, key) || null;
  }

  function readablePriorityTextColour(hex) {
    const clean = String(hex || '').replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(clean)) return '#FFFFFF';
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 165 ? '#1A1A1A' : '#FFFFFF';
  }

  function applyPriorityLabelDefinitions(definitions) {
    priorities = definitions.map((item) => [String(item.key || ''), String(item.label || ''), String(item.color || '#AB3619'), String(item.textColor || readablePriorityTextColour(item.color))]);
    window.portalPriorityLabels = definitions;
    document.querySelectorAll('[data-priority-component]').forEach((component) => {
      const definition = priorityDefinition(component.dataset.priority);
      if (!definition) return;
      component.dataset.priorityKey = normalize(definition[0]).replace(/_/g, '-');
      component.style.setProperty('--priority-colour', itemColor(definition));
      component.style.setProperty('--priority-text-colour', definition[3] || readablePriorityTextColour(itemColor(definition)));
      const label = component.querySelector('.packing-priority-trigger-label');
      if (label) label.textContent = itemText(definition);
    });
    const colourByClass = { critical: itemColor(priorityDefinition('top_critical') || []), high: itemColor(priorityDefinition('high') || []), medium: itemColor(priorityDefinition('medium') || []), low: itemColor(priorityDefinition('low') || []) };
    document.querySelectorAll('.packing-priority-summary .packing-summary-segment,.priority-summary-bar .packing-summary-segment').forEach((segment) => {
      const key = Object.keys(colourByClass).find((name) => segment.classList.contains(name) || segment.classList.contains(`priority-${name}`));
      if (key) segment.style.setProperty('--segment-colour', colourByClass[key]);
    });
  }

  function renderEditableCell(task, field, label, placeholder = '') {
    const value = String(task[field] || '');
    const emptyDisplay = ['notes', 'quantity_packed'].includes(field) ? '' : esc(placeholder || '—');
    return `<div class="packing-editable-cell${field === 'notes' ? ' packing-editable-cell--notes' : ''}${['notes', 'quantity_packed'].includes(field) && !value ? ' is-empty' : ''}" data-packing-editable-cell data-item-id="${esc(task.id)}" data-field="${esc(field)}" data-value="${esc(value)}" tabindex="0" role="button" aria-label="Edit ${esc(label)}" title="${esc(value)}">
      <span class="packing-editable-display">${value ? esc(value) : emptyDisplay}</span>
      <input type="text" class="packing-editable-input${field === 'quantity_planned' ? ' packing-quantity-input' : ''}" value="${esc(value)}" aria-label="${esc(label)}" placeholder="${esc(field === 'quantity_planned' ? 'Enter quantity or packing note' : placeholder)}"${field === 'quantity_planned' ? ' maxlength="255" autocomplete="off"' : ''}>
    </div>`;
  }

  function renderItemCell(task) {
    const unread = task.unread_updates || {};
    const noteIcon = Number(unread.notes || 0) > 0 ? `<span class="packing-item-update-icon packing-item-update-icon--note" aria-label="${Number(unread.notes)} unread note updates" title="New note"><i data-lucide="message-square"></i>${Number(unread.notes) > 1 ? `<span class="packing-item-update-count">${Number(unread.notes) > 99 ? '99+' : Number(unread.notes)}</span>` : ''}</span>` : '';
    const fileIcon = Number(unread.files || 0) > 0 ? `<span class="packing-item-update-icon packing-item-update-icon--file" aria-label="${Number(unread.files)} unread file updates" title="New file uploaded"><i data-lucide="paperclip"></i>${Number(unread.files) > 1 ? `<span class="packing-item-update-count">${Number(unread.files) > 99 ? '99+' : Number(unread.files)}</span>` : ''}</span>` : '';
    return `<div class="packing-item-cell">
      <button type="button" class="packing-item-main-trigger packing-item-name-wrap" data-packing-open-panel="${esc(task.id)}"><span class="packing-item-name">${esc(task.item_name)}</span>${noteIcon || fileIcon ? `<span class="packing-item-update-icons">${noteIcon}${fileIcon}</span>` : ''}</button>
    </div>`;
  }

  function renderPackingStatus(task, canEdit) {
    const value = normalize(task.packing_status || 'not_started');
    const definition = statuses.find((item) => normalize(item[0]) === value) || statuses[0] || [value, titleCase(value), '#C4C4C4', '#FFFFFF'];
    const statusStyle = `--status-colour:${esc(itemColor(definition))};--status-text-colour:${esc(definition[3] || readablePriorityTextColour(itemColor(definition)))}`;
    const content = `<span class="packing-status-trigger-label">${esc(labelText(statuses, value))}</span><span class="packing-status-animation-layer" aria-hidden="true"></span>`;
    return `<div class="packing-status-component" style="${statusStyle}" data-packing-status-cell data-packing-status-component data-item-id="${esc(task.id)}" data-status-key="${esc(value)}" data-status="${esc(value).replace(/_/g, '-')}">
      ${canEdit
        ? `<button type="button" class="packing-status-trigger" aria-haspopup="menu" aria-expanded="false" data-packing-label="packing_status" data-task-id="${esc(task.id)}">${content}</button>`
        : `<span class="packing-status-trigger is-static">${content}</span>`}
    </div>`;
  }

  function playPackingStatusConfetti(statusCell) {
    const layer = statusCell?.querySelector('.packing-status-animation-layer');
    if (!layer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    layer.replaceChildren();
    const colours = ['#A8CA19', '#F07420', '#AB3619', '#BB1B21', '#721B1A'];
    for (let index = 0; index < 18; index += 1) {
      const particle = document.createElement('span');
      particle.className = 'packing-status-confetti-particle';
      particle.style.setProperty('--confetti-x', `${Math.random() * 100}%`);
      particle.style.setProperty('--confetti-delay', `${Math.random() * 120}ms`);
      particle.style.setProperty('--confetti-drift', `${Math.round(Math.random() * 50 - 25)}px`);
      particle.style.setProperty('--confetti-rotate', `${Math.random() * 260 - 130}deg`);
      particle.style.setProperty('--confetti-colour', colours[index % colours.length]);
      layer.appendChild(particle);
    }
    window.setTimeout(() => layer.replaceChildren(), 1050);
  }

  function renderStaticLabel(value, options) {
    return `<span class="board-label packing-pill is-static" style="--label-color:${esc(labelColor(options, value))}" data-state="${esc(normalize(value))}">${esc(labelText(options, value))}</span>`;
  }

  function renderStaticPriorityLabel(value, options) {
    const colour = labelColor(options, value);
    const definition = findOption(options, value) || [];
    const key = normalize(value).replace(/_/g, '-');
    return `
      <div class="packing-priority-component is-static" data-priority-component data-priority="${esc(key)}" data-priority-key="${esc(key)}" style="--priority-colour:${esc(colour)};--priority-text-colour:${esc(definition[3] || readablePriorityTextColour(colour))}">
        <span class="packing-priority-trigger is-static" aria-label="Priority: ${esc(labelText(options, value))}">
          <span class="packing-priority-trigger-label">${esc(labelText(options, value))}</span>
        </span>
      </div>`;
  }

  function canEditTask(task) {
    if (currentUser.can_manage) return true;
    return String(task?.assigned_employee_id || '') === String(currentUser.id || '');
  }

  function renderPerson(task) {
    const employeeId = String(task.assigned_employee_id || '');
    const name = task.assigned_name || 'Unassigned';
    const initials = employeeId ? employeeInitials(name) : '&mdash;';
    const content = `<span class="packing-person-avatar">${initials}</span><span class="packing-person-trigger-label">${esc(name)}</span><svg class="packing-person-chevron" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 8l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    if (!currentUser.can_manage) {
      return `<div class="packing-person-component is-static" data-packing-person-component data-item-id="${esc(task.id)}" data-employee-id="${esc(employeeId)}"><span class="packing-person-trigger is-static">${content}</span></div>`;
    }
    return `<div class="packing-person-component" data-packing-person-component data-item-id="${esc(task.id)}" data-employee-id="${esc(employeeId)}"><button type="button" class="packing-person-trigger" data-packing-person-trigger data-task-id="${esc(task.id)}" aria-haspopup="listbox" aria-expanded="false">${content}</button></div>`;
  }

  function employeeInitials(name) {
    return esc(String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join('') || '?');
  }

  function renderCheck(task, field, allowed) {
    const checked = Number(task[field] || 0) === 1 ? 'checked' : '';
    const disabled = allowed ? '' : 'disabled';
    return `<label class="paid-toggle"><input type="checkbox" data-packing-check="${esc(field)}" data-task-id="${esc(task.id)}" ${checked} ${disabled}><span>&check;</span></label>`;
  }

  function renderWebsiteToggle(task) {
    const checked = Number(task.packing_website_confirmed || 0) === 1;
    const locked = !canEditTask(task);
    return `<button type="button" class="packing-website-toggle${locked ? ' is-locked' : ''}" data-packing-website-toggle data-packing-item-id="${esc(task.id)}" data-checked="${checked ? 'true' : 'false'}" data-locked="${locked ? '1' : '0'}" aria-pressed="${checked ? 'true' : 'false'}" aria-disabled="${locked ? 'true' : 'false'}" aria-label="${checked ? 'Website Complete' : locked ? 'Website Complete not confirmed' : 'Mark Website Complete'}"><svg class="packing-website-tick" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l3.2 3.2L16 5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  }

  function showSkeletonRows() {
    body.innerHTML = Array.from({ length: 3 }).map(() => `
      <section class="packing-date-group packing-skeleton-group">
        <div class="packing-date-header packing-skeleton-header">
          <div class="packing-date-cell packing-date-cell--toggle"><span class="board-skeleton-cell"></span></div>
          <div class="packing-date-cell packing-date-cell--title"><span class="board-skeleton-cell"></span></div>
          <div class="packing-date-cell packing-date-cell--priority"><span class="board-skeleton-cell"></span></div>
          <div class="packing-date-cell packing-date-cell--progress"><span class="board-skeleton-cell"></span></div>
        </div>
        <div class="packing-skeleton-lines">
          ${Array.from({ length: 5 }).map(() => '<span class="board-skeleton-cell"></span>').join('')}
        </div>
      </section>
    `).join('');
  }

  function animateBoardRows() {
    // Search and editing must not replay staggered timers or move table rows.
    if (hasRenderedOnce || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    body.querySelectorAll('[data-packing-month-group]').forEach(group => group.classList.add('packing-initial-reveal'));
  }

  function animateMetricCards() {
    document.querySelectorAll('.packing-list-page .work-metric-card').forEach((card, index) => {
      card.style.opacity = '0';
      card.style.transform = 'translateY(12px)';
      window.setTimeout(() => {
        card.style.opacity = '1';
        card.style.transform = 'translateY(0)';
      }, index * 60);
    });
  }

  function updateFilterBadge() {
    const bar = document.querySelector('.packing-filter-bar');
    if (!bar) return;
    const count = [state.date, state.priority, state.status, state.person, state.website].filter((value) => String(value || '') !== '').length;
    bar.classList.toggle('has-active-filters', count > 0);
    bar.dataset.filterCount = String(count);
    const toolbar = document.querySelector('main.ess-packing-page .portal-filter-toolbar');
    if (!toolbar) return;
    let chips = toolbar.querySelector('[data-packing-filter-chips]');
    if (!chips) { chips = document.createElement('div'); chips.dataset.packingFilterChips = ''; chips.className = 'packing-filter-chips'; toolbar.append(chips); }
    const labels = {date:state.date, priority:labelText(priorities,state.priority), status:labelText(statuses,state.status), person:state.person==='__mine'?'My items':state.person==='__unassigned'?'Unassigned':packers.find(p=>String(p.id)===state.person)?.full_name || 'Selected person', website:state.website==='needs_update'?'Needs website update':state.website==='updated'?'Website updated':'Website not updated'};
    chips.innerHTML = ['date','priority','status','person','website'].filter(key=>state[key]).map(key=>`<button type="button" data-packing-remove-filter="${key}" aria-label="Remove ${esc(labels[key])} filter">${esc(labels[key])}<span aria-hidden="true">×</span></button>`).join('');
    chips.hidden = count === 0;
  }

  function ensureMobileList() {
    let list = document.getElementById('packing-board-cards');
    if (!list) {
      list = document.createElement('div');
      list.id = 'packing-board-cards';
      list.className = 'board-card-list';
      document.querySelector('.packing-board-shell')?.appendChild(list);
    }
    return list;
  }

  function renderMobileCards(rows) {
    const list = ensureMobileList();
    list.innerHTML = rows.map((task) => `
      <article class="board-mobile-card" data-mobile-task-id="${esc(task.id)}">
        <header>
          <strong>${esc(task.item_name)}</strong>
          ${renderPackingStatus(task, canEditTask(task))}
        </header>
        <div class="board-card-meta">
          <span>${esc(formatDate(task.date_loaded))}</span>
          <span data-mobile-date-completed="${esc(task.id)}" class="${task.date_completed ? '' : 'is-empty'}">${esc(task.date_completed ? formatDate(task.date_completed) : '')}</span>
          <span>${esc(task.received_weight || 'No weight')}</span>
          <span>${esc(readablePackingPlan(task.quantity_planned) || 'No plan')}</span>
          <span>Person: ${esc(task.assigned_name || 'Unassigned')}</span>
        </div>
      </article>
    `).join('');
  }

  function renderCustomCell(column, task = null) {
    if (isWebsiteUpdatedColumn(column) && task) return renderWebsiteToggle(task);
    if (column.col_type === 'number') return '<input class="board-custom-input" type="number" placeholder="0">';
    if (column.col_type === 'date') return '<input class="board-custom-input" type="date">';
    if (column.col_type === 'checkbox') return '<input class="board-custom-check" type="checkbox">';
    if (column.col_type === 'status') return '<span class="board-custom-status">-</span>';
    if (column.col_type === 'person') return '<span class="board-custom-muted">Assign</span>';
    return '<input class="board-custom-input" type="text" placeholder="-">';
  }

  function renderCustomCells(columns = customColumns, task = null) {
    return columns.map((column) => {
      const websiteClass = isWebsiteUpdatedColumn(column) ? ' packing-grid-cell--website-updated' : '';
      return `<td class="col-custom${websiteClass}" data-column-key="${esc(column.col_key)}" data-custom-col="${esc(column.col_key)}">${renderCustomCell(column, task)}</td>`;
    }).join('');
  }

  function renderEmptyCustomCells(className = '', columns = customColumns) {
    return columns.map((column) => `<td class="${esc(className)}" data-column-key="${esc(column.col_key)}" data-custom-col="${esc(column.col_key)}"></td>`).join('');
  }

  function renderWebsiteSummaryCells(rows) {
    const completed = rows.filter((task) => Number(task.packing_website_confirmed || 0) === 1).length;
    return websiteUpdatedColumns().map((column) => `<td class="summary-custom-cell packing-month-open-footer-cell--website" data-column-key="${esc(column.col_key)}" data-custom-col="${esc(column.col_key)}"><strong>${completed} / ${rows.length}</strong></td>`).join('');
  }

  function renderCustomHeaders() {
    document.querySelectorAll('.packing-group-table').forEach(makeColumnsResizable);
    applyColumnWidths();
  }

  function makeColumnsResizable(table) {
    if (!table) return;
    table.querySelectorAll('thead th').forEach((th) => {
      th.querySelector('.packing-column-resizer')?.remove();
      const key = th.dataset.columnKey || '';
      if (!key || key === 'select' || key === 'add') return;

      const resizer = document.createElement('div');
      const [minimum, maximum] = packingColumnLimits(key);
      resizer.className = 'portal-column-resizer col-resizer packing-column-resizer';
      resizer.dataset.packingColumnResizer = '';
      resizer.dataset.boardKey = 'packing';
      resizer.dataset.columnKey = key;
      resizer.setAttribute('role', 'separator');
      resizer.setAttribute('aria-label', `Resize ${packingHeaderLabel(columnDefinitions().find((column) => column.key === key) || { key, label: key })} column`);
      resizer.setAttribute('aria-orientation', 'vertical');
      resizer.setAttribute('aria-valuemin', String(minimum));
      resizer.setAttribute('aria-valuemax', String(maximum));
      resizer.setAttribute('aria-valuenow', String(Math.round(th.getBoundingClientRect().width)));
      resizer.tabIndex = 0;
      th.style.position = 'relative';
      th.appendChild(resizer);

      const setWidth = (width) => {
        columnWidths[key] = clampPackingColumnWidth(key, width);
        resizer.setAttribute('aria-valuenow', String(columnWidths[key]));
        applyColumnWidths();
      };
      window.PortalColumnResize?.bindHandle(resizer, {
        key,
        readWidth: () => columnWidths[key] || th.getBoundingClientRect().width,
        clampWidth: clampPackingColumnWidth,
        applyWidth: (columnKey, width) => setWidth(width),
        onCommit: savePackingColumnWidths
      });
    });
  }

  function applyGroupColorBars() {
    const groupPalette = [
      { bg: '#f0f4ff', text: '#3b4fc7', border: '#c5cee0' },
      { bg: '#fff3e0', text: '#b85c00', border: '#f5c07a' },
      { bg: '#f3fae0', text: '#5a7a00', border: '#c8e066' },
      { bg: '#fdf0eb', text: '#ab3619', border: '#f0c4b0' },
      { bg: '#fdf0eb', text: '#721B1A', border: '#e6b8ad' },
      { bg: '#e8f8f0', text: '#1a7a4a', border: '#90dbb5' },
    ];
    body.querySelectorAll('tr').forEach((row) => {
      row.style.borderLeft = '';
      row.style.setProperty('--group-color', 'transparent');
      row.style.backgroundColor = '';
      row.style.borderTop = '';
      row.style.borderBottom = '';
    });
    body.querySelectorAll('tr.group-header').forEach((header, index) => {
      const palette = groupPalette[index % groupPalette.length];
      header.style.backgroundColor = palette.bg;
      header.style.borderTop = `1px solid ${palette.border}`;
      header.style.borderBottom = `1px solid ${palette.border}`;
      header.style.setProperty('--group-header-bg', palette.bg);
      header.style.setProperty('--group-header-text', palette.text);
      header.style.setProperty('--group-header-border', palette.border);

      const label = header.querySelector('.group-label, .group-date, td');
      if (label) {
        label.style.color = palette.text;
        label.style.fontWeight = '600';
      }

      const chevron = header.querySelector('.chevron, .group-chevron, [data-packing-collapse] svg');
      if (chevron) chevron.style.color = chevron.classList.contains('packing-month-chevron') ? '#ab3619' : palette.text;
    });
  }

  async function loadCustomColumns() {
    const data = await post('list_custom_columns', {});
    customColumns = data.columns || [];
    renderCustomHeaders();
  }

  async function saveCustomColumn(name, type) {
    const column = { col_key: `custom_${Date.now()}`, col_name: name, col_type: type };
    const data = await post('save_custom_column', {
      col_key: column.col_key,
      col_name: column.col_name,
      col_type: column.col_type
    });
    customColumns.push(data.column || column);
    renderCustomHeaders();
    render();
  }

  function openColumnModal() {
    let overlay = document.getElementById('packing-column-overlay');
    let modal = document.getElementById('packing-column-modal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'packing-column-overlay';
      overlay.className = 'col-overlay';
      document.body.appendChild(overlay);
    }
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'packing-column-modal';
      modal.className = 'col-modal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-label', 'Add column');
      modal.innerHTML = `
        <div class="col-modal-inner">
          <h3 class="col-modal-title">Add a column</h3>
          <p class="col-modal-sub">Choose a column type to add to the board</p>
          <div class="col-type-grid">
            ${[
              ['text', 'Text'], ['number', 'Number'], ['status', 'Status'],
              ['date', 'Date'], ['person', 'Person'], ['checkbox', 'Checkbox']
            ].map(([type, label]) => `<button type="button" class="col-type-card" data-packing-col-type="${type}"><span class="col-type-name">${label}</span></button>`).join('')}
          </div>
          <div class="col-name-step" data-packing-col-name-step hidden>
            <label class="col-label">Column name</label>
            <input type="text" class="col-input" data-packing-col-name placeholder="e.g. Batch Code" maxlength="40">
            <div class="col-modal-actions">
              <button type="button" class="btn-col-back" data-packing-col-back>Back</button>
              <button type="button" class="btn-col-create" data-packing-col-create>Add column</button>
            </div>
          </div>
          <button class="col-modal-close" type="button" data-packing-col-close aria-label="Close">x</button>
        </div>
      `;
      document.body.appendChild(modal);
    }
    modal.dataset.selectedType = '';
    modal.querySelectorAll('.col-type-card').forEach((card) => card.classList.remove('selected'));
    modal.querySelector('[data-packing-col-name-step]').hidden = true;
    modal.querySelector('[data-packing-col-name]').value = '';
    overlay.classList.add('open');
    modal.style.display = 'block';
    requestAnimationFrame(() => modal.classList.add('open'));
  }

  function closeColumnModal() {
    const overlay = document.getElementById('packing-column-overlay');
    const modal = document.getElementById('packing-column-modal');
    overlay?.classList.remove('open');
    modal?.classList.remove('open');
    window.setTimeout(() => { if (modal) modal.style.display = 'none'; }, 220);
  }

  function setInvoiceStatus(message) {
    if (invoiceStatus) invoiceStatus.textContent = message;
  }

  function setPackingDraftMode(mode) {
    packingDraftMode = mode === 'manual' ? 'manual' : 'invoice';
    const manual = packingDraftMode === 'manual';
    monthlyRequest++; monthlyReview=null;
    const distributionDescription=distributionReview?.querySelector('.invoice-section-description');
    if(distributionDescription)distributionDescription.textContent=manual?'Review the complete product rows assigned to each packer.':'Balance weight, liquids and units separately using completed quantities this month and work still to pack.';
    const distributionHelp=distributionReview?.querySelector('.packing-distribution-help');
    if(distributionHelp)distributionHelp.textContent=manual?'Review each row before creating packing items.':'Adjust the number of packs for each employee. Each size must add up to the invoice quantity.';
    const headers=distributionReview?.querySelectorAll('thead th');
    if(headers?.length===6){headers[2].textContent=manual?'Received quantity':'Packs to allocate';headers[3].textContent=manual?'Packer':'Allocation by employee';}
    manualWizardStep = 1;
    invoiceModal?.querySelector('form')?.classList.toggle('hb-packing-wizard', manual);
    const draftReview = invoiceModal?.querySelector('[data-packing-draft-review]');
    if (draftReview) draftReview.hidden = false;
    const finalReview = invoiceModal?.querySelector('[data-manual-final-review]');
    if (finalReview) finalReview.hidden = true;
    const invoiceReviewSteps = invoiceModal?.querySelector('.invoice-workflow-steps');
    if (invoiceReviewSteps) invoiceReviewSteps.hidden = manual;
    const manualBack = invoiceModal?.querySelector('[data-manual-back]');
    if (manualBack) manualBack.hidden = true;
    invoiceModal?.classList.toggle('is-manual-packing', manual);
    invoiceModal?.querySelectorAll('[data-invoice-only]').forEach((section) => { section.hidden = manual; });
    invoiceModal?.querySelectorAll('[data-manual-only]').forEach((section) => { section.hidden = !manual; });
    const title = invoiceModal?.querySelector('[data-packing-draft-title]');
    const subtitle = invoiceModal?.querySelector('[data-packing-draft-subtitle]');
    const close = invoiceModal?.querySelector('[data-packing-draft-close]');
    const reviewTitle = invoiceModal?.querySelector('[data-packing-review-title]');
    const reviewDescription = invoiceModal?.querySelector('[data-packing-review-description]');
    const footerLabel = invoiceModal?.querySelector('[data-packing-footer-label]');
    if (title) title.textContent = manual ? 'Load multiple items' : 'Upload invoice';
    if (subtitle) subtitle.textContent = manual
      ? 'Add one or many packing items manually, then distribute complete rows using their physical workload.'
      : 'Extract invoice items, review quantities, assign packers and create approved rows.';
    if (close) close.setAttribute('aria-label', manual ? 'Close multiple item loader' : 'Close Upload Invoice');
    if (reviewTitle) reviewTitle.textContent = manual ? 'Items and distribution' : 'Packing review';
    if (reviewDescription) reviewDescription.textContent = manual
      ? 'Confirm each received quantity, enter its packing sizes, and review the physical weight assigned to every packer.'
      : 'Confirm received quantities and packing instructions. Review the final packer distribution before creation.';
    distributionReviewOpen = false;
    if (distributionReview) distributionReview.hidden = true;
    if (manual) autoDistributionSnapshot = [];
    if (footerLabel) footerLabel.textContent = manual ? 'Manual multi-item load' : 'Step 1 of 5';
    setInvoiceStatus(manual ? 'Add items, confirm quantities, then distribute by weight.' : 'Upload an invoice or add rows manually.');
  }

  function setInvoiceProgress(active, title = '', text = '', mode = 'loading') {
    if (!invoiceProgress) return;
    invoiceProgress.hidden = !active;
    invoiceProgress.classList.toggle('is-success', mode === 'success');
    invoiceProgress.classList.toggle('is-error', mode === 'error');
    invoiceProgress.classList.toggle('is-loading', mode === 'loading');
    if (invoiceProgressTitle) invoiceProgressTitle.textContent = title;
    if (invoiceProgressText) invoiceProgressText.textContent = text;
  }

  function parsePackUnit(unit) {
    const clean = normalize(unit || '').replace(/_/g, '');
    if (['kg', 'kgs', 'kilogram', 'kilograms'].includes(clean)) return { dimension: 'weight', factor: 1000, assumedLabel: 'kg' };
    if (['g', 'gram', 'grams'].includes(clean)) return { dimension: 'weight', factor: 1, assumedLabel: 'g' };
    if (['l', 'lt', 'liter', 'litre', 'liters', 'litres'].includes(clean)) return { dimension: 'volume', factor: 1000, assumedLabel: 'L' };
    if (['ml', 'milliliter', 'millilitre', 'milliliters', 'millilitres'].includes(clean)) return { dimension: 'volume', factor: 1, assumedLabel: 'ml' };
    if (['pc', 'pcs', 'piece', 'pieces', 'unit', 'units', 'label', 'labels', 'bottle', 'bottles', 'jar', 'jars', 'pack', 'packs', 'individualitem', 'individualitems', 'pouch', 'pouches', 'teabag', 'teabags'].includes(clean)) return { dimension: 'count', factor: 1, assumedLabel: 'unit' };
    return null;
  }

  function setInvoiceStep(step, stateName = 'active') {
    if (!invoiceStepper) return;
    const order = ['upload', 'extract', 'review', 'assign', 'create'];
    const currentIndex = Math.max(0, order.indexOf(step));
    invoiceStepper.querySelectorAll('[data-invoice-step]').forEach((item) => {
      const index = order.indexOf(item.dataset.invoiceStep || '');
      const isAvailable = index <= currentIndex || (item.dataset.invoiceStep === 'review' && invoiceDraftRows.length > 0) || (item.dataset.invoiceStep === 'assign' && invoiceDraftRows.length > 0);
      item.classList.toggle('active', index === currentIndex);
      item.classList.toggle('complete', index >= 0 && index < currentIndex && stateName !== 'error');
      item.classList.toggle('is-error', index === currentIndex && stateName === 'error');
      item.classList.toggle('is-available', isAvailable);
      item.setAttribute('aria-disabled', isAvailable ? 'false' : 'true');
      if (index === currentIndex) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
  }

  function applyInvoicePriorityToDraftRows(priority) {
    invoiceDraftRows.forEach((row) => {
      row.priority = priority || 'medium';
    });
  }

  const packingActions = [['pack_as_supplied','Pack as supplied'],['apply_labels','Apply labels'],['repack','Repack into smaller units'],['refill','Refill containers'],['other','Other']];
  function packingInstructions(task) {
    try { return JSON.parse(String(task.notes || '').match(/^\[Packing instructions v1\] (.+)$/m)?.[1] || '{}'); } catch (_) { return {}; }
  }
  function packingInstructionFields(data, draft = false, editable = true) {
    const attr = key => draft ? `data-draft-field="${key}"` : `data-instruction-field="${key}"`;
    const disabled = editable ? '' : 'disabled';
    return `<div class="packing-item-form-grid"><label class="packing-item-field">Packing action<select ${attr('packing_action')} ${disabled}>${packingActions.map(([key,label])=>`<option value="${key}" ${(data.packing_action || 'pack_as_supplied')===key?'selected':''}>${label}</option>`).join('')}</select></label><label class="packing-item-field">General packing instructions<textarea ${attr('general_instructions')} maxlength="2000" ${disabled}>${esc(data.general_instructions || '')}</textarea></label><label class="packing-item-field">Labelling instructions<textarea ${attr('labelling_instructions')} maxlength="2000" ${disabled}>${esc(data.labelling_instructions || '')}</textarea></label><label class="packing-item-field">Repacking instructions<textarea ${attr('repacking_instructions')} maxlength="2000" ${disabled}>${esc(data.repacking_instructions || '')}</textarea><small>Enter output sizes in Quantity to pack, e.g. 100g(10) for 1 kg. Instructions do not change stock quantities.</small></label></div>`;
  }

  function quantityPlanParts(quantityPlan) {
    const parts = [], units = 'kilograms?|kgs?|grams?|g|milliliters?|millilitres?|ml|liters?|litres?|lt|l|pcs?|pieces?|units?|labels?|bottles?|jars?|packs?|pouch(?:es)?|tea\\s*bags?|individual\\s+items?';
    const containers = 'pouch(?:es)?|packs?|bags?|bottles?|jars?';
    let text = String(quantityPlan || '').replace(/×/g,'x').replace(/(\d),(?=\d{3}(?:\D|$))/g,'$1');
    text = text.replace(/\((\d+)\)\s*units?\s+in\s+a\s+pack\s*-\s*quantity\s+(\d+)/gi, '$1 units($2)');
    text = text.replace(new RegExp('(\\d+)\\s*(?:'+containers+')\\s+of\\s+(\\d+)\\s*(?:units?|pieces?)','gi'), '$2 units($1)');
    text = text.replace(new RegExp('(\\d+)\\s*(?:units?|pieces?)\\s+in\\s+a\\s+(?:'+containers+')\\s*-\\s*quantity\\s+(\\d+)','gi'), '$1 units($2)');
    // Explicit “per” prose identifies both operands; never infer two unrelated numbers.
    text = text.replace(new RegExp('(\\d+)\\s*(?:units?|pieces?|tea\\s*bags?|labels?|bottles?|jars?)\\s+per\\s+(?:'+containers+')\\s*,?\\s*(\\d+)\\s*(?:'+containers+')','gi'),'$1 units($2)');
    text = text.replace(new RegExp('(\\d+)\\s*\\(\\s*(\\d+(?:\\.\\d+)?)\\s*('+units+')\\s*\\)','gi'),'$2$3($1)').replace(/\)\s*(?=\d)/g,'),');
    const pattern = new RegExp('^\\s*(?:(units?)\\s+)?(\\d+(?:\\.\\d+)?)\\s*('+units+')?\\s*(?:[x*]\\s*(\\d+)\\s*(?:'+containers+')?|\\(\\s*(\\d+)\\s*\\))?\\s*$','i');
    for (const textPart of text.trim().split(/[,;+\n]+/)) {
      const m = textPart.match(pattern); if (!m || (m[1] && m[3])) return [];
      const unit = parsePackUnit(m[3] || m[1] || 'units'); let amount=Number(m[2]),count=Number(m[4] || m[5] || 1);
      if (!unit || !Number.isFinite(amount*count) || !Number.isSafeInteger(count) || amount<=0 || count<=0 || (unit.dimension==='count' && (!Number.isSafeInteger(amount) || !Number.isSafeInteger(amount*count)))) return [];
      // A bare count denotes individual items; explicit size(count) denotes finished packages.
      if(unit.dimension==='count' && !m[4] && !m[5]) { count=amount; amount=1; }
      parts.push({amount,unit:unit.assumedLabel==='unit'?'units':unit.assumedLabel,count});
    }
    return parts;
  }

  function readablePackingPlan(plan) {
    const parts=quantityPlanParts(plan);
    if(!parts.length) return String(plan || '');
    const breakdown = parts.map(p=>`${p.count} ${p.unit==='units'&&p.amount===1?'individual items':`packs × ${p.amount} ${p.unit}`}`).join('; ');
    const totals = quantityPlanStats(plan).totals;
    return breakdown + ' — Total: ' + Object.entries(totals).filter(([,value])=>value>0).map(([dimension,value])=>formatPhysical(dimension,value)).join(', ');
  }

  function quantityPlanStats(quantityPlan) {
    const stats = { totals: { weight: 0, volume: 0, count: 0 }, totalUnits: 0, sizeCount: 0 };
    for (const part of quantityPlanParts(quantityPlan)) {
      const unit = parsePackUnit(part.unit);
      stats.totals[unit.dimension] += part.amount * unit.factor * part.count;
      stats.totalUnits += part.count;
      stats.sizeCount++;
    }
    return stats;
  }

  function quantityPlanFromParts(parts) {
    if (!(parts || []).length || parts.some(part => !Number.isFinite(Number(part.amount)) || Number(part.amount) <= 0 || !Number.isSafeInteger(Number(part.count)) || Number(part.count) <= 0 || !parsePackUnit(part.unit))) return '';
    return parts.map((part) => `${Number(part.amount)}${part.unit === 'units' ? ' units' : part.unit}(${Number(part.count)})`).join(', ');
  }

  function saveInvoiceCorrectionDraft() {
    if (packingDraftMode === 'manual') return;
    invoiceCorrectionDraft = invoiceDraftRows.length
      ? JSON.parse(JSON.stringify({ importId: invoiceImportId, autoRedistribute: invoiceAutoRedistribute, autoAssignments: autoDistributionSnapshot, rows: invoiceDraftRows }))
      : null;
  }

  function restoreInvoiceCorrectionDraft() {
    if (invoiceDraftRows.length) return false;
    try {
      const saved = invoiceCorrectionDraft;
      if (!saved || !Array.isArray(saved.rows) || !saved.rows.length) return false;
      invoiceDraftRows = saved.rows;
      invoiceImportId = String(saved.importId || '');
      invoiceAutoRedistribute = saved.autoRedistribute !== false;
      autoDistributionSnapshot = Array.isArray(saved.autoAssignments) ? saved.autoAssignments.map(String) : [];
      return true;
    } catch (_) { return false; }
  }

  function parseReceivedStock(row) {
    const text = String(row.received_weight || '').replace(/(\d),(?=\d{3}(?:\D|$))/g,'$1');
    const amount = Number(text.match(/\d+(?:\.\d+)?/)?.[0] || 0);
    const explicitUnit = row.unit || text.match(/\d+(?:\.\d+)?\s*(kilograms?|kgs?|grams?|g|milliliters?|millilitres?|ml|liters?|litres?|lt|l|pcs?|pieces?|units?|labels?|bottles?|jars?|packs?|individual\s+items?)\b/i)?.[1] || '';
    const unit = parsePackUnit(explicitUnit);
    return {
      amount: Number.isFinite(amount) ? amount : 0,
      dimension: unit?.dimension || '',
      base: unit ? (Number.isFinite(amount) ? amount : 0) * unit.factor : 0,
      assumedLabel: unit?.assumedLabel || ''
    };
  }

  function detectedUnit(value) {
    const match = String(value || '').match(/\d+(?:\.\d+)?\s*(kilograms?|kgs?|grams?|g|milliliters?|millilitres?|ml|liters?|litres?|lt|l|pcs?|pieces?|units?|labels?|bottles?|jars?|packs?|individual\s+items?)\b/i)?.[1] || '';
    return parsePackUnit(match)?.assumedLabel === 'unit' ? 'units' : (parsePackUnit(match)?.assumedLabel || '');
  }

  function receivedQuantityState(row) {
    const received = parseReceivedStock(row);
    const receivedText = String(row.received_weight || '').replace(/(\d),(?=\d{3}(?:\D|$))/g,'$1').trim();
    if (!/^\d+(?:\.\d+)?\s*(?:[a-z\s]+)?$/i.test(receivedText) || (received.dimension === 'count' && !Number.isSafeInteger(received.amount))) return { valid:false, status:'invalid_quantity', message:'Enter a positive received quantity; count-based stock requires whole units.', received };
    if (!String(row.received_weight || '').replace(/(\d),(?=\d{3}(?:\D|$))/g,'$1').match(/\d+(?:\.\d+)?/)) return { valid: false, status: 'invalid_quantity', message: 'Received quantity missing', received };
    if (!row.unit || !received.dimension) return { valid: false, status: 'unit_missing', message: 'Unit required', received };
    if (!(received.amount > 0) || !(received.base > 0)) return { valid: false, status: 'invalid_quantity', message: 'Received quantity must be greater than zero', received };
    return { valid: true, status: row.quantity_confirmed === true ? 'confirmed' : 'needs_confirmation', message: row.quantity_confirmed === true ? 'Confirmed' : 'Needs confirmation', received };
  }

  function receivedReviewComplete() {
    return invoiceDraftRows.length > 0 && invoiceDraftRows.every((row) => receivedQuantityState(row).valid && row.quantity_confirmed === true);
  }

  function quantityAccounting(row) {
    const plan = quantityPlanStats(row.quantity_planned || '');
    const received = parseReceivedStock(row);
    const otherDimensions = Object.entries(plan.totals).filter(([dimension, value]) => dimension !== received.dimension && value > 0);
    const plannedBase = plan.totals[received.dimension] || 0;
    const remainderAmount = Math.max(0, Number(row.bulk_remainder || 0));
    const remainderBase = received.dimension ? remainderAmount * (parsePackUnit(row.unit)?.factor || 1) : 0;
    const accountedBase = plannedBase + remainderBase;
    const difference = received.base - accountedBase;
    let status = 'fully_allocated';
    let message = 'Balanced — 0 remaining';
    if (!row.unit || !received.dimension) { status = 'unit_missing'; message = 'Unit required'; }
    else if (!receivedQuantityState(row).valid) { status = 'invalid_quantity'; message = receivedQuantityState(row).message; }
    else if (!Number.isFinite(Number(row.bulk_remainder || 0)) || Number(row.bulk_remainder || 0) < 0 || (received.dimension === 'count' && !Number.isSafeInteger(Number(row.bulk_remainder || 0)))) { status = 'invalid_quantity'; message = 'Bulk remainder must be positive or zero, with whole units for count-based stock.'; }
    else if (!String(row.quantity_planned || '').trim()) { status = 'invalid_quantity'; message = 'Quantity to pack is required.'; }
    else if (plan.sizeCount === 0) { status = 'invalid_quantity'; message = 'Enter size × pack count, e.g. 50 units(20) or 100g(20). Keep unrelated numbers in Notes.'; }
    else if (otherDimensions.length) { status = 'unit_mismatch'; message = `Unit mismatch: ${received.dimension} received quantity cannot be validated against ${otherDimensions[0][0]} pack sizes.`; }
    else if (difference > 0.0001) { status = 'under_allocated'; message = `Underallocated — ${formatPhysical(received.dimension, difference)} remaining`; }
    else if (difference < -0.0001) { status = 'over_allocated'; message = `Overallocated — ${formatPhysical(received.dimension, Math.abs(difference))}`; }
    return { plan, received, plannedBase, remainderBase, accountedBase, difference, status, message, valid: status === 'fully_allocated' };
  }

  function draftValidation(row) {
    return quantityAccounting(row).valid ? '' : quantityAccounting(row).message;
  }

  function formatPhysical(dimension, base) {
    const value = Math.max(0, Number(base || 0));
    if (dimension === 'weight') return value >= 1000 ? `${Number((value / 1000).toFixed(2))} kg` : `${Number(value.toFixed(1))} g`;
    if (dimension === 'volume') return value >= 1000 ? `${Number((value / 1000).toFixed(2))} L` : `${Number(value.toFixed(1))} ml`;
    return `${Number(value.toFixed(1))} unit${Math.abs(value - 1) < 0.001 ? '' : 's'}`;
  }

  function draftPhysical(row) {
    const accounting = quantityAccounting(row);
    const dimensionsMatch = !Object.entries(accounting.plan.totals).some(([dimension, value]) => dimension !== accounting.received.dimension && value > 0);
    const usePackingAmount = String(row.quantity_planned || '').trim() && accounting.plan.sizeCount > 0 && dimensionsMatch;
    const physicalBase = usePackingAmount ? accounting.plannedBase : accounting.received.base;
    return {
      weight: accounting.received.dimension === 'weight' ? physicalBase : 0,
      volume: accounting.received.dimension === 'volume' ? physicalBase : 0,
      count: accounting.received.dimension === 'count' ? physicalBase : 0,
      packages: accounting.plan.totalUnits,
    };
  }

  function draftWorkload(row) {
    const plan = quantityPlanStats(row.quantity_planned || '');
    const physical = draftPhysical(row);
    const sizeComplexity = Math.min(2, Math.max(0, plan.sizeCount - 1) * 0.5);
    const handlingBase = 1.5;
    const packageEffort = Math.max(1, plan.totalUnits / 20);
    const bulkEffort = Math.max(physical.weight / 5000, physical.volume / 5000, physical.count / 50);
    const priorityBoost = { top_critical: 1.6, high: 1.3, medium: 1, low: 0.8 }[normalize(row.priority || 'medium')] || 1;
    const workload = (packageEffort + bulkEffort + handlingBase + sizeComplexity) * priorityBoost;
    return Math.round(workload * 100) / 100;
  }

  function draftBalanceInfo(totals = draftWorkloadTotals()) {
    if (totals.length < 2) return { difference: 0, weightDifference: 0, volumeDifference: 0, unitDifference: 0, balanced: true, message: 'Only one packer assigned.' };
    const workloads = totals.map((item) => Number(item.workload || 0));
    const high = Math.max(...workloads);
    const low = Math.min(...workloads);
    const total = workloads.reduce((sum, value) => sum + value, 0);
    const tolerance = Math.max(3, (total / totals.length) * 0.2);
    const difference = Math.round((high - low) * 10) / 10;
    return {
      difference,
      weightDifference: Math.max(...totals.map((item) => item.weight)) - Math.min(...totals.map((item) => item.weight)),
      volumeDifference: Math.max(...totals.map((item) => item.volume)) - Math.min(...totals.map((item) => item.volume)),
      unitDifference: Math.max(...totals.map((item) => item.count)) - Math.min(...totals.map((item) => item.count)),
      balanced: difference <= tolerance,
      message: difference <= tolerance
        ? 'Best possible balance reached using whole product rows.'
        : 'Best possible balance reached using whole product rows.'
    };
  }

  function autoAssignablePackers() {
    return packers.filter((packer) => Number(packer.packing_auto_assignable || 0) === 1);
  }

  function assignDraftRows(options = {}) {
    const unconfirmed = invoiceDraftRows.filter((row) => !receivedQuantityState(row).valid || row.quantity_confirmed !== true);
    if (unconfirmed.length) {
      invoiceDraftRows.forEach((row) => {
        row.workload = receivedQuantityState(row).valid ? draftWorkload(row) : 0;
        if (row.assignment_source !== 'manual') {
          row.assigned_employee_id = '';
          row.assigned_name = '';
        }
      });
      return { changed: false, gated: true, message: 'Waiting for received quantity confirmation.' };
    }
    const automaticPackers = autoAssignablePackers();
    if (!automaticPackers.length) {
      invoiceDraftRows.forEach((row) => {
        row.workload = draftWorkload(row);
        if (row.assignment_source !== 'manual') {
          row.assigned_employee_id = '';
          row.assigned_name = '';
          row.assignment_source = 'auto';
        }
      });
      return { changed: false, message: 'No employees are currently eligible for automatic distribution. Assign these rows manually.' };
    }

    const force = Boolean(options.force);
    const before = invoiceDraftRows.map((row) => String(row.assigned_employee_id || ''));
    invoiceDraftRows.forEach((row) => {
      row.workload = draftWorkload(row);
      if (force && row.assignment_source !== 'manual') {
        row.assigned_employee_id = '';
        row.assigned_name = '';
        row.assignment_source = 'auto';
      }
    });

    const loads = new Map(automaticPackers.map((packer) => [String(packer.id), { weight: 0, volume: 0, count: 0, workload: 0, rows: 0 }]));
    const addLoad = (id, row) => {
      const current = loads.get(id);
      const physical = draftPhysical(row);
      current.weight += physical.weight; current.volume += physical.volume; current.count += physical.count;
      current.workload += Number(row.workload || 0); current.rows += 1;
    };
    invoiceDraftRows.forEach((row) => {
      const id = String(row.assigned_employee_id || '');
      if (id && loads.has(id)) {
        const packer = automaticPackers.find((item) => String(item.id) === id);
        row.assigned_name = packer?.full_name || row.assigned_name || '';
        addLoad(id, row);
      } else if (id && row.assignment_source !== 'manual') {
        row.assigned_employee_id = '';
        row.assigned_name = '';
      }
    });

    invoiceDraftRows
      .map((row, index) => ({ row, index, workload: Number(row.workload || 0), physical: draftPhysical(row) }))
      .filter((item) => item.row.assignment_source !== 'manual' && !item.row.assigned_employee_id)
      .sort((a, b) => Math.max(b.physical.weight / 1000, b.physical.volume / 1000, b.physical.count) - Math.max(a.physical.weight / 1000, a.physical.volume / 1000, a.physical.count) || b.workload - a.workload || a.index - b.index)
      .forEach(({ row }) => {
        const physical = draftPhysical(row);
        const totals = invoiceDraftRows.reduce((memo, item) => { const p = draftPhysical(item); memo.weight += p.weight; memo.volume += p.volume; memo.count += p.count; return memo; }, { weight: 0, volume: 0, count: 0 });
        const projectedScore = (packer) => {
          const id = String(packer.id); const projected = new Map([...loads].map(([key, value]) => [key, { ...value }]));
          projected.get(id).weight += physical.weight; projected.get(id).volume += physical.volume; projected.get(id).count += physical.count; projected.get(id).workload += Number(row.workload || 0); projected.get(id).rows += 1;
          const values = [...projected.values()];
          const spread = (key) => Math.max(...values.map((value) => value[key])) - Math.min(...values.map((value) => value[key]));
          return [totals.weight ? spread('weight') / totals.weight : 0, totals.volume ? spread('volume') / totals.volume : 0, totals.count ? spread('count') / totals.count : 0, spread('workload'), spread('rows')];
        };
        const best = [...automaticPackers].sort((a, b) => { const aa = projectedScore(a); const bb = projectedScore(b); for (let i = 0; i < aa.length; i += 1) { if (aa[i] !== bb[i]) return aa[i] - bb[i]; } return 0; })[0];
        row.assigned_employee_id = String(best.id);
        row.assigned_name = best.full_name;
        row.assignment_source = 'auto';
        addLoad(String(best.id), row);
      });

    const after = invoiceDraftRows.map((row) => String(row.assigned_employee_id || ''));
    const changed = before.some((value, index) => value !== after[index]);
    const balance = draftBalanceInfo();
    return { changed, ...balance };
  }

  function redistributeDraftRows() {
    return assignDraftRows({ force: true });
  }

  function captureAutoDistribution() {
    if (receivedReviewComplete() && autoDistributionSnapshot.length !== invoiceDraftRows.length && invoiceDraftRows.every((row) => row.assignment_source !== 'manual')) {
      autoDistributionSnapshot = invoiceDraftRows.map((row) => String(row.assigned_employee_id || ''));
    }
  }

  function renderDistributionReview() {
    if (!distributionReview || !distributionBody || !distributionSummary) return;
    distributionReview.hidden = packingDraftMode === 'manual' ? manualWizardStep !== 2 : !distributionReviewOpen;
    if (distributionReview.hidden) return;
    if (packingDraftMode==='invoice' && monthlyReview) { renderMonthlyReview(); return; }
    const eligible = new Map(packers.map((packer) => [String(packer.id), packer]));
    const options = '<option value="">Choose packer</option>' + packers.map((packer) => `<option value="${esc(packer.id)}">${esc(packer.full_name)}</option>`).join('');
    const totals = new Map(packers.map((packer) => [String(packer.id), { name: packer.full_name, units: 0, rows: 0, points: 0, physical: { weightGrams: 0, volumeMl: 0, units: 0 } }]));
    const invoiceUnits = invoiceDraftRows.reduce((sum, row) => sum + quantityPlanStats(row.quantity_planned).totalUnits, 0);
    distributionBody.innerHTML = invoiceDraftRows.map((row, index) => {
      const assignedId = String(row.assigned_employee_id || '');
      const accounting = quantityAccounting(row);
      const packer = eligible.get(assignedId);
      if (packer) {
        const total = totals.get(assignedId);
        total.units += quantityPlanStats(row.quantity_planned).totalUnits;
        total.rows += 1;
        const physical = draftPhysical(row);
        total.physical.weightGrams += physical.weight; total.physical.volumeMl += physical.volume; total.physical.units += physical.count;
        total.points += Number(row.workload || draftWorkload(row));
      }
      const status = !packer ? 'Under allocated' : accounting.status === 'under_allocated' ? 'Under allocated' : accounting.status === 'over_allocated' ? 'Over allocated' : accounting.valid ? 'Balanced' : accounting.message;
      const statusClass = status === 'Balanced' ? 'is-balanced' : status === 'Over allocated' ? 'is-over' : 'is-under';
      return `<tr data-review-index="${index}"><td data-label="Product / item"><strong>${esc(row.item_name || 'Unnamed item')}</strong></td><td data-label="Variation / packing plan">${esc(readablePackingPlan(row.quantity_planned) || '—')}</td><td data-label="Received Quantity">${esc(formatPhysical(accounting.received.dimension || 'count', accounting.received.base))}</td><td data-label="Packer"><select data-review-packer="${index}" aria-label="Packer for ${esc(row.item_name || `row ${index + 1}`)}">${options}</select></td><td data-label="Allocated">${packer ? esc(formatPhysical(accounting.received.dimension || 'count', accounting.plannedBase)) : '0'}</td><td data-label="Status"><span class="packing-distribution-status ${statusClass}">${esc(status)}</span></td></tr>`;
    }).join('');
    distributionBody.querySelectorAll('[data-review-packer]').forEach((select) => { select.value = String(invoiceDraftRows[Number(select.dataset.reviewPacker)]?.assigned_employee_id || ''); });
    distributionSummary.innerHTML = [...totals.values()].map((item) => `<div class="packing-distribution-card"><span>${esc(item.name)}</span><strong>${item.units} finished packs</strong><small>${invoiceUnits ? Math.round(item.units / invoiceUnits * 100) : 0}% of finished packs · ${esc(formatDraftPhysical(item.physical))} · ${item.rows} complete row${item.rows === 1 ? '' : 's'} · ${item.points.toFixed(1)} workload points</small></div>`).join('');
    const finalButton = invoiceModal?.querySelector('[data-confirm-quantities-create]');
    if (finalButton) finalButton.disabled = !allPackingAllocationsComplete() || invoiceDraftRows.some((row) => !eligible.has(String(row.assigned_employee_id || '')));
  }

  // Raise the lowest assigned totals together, without looping once per package.
  function monthlyShares(loads,count,size) {
    if(!loads.length || loads.some(x=>!Number.isFinite(x)||x<0) || !Number.isSafeInteger(count) || count<0 || !(size>0) || !Number.isFinite(size)) throw Error('Invalid physical quantity.');
    // Each assignment adds one whole size to the lowest load of this dimension.
    // Find the full levels in bulk, then award the last few by actual physical load.
    const min=Math.min(...loads), starts=loads.map(x=>Math.floor(Math.min(count,(x-min)/size)));
    let lo=0,hi=count;
    while(lo<hi){
      const mid=lo+Math.ceil((hi-lo)/2);
      if(starts.reduce((a,x)=>a+Math.max(0,mid-x),0)<=count)lo=mid;else hi=mid-1;
    }
    const out=starts.map(x=>Math.max(0,lo-x)),left=count-out.reduce((a,b)=>a+b,0);
    const order=loads.map((x,i)=>({i,next:x+out[i]*size})).sort((a,b)=>a.next-b.next || a.i-b.i);
    for(let j=0;j<left;j++)out[order[j].i]++;
    return out;
  }
  const dimensions=['weight','volume','count'];
  const emptyPhysical=()=>({weight:0,volume:0,count:0});
  const showPhysical=q=>[ [q.weight/1000,'kg'],[q.volume/1000,'L'],[q.count,'units'] ].map(([v,u])=>v.toLocaleString(undefined,{maximumFractionDigits:6})+' '+u).join(' · ');
  const monthlyKey=()=>JSON.stringify([invoiceImportId,invoiceDraftRows.map(r=>[r.item_name,r.quantity_planned,r.received_weight,r.unit,r.bulk_remainder,r.priority,r.assignment_source,r.assigned_employee_id])]);
  // Keep the complete product name (including grade) as its identity. Size is
  // already recorded separately in the packing plan; never group by pack size.
  const monthlyProductKey=row=>String(row.item_name||'').trim().replace(/\s+/gu,' ').toLowerCase();
  function monthlyProductGroups(){
    const groups=new Map();
    invoiceDraftRows.forEach((row,i)=>{const key=monthlyProductKey(row);if(!key)throw Error('Enter a product name before allocating.');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(i);});
    return [...groups.values()];
  }
  function monthlyProductAllocationValid(m){
    return monthlyProductGroups().every(indices=>{
      const owners=new Set();
      return indices.every(i=>m.lines[i]?.length && m.lines[i].every(l=>{
        l.shares.forEach((n,k)=>{if(n>0)owners.add(k);});
        return l.shares.every(n=>Number.isSafeInteger(n)&&n>=0)&&l.shares.reduce((a,b)=>a+b,0)===l.part.count;
      })) && owners.size===1;
    });
  }
  function assignMonthlyProduct(m,rowIndex,owner){
    const key=monthlyProductKey(invoiceDraftRows[rowIndex]);
    invoiceDraftRows.forEach((row,i)=>{if(monthlyProductKey(row)===key)m.lines[i].forEach(l=>{l.shares=m.people.map((p,k)=>k===owner?l.part.count:0);});});
    m.edited=true;
  }
  function makeMonthlyReview(history){
    const people=packers.map(p=>({id:String(p.id),name:p.full_name,auto:Number(p.packing_auto_assignable)===1,packed:emptyPhysical(),pending:emptyPhysical(),unknown:0}));
    for(const h of history.rows){
      const p=people.find(p=>p.id===String(h.profile_id));if(!p)continue;
      const quantity=workloadQuantity(h.quantity,h.received_stock), batches=Number(h.batches);
      for(const d of dimensions)p[h.bucket][d]+=quantity[d]*batches;
      if(quantity.unknown)p.unknown+=batches;
    }
    const loads=people.map(p=>Object.fromEntries(dimensions.map(d=>[d,p.packed[d]+p.pending[d]]))), eligible=people.map((p,i)=>p.auto?i:-1).filter(i=>i>=0);
    const lines=invoiceDraftRows.map(row=>quantityPlanParts(row.quantity_planned).map(part=>({part,shares:people.map(()=>0)})));
    const groups=monthlyProductGroups().map(indices=>{
      const quantity=emptyPhysical(), manual=new Set();
      indices.forEach(i=>{
        const row=invoiceDraftRows[i];
        if(row.assignment_source==='manual')manual.add(String(row.assigned_employee_id||''));
        lines[i].forEach(({part})=>{const u=parsePackUnit(part.unit);quantity[u.dimension]+=u.factor*part.amount*part.count;});
      });
      if(manual.size>1)throw Error('Choose one packer for all variations of '+invoiceDraftRows[indices[0]].item_name+'.');
      return {indices,quantity,manual:[...manual]};
    });
    // Compare dimensions independently, never adding kilograms to litres or units.
    // Largest whole products first reduces imbalance without splitting a product.
    const scale=Object.fromEntries(dimensions.map(d=>[d,Math.max(1,(loads.reduce((n,l)=>n+l[d],0)+groups.reduce((n,g)=>n+g.quantity[d],0))/Math.max(1,eligible.length))]));
    groups.sort((a,b)=>Number(!!b.manual.length)-Number(!!a.manual.length)||Math.max(...dimensions.map(d=>b.quantity[d]/scale[d]))-Math.max(...dimensions.map(d=>a.quantity[d]/scale[d]))||a.indices[0]-b.indices[0]);
    groups.forEach(g=>{
      const fallback=people.findIndex(p=>p.id===String(invoiceDraftRows[g.indices[0]].assigned_employee_id));
      const pool=g.manual.length?[people.findIndex(p=>p.id===g.manual[0])]:eligible.length?eligible:[fallback];
      if(!pool.length||pool.some(k=>k<0))throw Error('Choose an eligible packer before reviewing allocation.');
      const score=k=>dimensions.reduce((n,d)=>n+((loads[k][d]+g.quantity[d])**2-loads[k][d]**2)/scale[d]**2,0);
      const owner=pool.reduce((best,k)=>score(k)<score(best)?k:best,pool[0]);
      g.indices.forEach(i=>lines[i].forEach(l=>{l.shares[owner]=l.part.count;}));
      dimensions.forEach(d=>{loads[owner][d]+=g.quantity[d];});
    });
    return {month:history.month,people,lines,key:monthlyKey()};
  }
  function renderMonthlyReview(keepFields=false){
    const m=monthlyReview, added=m.people.map(emptyPhysical);
    const rows=[];let valid=m.key===monthlyKey();
    if(valid)m.lines.forEach((parts,i)=>parts.forEach(({part,shares},j)=>{
      const sum=shares.reduce((a,b)=>a+b,0),ok=shares.every(x=>Number.isSafeInteger(x)&&x>=0)&&sum===part.count;
      const unit=parsePackUnit(part.unit);
      valid=valid&&ok;shares.forEach((n,k)=>{if(Number.isSafeInteger(n)&&n>=0)added[k][unit.dimension]+=n*part.amount*unit.factor;});
      const fields=m.people.map((p,k)=>'<label>'+esc(p.name)+' <input type="number" min="0" max="'+part.count+'" step="1" data-month-share="'+i+':'+j+':'+k+'" value="'+(Number.isFinite(shares[k])?shares[k]:'')+'"></label>').join(' ');
      rows.push('<tr><td>'+esc(invoiceDraftRows[i].item_name)+'</td><td>'+esc(part.amount+' '+part.unit)+'</td><td>'+part.count+' packs</td><td>'+fields+'</td><td>'+sum+'</td><td>'+(ok?'Balanced':'Allocate exactly '+part.count+' packs')+'</td></tr>');
    }));
    if(!keepFields)distributionBody.innerHTML=rows.join('');
    else m.lines.flat().forEach((line,i)=>{
      const tr=distributionBody.rows[i];if(!tr)return;
      const sum=line.shares.reduce((a,b)=>a+b,0);
      tr.cells[4].textContent=Number.isFinite(sum)?String(sum):'—';
      tr.cells[5].textContent=line.shares.every(n=>Number.isSafeInteger(n)&&n>=0)&&sum===line.part.count?'Balanced':'Allocate exactly '+line.part.count+' packs';
      tr.querySelectorAll('[data-month-share]').forEach((input,k)=>{const value=Number.isFinite(line.shares[k])?String(line.shares[k]):'';if(input.value!==value)input.value=value;});
    });
    valid=valid&&monthlyProductAllocationValid(m);
    distributionSummary.innerHTML='<p>Monthly packing balance · '+esc(m.month)+' · kilograms, litres and units are balanced separately. Each product and all its sizes stay with one packer. Enter a positive quantity for another packer to move the whole product.</p>'+m.people.map((p,k)=>'<div class="packing-distribution-card"><span>'+esc(p.name)+'</span><strong>From this invoice: '+showPhysical(added[k])+'</strong><small>Completed this month: '+showPhysical(p.packed)+'<br>Still to pack: '+showPhysical(p.pending)+'<br>Projected: '+showPhysical(Object.fromEntries(dimensions.map(d=>[d,p.packed[d]+p.pending[d]+added[k][d]])))+(p.unknown?'<br>'+p.unknown+' unclear quantities (totals partial)':'')+'</small></div>').join('');
    const submit=invoiceModal?.querySelector('[data-confirm-quantities-create]');if(submit)submit.disabled=!valid;
  }
  function monthlySubmission(){
    const m=monthlyReview;if(!m||m.key!==monthlyKey())throw Error('The invoice changed. Review its monthly allocation again.');
    if(!monthlyProductAllocationValid(m))throw Error('Allocate each product and all its size variations to one packer before confirming.');
    return invoiceDraftRows.flatMap((row,i)=>{
      const parts=m.lines[i];if(!parts.length||parts.some(l=>l.shares.some(n=>!Number.isSafeInteger(n)||n<0)||l.shares.reduce((a,b)=>a+b,0)!==l.part.count))throw Error('Allocate the exact number of packs for every size before confirming.');
      let remainder=Number(row.bulk_remainder||0);
      return m.people.flatMap((p,k)=>{
        const assigned=parts.filter(l=>l.shares[k]>0).map(l=>({...l.part,count:l.shares[k]}));if(!assigned.length)return [];
        const quantity_planned=quantityPlanFromParts(assigned),unit=parsePackUnit(row.unit);
        const amount=quantityPlanStats(quantity_planned).totals[unit.dimension]/unit.factor+remainder;
        const split={...row,invoice_source_line:i+1,invoice_source_received:row.received_weight,invoice_source_plan:row.quantity_planned,assigned_employee_id:p.id,assigned_name:p.name,quantity_planned,pack_parts:assigned,received_weight:String(Number(amount.toFixed(10))),bulk_remainder:remainder};
        remainder=0;if(!quantityAccounting(split).valid)throw Error('Check the received quantity for '+row.item_name);
        return [split];
      });
    });
  }
  async function openDistributionReview() {
    if (!allPackingAllocationsComplete()) {
      setInvoiceStatus('Confirm each received quantity and complete each packing plan before reviewing distribution.');
      return;
    }
    if(!invoiceImportId)invoiceImportId=globalThis.crypto?.randomUUID?.()||'packing-import-'+Date.now()+'-'+Math.random().toString(16).slice(2);
    const request=++monthlyRequest,key=monthlyKey();
    try{
      const response=await fetch(config.dataUrl+'?monthly_allocation=1',{credentials:'same-origin',cache:'no-store'});
      const history=await response.json();if(!response.ok||!history.ok||!Array.isArray(history.rows))throw Error('Monthly packing history is unavailable. Please retry.');
      if(request!==monthlyRequest||key!==monthlyKey()||packingDraftMode!=='invoice')return;
      const next=makeMonthlyReview(history);
      if(monthlyReview?.key===key&&monthlyReview.month===next.month&&JSON.stringify(monthlyReview.people.map(p=>p.id))===JSON.stringify(next.people.map(p=>p.id))&&monthlyReview.edited){
        next.lines=monthlyReview.lines;next.edited=true;
      }
      monthlyReview=next;
    }catch(e){setInvoiceStatus('Cannot prepare monthly allocation: '+e.message);return;}
    captureAutoDistribution();
    distributionReviewOpen = true;
    renderDistributionReview();
    setInvoiceStep('assign');
    document.querySelectorAll('[data-invoice-review-stage]').forEach((step) => step.classList.toggle('is-active', step.dataset.invoiceReviewStage === 'distribution'));
    const finalButton = invoiceModal?.querySelector('[data-confirm-quantities-create]');
    if (finalButton) { finalButton.type = 'submit'; finalButton.textContent = 'Create Packing Items'; }
    distributionReview?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    setInvoiceStatus('Review whole-product allocations. Changing a packer moves every size of that product together.');
  }
  // Refresh the evidence while a review remains open. Never change an allocation
  // under someone's cursor; Reset to Auto explicitly requests a fresh suggestion.
  let monthlyRefreshing=false;
  setInterval(async()=>{
    const m=monthlyReview;if(monthlyRefreshing||!m||!distributionReviewOpen||packingDraftMode!=='invoice'||document.hidden||invoiceModal?.hidden||m.key!==monthlyKey())return;
    monthlyRefreshing=true;
    try{
      const res=await fetch(config.dataUrl+'?monthly_allocation=1',{credentials:'same-origin',cache:'no-store'}),h=await res.json();
      if(!res.ok||!h.ok||!Array.isArray(h.rows))throw Error();
      if(monthlyReview!==m||m.key!==monthlyKey())return;
      const n=makeMonthlyReview(h);
      if(JSON.stringify(n.people.map(p=>p.id))!==JSON.stringify(m.people.map(p=>p.id)))return;
      m.month=n.month;m.people=n.people;renderMonthlyReview(true);
    }catch{if(monthlyReview===m)setInvoiceStatus('Could not refresh monthly totals. The last loaded totals and your allocation have been kept.');}
    finally{monthlyRefreshing=false;}
  },60000);

  async function runRedistributeDraft(button) {
    if (!invoiceDraftRows.length) {
      setInvoiceStatus('Add or extract invoice rows before redistributing.');
      setInvoiceProgress(true, 'Nothing to redistribute', 'No draft rows are available yet.', 'error');
      return;
    }
    const waiting = invoiceDraftRows.filter((row) => !receivedQuantityState(row).valid || row.quantity_confirmed !== true);
    if (waiting.length) {
      setInvoiceStep('review', 'error');
      setInvoiceStatus(`Waiting for received quantity confirmation. ${waiting.length} row${waiting.length === 1 ? '' : 's'} remaining.`);
      setInvoiceProgress(true, 'Received quantity review required', `${waiting.length} row${waiting.length === 1 ? '' : 's'} need a valid received quantity and unit.`, 'error');
      return;
    }
    button?.classList.add('is-loading');
    if (button) button.disabled = true;
    setInvoiceProgress(true, 'Redistributing packers...', 'Balancing complete product rows by confirmed received workload.', 'loading');
    await new Promise((resolve) => setTimeout(resolve, 80));
    redistributeDraftRows();
    renderInvoiceDraft();
    setInvoiceProgress(true, 'Assignments redistributed', 'Assigned column and assignment review have been updated.', 'success');
    setInvoiceStatus('Assignments redistributed. Review warnings before creating packing items.');
    setTimeout(() => setInvoiceProgress(false), 1800);
  }

  function draftWorkloadTotals() {
    const totals = new Map();
    invoiceDraftRows.forEach((row) => {
      const id = String(row.assigned_employee_id || '');
      const name = row.assigned_name || packers.find((packer) => String(packer.id) === id)?.full_name || 'Unassigned';
      const key = id || 'unassigned';
      const current = totals.get(key) || { key, name, workload: 0, weight: 0, volume: 0, count: 0, rows: 0, manualRows: 0 };
      const physical = draftPhysical(row);
      current.name = name;
      current.workload += Number(row.workload || draftWorkload(row) || 0);
      current.weight += physical.weight;
      current.volume += physical.volume;
      current.count += physical.count;
      current.rows += 1;
      if (row.assignment_source === 'manual') current.manualRows += 1;
      totals.set(key, current);
    });
    return [...totals.values()].sort((a, b) => b.workload - a.workload);
  }

  function draftPhysicalTotals() {
    const totals = new Map();
    invoiceDraftRows.forEach((row) => {
      const id = String(row.assigned_employee_id || '');
      const name = row.assigned_name || packers.find((packer) => String(packer.id) === id)?.full_name || 'Unassigned';
      const key = id || 'unassigned';
      const current = totals.get(key) || { name, weightGrams: 0, volumeMl: 0, units: 0 };
      const parsed = parseReceivedStock(row);
      if (parsed.dimension === 'weight') current.weightGrams += parsed.base;
      else if (parsed.dimension === 'volume') current.volumeMl += parsed.base;
      else current.units += parsed.base;
      totals.set(key, current);
    });
    return totals;
  }

  function formatDraftPhysical(total) {
    const parts = [];
    if (total.weightGrams > 0) parts.push(`${total.weightGrams >= 1000 ? (total.weightGrams / 1000).toFixed(2).replace(/\.00$/, '') + ' kg' : total.weightGrams.toFixed(0) + ' g'}`);
    if (total.volumeMl > 0) parts.push(`${total.volumeMl >= 1000 ? (total.volumeMl / 1000).toFixed(2).replace(/\.00$/, '') + ' L' : total.volumeMl.toFixed(0) + ' ml'}`);
    if (total.units > 0) parts.push(`${total.units.toFixed(0)} units`);
    return parts.join(' · ') || 'No packing workload assigned';
  }

  function renderDraftWorkloadSummary() {
    if (!draftWorkloadSummary) return;
    if (packingDraftMode === 'manual') { draftWorkloadSummary.hidden = true; return; }
    if (!invoiceDraftRows.length) {
      draftWorkloadSummary.hidden = true;
      draftWorkloadSummary.innerHTML = '';
      return;
    }
    const review = invoiceDraftRows.map((row) => ({ row, received: receivedQuantityState(row) }));
    const confirmedRows = review.filter((item) => item.received.valid && item.row.quantity_confirmed === true);
    const pendingRows = review.filter((item) => !item.received.valid || item.row.quantity_confirmed !== true);
    if (pendingRows.length) {
      draftWorkloadSummary.hidden = false;
      draftWorkloadSummary.innerHTML = `
        <section class="quantity-review-panel">
          <div class="quantity-review-head">
            <div><span>Received quantity review</span><strong>${confirmedRows.length} of ${invoiceDraftRows.length} rows confirmed</strong><small>Confirm the physical quantity received and unit before packer distribution.</small></div>
            <button class="invoice-btn invoice-btn--secondary" type="button" data-confirm-all-valid>Confirm All Valid Rows</button>
          </div>
          <div class="quantity-review-progress"><span style="width:${invoiceDraftRows.length ? (confirmedRows.length / invoiceDraftRows.length) * 100 : 0}%"></span></div>
          <p class="quantity-review-waiting">${pendingRows.length} remaining. Waiting for received quantity confirmation.</p>
          <label class="quantity-auto-redistribute"><input type="checkbox" data-auto-redistribute ${invoiceAutoRedistribute ? 'checked' : ''}> Automatically redistribute after all received quantities are confirmed</label>
        </section>`;
      return;
    }
    const totals = draftWorkloadTotals();
    const physicalTotals = draftPhysicalTotals();
    const totalWorkload = totals.reduce((sum, item) => sum + item.workload, 0);
    const balance = draftBalanceInfo(totals);
    draftWorkloadSummary.hidden = false;
    draftWorkloadSummary.innerHTML = `
      <div class="draft-summary-head">
        <strong>✓ Received quantities confirmed</strong>
        <button class="button small" type="button" data-redistribute-draft>Redistribute again</button>
        <span>${invoiceDraftRows.length} rows &middot; Packing instructions &middot; ${totalWorkload.toFixed(1)} workload points</span>
      </div>
      <div class="draft-summary-grid">
        ${totals.map((item) => `
          <div class="draft-summary-card">
            <span>${esc(item.name)}</span>
            <strong>${esc(formatDraftPhysical(physicalTotals.get(item.key) || { weightGrams: 0, volumeMl: 0, units: 0 }))}</strong>
            <small>Physical workload</small>
            <small>${item.rows} row${item.rows === 1 ? '' : 's'} assigned${item.manualRows ? ` &middot; ${item.manualRows} manual` : ''}</small>
            <span class="draft-weighted-total">Weighted workload <button type="button" class="draft-info" aria-label="Weighted workload formula" title="Weighted workload = (package count ÷ 20, minimum 1 + the largest of weight ÷ 5kg, volume ÷ 5L, or units ÷ 50 + 1.5 handling points + 0.5 per additional pack size, capped at 2) × priority: Low 0.8, Medium 1.0, High 1.3, Top Critical 1.6. Actual kg, L and units are shown separately.">i</button> <b>${item.workload.toFixed(1)} points</b></span>
          </div>
        `).join('')}
      </div>
      <div class="draft-balance-note ${balance.balanced ? 'is-balanced' : 'needs-review'}">
        <strong>Physical balance: ${formatPhysical('weight', balance.weightDifference)} weight &middot; ${formatPhysical('volume', balance.volumeDifference)} volume &middot; ${formatPhysical('count', balance.unitDifference)}</strong>
        <span>Weighted balance: ${balance.difference.toFixed(1)} points</span>
        <span>${esc(balance.message)}</span>
      </div>
    `;
  }

  function updateDraftWorkloadCell(input, row) {
    const tr = input.closest('tr');
    const accounting = quantityAccounting(row);
    const cell = tr?.querySelector('[data-draft-workload]');
    if (cell) cell.textContent = formatPhysical(accounting.received.dimension || 'count', accounting.plannedBase);
    const remaining = tr?.querySelector('[data-draft-remaining]');
    if (remaining) remaining.innerHTML = packingBalanceMarkup(accounting);
    const preview = tr?.querySelector('[data-manual-plan-preview]');
    if (preview) preview.textContent = readablePackingPlan(row.quantity_planned);
    tr?.classList.toggle('has-draft-warning', !accounting.valid);
    const bulkButton = tr?.querySelector('[data-leave-as-bulk]');
    if (bulkButton) {
      bulkButton.hidden = accounting.status !== 'under_allocated';
      bulkButton.textContent = `Leave ${formatPhysical(accounting.received.dimension || 'count', Math.max(0, accounting.difference))} as Bulk`;
    }
    const finalButton = invoiceModal?.querySelector('[data-confirm-quantities-create]');
    if (packingDraftMode === 'manual') updateManualWizardFooter();
    else if (finalButton) finalButton.disabled = !allPackingAllocationsComplete();
  }

  function packingBalanceMarkup(accounting) {
    return `<strong>${formatPhysical(accounting.received.dimension || 'count', Math.abs(accounting.difference || 0))}</strong><small class="pack-balance is-${accounting.status}" role="status">${esc(accounting.message)}</small>`;
  }

  function openDraftNotes(index) {
    const row = invoiceDraftRows[index];
    if (!row) return;
    let dialog = document.querySelector('#packing-row-notes');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'packing-row-notes';
      dialog.className = 'pack-notes-popover';
      dialog.setAttribute('aria-labelledby', 'packing-notes-title');
      document.body.append(dialog);
    }
    dialog.innerHTML = `<h3 id="packing-notes-title">Notes — ${esc(row.item_name || 'Packing item')}</h3><p>Optional instructions. Quantities and assignments stay in the packing review.</p><label>Packing action<select data-note-field="packing_action">${packingActions.map(([key,label]) => `<option value="${key}" ${(row.packing_action || 'pack_as_supplied') === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>${[['general_instructions','General packing instructions'],['labelling_instructions','Labelling notes'],['repacking_instructions','Repacking notes']].map(([key,label]) => `<label>${label}<textarea data-note-field="${key}" maxlength="2000">${esc(row[key] || '')}</textarea></label>`).join('')}<div class="pack-notes-popover-footer"><button type="button" data-cancel-notes>Cancel</button><button type="button" data-save-notes>Save notes</button></div>`;
    dialog.querySelector('[data-cancel-notes]').onclick = () => dialog.close();
    dialog.querySelector('[data-save-notes]').onclick = () => {
      dialog.querySelectorAll('[data-note-field]').forEach(field => { row[field.dataset.noteField] = field.value; });
      dialog.close();
      renderInvoiceDraft();
      invoiceDraftBody.querySelector(`[data-open-draft-notes="${index}"]`)?.focus();
    };
    dialog.showModal();
  }
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-open-draft-notes]');
    if (button) openDraftNotes(Number(button.dataset.openDraftNotes));
  });

  function parseManualDraft(text) {
    return String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
      const [item, received, quantity] = line.split('|').map((part) => (part || '').trim());
      return {
        item_name: item,
        received_weight: received || '',
        unit: detectedUnit(received),
        quantity_purchased: 1,
        quantity_planned: quantity || '',
        priority: invoicePriority?.value || 'medium',
        assigned_employee_id: '',
        assigned_name: '',
        assignment_source: 'auto',
      };
    }).filter((row) => row.item_name);
  }


  function manualQuantitiesValid() {
    return invoiceDraftRows.length > 0 && invoiceDraftRows.every(row =>
      String(row.item_name || '').trim() && String(row.item_name || '').length <= 190 &&
      String(row.quantity_planned || '').length <= 255 && quantityAccounting(row).valid &&
      priorities.some(([key]) => key === row.priority));
  }

  function manualAssignmentsValid() {
    return manualQuantitiesValid() && invoiceDraftRows.every(row => packers.some(p => String(p.id) === String(row.assigned_employee_id)));
  }

  function updateManualWizardFooter() {
    if (packingDraftMode !== 'manual') return;
    const button = invoiceModal.querySelector('[data-confirm-quantities-create]');
    button.type = manualWizardStep === 3 ? 'submit' : 'button';
    button.textContent = manualWizardStep === 3 ? 'Create Packing Items' : 'Continue';
    button.disabled = packingCreatePending || (manualWizardStep === 1 ? !manualQuantitiesValid() : !manualAssignmentsValid());
    const back = invoiceModal.querySelector('[data-manual-back]');
    back.hidden = manualWizardStep === 1; back.disabled = packingCreatePending;
    invoiceModal.querySelector('[data-packing-footer-label]').textContent = `Step ${manualWizardStep} of 3`;
  }

  function advanceManualWizard() {
    if (manualWizardStep === 1) {
      if (!manualQuantitiesValid()) { setInvoiceStatus('Correct the highlighted quantity errors before continuing.'); return; }
      invoiceDraftRows.forEach(row => { row.quantity_confirmed = true; row.assignment_stale = false; row.workload = draftWorkload(row); });
      assignDraftRows(); captureAutoDistribution(); manualWizardStep = 2;
    } else if (manualWizardStep === 2) {
      if (!manualAssignmentsValid()) { setInvoiceStatus('Choose an eligible packer for every product.'); return; }
      distributionReviewOpen = true; manualWizardStep = 3;
    }
    renderManualWizard();
    invoiceModal.querySelector('.invoice-upload-body').scrollTop = 0;
    invoiceModal.querySelector('[data-confirm-quantities-create]').focus();
    setInvoiceStatus(manualWizardStep === 2 ? 'Review whole product rows and adjust packers if needed.' : 'Review the final batch. Create will save all items together.');
  }

  function renderManualWizard() {
    const quantitySection = invoiceModal.querySelector('[data-packing-draft-review]');
    const finalSection = invoiceModal.querySelector('[data-manual-final-review]');
    quantitySection.hidden = manualWizardStep !== 1;
    finalSection.hidden = manualWizardStep !== 3;
    invoiceModal.querySelector('.manual-multi-toolbar').hidden = manualWizardStep !== 1;
    invoiceModal.querySelector('.invoice-workflow-steps').hidden = true;
    invoiceModal.querySelector('[data-packing-review-title]').textContent = 'Enter Packing Quantities';
    invoiceModal.querySelector('[data-packing-review-description]').textContent = 'Enter received stock and finished pack sizes. Continue when each row balances. Notes never change quantities.';
    invoiceModal.querySelectorAll('[data-manual-step]').forEach(step => {
      const active = Number(step.dataset.manualStep) === manualWizardStep;
      step.classList.toggle('is-active', active);
      if (active) step.setAttribute('aria-current','step'); else step.removeAttribute('aria-current');
    });
    renderDraftWorkloadSummary();
    const head = invoiceDraftBody.closest('table').querySelector('[data-invoice-draft-head]');
    head.innerHTML = ['Product','Received','Unit','Quantity to Pack','Allocated','Remaining','Priority','Notes'].map(text => `<th>${text}</th>`).join('');
    const unitOptions = selected => [['','Choose unit'],['kg','kg'],['g','g'],['L','L'],['ml','ml'],['units','units']].map(([key,label]) => `<option value="${key}" ${key === selected ? 'selected' : ''}>${label}</option>`).join('');
    invoiceDraftBody.innerHTML = invoiceDraftRows.map((row,index) => {
      const accounting = quantityAccounting(row), dimension = accounting.received.dimension || 'count';
      const parts = row.pack_parts || quantityPlanParts(row.quantity_planned || ''); row.pack_parts = parts;
      const builder = row.builder_open ? `<div class="pw-pack-builder">${parts.map((part,p) => `<div class="pw-pack-part"><label>${part.unit === 'units' ? 'Units per Pack' : 'Size per Pack'}<input type="number" min="${part.unit === 'units' ? '1' : '0.001'}" step="${part.unit === 'units' ? '1' : '0.001'}" data-pack-part-field="amount" data-pack-part-index="${p}" value="${esc(part.amount)}"></label><label>Unit<select data-pack-part-field="unit" data-pack-part-index="${p}">${unitOptions(part.unit)}</select></label><label>Number of Packs<input type="number" min="1" step="1" data-pack-part-field="count" data-pack-part-index="${p}" value="${esc(part.count)}"></label><button type="button" data-remove-pack-part="${p}" data-row-index="${index}" aria-label="Remove pack size">×</button></div>`).join('')}<button type="button" data-add-pack-part="${index}">Add pack size</button></div>` : '';
      const hasNotes = ['general_instructions','labelling_instructions','repacking_instructions'].some(key => String(row[key] || '').trim()) || (row.packing_action && row.packing_action !== 'pack_as_supplied');
      return `<tr data-draft-index="${index}" class="${accounting.valid ? 'is-balanced' : 'has-draft-warning'}">
        <td data-label="Product"><input data-draft-field="item_name" aria-label="Product ${index+1}" maxlength="190" value="${esc(row.item_name || '')}" placeholder="Product name"></td>
        <td data-label="Received"><input data-draft-field="received_weight" inputmode="decimal" aria-label="Received quantity ${index+1}" value="${esc(String(row.received_weight || '').replace(/(\d),(?=\d{3}(?:\D|$))/g,'$1').match(/\d+(?:\.\d+)?/)?.[0] || '')}" placeholder="1000"></td>
        <td data-label="Unit"><select data-draft-field="unit" aria-label="Stock unit ${index+1}">${unitOptions(row.unit || '')}</select></td>
        <td data-label="Quantity to Pack"><input data-draft-field="quantity_planned" aria-label="Quantity to pack ${index+1}" maxlength="255" value="${esc(row.quantity_planned || '')}" placeholder="50(20) or 100g(10)"><small data-manual-plan-preview>${esc(readablePackingPlan(row.quantity_planned))}</small>${builder}<details class="pw-more-actions"><summary>More Actions</summary><div><button type="button" data-toggle-pack-builder="${index}">${row.builder_open ? 'Close pack sizes' : 'Edit pack sizes'}</button><button type="button" data-add-pack-part="${index}">Add pack size</button><label>Bulk remainder (${esc(row.unit || 'stock unit')})<input type="number" min="0" step="${row.unit === 'units' ? '1' : '0.001'}" data-draft-field="bulk_remainder" value="${esc(row.bulk_remainder || '')}" placeholder="0"></label><button type="button" data-leave-as-bulk="${index}" ${accounting.status === 'under_allocated' ? '' : 'hidden'}>Leave remainder as bulk</button><button type="button" class="pw-danger" data-remove-draft-row="${index}">Remove item</button></div></details></td>
        <td data-label="Allocated" data-draft-workload>${formatPhysical(dimension,accounting.plannedBase)}</td><td data-label="Remaining" data-draft-remaining>${packingBalanceMarkup(accounting)}</td>
        <td data-label="Priority"><select data-draft-field="priority" aria-label="Priority ${index+1}">${priorities.map(([key,label]) => `<option value="${key}" ${key===row.priority?'selected':''}>${label}</option>`).join('')}</select></td>
        <td data-label="Notes"><button type="button" class="pack-notes-button" data-open-draft-notes="${index}">${hasNotes ? 'Edit notes ●' : 'Add notes'}</button></td></tr>`;
    }).join('') || '<tr><td colspan="8">Choose Add item to begin.</td></tr>';
    if (manualWizardStep === 2) renderDistributionReview(); else distributionReview.hidden = true;
    if (manualWizardStep === 3) {
      finalSection.innerHTML = `<h3>Review &amp; Create</h3><p>${invoiceDraftRows.length} products · ${invoiceDraftRows.reduce((n,row)=>n+quantityPlanStats(row.quantity_planned).totalUnits,0)} finished packs. Nothing is saved until you create this batch.</p><div class="pw-final-products">${invoiceDraftRows.map(row => `<article><h4>${esc(row.item_name)}</h4><dl><div><dt>Received</dt><dd>${esc(row.received_weight)} ${esc(row.unit)}</dd></div><div><dt>Packing breakdown</dt><dd>${esc(readablePackingPlan(row.quantity_planned))}</dd></div><div><dt>Packer</dt><dd>${esc(packers.find(p=>String(p.id)===String(row.assigned_employee_id))?.full_name || 'Choose packer')}</dd></div><div><dt>Workload</dt><dd>${draftWorkload(row).toFixed(1)} points</dd></div><div><dt>Priority</dt><dd>${esc(priorities.find(([key])=>key===row.priority)?.[1] || row.priority)}</dd></div><div><dt>Notes</dt><dd>${esc([packingActions.find(([key])=>key===(row.packing_action || 'pack_as_supplied'))?.[1],row.general_instructions,row.labelling_instructions,row.repacking_instructions].filter(Boolean).join('\n'))}</dd></div><div><dt>Validation</dt><dd>${esc(quantityAccounting(row).message)}</dd></div></dl></article>`).join('')}</div>`;
    }
    updateManualWizardFooter();
    if (window.lucide) window.lucide.createIcons({strokeWidth:2});
  }

  function renderInvoiceDraft() {
    if(packingDraftMode==='invoice'&&distributionReviewOpen&&monthlyReview?.key!==monthlyKey()){
      monthlyReview=null;distributionReviewOpen=false;
    }
    if (!invoiceDraftBody) return;
    if (packingDraftMode === 'manual') { renderManualWizard(); return; }
    assignDraftRows();
    const head = invoiceDraftBody.closest('table')?.querySelector('[data-invoice-draft-head]');
    if (!invoiceDraftRows.length) {
      distributionReviewOpen = false;
      autoDistributionSnapshot = [];
      if (distributionReview) distributionReview.hidden = true;
      invoiceDraftBody.innerHTML = packingDraftMode === 'manual'
        ? '<tr class="invoice-empty-row"><td colspan="6"><div class="invoice-empty-state"><i data-lucide="layers-2"></i><div><strong>No manual items yet</strong><span>Choose Add item to start a new row.</span></div></div></td></tr>'
        : '<tr class="invoice-empty-row"><td colspan="6"><div class="invoice-empty-state"><i data-lucide="file-text"></i><div><strong>No invoice rows yet</strong><span>Upload and extract an invoice, or add a row manually.</span></div></div></td></tr>';
      if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
      setInvoiceStep('upload');
      renderDraftWorkloadSummary();
      return;
    }
    const personOptions = '<option value="">Auto</option>' + packers.map((packer) => `<option value="${esc(packer.id)}">${esc(packer.full_name)}</option>`).join('');
    const priorityOptions = priorities.map(([value, label]) => `<option value="${esc(value)}">${esc(label)}</option>`).join('');
    const unitOptions = [['','Unit required'],['kg','kg'],['g','g'],['L','L'],['ml','ml'],['units','units']].map(([value,label])=>`<option value="${value}">${label}</option>`).join('');
    const stageTwo = receivedReviewComplete();
    invoiceDraftBody.closest('table')?.classList.toggle('hb-packing-load', stageTwo);
    document.querySelectorAll('[data-invoice-review-stage]').forEach((step) => step.classList.toggle('is-active', step.dataset.invoiceReviewStage === (distributionReviewOpen ? 'distribution' : stageTwo ? 'instructions' : 'received')));
    if (head) head.innerHTML = stageTwo
      ? '<th data-col-key="item">Product</th><th data-col-key="received">Received</th><th data-col-key="unit">Unit</th><th data-col-key="packing">Quantity to Pack</th><th data-col-key="allocated">Allocated</th><th data-col-key="remaining">Remaining</th><th data-col-key="priority">Priority</th><th data-col-key="notes">Notes</th>'
      : `<th data-col-key="item">Item</th><th data-col-key="received">${packingDraftMode === 'manual' ? 'Received quantity' : 'Extracted quantity'}</th><th data-col-key="unit">Unit *</th><th data-col-key="normalised">Normalised quantity</th><th data-col-key="status">Status</th><th data-col-key="actions">Action</th>`;
    if (!stageTwo) {
      invoiceDraftBody.innerHTML = invoiceDraftRows.map((row, index) => {
        const state = receivedQuantityState(row);
        const statusClass = `is-${state.status}`;
        return `<tr data-draft-index="${index}" class="packing-received-row ${state.valid ? '' : 'has-draft-warning'} ${statusClass}">
          <td><input data-draft-field="item_name" aria-label="Item name" value="${esc(row.item_name || '')}"></td>
          <td><input data-draft-field="received_weight" value="${esc(String(row.received_weight || '').replace(/(\d),(?=\d{3}(?:\D|$))/g,'$1').match(/\d+(?:\.\d+)?/)?.[0] || '')}" inputmode="decimal" aria-label="Received quantity"></td>
          <td><select data-draft-field="unit" required>${unitOptions}</select></td>
          <td><strong>${state.valid ? formatPhysical(state.received.dimension, state.received.base) : '—'}</strong></td>
          <td><small class="quantity-row-status ${statusClass}">${esc(state.message)}</small></td>
          <td class="draft-row-actions"><button type="button" class="confirm-quantity-row" title="Confirm received quantity" data-confirm-quantity-row="${index}" ${!state.valid || row.quantity_confirmed === true ? 'disabled' : ''}><i data-lucide="check"></i></button><button type="button" title="Remove row" data-remove-draft-row="${index}"><i data-lucide="trash-2"></i></button></td>
        </tr>`;
      }).join('');
      invoiceDraftBody.querySelectorAll('[data-draft-field="unit"]').forEach((select) => { select.value = String(invoiceDraftRows[Number(select.closest('tr')?.dataset.draftIndex || 0)]?.unit || ''); });
    } else invoiceDraftBody.innerHTML = invoiceDraftRows.map((row, index) => {
      const accounting = quantityAccounting(row);
      const parts = Array.isArray(row.pack_parts) ? row.pack_parts : quantityPlanParts(row.quantity_planned || ''); row.pack_parts = parts;
      const statusClass = `is-${accounting.status}`;
      const builder = row.builder_open ? `<div class="pack-size-builder" data-pack-builder="${index}"><div class="pack-size-builder-head"><span>Pack size</span><span>Quantity</span><span></span></div>${parts.map((part, partIndex) => `<div class="pack-size-builder-row"><div><input type="number" min="0" step="0.001" data-pack-part-field="amount" data-pack-part-index="${partIndex}" value="${esc(part.amount)}"><select data-pack-part-field="unit" data-pack-part-index="${partIndex}">${['g','kg','ml','L','units'].map((unit) => `<option value="${unit}" ${unit === part.unit ? 'selected' : ''}>${unit}</option>`).join('')}</select></div><input type="number" min="1" step="1" data-pack-part-field="count" data-pack-part-index="${partIndex}" value="${esc(part.count)}"><button type="button" data-remove-pack-part="${partIndex}" data-row-index="${index}" aria-label="Remove pack size"><i data-lucide="x"></i></button></div>`).join('')}<button type="button" class="pack-size-add" data-add-pack-part="${index}"><i data-lucide="plus"></i> Add Pack Size</button></div>` : '';
      const hasNotes = ['general_instructions','labelling_instructions','repacking_instructions'].some(key => String(row[key] || '').trim()) || (row.packing_action && row.packing_action !== 'pack_as_supplied');
      return `<tr data-draft-index="${index}" class="pack-item-row ${accounting.valid ? '' : 'has-draft-warning'} ${statusClass}">
        <td class="pack-item-name" data-label="Product">${esc(row.item_name || '')}</td><td data-label="Received">${esc(row.received_weight || '')}</td><td data-label="Unit">${esc(row.unit || '')}</td>
        <td data-label="Quantity to Pack"><input class="pack-quantity-input" aria-label="Quantity to pack for ${esc(row.item_name || 'item')}" data-draft-field="quantity_planned" value="${esc(row.quantity_planned || '')}" placeholder="50(20) or 100g(10)"><details class="pack-options" ${row.builder_open ? 'open' : ''}><summary>Options</summary><div class="pack-options-panel"><button type="button" class="pack-builder-toggle" data-toggle-pack-builder="${index}">${row.builder_open ? 'Close rows' : 'Edit as rows'}</button>${builder}<label class="draft-bulk-remainder">Bulk remainder (${esc(row.unit)}) <input type="number" min="0" step="0.001" data-draft-field="bulk_remainder" value="${esc(row.bulk_remainder || '')}" placeholder="0"></label><button type="button" class="leave-as-bulk" data-leave-as-bulk="${index}" ${accounting.status === 'under_allocated' ? '' : 'hidden'}>Leave ${formatPhysical(accounting.received.dimension || 'count', Math.max(0, accounting.difference))} as Bulk</button><div class="draft-row-actions"><button type="button" data-split-draft-row="${index}">Split row</button><button type="button" data-remove-draft-row="${index}">Remove row</button></div></div></details></td>
        <td data-label="Allocated" data-draft-workload>${formatPhysical(accounting.received.dimension || 'count', accounting.plannedBase)}</td>
        <td data-label="Remaining" data-draft-remaining>${packingBalanceMarkup(accounting)}</td>
        <td data-label="Priority"><select aria-label="Priority for ${esc(row.item_name || 'item')}" data-draft-field="priority">${priorityOptions}</select></td>
        <td data-label="Notes"><button type="button" class="pack-notes-button" data-open-draft-notes="${index}" aria-label="Notes for ${esc(row.item_name || 'item')}${hasNotes ? ', notes saved' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M13 4H5v16h14v-8M10 14l1-4 8-8 3 3-8 8-4 1Z"/></svg>Notes${hasNotes ? '<span class="pack-note-dot" aria-hidden="true"></span>' : ''}</button></td>
      </tr>`;
    }).join('');
    invoiceDraftBody.querySelectorAll('[data-draft-field="assigned_employee_id"]').forEach((select) => {
      const row = invoiceDraftRows[Number(select.closest('tr')?.dataset.draftIndex || 0)];
      select.value = String(row.assigned_employee_id || '');
    });
    invoiceDraftBody.querySelectorAll('[data-draft-field="priority"]').forEach((select) => {
      const row = invoiceDraftRows[Number(select.closest('tr')?.dataset.draftIndex || 0)];
      select.value = String(row.priority || invoicePriority?.value || 'medium');
    });
    invoiceDraftBody.querySelectorAll('[data-draft-field="unit"]').forEach((select) => {
      const row = invoiceDraftRows[Number(select.closest('tr')?.dataset.draftIndex || 0)];
      select.value = String(row.unit || '');
    });
    setInvoiceStep('review');
    renderDraftWorkloadSummary();
    saveInvoiceCorrectionDraft();
    const finalButton = invoiceModal?.querySelector('[data-confirm-quantities-create]');
    if (finalButton) {
      finalButton.disabled = !allPackingAllocationsComplete();
      finalButton.type = packingDraftMode === 'manual' || distributionReviewOpen ? 'submit' : 'button';
      finalButton.textContent = packingDraftMode === 'manual' || distributionReviewOpen ? 'Create Packing Items' : 'Review Distribution';
    }
    captureAutoDistribution();
    renderDistributionReview();
    setupInvoiceColumnResizing();
    if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
  }

  function splitDraftRow(index) {
    const row = invoiceDraftRows[index];
    if (!row) return;
    const copiesText = window.prompt('How many rows should this item be split into?', '2');
    const copies = Math.max(2, Math.min(12, Number(copiesText || 2)));
    if (!Number.isFinite(copies)) return;
    const receivedText = window.prompt('Received weight for each split row? Example: 25kg', row.received_weight || '');
    const received = receivedText === null ? row.received_weight : receivedText.trim();
    const newRows = Array.from({ length: copies }, () => ({
      ...row,
      received_weight: received || row.received_weight || '',
      assigned_employee_id: '',
      assigned_name: '',
      assignment_source: 'auto',
      workload: undefined,
    }));
    invoiceDraftRows.splice(index, 1, ...newRows);
    const result = redistributeDraftRows();
    renderInvoiceDraft();
    setInvoiceStatus(`Split ${row.item_name || 'item'} into ${copies} rows. ${result.message || 'Packers were redistributed; use Redistribute Packers again after further edits.'}`);
  }

  function allInvoiceQuantitiesConfirmed() {
    return receivedReviewComplete();
  }

  function allPackingAllocationsComplete() {
    return receivedReviewComplete() && invoiceDraftRows.every((row) => quantityAccounting(row).valid && String(row.priority || '').trim() && String(row.assigned_employee_id || '').trim());
  }

  async function completeQuantityReview() {
    if (!allInvoiceQuantitiesConfirmed()) return false;
    const result = redistributeDraftRows();
    renderInvoiceDraft();
    setInvoiceStep('assign');
    setInvoiceProgress(true, 'All received quantities confirmed', 'Initial physical workload was calculated and complete product rows were redistributed.', 'success');
    setInvoiceStatus(`All received quantities confirmed. ${result.message || 'Packers redistributed.'} Enter packing instructions next.`);
    return true;
  }

  function setupInvoiceColumnResizing() {
    const table = invoiceDraftBody?.closest('table');
    if (!table || window.matchMedia('(pointer: coarse)').matches) return;
    table.querySelectorAll('th[data-col-key]').forEach((th) => {
      if (th.querySelector('.invoice-column-resizer')) return;
      const handle = document.createElement('span'); handle.className = 'invoice-column-resizer'; handle.setAttribute('aria-hidden', 'true'); th.appendChild(handle);
      const key = th.dataset.colKey; const saved = Number(sessionStorage.getItem(`packingInvoiceColumn:${key}`) || 0); if (saved) th.style.width = `${saved}px`;
      handle.addEventListener('pointerdown', (event) => {
        event.preventDefault(); const startX = event.clientX; const startWidth = th.getBoundingClientRect().width;
        const move = (moveEvent) => { const width = Math.max(Number(th.dataset.minWidth || 80), startWidth + moveEvent.clientX - startX); th.style.width = `${width}px`; sessionStorage.setItem(`packingInvoiceColumn:${key}`, String(Math.round(width))); };
        const stop = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', stop); };
        document.addEventListener('pointermove', move); document.addEventListener('pointerup', stop);
      });
    });
  }

  function updatePackPart(rowIndex, partIndex, field, value) {
    const row = invoiceDraftRows[rowIndex];
    if (!row) return;
    row.pack_parts = Array.isArray(row.pack_parts) ? row.pack_parts : quantityPlanParts(row.quantity_planned || '');
    if (!row.pack_parts[partIndex]) return;
    row.pack_parts[partIndex][field] = field === 'unit' ? value : Number(value || 0);
    row.quantity_planned = quantityPlanFromParts(row.pack_parts);
    row.workload = draftWorkload(row);
    saveInvoiceCorrectionDraft();
  }

  function visibleTasks() {
    const search = state.search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (state.date && !String(task.date_loaded || '').startsWith(state.date)) return false;
      if (state.priority && normalize(task.priority) !== normalize(state.priority)) return false;
      if (state.status && normalize(task.packing_status) !== normalize(state.status)) return false;
      if (state.website === 'updated' && Number(task.packing_website_confirmed || 0) !== 1) return false;
      if (state.website === 'pending' && Number(task.packing_website_confirmed || 0) === 1) return false;
      if (state.website === 'needs_update' && (Number(task.packing_website_confirmed || 0) === 1 || !packingStatusIsCompleted(task.packing_status))) return false;
      if (state.person === '__mine' && String(task.assigned_employee_id || '') !== String(currentUser.id || '')) return false;
      if (state.person === '__unassigned' && Number(task.assigned_employee_id || 0) !== 0) return false;
      if (state.person && !['__mine', '__unassigned'].includes(state.person) && String(task.assigned_employee_id || '') !== String(state.person)) return false;
      const haystack = [task.item_name, task.received_weight, task.quantity_planned, task.quantity_packed, task.assigned_name, task.packer_notes, task.notes, labelText(statuses, task.packing_status), labelText(priorities, task.priority)].join(' ').toLowerCase();
      return !search || haystack.includes(search);
    });
  }

  function groupKey(task) {
    if (state.groupBy === 'priority') return `Priority: ${labelText(priorities, task.priority)}`;
    if (state.groupBy === 'person') return `Person: ${task.assigned_name || 'Unassigned'}`;
    if (state.groupBy === 'status') return `Status: ${labelText(statuses, task.packing_status)}`;
    return monthKey(task.date_loaded);
  }

  function groupLabel(key) {
    return /^\d{4}-\d{2}$/.test(key) ? monthLabel(key) : key;
  }

  function summary(tasksInGroup) {
    const done = tasksInGroup.filter((task) => normalize(task.packing_status) === 'done').length;
    const notStarted = tasksInGroup.filter((task) => normalize(task.packing_status) === 'not_started').length;
    const packing = tasksInGroup.filter((task) => normalize(task.packing_status) === 'packing').length;
    const website = tasksInGroup.filter((task) => Number(task.packing_website_confirmed || 0) === 1).length;
    const split = [...new Set(tasksInGroup.map((task) => task.assigned_name || 'Unassigned'))].join(', ');
    return { done, notStarted, packing, website, split };
  }

  function priorityCounts(tasksInGroup) {
    return tasksInGroup.reduce((memo, task) => {
      const priority = normalize(task.priority || 'medium');
      if (priority === 'top_critical' || priority === 'critical') memo.critical += 1;
      else if (priority === 'high') memo.high += 1;
      else if (priority === 'low') memo.low += 1;
      else memo.medium += 1;
      return memo;
    }, { critical: 0, high: 0, medium: 0, low: 0 });
  }

  function packingStatusCounts(items, statusValue = (item) => item.packing_status) {
    const definitions = statuses.map((definition) => ({
      key: normalize(definition[0]),
      label: itemText(definition),
      colour: itemColor(definition),
      count: 0,
    }));
    const definitionByKey = new Map(definitions.map((definition) => [definition.key, definition]));
    const unknown = { key: 'unknown', label: 'Unknown', colour: '#D8CFC8', count: 0 };
    let completed = 0;

    items.forEach((item) => {
      const key = normalize(statusValue(item) || 'not_started');
      const definition = definitionByKey.get(key);
      if (definition) definition.count += 1;
      else unknown.count += 1;
      if (packingStatusIsCompleted(key)) completed += 1;
    });

    if (unknown.count > 0) {
      console.warn(`Packing status summary contains ${unknown.count} item(s) with an unknown status.`);
      definitions.push(unknown);
    }

    return { completed, segments: definitions };
  }

  function packingSummarySegments(items, total, label, containerClass) {
    const safeTotal = total || 1;
    return `<div class="${esc(containerClass)} packing-summary-bar" data-packing-summary-bar aria-label="${esc(label)}">
      ${items.filter((item) => item.count > 0).map((item) => {
        const percentage = Math.round((item.count / safeTotal) * 100);
        return `<span class="packing-summary-segment ${esc(item.className)}" role="button" tabindex="0" data-label="${esc(item.label)}" data-count="${item.count}" data-total="${total}" data-percentage="${percentage}" style="--segment-colour:${esc(item.colour)};--segment-width:${(item.count / safeTotal) * 100}%" aria-label="${esc(item.label)}: ${item.count} of ${total} items, ${percentage} percent"></span>`;
      }).join('')}
    </div>`;
  }

  function prioritySummaryBar(counts) {
    const total = counts.critical + counts.high + counts.medium + counts.low || 1;
    const segments = [
      ['critical', counts.critical],
      ['high', counts.high],
      ['medium', counts.medium],
      ['low', counts.low],
    ].filter(([, count]) => count > 0);
    return `
      <div class="priority-summary-cell">
        <span>Priority</span>
        ${packingSummarySegments(segments.map(([cls, count]) => { const key = cls === 'critical' ? 'top_critical' : cls; return { className: cls, label: labelText(priorities, key), count, colour: labelColor(priorities, key) }; }), total, 'Priority summary', 'priority-summary-bar')}
      </div>
    `;
  }

  function packingProgressBar(counts, total) {
    return `
      <div class="packing-progress-wrap">
        <span class="packing-fraction">${counts.completed}/${total}</span>
        ${packingSummarySegments(counts.segments.map((segment) => ({
          ...segment,
          className: `status-${segment.key.replace(/[^a-z0-9_-]/g, '-')}`,
        })), total, 'Packing status distribution', 'packing-progress-bar')}
      </div>
    `;
  }

  function packingHeaderPriority(counts) {
    const total = counts.critical + counts.high + counts.medium + counts.low || 1;
    return `
      ${packingSummarySegments([
        { className: 'priority-critical', label: labelText(priorities, 'top_critical'), count: counts.critical, colour: labelColor(priorities, 'top_critical') },
        { className: 'priority-high', label: labelText(priorities, 'high'), count: counts.high, colour: labelColor(priorities, 'high') },
        { className: 'priority-medium', label: labelText(priorities, 'medium'), count: counts.medium, colour: labelColor(priorities, 'medium') },
        { className: 'priority-low', label: labelText(priorities, 'low'), count: counts.low, colour: labelColor(priorities, 'low') },
      ], total, 'Priority summary', 'packing-priority-summary')}
    `;
  }

  function packingHeaderProgress(counts, total) {
    return `
      <div class="packing-progress-summary">
        <strong>${counts.completed}/${total}</strong>
        ${packingSummarySegments(counts.segments.map((segment) => ({
          ...segment,
          className: `status-${segment.key.replace(/[^a-z0-9_-]/g, '-')}`,
        })), total, 'Packing status distribution', 'packing-progress-bar')}
      </div>
    `;
  }

  function renderGroup(key, rows) {
    const groupSummary = summary(rows);
    const pCounts = priorityCounts(rows);
    const statusCounts = packingStatusCounts(rows);
    const websiteEmptyCells = websiteUpdatedColumns().map(() => '<td data-custom-col-summary></td>').join('');
    const customEmptyCells = trailingCustomColumns().map(() => '<td data-custom-col-summary></td>').join('');
    const bodyRows = rows.map((task) => {
      const canEditOwn = canEditTask(task);
      const priorityCell = currentUser.can_manage
        ? renderLabel(task, 'priority', task.priority || 'medium', priorities)
        : renderStaticPriorityLabel(task.priority || 'medium', priorities);
      const statusCell = renderPackingStatus(task, canEditOwn);
      return `
        <tr data-task-id="${esc(task.id)}" class="board-row ${!previousTaskIds.has(String(task.id)) && hasRenderedOnce ? 'row-new' : ''} ${selected.has(String(task.id)) ? 'is-selected' : ''}">
          <td class="check-cell col-checkbox"><input type="checkbox" data-packing-row-select="${esc(task.id)}" ${selected.has(String(task.id)) ? 'checked' : ''}></td>
          <td class="task-cell col-item">${renderItemCell(task)}</td>
          <td class="col-dateloaded">${esc(formatDate(task.date_loaded))}</td>
          <td class="col-priority">${priorityCell}</td>
          <td class="col-qty"><input type="text" class="board-inline-input packing-quantity-input" data-packing-text="quantity_planned" data-task-id="${esc(task.id)}" value="${esc(task.quantity_planned || '')}" maxlength="255" autocomplete="off" placeholder="Enter quantity or packing note" ${manageOnly}></td>
          <td class="col-person">${renderPerson(task)}</td>
          <td class="col-qtypacked"><input class="board-inline-input" data-packing-text="quantity_packed" data-task-id="${esc(task.id)}" value="${esc(task.quantity_packed || '')}" placeholder="Actual" ${ownOnly}></td>
          <td class="col-datecompleted">${esc(task.date_completed ? formatDate(task.date_completed) : '')}</td>
          ${renderCustomCells(websiteUpdatedColumns(), task)}
          <td class="col-packstatus">${statusCell}</td>
          <td class="col-text" title="${esc(task.packer_notes || '')}">${canEditOwn ? renderEditableCell({ ...task, notes: task.packer_notes || '' }, 'notes', 'Notes', 'Add note') : esc(task.packer_notes || '')}</td>
          ${renderCustomCells(trailingCustomColumns(), task)}
          <td class="col-add-btn"></td>
        </tr>
      `;
    }).join('');

    const addRow = currentUser.can_manage
      ? `<tr class="add-task-row"><td></td><td colspan="${totalColumnCount() - 1}"><button type="button" data-open-packing-create>+ Add item</button></td></tr>`
      : '';

    return `
      <tr class="group-row group-header group-header-row" data-critical="${pCounts.critical}" data-high="${pCounts.high}" data-medium="${pCounts.medium}" data-low="${pCounts.low}">
        <td class="check-cell col-checkbox"><button type="button" class="group-collapse-button" data-packing-collapse aria-label="Collapse group"><i class="group-chevron chevron" data-lucide="chevron-down"></i></button></td>
        <td class="col-item group-date"><span class="group-label">${esc(groupLabel(key))}</span><span class="group-count">${rows.length} Items</span></td>
        <td class="col-dateloaded"></td>
        <td class="col-priority">${prioritySummaryBar(pCounts)}</td>
        <td class="col-qty"></td>
        <td class="col-person"></td>
        <td class="col-qtypacked"></td>
        <td class="col-datecompleted"></td>
        ${websiteEmptyCells}
        <td class="col-packstatus">${packingProgressBar(statusCounts, rows.length)}</td>
        <td class="col-text"></td>
        ${customEmptyCells}
        <td class="col-add-btn"></td>
      </tr>
      ${bodyRows}
      ${addRow}
      <tr class="summary-row">
        <td></td><td colspan="${totalColumnCount() - 1}"><span class="summary-pill">${esc(groupLabel(key))}</span> ${rows.length} items · Done: ${groupSummary.done} · Not started: ${groupSummary.notStarted} · Packing: ${groupSummary.packing} · ${esc(groupSummary.split)}</td>
      </tr>
    `;
  }

  const groupAccentPalette = ['#24796F'];

  function renderGroupV2(key, rows, index = 0) {
    const groupSummary = summary(rows);
    const pCounts = priorityCounts(rows);
    const statusCounts = packingStatusCounts(rows);
    const accent = groupAccentPalette[index % groupAccentPalette.length];
    const groupUnread = rows.reduce((sum, task) => sum + Number(task.unread_updates?.total || 0), 0);
    const unreadBadge = groupUnread > 0 ? `<span class="packing-section-unread-badge" aria-label="${groupUnread} unread packing-list updates">${groupUnread > 99 ? '99+' : groupUnread}</span>` : '';
    const bodyRows = rows.map((task) => {
      const canEditOwn = canEditTask(task);
      const manageOnly = currentUser.can_manage ? '' : 'disabled';
      const ownOnly = canEditOwn ? '' : 'disabled';
      const priorityCell = currentUser.can_manage
        ? renderLabel(task, 'priority', task.priority || 'medium', priorities)
        : renderStaticPriorityLabel(task.priority || 'medium', priorities);
      const statusCell = renderPackingStatus(task, canEditOwn);
      return `
        <tr data-task-id="${esc(task.id)}" class="packing-board-row board-row ${!previousTaskIds.has(String(task.id)) && hasRenderedOnce ? 'row-new' : ''} ${selected.has(String(task.id)) ? 'is-selected' : ''}">
          <td class="check-cell col-checkbox packing-grid-cell--select" data-column-key="select">
            <input class="packing-selection-input" type="checkbox" name="selected_items[]" value="${esc(task.id)}" data-packing-row-select="${esc(task.id)}" tabindex="-1" aria-hidden="true" ${selected.has(String(task.id)) ? 'checked' : ''}>
            <input type="checkbox" class="packing-checkbox-control" aria-checked="${selected.has(String(task.id)) ? 'true' : 'false'}" data-packing-row-checkbox="${esc(task.id)}" aria-label="Select this packing item" ${selected.has(String(task.id)) ? 'checked' : ''}>
          </td>
          <td class="task-cell col-item" data-column-key="item">${renderItemCell(task)}</td>
          <td class="col-dateloaded packing-editable-date-cell" data-column-key="date_loaded">${renderPackingDate(task, 'date_loaded', currentUser.can_manage)}</td>
          <td class="col-priority" data-column-key="priority">${priorityCell}</td>
          <td class="col-qty" data-column-key="quantity_to_pack">${currentUser.can_manage ? renderEditableCell(task, 'quantity_planned', 'Quantity to pack') : esc(readablePackingPlan(task.quantity_planned))}</td>
          <td class="col-person" data-column-key="person">${renderPerson(task)}</td>
          <td class="col-qtypacked" data-column-key="quantity_packed">${canEditOwn ? renderEditableCell(task, 'quantity_packed', 'Quantity packed', 'Enter packed quantity') : esc(task.quantity_packed || '')}</td>
          <td class="col-datecompleted packing-editable-date-cell" data-column-key="date_completed">${renderPackingDate(task, 'date_completed', canEditOwn)}</td>
          ${renderCustomCells(websiteUpdatedColumns(), task)}
          <td class="col-packstatus" data-column-key="status">${statusCell}</td>
          <td class="col-text" data-column-key="text" title="${esc(task.packer_notes || '')}">${canEditOwn ? renderEditableCell({ ...task, notes: task.packer_notes || '' }, 'notes', 'Notes', 'Add note') : esc(task.packer_notes || '')}</td>
          ${renderCustomCells(trailingCustomColumns(), task)}
          <td class="col-add-btn" data-column-key="add"></td>
        </tr>
      `;
    }).join('');

    const addRow = currentUser.can_manage
      ? `<tr class="packing-add-item-row" data-packing-add-item-row>
          <td class="packing-add-item-select-spacer" data-column-key="select"></td>
          <td class="packing-add-item-action-cell" data-column-key="item"><button type="button" class="packing-add-item-trigger" data-open-packing-create data-open-new-packing-item aria-label="Add a new packing item"><span class="packing-add-item-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></span><span class="packing-add-item-label">Add item</span></button></td>
          <td class="packing-add-item-empty-cell" data-column-key="date_loaded"></td>
          <td class="packing-add-item-empty-cell" data-column-key="priority"></td>
          <td class="packing-add-item-empty-cell" data-column-key="quantity_to_pack"></td>
          <td class="packing-add-item-empty-cell" data-column-key="person"></td>
          <td class="packing-add-item-empty-cell" data-column-key="quantity_packed"></td>
          <td class="packing-add-item-empty-cell" data-column-key="date_completed"></td>
          ${renderEmptyCustomCells('packing-add-item-empty-cell', websiteUpdatedColumns())}
          <td class="packing-add-item-empty-cell" data-column-key="status"></td>
          <td class="packing-add-item-empty-cell" data-column-key="text"></td>
          ${renderEmptyCustomCells('packing-add-item-empty-cell', trailingCustomColumns())}
          <td class="packing-add-item-empty-cell" data-column-key="add"></td>
        </tr>`
      : '';

    const collapseStorageKey = `packing_month_collapsed_${key}`;
    const isCollapsed = sessionStorage.getItem(collapseStorageKey) === 'true';

    return `
      <section class="packing-date-group packing-month-group${isCollapsed ? ' is-collapsed' : ''}" data-packing-month-group data-group-key="${esc(key)}" data-month-key="${esc(key)}" style="--group-accent:${esc(accent)};--packing-group-accent:${esc(accent)};--packing-month-accent:${esc(accent)}" data-critical="${pCounts.critical}" data-high="${pCounts.high}" data-medium="${pCounts.medium}" data-low="${pCounts.low}">
        <div class="packing-month-open-heading">
          <button type="button" class="packing-month-toggle packing-month-open-toggle" data-packing-collapse aria-label="Collapse ${esc(groupLabel(key))}" aria-expanded="true">
            <i class="packing-month-chevron" data-lucide="chevron-down"></i>
          </button>
          <strong class="packing-month-open-title packing-section-title">${esc(groupLabel(key))}${unreadBadge}</strong>
          <span class="packing-period-meta"><span>${rows.length} items</span><span>${groupSummary.packing} packing</span><span>${groupSummary.done} done</span><span>${groupSummary.notStarted} pending</span></span>
        </div>
        <button type="button" class="packing-date-header packing-month-header packing-month-summary packing-month-closed-summary" data-packing-collapse aria-label="Expand ${esc(groupLabel(key))}" aria-expanded="false">
          <div class="packing-date-cell packing-date-cell--toggle packing-month-toggle-cell packing-month-summary-toggle">
            <i class="packing-month-chevron group-chevron chevron" data-lucide="chevron-right"></i>
          </div>
          <div class="packing-date-cell packing-date-cell--title packing-month-title-cell packing-month-summary-title">
            <strong class="packing-section-title">${esc(groupLabel(key))}${unreadBadge}</strong>
            <span>${rows.length} items</span>
          </div>
          <div class="packing-date-cell packing-date-cell--priority packing-month-priority-cell packing-month-summary-priority">
            <span class="packing-summary-label">Priority</span>
            ${packingHeaderPriority(pCounts)}
          </div>
          <div class="packing-date-cell packing-date-cell--progress packing-month-progress-cell packing-month-summary-status">
            <span class="packing-summary-label">Packing</span>
            ${packingHeaderProgress(statusCounts, rows.length)}
          </div>
        </button>
        <div class="packing-month-content" data-packing-month-content${isCollapsed ? ' hidden' : ''}>
          <div class="packing-month-scroll" data-portal-horizontal-scroll-source role="region" aria-label="${esc(groupLabel(key))} Packing List table" tabindex="0">
            <div class="packing-date-body packing-month-body packing-group-table-wrap">
              <table class="packing-board-table packing-group-table">
                ${renderColGroup()}
                ${renderTableHeader(groupLabel(key))}
                <tbody>
                  ${bodyRows}
                  ${addRow}
                </tbody>
                <tfoot class="packing-month-open-footer">
                  <tr class="packing-month-open-footer-row">
                    <td class="packing-grid-cell--select" data-column-key="select"></td>
                    <td data-column-key="item"></td>
                    <td data-column-key="date_loaded"></td>
                    <td class="packing-month-open-footer-cell--priority" data-column-key="priority">${packingHeaderPriority(pCounts)}</td>
                    <td data-column-key="quantity_to_pack"></td>
                    <td data-column-key="person"></td>
                    <td data-column-key="quantity_packed"></td>
                    <td data-column-key="date_completed"></td>
                    ${renderWebsiteSummaryCells(rows)}
                    <td class="packing-month-open-footer-cell--status" data-column-key="status">${packingHeaderProgress(statusCounts, rows.length)}</td>
                    <td data-column-key="text"></td>
                    ${renderEmptyCustomCells('summary-custom-cell', trailingCustomColumns())}
                    <td data-column-key="add"></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function render() {
    if (packingInteracting() && hasRenderedOnce) {
      clearTimeout(packingRenderTimer);
      packingRenderTimer = setTimeout(render, 280);
      return;
    }
    clearTimeout(packingRenderTimer);
    const mobileOffsets = new Map();
    if (packingMobileViewport.matches) body.querySelectorAll('[data-packing-month-group]').forEach(group => {
      mobileOffsets.set(group.dataset.groupKey, group.querySelector('.packing-month-scroll')?.scrollLeft || 0);
    });
    const visible = visibleTasks();
    if (state.sort === 'name') visible.sort((a,b) => String(a.item_name || '').localeCompare(String(b.item_name || '')));
    if (state.sort === 'oldest') visible.sort((a,b) => String(a.date_loaded || '').localeCompare(String(b.date_loaded || '')));
    if (state.sort === 'newest') visible.sort((a,b) => String(b.date_loaded || '').localeCompare(String(a.date_loaded || '')));
    // Keep a month's packing list together as new batches arrive. The larger
    // year and all-date views still page their editable controls.
    const wholeMonth = /^\d{4}-\d{2}$/.test(state.date);
    const pages = wholeMonth ? 1 : Math.max(1, Math.ceil(visible.length / state.pageSize));
    state.page = Math.min(Math.max(1, state.page), pages);
    const pageRows = wholeMonth ? visible : visible.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);
    renderPagination(visible.length, pages, wholeMonth);
    const knownIds = new Set(tasks.map((task) => String(task.id)));
    [...selected].forEach((id) => { if (!knownIds.has(id)) selected.delete(id); });
    if (!visible.length) {
      const hasFilters = Boolean(state.date || state.priority || state.status || state.person || state.website || state.search);
      const message = tasks.length
        ? 'No packing items match the current filters.'
        : 'No packing rows exist in the database yet. Use New item or Upload invoice to create the packing list.';
      const actions = currentUser.can_manage && !isFrontDeskAdmin() ? `
        <div class="board-empty-actions">
          <button type="button" data-open-packing-create><i data-lucide="plus"></i> New item</button>
          <button type="button" data-open-invoice><i data-lucide="upload"></i> Upload invoice</button>
          <button type="button" data-import-previous-packing><i data-lucide="copy-plus"></i> Import from previous list</button>
        </div>` : '';
      body.innerHTML = renderBoardMessage(`${message}${hasFilters ? ' Clear filters to see all rows.' : ''}`, actions);
      renderMobileCards([]);
      setCount(tasks.length ? `${tasks.length} total item${tasks.length === 1 ? '' : 's'} loaded` : `${totalRows} packing rows in database`);
      updateMetrics(visible);
      updateFilterBadge();
      updateSelection();
      if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
      return;
    }
    const groups = pageRows.reduce((memo, task) => {
      const key = groupKey(task);
      if (!memo[key]) memo[key] = [];
      memo[key].push(task);
      return memo;
    }, {});
    body.innerHTML = Object.keys(groups).sort((a, b) => b.localeCompare(a)).map((key, index) => renderGroupV2(key, groups[key], index)).join('');
    if (packingMobileViewport.matches) body.querySelectorAll('[data-packing-month-group]').forEach(group => {
      const scroller = group.querySelector('.packing-month-scroll');
      if (scroller) scroller.scrollLeft = mobileOffsets.get(group.dataset.groupKey) || 0;
    });
    renderMobileCards(pageRows);
    setCount(`${visible.length} showing of ${tasks.length} packing item${tasks.length === 1 ? '' : 's'}`);
    updateMetrics(visible);
    updateFilterBadge();
    updateSelection();
    if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
    if (typeof window.initialisePortalDatePickers === 'function') window.initialisePortalDatePickers(body);
    renderCustomHeaders();
    initialisePackingEditableCells(body);
    animateBoardRows();
    previousTaskIds = new Set(tasks.map((task) => String(task.id)));
    hasRenderedOnce = true;
  }

  function clearPackingUploadDraft() {
    invoiceExtractionVersion += 1;
    invoiceExtractionController?.abort();
    invoiceExtractionController = null;
    invoiceDraftRows = [];
    manualDraftRows = [];
    manualWizardStep = 1;
    invoiceCorrectionDraft = null;
    invoiceImportId = '';
    autoDistributionSnapshot = [];
    distributionReviewOpen = false;
    invoiceAutoRedistribute = true;
    try { localStorage.removeItem(invoiceCorrectionStorageKey); } catch (_) { /* storage may be unavailable */ }
    invoiceModal?.querySelector('[data-invoice-draft-form]')?.reset();
    const file = invoiceModal?.querySelector('[name="invoice_file"]');
    if (file) file.value = '';
    const name = invoiceModal?.querySelector('[data-invoice-file-name]');
    if (name) name.textContent = 'No PDF selected';
    const remove = invoiceModal?.querySelector('[data-remove-invoice-file]');
    if (remove) remove.hidden = true;
    const extract = document.querySelector('[data-extract-invoice]');
    extract?.classList.remove('is-loading');
    if (extract) extract.disabled = false;
    setPackingDraftMode('invoice');
    renderInvoiceDraft();
    setInvoiceProgress(false);
    setInvoiceStep('upload');
  }

  function renderPagination(total, pages, wholeMonth) {
    let nav = document.querySelector('[data-packing-pagination]');
    if (!nav) {
      nav = document.createElement('nav');
      nav.dataset.packingPagination = '';
      nav.className = 'packing-pagination';
      nav.setAttribute('aria-label', 'Packing item pages');
      body.closest('#packingListViewport').after(nav);
    }
    if (wholeMonth) {
      nav.textContent = `Showing all ${total} matching packing item${total === 1 ? '' : 's'} this month`;
      return;
    }
    const first = total ? (state.page - 1) * state.pageSize + 1 : 0;
    const last = Math.min(state.page * state.pageSize, total);
    nav.innerHTML = `<span role="status">Showing ${first}–${last} of ${total} matching items · totals include all ${total}</span><div><label>Items per page <select data-packing-page-size aria-label="Packing items per page">${[25,50,100].map(size => `<option value="${size}"${state.pageSize === size ? ' selected' : ''}>${size}</option>`).join('')}</select></label><button type="button" data-packing-page="${state.page-1}" aria-label="Previous packing page"${state.page <= 1 ? ' disabled' : ''}>‹</button><span>Page ${state.page} of ${pages}</span><button type="button" data-packing-page="${state.page+1}" aria-label="Next packing page"${state.page >= pages ? ' disabled' : ''}>›</button></div>`;
    window.PortalCustomSelect?.initialise(nav);
  }

  function updateSelection() {
    const visibleIds = visibleTasks().map((task) => String(task.id));
    document.querySelectorAll('[data-packing-select-all]').forEach((button) => {
      const group = button.closest('[data-packing-month-group]');
      const scopedIds = group
        ? [...group.querySelectorAll('[data-packing-row-select]')].map((input) => String(input.dataset.packingRowSelect))
        : visibleIds;
      const selectedInScope = scopedIds.filter((id) => selected.has(id)).length;
      const all = scopedIds.length > 0 && selectedInScope === scopedIds.length;
      const mixed = selectedInScope > 0 && selectedInScope < scopedIds.length;
      button.setAttribute('aria-checked', mixed ? 'mixed' : all ? 'true' : 'false');
      if (button instanceof HTMLInputElement) { button.checked = all; button.indeterminate = mixed; }
      button.disabled = scopedIds.length === 0;
      const input = button.closest('.packing-grid-cell--select')?.querySelector('.packing-selection-input--all');
      if (input) { input.checked = all; input.indeterminate = mixed; }
      group?.classList.toggle('has-selection', selectedInScope > 0);
    });
    document.querySelectorAll('[data-packing-row-select]').forEach((input) => {
      input.checked = selected.has(String(input.dataset.packingRowSelect));
      input.closest('tr')?.classList.toggle('is-selected', input.checked);
      const control = input.closest('.packing-grid-cell--select')?.querySelector('[data-packing-row-checkbox]');
      control?.setAttribute('aria-checked', input.checked ? 'true' : 'false');
      if (control instanceof HTMLInputElement) control.checked = input.checked;
    });
    updateBulkActionBar();
  }

  function packingHasActiveEditor() {
    return packingFilesUploading
      || Boolean(invoiceModal && !invoiceModal.hidden)
      || Boolean(document.querySelector('.packing-list-page dialog[open], .packing-list-page .is-editing, .packing-list-page [aria-modal="true"]:not([aria-hidden="true"])'))
      || Boolean(document.activeElement?.closest?.('.packing-list-page input:not([type="checkbox"]), .packing-list-page textarea, .packing-list-page [contenteditable="true"]'));
  }

  async function refresh({ background = false } = {}) {
    if (packingRefreshRequest) return packingRefreshRequest;
    if (background && (document.hidden || packingHasActiveEditor())) return null;
    const requestVersion = ++packingRefreshVersion;
    const refreshButton = document.querySelector('[data-packing-refresh]');
    if (!background) refreshButton?.classList.add('is-loading');
    if (!hasRenderedOnce) showSkeletonRows();
    if (!background) setCount('Refreshing packing list...');
    packingRefreshRequest = (async () => {
      let loadedData = null;
      try {
      if (background && packingDataVersion) {
        const versionResponse = await fetch(`${config.dataUrl}?version_only=1&t=${Date.now()}`, { credentials: 'same-origin' });
        const versionData = await readJson(versionResponse);
        if (String(versionData.dataVersion || '') === packingDataVersion) return null;
      }
      const response = await fetch(`${config.dataUrl}?t=${Date.now()}`, { credentials: 'same-origin' });
      const data = await readJson(response);
      loadedData = data;
      if (requestVersion !== packingRefreshVersion) return null;
      packingDataVersion = String(data.dataVersion || '');
      tasks = data.tasks || [];
      const periodControl = document.querySelector('select[data-packing-date]');
      if (periodControl) {
        const years = [...new Set([currentMonth.slice(0, 4), ...tasks.map(task => String(task.date_loaded || '').slice(0, 4)).filter(year => /^\d{4}$/.test(year))])].sort().reverse();
        periodControl.innerHTML = '<option value="">All dates</option>' + years.map(year => `<optgroup label="${year}"><option value="${year}">Full year ${year}</option>${Array.from({length:12}, (_, index) => { const value = `${year}-${String(index + 1).padStart(2, '0')}`; return `<option value="${value}">${new Date(Number(year), index, 1).toLocaleDateString('en-GB', {month:'long', year:'numeric'})}</option>`; }).join('')}</optgroup>`).join('');
        periodControl.value = state.date;
      }
      if (Array.isArray(data.priorityLabels) && data.priorityLabels.length) {
        priorities = data.priorityLabels.map((item) => [String(item.key), String(item.label), String(item.color), String(item.textColor || readablePriorityTextColour(item.color))]);
      }
      if (Array.isArray(data.statusLabels) && data.statusLabels.length) statuses = data.statusLabels.map((item) => [String(item.key), String(item.label), String(item.color), String(item.textColor || readablePriorityTextColour(item.color))]);
      totalRows = Number(data.totalRows || tasks.length || 0);
      packers = data.packers || [];
      currentUser = data.currentUser || {};
      assignmentUnreadIds = new Set((data.assignmentUnreadIds || []).map(Number));
      window.updatePackingListUnreadCount?.(data.assignmentUnreadCount || 0);
      applyPackingToolbarAccess();
      loadPackingColumnWidths();
      const restrictToOwnItems = !currentUser.can_view_all_items && currentUser.id;
      if (!defaultPersonFilterApplied && restrictToOwnItems) {
        state.person = '__mine';
        defaultPersonFilterApplied = true;
      }
      const packingUrlParams = new URLSearchParams(window.location.search);
      if (packingUrlParams.get('assigned') === 'me') state.person = '__mine';
      fillPackerSelects();
      if (!data.migrationReady) {
        body.innerHTML = renderBoardMessage('Import operations-packing-list-migration.sql first.');
        setCount('Packing migration required');
        updateMetrics([]);
        return;
      }
      const scrollLeft = document.querySelector('.packing-board-scroll')?.scrollLeft || 0;
      render();
      const boardScroll = document.querySelector('.packing-board-scroll');
      if (boardScroll) boardScroll.scrollLeft = scrollLeft;
      if (packingUrlParams.get('unread') === '1') {
        const requestedTaskId = Number(packingUrlParams.get('task_id') || 0);
        const firstUnread = tasks.find((task) => Number(task.id) === requestedTaskId && assignmentUnreadIds.has(Number(task.id)))
          || tasks.find((task) => assignmentUnreadIds.has(Number(task.id)));
        if (firstUnread) window.setTimeout(() => {
          const trigger = document.querySelector(`[data-packing-open-panel="${CSS.escape(String(firstUnread.id))}"]`);
          trigger?.closest('tr')?.classList.add('is-new-assignment');
          trigger?.scrollIntoView({behavior:'smooth', block:'center'});
          openPanel(firstUnread.id);
        }, 0);
      }
      } finally {
        if (!background) refreshButton?.classList.remove('is-loading');
      }
      return loadedData;
    })();
    try { return await packingRefreshRequest; }
    finally { packingRefreshRequest = null; }
  }

  function schedulePackingRefresh(delay = 60000) {
    if (packingRefreshTimer) window.clearTimeout(packingRefreshTimer);
    packingRefreshTimer = window.setTimeout(async () => {
      try { await refresh({ background: true }); } catch (_) { /* Manual refresh remains available. */ }
      schedulePackingRefresh(document.hidden ? 180000 : 60000);
    }, delay);
  }

  function fillPackerSelects() {
    const options = '<option value="">Auto assign</option>' + packers.map((packer) => `<option value="${esc(packer.id)}">${esc(packer.full_name)}</option>`).join('');
    document.querySelectorAll('[data-create-person]').forEach((select) => { select.innerHTML = options; });
    document.querySelectorAll('[data-packing-filter="person"]').forEach((select) => {
      const current = state.person || select.value;
      const mineOption = currentUser.id ? '<option value="__mine">My Items</option>' : '';
      select.innerHTML = `${mineOption}<option value="">All Items</option>` + packers.map((packer) => `<option value="${esc(packer.id)}">${esc(packer.full_name)}</option>`).join('') + '<option value="__unassigned">Unassigned</option>';
      select.value = current;
    });
  }

  function ensureStatusPopup() {
    if (statusPopup?.isConnected) return statusPopup;
    statusPopup = document.createElement('div');
    statusPopup.className = 'packing-status-popup';
    statusPopup.dataset.packingStatusPopup = '';
    statusPopup.setAttribute('aria-hidden', 'true');
    statusPopup.innerHTML = '<div class="packing-status-popup-view" data-packing-status-options-view></div><div class="packing-status-popup-view" data-packing-status-label-editor hidden></div>';
    document.body.appendChild(statusPopup);
    return statusPopup;
  }

  function ensurePersonPopup() {
    if (personPopup?.isConnected) return personPopup;
    personPopup = document.createElement('div');
    personPopup.className = 'packing-person-popup';
    personPopup.dataset.packingPersonPopup = '';
    personPopup.setAttribute('aria-hidden', 'true');
    personPopup.innerHTML = `<div class="packing-person-search-wrap"><i data-lucide="search" class="packing-person-search-icon"></i><input type="search" class="packing-person-search" data-packing-person-search placeholder="Search people" autocomplete="off" aria-label="Search people"></div><div class="packing-person-options" data-packing-person-options role="listbox"></div><div class="packing-person-popup-divider"></div><button type="button" class="packing-person-utility" data-edit-packing-people><span class="packing-person-utility-icon"><i data-lucide="pencil"></i></span><span>Edit people</span></button>`;
    document.body.appendChild(personPopup);
    if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
    personPopup.querySelector('[data-packing-person-search]')?.addEventListener('input', (event) => renderPersonOptions(event.target.value));
    personPopup.addEventListener('keydown', (event) => {
      const options = [...personPopup.querySelectorAll('.packing-person-option:not([hidden])')];
      if (event.key === 'Escape') { event.preventDefault(); closePersonPopup(true); return; }
      if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key) || !options.length) return;
      const active = document.activeElement?.closest?.('.packing-person-option');
      if (event.key === 'Enter' && active) { event.preventDefault(); active.click(); return; }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const index = Math.max(-1, options.indexOf(active));
        const next = event.key === 'ArrowDown' ? (index + 1) % options.length : (index <= 0 ? options.length - 1 : index - 1);
        options[next].focus({ preventScroll: true });
      }
    });
    return personPopup;
  }

  function renderPersonOptions(query = '') {
    const popup = ensurePersonPopup();
    const container = popup.querySelector('[data-packing-person-options]');
    const selectedId = String(tasks.find((task) => String(task.id) === personPopupTaskId)?.assigned_employee_id || '');
    const needle = String(query || '').trim().toLowerCase();
    const options = [{ id: '', full_name: 'Unassigned', role_name: '' }, ...packers].filter((employee) => {
      const haystack = `${employee.full_name || ''} ${employee.role_name || employee.role_key || ''}`.toLowerCase();
      return !needle || haystack.includes(needle);
    });
    container.innerHTML = options.length ? options.map((employee) => {
      const id = String(employee.id || '');
      const selectedOption = id === selectedId;
      const role = employee.role_name || String(employee.role_key || '').replace(/_/g, ' ');
      return `<button type="button" class="packing-person-option" role="option" aria-selected="${selectedOption ? 'true' : 'false'}" data-packing-person-option data-employee-id="${esc(id)}" data-employee-name="${esc(employee.full_name)}"><span class="packing-person-option-avatar">${id ? employeeInitials(employee.full_name) : '&mdash;'}</span><span class="packing-person-option-copy"><strong>${esc(employee.full_name)}</strong>${role ? `<small>${esc(role)}</small>` : ''}</span><span class="packing-person-option-check" aria-hidden="true">${selectedOption ? '&check;' : ''}</span></button>`;
    }).join('') : '<p class="packing-person-empty">No eligible employees found.</p>';
  }

  function positionPersonPopup() {
    if (!personPopup || !personPopupTrigger) return;
    const rect = personPopupTrigger.getBoundingClientRect();
    const popupRect = personPopup.getBoundingClientRect();
    const padding = 8, gap = 7;
    let left = Math.max(padding, Math.min(rect.left + rect.width / 2 - popupRect.width / 2, window.innerWidth - popupRect.width - padding));
    let top = rect.bottom + gap;
    if (top + popupRect.height > window.innerHeight - padding) top = rect.top - popupRect.height - gap;
    personPopup.style.left = `${Math.round(left)}px`;
    personPopup.style.top = `${Math.max(padding, Math.round(top))}px`;
  }

  function openPersonPopup(anchor, taskId) {
    if (personPopup?.classList.contains('is-open') && personPopupTrigger === anchor) {
      closePersonPopup();
      return;
    }
    labelInteractionScrollState = capturePackingScrollState(anchor);
    closeLabel();
    const popup = ensurePersonPopup();
    personPopupTrigger = anchor;
    personPopupTaskId = String(taskId);
    anchor.setAttribute('aria-expanded', 'true');
    anchor.closest('.packing-person-component')?.classList.add('is-open');
    const search = popup.querySelector('[data-packing-person-search]');
    search.value = '';
    renderPersonOptions();
    popup.classList.add('is-open');
    popup.setAttribute('aria-hidden', 'false');
    popup.querySelector('[data-edit-packing-people]').hidden = !currentUser.can_manage_people;
    positionPersonPopup();
    window.requestAnimationFrame(() => search.focus({ preventScroll: true }));
  }

  function closePersonPopup(restoreFocus = false) {
    if (!personPopup) return;
    const trigger = personPopupTrigger;
    personPopup.classList.remove('is-open');
    personPopup.setAttribute('aria-hidden', 'true');
    trigger?.setAttribute('aria-expanded', 'false');
    trigger?.closest('.packing-person-component')?.classList.remove('is-open', 'is-saving');
    personPopupTrigger = null;
    personPopupTaskId = '';
    if (restoreFocus) trigger?.focus({ preventScroll: true });
  }

  function positionStatusPopup() {
    if (!statusPopupTrigger || !statusPopup) return;
    const rect = statusPopupTrigger.getBoundingClientRect();
    const popupRect = statusPopup.getBoundingClientRect();
    const padding = 8, gap = 7;
    let left = Math.max(padding, Math.min(rect.left + rect.width / 2 - popupRect.width / 2, window.innerWidth - popupRect.width - padding));
    let top = rect.bottom + gap;
    if (top + popupRect.height > window.innerHeight - padding) top = rect.top - popupRect.height - gap;
    statusPopup.style.left = `${Math.round(left)}px`;
    statusPopup.style.top = `${Math.max(padding, Math.round(top))}px`;
  }

  function renderStatusOptions() {
    const popup = ensureStatusPopup();
    const optionsView = popup.querySelector('[data-packing-status-options-view]');
    const editorView = popup.querySelector('[data-packing-status-label-editor]');
    const current = tasks.find((task) => String(task.id) === statusPopupTaskId)?.packing_status;
    optionsView.hidden = false;
    editorView.hidden = true;
    popup.classList.remove('is-editor-open');
    optionsView.innerHTML = `<div class="packing-status-options">${statuses.map((item) => `<button type="button" class="packing-status-option" style="--option-colour:${esc(itemColor(item))};color:${esc(item[3] || readablePriorityTextColour(itemColor(item)))}" aria-selected="${normalize(item[0]) === normalize(current) ? 'true' : 'false'}" data-packing-label-value="${esc(item[0])}" data-packing-label-field="packing_status" data-packing-label-task="${esc(statusPopupTaskId)}">${esc(itemText(item))}</button>`).join('')}</div><div class="packing-status-popup-divider"></div><button type="button" class="packing-status-utility" data-packing-edit-labels="packing_status" data-packing-edit-task="${esc(statusPopupTaskId)}"><span class="packing-status-utility-icon"><i data-lucide="pencil"></i></span><span>Edit Labels</span></button>`;
    if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
  }

  function openStatusPopup(anchor, taskId) {
    if (statusPopup?.classList.contains('is-open') && statusPopupTrigger === anchor) {
      closeStatusPopup();
      return;
    }
    labelInteractionScrollState = capturePackingScrollState(anchor);
    closeLabel();
    const popup = ensureStatusPopup();
    statusPopupTrigger = anchor;
    statusPopupTaskId = String(taskId);
    anchor.closest('.packing-status-component')?.classList.add('is-open');
    anchor.setAttribute('aria-expanded', 'true');
    renderStatusOptions();
    popup.classList.add('is-open');
    popup.setAttribute('aria-hidden', 'false');
    positionStatusPopup();
  }

  function closeStatusPopup() {
    if (!statusPopup) return;
    statusPopup.classList.remove('is-open', 'is-editor-open');
    statusPopup.setAttribute('aria-hidden', 'true');
    statusPopupTrigger?.closest('.packing-status-component')?.classList.remove('is-open');
    statusPopupTrigger?.setAttribute('aria-expanded', 'false');
    statusPopupTrigger = null;
    statusPopupTaskId = '';
  }

  function ensurePriorityPopup() {
    if (priorityPopup?.isConnected) return priorityPopup;
    priorityPopup = document.createElement('div');
    priorityPopup.className = 'packing-priority-popup';
    priorityPopup.dataset.priorityPopup = '';
    priorityPopup.setAttribute('aria-hidden', 'true');
    priorityPopup.innerHTML = '<div class="packing-priority-popup-view" data-priority-options-view></div><div class="packing-priority-popup-view" data-priority-label-editor hidden></div>';
    document.body.appendChild(priorityPopup);
    return priorityPopup;
  }

  function positionPriorityPopup() {
    if (!priorityPopupTrigger || !priorityPopup) return;
    const rect = priorityPopupTrigger.getBoundingClientRect();
    const popupRect = priorityPopup.getBoundingClientRect();
    const padding = 8;
    const gap = 7;
    let left = rect.left + rect.width / 2 - popupRect.width / 2;
    left = Math.max(padding, Math.min(left, window.innerWidth - popupRect.width - padding));
    let top = rect.bottom + gap;
    if (top + popupRect.height > window.innerHeight - padding) top = rect.top - popupRect.height - gap;
    priorityPopup.style.left = `${Math.round(left)}px`;
    priorityPopup.style.top = `${Math.max(padding, Math.round(top))}px`;
  }

  function renderPriorityOptions() {
    const popup = ensurePriorityPopup();
    const optionsView = popup.querySelector('[data-priority-options-view]');
    const editorView = popup.querySelector('[data-priority-label-editor]');
    const current = tasks.find((task) => String(task.id) === priorityPopupTaskId)?.priority;
    optionsView.hidden = false;
    editorView.hidden = true;
    popup.classList.remove('is-editor-open');
    optionsView.innerHTML = `<div class="packing-priority-options">${labelOptionsFor('priority').map((item) => `<button type="button" class="packing-priority-option" style="--priority-option-colour:${esc(itemColor(item))};color:${esc(item[3] || readablePriorityTextColour(itemColor(item)))}" aria-selected="${normalize(item[0]) === normalize(current) ? 'true' : 'false'}" data-packing-label-value="${esc(item[0])}" data-packing-label-field="priority" data-packing-label-task="${esc(priorityPopupTaskId)}">${esc(itemText(item))}</button>`).join('')}</div><div class="packing-priority-popup-divider"></div><button type="button" class="packing-priority-utility" data-packing-edit-labels="priority" data-packing-edit-task="${esc(priorityPopupTaskId)}"><span class="packing-priority-utility-icon"><i data-lucide="pencil"></i></span><span class="packing-priority-utility-label">Edit Labels</span></button>`;
    if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
  }

  function openPriorityPopup(anchor, taskId) {
    if (priorityPopup?.classList.contains('is-open') && priorityPopupTrigger === anchor) {
      closePriorityPopup();
      return;
    }
    labelInteractionScrollState = capturePackingScrollState(anchor);
    closeLabel();
    const popup = ensurePriorityPopup();
    priorityPopupTrigger = anchor;
    priorityPopupTaskId = String(taskId);
    anchor.setAttribute('aria-expanded', 'true');
    renderPriorityOptions();
    popup.classList.add('is-open');
    popup.setAttribute('aria-hidden', 'false');
    positionPriorityPopup();
  }

  function closePriorityPopup() {
    if (!priorityPopup) return;
    priorityPopup.classList.remove('is-open', 'is-editor-open');
    priorityPopup.setAttribute('aria-hidden', 'true');
    priorityPopupTrigger?.setAttribute('aria-expanded', 'false');
    priorityPopupTrigger = null;
    priorityPopupTaskId = '';
  }

  function openLabel(anchor, taskId, field) {
    if (field === 'priority') { openPriorityPopup(anchor, taskId); return; }
    if (field === 'packing_status') { openStatusPopup(anchor, taskId); return; }
    labelInteractionScrollState = capturePackingScrollState(anchor);
    const options = labelOptionsFor(field);
    const menuOptions = field === 'packing_status'
      ? ['packing', 'website', 'done', 'not_started', 'packed_label_needed', 'label_created', 'correction_needed']
          .map((key) => options.find((item) => normalize(item[0]) === key))
          .filter(Boolean)
      : options;
    const rect = anchor.getBoundingClientRect();
    document.querySelectorAll('.packing-status-component.is-open').forEach((cell) => cell.classList.remove('is-open'));
    document.querySelectorAll('.packing-status-trigger[aria-expanded="true"]').forEach((button) => button.setAttribute('aria-expanded', 'false'));
    document.querySelectorAll('.packing-priority-component.is-open').forEach((cell) => cell.classList.remove('is-open'));
    document.querySelectorAll('.packing-priority-trigger[aria-expanded="true"]').forEach((button) => button.setAttribute('aria-expanded', 'false'));
    const statusComponent = field === 'packing_status' ? anchor.closest('.packing-status-component') : null;
    const priorityComponent = field === 'priority' ? anchor.closest('.packing-priority-component') : null;
    statusComponent?.classList.add('is-open');
    priorityComponent?.classList.add('is-open');
    if (statusComponent || priorityComponent) anchor.setAttribute('aria-expanded', 'true');
    labelMenu.classList.remove('is-open');
    labelMenu.classList.remove('is-editor');
    labelMenu.classList.toggle('packing-status-menu', field === 'packing_status');
    labelMenu.classList.remove('portal-custom-select-menu');
    labelMenu.classList.toggle('packing-priority-menu', field === 'priority');
    labelMenu.hidden = false;
    const estimatedHeight = field === 'packing_status' ? 390 : 260;
    const shouldFlip = rect.bottom + estimatedHeight > window.innerHeight;
    labelMenu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 260))}px`;
    labelMenu.style.top = `${shouldFlip ? Math.max(8, rect.top - estimatedHeight - 8) : rect.bottom + 8}px`;
    labelMenu.innerHTML = `
      <div class="label-menu-grid packing-label-menu-grid ${field === 'priority' ? 'packing-priority-options' : field === 'packing_status' ? 'packing-status-options' : ''}">
        ${menuOptions.map((item, index) => `<button type="button" class="${field === 'packing_status' ? 'packing-status-option' : field === 'priority' ? 'packing-priority-option' : ''}" style="--label-color:${esc(itemColor(item))};--option-colour:${esc(itemColor(item))}" role="option" aria-selected="${normalize(item[0]) === normalize(tasks.find((task) => String(task.id) === String(taskId))?.[field]) ? 'true' : 'false'}" data-packing-label-value="${esc(item[0])}" data-packing-label-field="${esc(field)}" data-packing-label-task="${esc(taskId)}">${esc(itemText(item))}</button>${field === 'priority' && index === 0 ? `<button type="button" class="packing-priority-option packing-priority-option--default" role="option" data-packing-label-value="" data-packing-label-field="priority" data-packing-label-task="${esc(taskId)}">Default Label</button>` : ''}`).join('')}
      </div>
      ${['packing_status', 'priority'].includes(field) ? `
        <div class="${field === 'packing_status' ? 'packing-status-menu-divider' : 'packing-priority-menu-divider'}"></div>
        <button class="edit-labels packing-edit-labels ${field === 'priority' ? 'packing-priority-utility' : ''}" type="button" data-packing-edit-labels="${esc(field)}" data-packing-edit-task="${esc(taskId)}">
          <span class="${field === 'priority' ? 'packing-priority-utility-icon' : ''}"><i data-lucide="pencil"></i></span>
          <span class="${field === 'priority' ? 'packing-priority-utility-label' : ''}">Edit Labels</span>
        </button>
      ` : ''}
      ${field === 'priority' ? `
        <button class="edit-labels packing-edit-labels packing-priority-utility" type="button" data-packing-auto-labels>
          <span class="packing-priority-utility-icon"><i data-lucide="sparkles"></i></span>
          <span class="packing-priority-utility-label">Auto-assign Labels</span>
        </button>
      ` : ''}
    `;
    requestAnimationFrame(() => labelMenu.classList.add('is-open'));
    if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
  }

  function openPackingLabelEditor(field, taskId = '') {
    if (field === 'packing_status') {
      const popup = ensureStatusPopup(), optionsView = popup.querySelector('[data-packing-status-options-view]'), editorView = popup.querySelector('[data-packing-status-label-editor]');
      optionsView.hidden = true; editorView.hidden = false; popup.classList.add('is-editor-open');
      editorView.dataset.packingLabelEditor = 'packing_status'; editorView.dataset.packingLabelTask = String(taskId || statusPopupTaskId);
      editorView.innerHTML = `<div class="packing-status-editor-header"><button type="button" class="packing-status-editor-back" data-close-status-label-editor aria-label="Back"><i data-lucide="arrow-left"></i></button><strong>Edit status labels</strong></div><div class="packing-status-label-list">${statuses.map((item, index) => `<label class="packing-status-label-row" data-packing-label-editor-row><input class="packing-status-label-colour" type="color" value="${esc(itemColor(item))}" data-packing-label-color="${index}"><input class="packing-status-label-input" type="text" value="${esc(itemText(item))}" data-packing-label-name="${index}" data-packing-label-key="${esc(item[0])}"><button type="button" class="packing-status-label-remove" data-remove-packing-label-row>&times;</button></label>`).join('')}</div><button type="button" class="packing-status-new-label" data-add-packing-label-row="packing_status">+ New label</button><button type="button" class="packing-status-apply-labels" data-save-packing-labels="packing_status">Apply</button>`;
      if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 }); requestAnimationFrame(positionStatusPopup); return;
    }
    if (field === 'priority') {
      const popup = ensurePriorityPopup();
      const optionsView = popup.querySelector('[data-priority-options-view]');
      const editorView = popup.querySelector('[data-priority-label-editor]');
      const options = labelOptionsFor('priority').filter((item) => item[0] !== '');
      optionsView.hidden = true;
      editorView.hidden = false;
      popup.classList.add('is-editor-open');
      editorView.innerHTML = `<div class="packing-priority-editor-header"><button type="button" class="packing-priority-editor-back" data-close-priority-label-editor aria-label="Back"><i data-lucide="arrow-left"></i></button><strong>Edit priority labels</strong></div><div class="packing-priority-label-list">${options.map((item, index) => `<label class="packing-priority-label-row" data-packing-label-editor-row data-priority-label-row data-priority-key="${esc(item[0])}" data-priority-colour="${esc(itemColor(item))}"><input class="packing-priority-label-colour" type="color" value="${esc(itemColor(item))}" data-packing-label-color="${index}" data-priority-colour-trigger aria-label="${esc(itemText(item))} color"><input class="packing-priority-label-input" type="text" value="${esc(itemText(item))}" data-packing-label-name="${index}" data-packing-label-key="${esc(item[0])}" data-priority-label-input aria-label="Label name"><button type="button" class="packing-priority-label-remove" data-remove-packing-label-row data-priority-label-remove aria-label="Remove label">&times;</button></label>`).join('')}</div><button type="button" class="packing-priority-new-label" data-add-packing-label-row="priority">+ New label</button><button type="button" class="packing-priority-apply-labels" data-save-packing-labels="priority" data-priority-apply-labels>Apply</button>`;
      if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
      requestAnimationFrame(positionPriorityPopup);
      return;
    }
    if (!labelMenu) return;
    const options = labelOptionsFor(field).filter((item) => field === 'packing_status' || item[0] !== '');
    labelMenu.classList.add('is-editor');
    labelMenu.innerHTML = `
      <div class="packing-label-editor" data-packing-label-editor="${esc(field)}" data-packing-label-task="${esc(taskId)}">
        ${field === 'priority' ? '<button type="button" class="packing-priority-editor-back" data-close-priority-label-editor><i data-lucide="arrow-left"></i><span>Back</span></button>' : ''}
        <div class="packing-label-editor-main">
          <div class="packing-label-editor-list">
            ${options.map((item, index) => `
              <label class="packing-label-editor-row" data-packing-label-editor-row>
                <input type="color" value="${esc(itemColor(item))}" data-packing-label-color="${index}" aria-label="${esc(itemText(item))} color">
                <input type="text" value="${esc(itemText(item))}" data-packing-label-name="${index}" data-packing-label-key="${esc(item[0])}" aria-label="Label name">
                <button type="button" data-remove-packing-label-row aria-label="Remove label">&times;</button>
              </label>
            `).join('')}
          </div>
          <button type="button" class="packing-new-label-button" data-add-packing-label-row="${esc(field)}">
            <i data-lucide="plus"></i>
            <span>New label</span>
          </button>
        </div>
        <button type="button" class="packing-label-apply" data-save-packing-labels="${esc(field)}">Apply</button>
        <button class="edit-labels packing-edit-labels" type="button" data-packing-auto-labels>
          <i data-lucide="sparkles"></i>
          <span>Auto-assign labels</span>
        </button>
      </div>
    `;
    if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
  }

  function addPackingLabelRow(field) {
    const editor = field === 'priority' ? priorityPopup?.querySelector('[data-priority-label-editor]') : field === 'packing_status' ? statusPopup?.querySelector('[data-packing-status-label-editor]') : labelMenu?.querySelector(`[data-packing-label-editor="${field}"]`);
    const list = editor?.querySelector(field === 'priority' ? '.packing-priority-label-list' : field === 'packing_status' ? '.packing-status-label-list' : '.packing-label-editor-list');
    if (!list) return;
    const index = list.querySelectorAll('[data-packing-label-editor-row]').length;
    const row = document.createElement('label');
    row.className = field === 'priority' ? 'packing-priority-label-row' : field === 'packing_status' ? 'packing-status-label-row' : 'packing-label-editor-row';
    row.dataset.packingLabelEditorRow = '';
    if (field === 'priority') {
      row.dataset.priorityLabelRow = '';
      row.dataset.priorityKey = '';
      row.dataset.priorityColour = '#0086c0';
    }
    row.innerHTML = `
      <input class="${field === 'priority' ? 'packing-priority-label-colour' : ''}" type="color" value="#0086c0" data-packing-label-color="${index}" aria-label="New label color">
      <input class="${field === 'priority' ? 'packing-priority-label-input' : ''}" type="text" value="Add Label" data-packing-label-name="${index}" data-packing-label-key="" aria-label="Label name">
      <button class="${field === 'priority' ? 'packing-priority-label-remove' : ''}" type="button" data-remove-packing-label-row aria-label="Remove label">&times;</button>
    `;
    list.appendChild(row);
    row.querySelector('input[type="text"]')?.select();
    if (field === 'priority') requestAnimationFrame(positionPriorityPopup);
    if (field === 'packing_status') requestAnimationFrame(positionStatusPopup);
  }

  async function savePackingLabelEditor(field) {
    const editor = field === 'priority' ? priorityPopup?.querySelector('[data-priority-label-editor]') : field === 'packing_status' ? statusPopup?.querySelector('[data-packing-status-label-editor]') : labelMenu?.querySelector(`[data-packing-label-editor="${field}"]`);
    if (!editor) return;
    const options = [...editor.querySelectorAll('[data-packing-label-editor-row]')].map((row) => {
      const nameInput = row.querySelector('[data-packing-label-name]');
      const colorInput = row.querySelector('[data-packing-label-color]');
      const name = String(nameInput?.value || '').trim() || 'New Label';
      const key = String(nameInput?.dataset.packingLabelKey || '').trim() || normalize(name);
      return [key, name, colorInput?.value || '#0086c0'];
    });
    if (field === 'priority') {
      const names = new Set();
      const labels = options.map(([key, label, color], index) => {
        const stableKey = String(key || normalize(label)).replace(/-/g, '_');
        const nameKey = label.toLowerCase();
        if (!stableKey || !label) throw new Error('Priority label names cannot be blank.');
        if (names.has(nameKey)) throw new Error('Priority label names must be unique.');
        if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('A priority colour is invalid.');
        names.add(nameKey);
        return { key: stableKey, label, color: color.toUpperCase(), textColor: readablePriorityTextColour(color), order: index, active: true };
      });
      const usedKeys = new Set(tasks.map((task) => normalize(task.priority)));
      for (const key of usedKeys) {
        if (!labels.some((label) => normalize(label.key) === key)) throw new Error('A priority label currently used by packing items cannot be removed.');
      }
      const result = await post('save_priority_labels', { labels: JSON.stringify(labels) });
      applyPriorityLabelDefinitions(result.labels || labels);
      setCount('Priority labels updated.');
      renderPriorityOptions();
      positionPriorityPopup();
      return;
    }
    if (field === 'packing_status') {
      const names = new Set();
      const labels = options.map(([key, label, color], index) => {
        const stableKey = String(key || normalize(label)).replace(/-/g, '_'), nameKey = label.toLowerCase();
        if (!stableKey || !label) throw new Error('Status label names cannot be blank.');
        if (names.has(nameKey)) throw new Error('Status label names must be unique.');
        names.add(nameKey);
        return { key: stableKey, label, color: color.toUpperCase(), textColor: readablePriorityTextColour(color), order: index, active: true };
      });
      const usedKeys = new Set(tasks.map((task) => normalize(task.packing_status)));
      for (const key of usedKeys) if (key && !labels.some((label) => normalize(label.key) === key)) throw new Error('A status label currently used by packing items cannot be removed.');
      const result = await post('save_status_labels', { labels: JSON.stringify(labels) });
      statuses = (result.labels || labels).map((item) => [item.key, item.label, item.color, item.textColor]);
      savePackingLabels('packing_status', statuses);
      setCount('Packing status labels updated.'); render(); closeStatusPopup(); return;
    }
    savePackingLabels(field, options);
    setCount('Packing status labels updated.');
    if (field === 'priority') renderPriorityOptions();
    else openLabelMenuAfterEditor(field, editor.dataset.packingLabelTask || '');
  }

  function openLabelMenuAfterEditor(field, taskId) {
    const activeButton = [...document.querySelectorAll(`[data-packing-label="${field}"][data-task-id]`)]
      .find((button) => String(button.dataset.taskId || '') === String(taskId || ''));
    if (activeButton) {
      openLabel(activeButton, taskId, field);
      return;
    }
    closeLabel();
  }

  function closeLabel() {
    closePriorityPopup();
    closeStatusPopup();
    closePersonPopup();
    if (!labelMenu || labelMenu.hidden) return;
    document.querySelectorAll('.packing-status-component.is-open').forEach((cell) => cell.classList.remove('is-open'));
    document.querySelectorAll('.packing-status-trigger[aria-expanded="true"]').forEach((button) => button.setAttribute('aria-expanded', 'false'));
    document.querySelectorAll('.packing-priority-component.is-open').forEach((cell) => cell.classList.remove('is-open'));
    document.querySelectorAll('.packing-priority-trigger[aria-expanded="true"]').forEach((button) => button.setAttribute('aria-expanded', 'false'));
    labelMenu.classList.remove('is-open');
    window.setTimeout(() => {
      if (!labelMenu.classList.contains('is-open')) labelMenu.hidden = true;
    }, 160);
  }

  function openPanel(taskId, preferredTab = '') {
    currentTask = tasks.find((task) => String(task.id) === String(taskId));
    if (!currentTask) return;
    activePackingFileItemId = String(currentTask.id);
    packingFileUploadVersion += 1;
    packingFilesUploading = false;
    packingFileRequestVersion += 1;
    packingFileListController?.abort();
    packingFileListController = null;
    failedPackingFiles.clear();
    if (packingFileInput) { packingFileInput.value = ''; packingFileInput.disabled = false; }
    if (packingFileProgress) { packingFileProgress.replaceChildren(); packingFileProgress.hidden = true; }
    if (packingFilesList) packingFilesList.innerHTML = '<p class="packing-item-files-empty">Loading files…</p>';
    panelTitle.textContent = currentTask.item_name;
    if (panelItemId) panelItemId.textContent = `Portal item #${currentTask.id}`;
    if (panelSource) panelSource.textContent = currentTask.monday_item_id ? 'Imported from legacy Monday data' : 'Created in the portal';
    panelNotes.value = currentTask.packer_notes || '';
    const canEditOwn = canEditTask(currentTask);
    const defaultPanelTab = preferredTab || (currentUser.can_view_front_website ? 'website' : 'overview');
    panelNotes.disabled = !canEditOwn;
    document.querySelectorAll('[data-packing-save-notes]').forEach((button) => { button.disabled = !canEditOwn; });
    document.querySelectorAll('[data-packing-panel-tab]').forEach((button) => {
      const active = button.dataset.packingPanelTab === defaultPanelTab;
      button.classList.toggle('active', active);
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('[data-packing-panel-name]').forEach((section) => section.classList.toggle('active', section.dataset.packingPanelName === defaultPanelTab));
    const infoCard = (label, value) => `<article class="packing-item-info-card"><span class="packing-item-info-label">${esc(label)}</span><span class="packing-item-info-value">${esc(value || 'Not entered')}</span></article>`;
    const overview = panel.querySelector('[data-packing-overview]');
    if (overview) overview.innerHTML = `<section class="packing-item-section"><h2 class="packing-item-section-title">Packing overview</h2><div class="packing-item-info-grid">${[
      ['Item',currentTask.item_name],['Priority',labelText(priorities,currentTask.priority)],
      ['Quantity required',readablePackingPlan(currentTask.quantity_planned)],['Quantity packed',currentTask.quantity_packed],
      ['Person responsible',currentTask.assigned_name || 'Unassigned'],['Packing status',labelText(statuses,currentTask.packing_status)],
      ['Date loaded',formatDate(currentTask.date_loaded)],['Date completed',currentTask.date_completed ? formatDate(currentTask.date_completed) : 'Not complete'],
      ['Website status',Number(currentTask.packing_website_confirmed || 0) === 1 ? 'Updated' : 'Not updated'],['Notes',currentTask.packer_notes || 'No notes']
    ].map(([label,value])=>infoCard(label,value)).join('')}</div></section>`;
    const editableInfoCard = (field, label, value, allowed) => `<div class="packing-item-info-card${allowed ? ' packing-item-info-card--editable' : ''}" data-packing-info-field="${esc(field)}" role="button" tabindex="${allowed ? '0' : '-1'}" aria-disabled="${allowed ? 'false' : 'true'}" aria-label="${allowed ? `Edit ${esc(label.toLowerCase())}` : esc(label)}"><span class="packing-item-info-label">${esc(label)}</span><span class="packing-item-info-value">${esc(value || 'Not entered')}</span>${allowed ? '<span class="packing-item-info-edit-icon" aria-hidden="true">&#9998;</span>' : ''}</div>`;
    const calculatedWorkload = Number(currentTask.workload_points || 0);
    const hasWorkloadOverride = currentTask.workload_points_override !== null && currentTask.workload_points_override !== '' && currentTask.workload_points_override !== undefined;
    const effectiveWorkload = hasWorkloadOverride ? Number(currentTask.workload_points_override) : calculatedWorkload;
    const workloadEvidence = currentTask.workload_parse_status === 'pending_review'
      ? 'Quantity could not be parsed — owner review required.'
      : `${Number(currentTask.workload_package_count || 0)} packages · ${Number(currentTask.workload_weight_grams || 0)} g · ${Number(currentTask.workload_volume_ml || 0)} ml · ${Number(currentTask.workload_unit_count || 0)} units`;
    panelActivity.innerHTML = `
      <section class="packing-item-section"><h2 class="packing-item-section-title">Packing information</h2><div class="packing-item-info-grid">
        ${editableInfoCard('item_name', 'Item', currentTask.item_name, Boolean(currentUser.can_manage))}${editableInfoCard('received_weight', 'Received', currentTask.received_weight, Boolean(currentUser.can_manage))}${editableInfoCard('quantity_planned', 'Quantity to pack', currentTask.quantity_planned, Boolean(currentUser.can_manage))}${editableInfoCard('quantity_packed', 'Quantity packed', currentTask.quantity_packed, canEditOwn)}
      </div></section>
      <section class="packing-item-section" data-packing-instructions><h2 class="packing-item-section-title">Packing instructions</h2>${packingInstructionFields(packingInstructions(currentTask),false,Boolean(currentUser.can_manage))}${currentUser.can_manage?'<button type="button" data-save-packing-instructions>Save instructions</button>':''}<p data-instructions-message role="status"></p></section>
      <section class="packing-item-section"><h2 class="packing-item-section-title">Assignment and status</h2><div class="packing-item-form-grid packing-assignment-grid">
        <div class="packing-item-field"><label>Assigned</label><div class="packing-item-control">${renderPerson(currentTask)}</div></div>
        <div class="packing-item-field"><label>Packing status</label><div class="packing-item-control">${renderPackingStatus(currentTask, canEditOwn)}</div></div>
        <div class="packing-item-field"><label>Website Complete</label><div class="packing-item-control">${renderCheck(currentTask, 'packing_website_confirmed', canEditOwn)}</div></div>
      </div></section>
      <section class="packing-item-section"><h2 class="packing-item-section-title">Dates and timing</h2><div class="packing-item-form-grid">
        <div class="packing-item-field"><label>Date loaded</label>${renderPackingDate(currentTask, 'date_loaded', canEditOwn)}</div>
        <div class="packing-item-field"><label>Date completed</label>${renderPackingDate(currentTask, 'date_completed', canEditOwn)}</div>
        ${infoCard('Website completed at', currentTask.packing_website_completed_at ? formatWebsiteDate(currentTask.packing_website_completed_at) : 'Not complete')}
        ${infoCard('Website completed by', currentTask.packing_website_completed_by_name || 'Not complete')}
      </div></section>
      <section class="packing-item-section"><h2 class="packing-item-section-title">Performance</h2><div class="packing-item-info-grid">
        ${infoCard('Time taken', duration(currentTask.date_started || currentTask.date_loaded, currentTask.date_completed) || 'Not complete')}${infoCard('Effective workload', effectiveWorkload.toFixed(2))}${infoCard('Calculated workload', calculatedWorkload.toFixed(2))}${infoCard('Workload evidence', workloadEvidence)}
      </div>${currentUser.role_key === 'owner_admin' ? `<div class="packing-workload-override" data-packing-workload-override>
        <div class="packing-override-heading"><strong>Owner workload override</strong><p>Adjust workload points only. Physical quantities stay unchanged.</p></div>
        <label>Workload points<input type="number" min="0" step="0.01" data-workload-override-points value="${hasWorkloadOverride ? esc(currentTask.workload_points_override) : ''}" placeholder="Optional"><small>Leave blank to remove the override.</small></label>
        <label>Reason<textarea maxlength="500" data-workload-override-reason required placeholder="Explain the adjustment">${esc(currentTask.workload_override_reason || '')}</textarea></label>
        <button type="button" class="pk-btn pk-btn--primary" data-save-workload-override>Save workload override</button><span role="alert" data-workload-override-error></span>
      </div>` : ''}</section>`;
    if (currentUser.can_view_front_website) {
      renderWebsiteConfirmation(currentTask);
    }
    if (typeof window.initialisePortalDatePickers === 'function') window.initialisePortalDatePickers(panelActivity);
    if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
    loadPackingItemFiles(currentTask.id);
    panel.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
    backdrop.hidden = false;
    if (assignmentUnreadIds.has(Number(currentTask.id))) {
      post('mark_assignment_viewed', { task_id: currentTask.id }).then((result) => {
        assignmentUnreadIds.delete(Number(currentTask.id));
        window.updatePackingListUnreadCount?.(result.assignmentUnreadCount || 0);
      }).catch(() => {});
    }
    if (defaultPanelTab === 'details') markPackingItemUpdatesRead(currentTask.id, ['note_added']);
    if (defaultPanelTab === 'files') markPackingItemUpdatesRead(currentTask.id, ['file_uploaded']);
  }

  async function markPackingItemUpdatesRead(itemId, types) {
    const requestedItemId = String(itemId || '');
    if (!config.notificationsUrl || !requestedItemId || requestedItemId !== activePackingFileItemId) return;
    const data = new FormData(); data.append('item_id', requestedItemId); data.append('csrf_token', String(config.filesCsrf || ''));
    (types || []).forEach((type) => data.append('types[]', type));
    try {
      const response = await fetch(config.notificationsUrl, {method:'POST', credentials:'same-origin', body:data, headers:{Accept:'application/json'}});
      const result = await response.json();
      if (!response.ok || result.success !== true || requestedItemId !== activePackingFileItemId) return;
      const task = tasks.find((entry) => String(entry.id) === requestedItemId);
      if (task) task.unread_updates = result.unread_updates || {total:0,notes:0,files:0};
      render();
    } catch (_) {}
  }

  function formatPackingFileSize(bytes) {
    const size = Number(bytes || 0);
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / 1024 / 1024).toFixed(1)} MB`;
  }

  function packingFileMarkup(file) {
    const type = String(file.mime_type || '').split('/').pop()?.toUpperCase() || 'FILE';
    return `<article class="packing-item-file-row" data-packing-attachment-id="${Number(file.id)}">
      <span class="packing-item-file-icon"><i data-lucide="${String(file.mime_type || '').startsWith('image/') ? 'image' : 'file-text'}"></i></span>
      <span class="packing-item-file-copy"><strong>${esc(file.name)}</strong><small>${esc(type)} · ${esc(formatPackingFileSize(file.size))} · ${esc(file.uploaded_by)} · ${esc(formatWebsiteDate(file.uploaded_at))}</small></span>
      <span class="packing-item-file-actions"><a href="${esc(file.view_url)}" target="_blank" rel="noopener">View</a><a href="${esc(file.download_url)}">Download</a>${file.can_delete ? `<details><summary aria-label="File actions">•••</summary><button type="button" data-delete-packing-file="${Number(file.id)}">Delete</button></details>` : ''}</span>
    </article>`;
  }

  async function loadPackingItemFiles(itemId) {
    if (!config.filesUrl || !packingFilesList || !itemId) return;
    const requestedItemId = String(itemId);
    const requestVersion = ++packingFileRequestVersion;
    activePackingFileItemId = requestedItemId;
    packingFileListController?.abort();
    packingFileListController = new AbortController();
    packingFilesList.innerHTML = '<p class="packing-item-files-empty">Loading files…</p>';
    try {
      const response = await fetch(`${config.filesUrl}?action=list&item_id=${encodeURIComponent(requestedItemId)}`, {credentials:'same-origin', headers:{Accept:'application/json'}, signal:packingFileListController.signal});
      const result = await response.json();
      if (requestVersion !== packingFileRequestVersion || requestedItemId !== activePackingFileItemId) return;
      if (!response.ok || result.success !== true) throw new Error(result.message || 'Unable to load files.');
      const attachments = (result.attachments || []).filter((file) => String(file.item_id) === requestedItemId);
      packingFilesList.innerHTML = attachments.length ? attachments.map(packingFileMarkup).join('') : '<p class="packing-item-files-empty">No files uploaded yet.</p>';
      if (window.lucide) window.lucide.createIcons({strokeWidth:2});
    } catch (error) {
      if (error.name === 'AbortError' || requestVersion !== packingFileRequestVersion || requestedItemId !== activePackingFileItemId) return;
      packingFilesList.innerHTML = `<p class="packing-item-file-error">${esc(error.message || 'Unable to load files.')}</p>`;
    }
  }

  function packingFileKey(file) { return `${file.name}:${file.size}:${file.lastModified}`; }

  function validatePackingFiles(files) {
    const allowed = /\.(pdf|jpe?g|png|webp)$/i;
    return files.map((file) => {
      if (file.size <= 0) return {file, message:'The file is empty.'};
      if (file.size > 10 * 1024 * 1024) return {file, message:'The file exceeds the 10 MB limit.'};
      if (!allowed.test(file.name)) return {file, message:'Only PDF, JPG, PNG and WebP files are allowed.'};
      return null;
    }).filter(Boolean);
  }

  function uploadOnePackingItemFile(itemId, file, onProgress) {
    return new Promise((resolve) => {
      const data = new FormData();
      data.append('action', 'upload'); data.append('item_id', String(itemId));
      data.append('csrf_token', String(config.filesCsrf || '')); data.append('file', file, file.name);
      const request = new XMLHttpRequest();
      request.open('POST', config.filesUrl);
      request.upload.addEventListener('progress', (event) => { if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100)); });
      request.addEventListener('load', () => {
        let result = null;
        try { result = JSON.parse(request.responseText || '{}'); } catch (_) {}
        const uploaded = Array.isArray(result?.uploaded) ? result.uploaded : [];
        const failure = Array.isArray(result?.failed) ? result.failed[0] : null;
        resolve({file, uploaded, status:request.status,
          success:request.status >= 200 && request.status < 300 && result?.success === true && uploaded.length > 0,
          message:failure?.message || result?.message || (!result ? 'The server returned an invalid response.' : `Upload failed with status ${request.status}.`)});
      });
      request.addEventListener('error', () => resolve({file, uploaded:[], status:0, success:false, message:'The upload request failed.'}));
      request.send(data);
    });
  }

  async function runPackingUploadQueue(itemId, files, concurrency, onProgress) {
    const results = new Array(files.length); let next = 0;
    async function worker() { while (next < files.length) { const index = next++; results[index] = await uploadOnePackingItemFile(itemId, files[index], (percent) => onProgress(index, percent)); } }
    await Promise.all(Array.from({length:Math.min(concurrency, files.length)}, () => worker()));
    return results;
  }

  async function uploadPackingItemFiles(itemId, files, initialFailures = []) {
    const uploadItemId = String(itemId);
    if (!itemId || (!files.length && !initialFailures.length) || packingFilesUploading) return [];
    if (!files.length) {
      failedPackingFiles.clear();
      initialFailures.forEach((result) => failedPackingFiles.set(packingFileKey(result.file), result.file));
      if (uploadItemId !== activePackingFileItemId) return initialFailures;
      packingFileProgress.hidden = false;
      packingFileProgress.innerHTML = initialFailures.map((result) => `<div class="packing-item-upload-result is-error" data-packing-item-id="${esc(uploadItemId)}"><span>${esc(result.file.name)} — ${esc(result.message)}</span></div>`).join('');
      if (packingFileInput) packingFileInput.value = '';
      return initialFailures;
    }
    const uploadVersion = ++packingFileUploadVersion;
    packingFilesUploading = true; packingFileDrop?.classList.add('is-uploading');
    if (packingFileInput) packingFileInput.disabled = true;
    packingFileProgress.hidden = false; packingFileProgress.textContent = `Uploading 1 of ${files.length}… 0%`;
    const progress = files.map(() => 0); failedPackingFiles.clear();
    try {
      const uploadedResults = await runPackingUploadQueue(uploadItemId, files, 2, (index, percent) => {
        if (uploadItemId !== activePackingFileItemId) return;
        progress[index] = percent;
        const current = Math.min(files.length, progress.filter((value) => value >= 100).length + 1);
        const overall = Math.round(progress.reduce((sum, value) => sum + value, 0) / files.length);
        packingFileProgress.textContent = `Uploading ${current} of ${files.length}… ${overall}%`;
      });
      const results = [...uploadedResults, ...initialFailures.map((result) => ({...result, success:false, uploaded:[], status:422}))];
      results.filter((result) => !result.success).forEach((result) => failedPackingFiles.set(packingFileKey(result.file), result.file));
      if (uploadItemId !== activePackingFileItemId) return results;
      const successful = results.filter((result) => result.success).flatMap((result) => result.uploaded).filter((file) => String(file.item_id) === uploadItemId).map((file) => `<div class="packing-item-upload-result is-success" data-packing-item-id="${esc(uploadItemId)}"><span>${esc(file.name)} — Uploaded successfully</span></div>`).join('');
      const failures = results.filter((result) => !result.success).map((result) => { const key=packingFileKey(result.file); return `<div class="packing-item-upload-result is-error" data-packing-item-id="${esc(uploadItemId)}"><span>${esc(result.file.name)} — ${esc(result.message)}</span><button type="button" data-retry-packing-file="${esc(key)}">Retry</button></div>`; }).join('');
      packingFileProgress.innerHTML = successful + failures;
      await loadPackingItemFiles(uploadItemId); return results;
    } finally {
      if (uploadVersion === packingFileUploadVersion && uploadItemId === activePackingFileItemId) {
        packingFilesUploading = false; packingFileDrop?.classList.remove('is-uploading');
        if (packingFileInput) { packingFileInput.disabled = false; packingFileInput.value = ''; }
      }
    }
  }

  function handleSelectedPackingFiles(fileList) {
    const files = Array.from(fileList || []);
    const uploadItemId = String(activePackingFileItemId || '');
    if (!files.length || !uploadItemId) return;
    if (files.length > 10) {
      packingFileProgress.hidden = false;
      packingFileProgress.textContent = 'You can upload a maximum of 10 files at a time.';
      if (packingFileInput) packingFileInput.value = '';
      return;
    }
    const invalid = validatePackingFiles(files);
    const invalidFiles = new Set(invalid.map((result) => result.file));
    uploadPackingItemFiles(uploadItemId, files.filter((file) => !invalidFiles.has(file)), invalid);
  }

  packingFileInput?.addEventListener('change', (event) => handleSelectedPackingFiles(event.target.files));
  packingFileDrop?.addEventListener('dragover', (event) => { event.preventDefault(); if (!packingFilesUploading) packingFileDrop.classList.add('is-dragging'); });
  packingFileDrop?.addEventListener('dragleave', () => packingFileDrop.classList.remove('is-dragging'));
  packingFileDrop?.addEventListener('drop', (event) => { event.preventDefault(); packingFileDrop.classList.remove('is-dragging'); handleSelectedPackingFiles(event.dataTransfer?.files); });
  packingFileDrop?.addEventListener('keydown', (event) => { if ((event.key === 'Enter' || event.key === ' ') && !packingFilesUploading) { event.preventDefault(); packingFileInput?.click(); } });
  packingFilesList?.addEventListener('click', async (event) => {
    const retry = event.target.closest('[data-retry-packing-file]');
    if (retry && activePackingFileItemId) { const file = failedPackingFiles.get(retry.dataset.retryPackingFile); if (file) uploadPackingItemFiles(activePackingFileItemId, [file]); return; }
    const remove = event.target.closest('[data-delete-packing-file]');
    if (!remove || !activePackingFileItemId || !await window.PortalNotice.confirm('Delete this file?')) return;
    const deleteItemId = String(activePackingFileItemId);
    const data = new FormData(); data.append('action','delete'); data.append('item_id',deleteItemId); data.append('attachment_id',remove.dataset.deletePackingFile); data.append('csrf_token',String(config.filesCsrf || ''));
    const response = await fetch(config.filesUrl, {method:'POST', credentials:'same-origin', body:data});
    const result = await response.json();
    if (!response.ok || result.success !== true) { packingFileProgress.hidden=false; packingFileProgress.textContent=result.message || 'Unable to delete the file.'; return; }
    if (deleteItemId === activePackingFileItemId) loadPackingItemFiles(deleteItemId);
  });
  packingFileProgress?.addEventListener('click', (event) => {
    const retry = event.target.closest('[data-retry-packing-file]');
    if (!retry || !activePackingFileItemId) return;
    const file = failedPackingFiles.get(retry.dataset.retryPackingFile);
    if (file) uploadPackingItemFiles(activePackingFileItemId, [file]);
  });

  function packingPanelNumber(value) {
    const match = String(value || '').trim().match(/^(-?\d+(?:\.\d+)?)/);
    return match ? Number(match[1]) : NaN;
  }

  function beginPackingInfoEdit(card) {
    if (!currentTask || card.getAttribute('aria-disabled') === 'true' || card.classList.contains('is-editing') || card.classList.contains('is-saving')) return;
    const field = card.dataset.packingInfoField;
    const label = card.querySelector('.packing-item-info-label')?.textContent || 'Value';
    card.classList.add('is-editing');
    card.innerHTML = `<span class="packing-item-info-label">${esc(label)}</span><input type="text" class="packing-item-info-input${field === 'quantity_planned' ? ' packing-quantity-input' : ''}" data-packing-info-input value="${esc(currentTask[field] || '')}" aria-label="${esc(label)}"${field === 'quantity_planned' ? ' maxlength="255" autocomplete="off" placeholder="Enter quantity or packing note"' : ''}><span class="packing-item-info-actions"><button type="button" data-packing-info-save>Save</button><button type="button" data-packing-info-cancel>Cancel</button></span><span class="packing-item-info-error" data-packing-info-error role="alert"></span>`;
    const input = card.querySelector('[data-packing-info-input]');
    input?.focus();
    input?.select();
  }

  async function savePackingInfoCard(card) {
    if (!currentTask || card.classList.contains('is-saving')) return;
    const field = card.dataset.packingInfoField;
    const input = card.querySelector('[data-packing-info-input]');
    const errorNode = card.querySelector('[data-packing-info-error]');
    let value = String(input?.value || '').trim();
    if (field === 'quantity_planned') value = value.replace(/\s+/g, ' ');
    if (field === 'item_name' && !value) { errorNode.textContent = 'Item is required.'; return; }
    if (field === 'received_weight') value = value.replace(/\s+/g, '').toUpperCase();
    if (field === 'quantity_planned' && value.length > 255) { errorNode.textContent = 'Quantity must be 255 characters or fewer.'; return; }
    if (field === 'quantity_packed') {
      const numeric = packingPanelNumber(value);
      if (!value || !Number.isFinite(numeric) || numeric < 0) { errorNode.textContent = 'Enter a quantity of 0 or more.'; return; }
    }
    if (field === 'quantity_packed') {
      const packed = packingPanelNumber(value);
      const planned = packingPanelNumber(currentTask.quantity_planned);
      if (Number.isFinite(planned) && packed > planned && !await window.PortalNotice.confirm('Quantity Packed exceeds Quantity to Pack. Save anyway?')) return;
    }
    const taskId = String(currentTask.id);
    const activeTab = document.querySelector('[data-packing-panel-tab].is-active')?.dataset.packingPanelTab || 'details';
    card.classList.add('is-saving');
    card.querySelectorAll('input, button').forEach((node) => { node.disabled = true; });
    errorNode.textContent = 'Saving...';
    try {
      await updateTasksField([taskId], field, value);
      await refresh();
      openPanel(taskId, activeTab);
    } catch (error) {
      card.classList.remove('is-saving');
      card.querySelectorAll('input, button').forEach((node) => { node.disabled = false; });
      errorNode.textContent = error.message || 'Could not save this value.';
    }
  }

  function closePanel() {
    panel.classList.remove('open');
    panel.setAttribute('aria-hidden', 'true');
    backdrop.hidden = true;
  }

  function exportCsv() {
    exportPackingRows(visibleTasks(), 'hambelela-packing-list.csv');
  }

  function exportPackingRows(rows, filename) {
    const headers = ['Item', 'Received Weight', 'Priority', 'Date Loaded', 'Quantity To Pack', 'Person Responsible', 'Quantity Packed', 'Date Completed', 'Website Complete', 'Status', 'Notes'];
    const csvRows = [headers, ...rows.map((task) => [
      task.item_name, task.received_weight, labelText(priorities, task.priority), formatDate(task.date_loaded), task.quantity_planned,
      task.assigned_name, task.quantity_packed, formatDate(task.date_completed), Number(task.packing_website_confirmed || 0) === 1 ? 'Complete' : 'Pending',
      labelText(statuses, task.packing_status), task.packer_notes
    ])];
    const csv = csvRows.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function exportSelectedPacking() {
    exportPackingRows(tasks.filter((task) => selected.has(String(task.id))), `hambelela-selected-packing-${new Date().toISOString().slice(0, 10)}.csv`);
  }

  function ensureBulkActionBar() {
    let bar = document.getElementById('packing-bulk-action-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'packing-bulk-action-bar';
      bar.className = 'packing-bulk-bar';
      bar.dataset.packingBulkBar = '';
      bar.hidden = true;
      (page || document.body).appendChild(bar);
    }
    bar.innerHTML = `
      <div class="packing-bulk-selection"><span class="packing-bulk-count" data-bulk-count>0</span><strong class="packing-bulk-label" data-bulk-label>items selected</strong></div>
      <div class="packing-bulk-divider" aria-hidden="true"></div>
      <div class="packing-bulk-actions">
        <button type="button" class="packing-bulk-action" data-bulk-action="duplicate" data-packing-bulk-action="duplicate" data-needs-manage><i data-lucide="copy"></i><span>Duplicate</span></button>
        <button type="button" class="packing-bulk-action" data-bulk-action="export" data-packing-bulk-action="export"><i data-lucide="upload"></i><span>Export</span></button>
        <button type="button" class="packing-bulk-action" data-bulk-action="archive" data-packing-bulk-action="archive" data-needs-manage><i data-lucide="archive"></i><span>Archive</span></button>
        <button type="button" class="packing-bulk-action packing-bulk-action--danger" data-bulk-action="delete" data-packing-bulk-action="delete" data-needs-delete><i data-lucide="trash-2"></i><span>Delete</span></button>
      </div>
      <button type="button" class="packing-bulk-close" data-packing-bulk-action="close" data-close-bulk-bar aria-label="Close bulk actions"><i data-lucide="x"></i></button>
    `;
    return bar;
  }

  function updateBulkActionBar() {
    const bar = ensureBulkActionBar();
    const count = selected.size;
    bar.hidden = count === 0;
    bar.classList.toggle('is-visible', count > 0);
    bar.querySelector('[data-bulk-count]').textContent = String(count);
    bar.querySelector('[data-bulk-label]').textContent = count === 1 ? 'item selected' : 'items selected';
    bar.querySelectorAll('[data-needs-manage]').forEach((button) => { button.hidden = !currentUser.can_bulk_manage; });
    bar.querySelectorAll('[data-needs-delete]').forEach((button) => { button.hidden = !currentUser.can_delete; });
    if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
  }

  function clearPackingSelection() {
    selected.clear();
    updateSelection();
  }

  async function runPackingBulkAction(action) {
    if (action === 'close') { clearPackingSelection(); return; }
    if (!selected.size) return;
    if (action === 'export') { exportSelectedPacking(); return; }
    if (action === 'archive' && !await window.PortalNotice.confirm(`Archive ${selected.size} selected item${selected.size === 1 ? '' : 's'}?`)) return;
    if (action === 'delete' && !await window.PortalNotice.confirm(`Delete ${selected.size} selected item${selected.size === 1 ? '' : 's'} permanently?`)) return;
    const actionMap = { duplicate: 'bulk_duplicate', archive: 'bulk_archive', delete: 'bulk_delete' };
    if (!actionMap[action]) return;
    await post(actionMap[action], { task_ids: [...selected].join(',') });
    clearPackingSelection();
    await refresh();
  }

  async function createFromForm(form) {
    const submit = form.querySelector('[data-create-packing-submit]');
    const submitText = form.querySelector('[data-create-packing-submit-text]');
    if (submit?.disabled) return;
    if (submit) { submit.disabled = true; submit.classList.add('is-loading'); }
    if (submitText) submitText.textContent = 'Creating…';
    try {
      const formData = new FormData(form);
      await post('create', Object.fromEntries(formData.entries()));
      form.reset();
      createModal.hidden = true;
      await refresh();
    } finally {
      if (submit) { submit.disabled = false; submit.classList.remove('is-loading'); }
      if (submitText) submitText.textContent = 'Create packing row';
    }
  }


  function updatePrioritySummaryForTask(taskId) {
    const trigger = document.querySelector(`.packing-priority-trigger[data-task-id="${CSS.escape(String(taskId))}"]`);
    const group = trigger?.closest('.packing-month-group');
    if (!group) return;
    const counts = { critical: 0, high: 0, medium: 0, low: 0 };
    group.querySelectorAll('.packing-priority-component').forEach((component) => {
      const value = normalize(component.dataset.priority || 'medium');
      if (value === 'top_critical' || value === 'critical') counts.critical += 1;
      else if (value === 'high') counts.high += 1;
      else if (value === 'low') counts.low += 1;
      else counts.medium += 1;
    });
    group.querySelectorAll('.packing-priority-summary').forEach((summary) => {
      const holder = document.createElement('div');
      holder.innerHTML = packingHeaderPriority(counts).trim();
      const replacement = holder.firstElementChild;
      if (replacement) summary.replaceWith(replacement);
    });
  }

  function updatePackingStatusSummaryForComponent(component) {
    const group = component?.closest('.packing-month-group');
    if (!group) return;
    const components = [...group.querySelectorAll('[data-packing-status-component]')];
    const counts = packingStatusCounts(components, (item) => item.dataset.statusKey || item.dataset.status);
    group.querySelectorAll('.packing-progress-summary').forEach((summary) => {
      const holder = document.createElement('div');
      holder.innerHTML = packingHeaderProgress(counts, components.length).trim();
      const replacement = holder.firstElementChild;
      if (replacement) summary.replaceWith(replacement);
    });
    group.querySelectorAll('.packing-progress-wrap').forEach((summary) => {
      const holder = document.createElement('div');
      holder.innerHTML = packingProgressBar(counts, components.length).trim();
      const replacement = holder.firstElementChild;
      if (replacement) summary.replaceWith(replacement);
    });
  }

  function updatePackingWebsiteSummaryForButton(button) {
    const group = button?.closest('.packing-month-group');
    if (!group) return;
    const allButtons = group.querySelectorAll('[data-packing-website-toggle]');
    const checkedButtons = group.querySelectorAll('[data-packing-website-toggle][aria-pressed="true"]');
    const compactText = `${checkedButtons.length}/${allButtons.length}`;
    const spacedText = `${checkedButtons.length} / ${allButtons.length}`;
    group.querySelectorAll('.packing-month-summary-website strong').forEach((element) => {
      element.textContent = compactText;
    });
    group.querySelectorAll('.packing-month-open-footer-cell--website strong').forEach((element) => {
      element.textContent = spacedText;
    });
  }

  function initialisePackingEditableCells(root = document) {
    root.querySelectorAll('[data-packing-editable-cell]').forEach((cell) => {
      if (cell.dataset.initialised === 'true') return;
      cell.dataset.initialised = 'true';
      const display = cell.querySelector('.packing-editable-display');
      const input = cell.querySelector('.packing-editable-input');
      if (!display || !input) return;
      let originalValue = cell.dataset.value || '';
      let saving = false;
      let cancelling = false;
      const showValue = (value) => {
        display.textContent = value || (['notes', 'quantity_packed'].includes(cell.dataset.field) ? '' : '—');
        if (['notes', 'quantity_packed'].includes(cell.dataset.field)) cell.classList.toggle('is-empty', !value);
        cell.title = value;
        if (window.lucide) window.lucide.createIcons({ strokeWidth: 2 });
      };
      const start = () => {
        if (saving || cell.classList.contains('is-editing')) return;
        originalValue = cell.dataset.value || '';
        input.value = originalValue;
        cell.classList.remove('has-error');
        cell.classList.add('is-editing');
        requestAnimationFrame(() => { input.focus(); input.select(); });
      };
      const cancel = () => {
        cancelling = true;
        input.value = originalValue;
        cell.classList.remove('is-editing', 'has-error');
        input.blur();
        cancelling = false;
      };
      const commit = async () => {
        if (saving || cancelling || !cell.classList.contains('is-editing')) return;
        const nextValue = cell.dataset.field === 'quantity_planned'
          ? String(input.value || '').trim().replace(/\s+/g, ' ')
          : input.value.trim();
        if (cell.dataset.field === 'quantity_planned' && nextValue.length > 255) {
          cell.classList.add('has-error');
          setCount('Quantity must be 255 characters or fewer.');
          input.focus();
          return;
        }
        if (nextValue === originalValue) { cell.classList.remove('is-editing'); return; }
        saving = true;
        cell.classList.add('is-saving');
        try {
          await updateTasksField([String(cell.dataset.itemId)], cell.dataset.field, nextValue);
          cell.dataset.value = nextValue;
          originalValue = nextValue;
          showValue(nextValue);
          cell.classList.remove('is-editing', 'has-error');
        } catch (error) {
          input.value = originalValue;
          cell.classList.add('has-error');
          setCount(error.message || 'Unable to save this field.');
          input.focus();
        } finally {
          saving = false;
          cell.classList.remove('is-saving');
        }
      };
      cell.addEventListener('click', (event) => { event.stopPropagation(); start(); });
      cell.addEventListener('keydown', (event) => {
        if (!cell.classList.contains('is-editing') && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); start(); }
      });
      input.addEventListener('click', (event) => event.stopPropagation());
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') { event.preventDefault(); input.blur(); }
        if (event.key === 'Escape') { event.preventDefault(); cancel(); cell.focus(); }
      });
      input.addEventListener('blur', commit);
    });
  }

  async function extractInvoiceDraft(form) {
    const button = document.querySelector('[data-extract-invoice]');
    invoiceExtractionController?.abort();
    const controller = new AbortController();
    invoiceExtractionController = controller;
    const version = ++invoiceExtractionVersion;
    try {
      button?.classList.add('is-loading');
      if (button) button.disabled = true;
      setInvoiceStep('extract');
      setInvoiceProgress(true, 'Extracting invoice items...', 'Please wait while the system reads the invoice and prepares draft rows.', 'loading');
      setInvoiceStatus('Extracting invoice items... please wait.');
      const formData = new FormData(form);
      formData.set('action', 'extract_invoice');
      const response = await fetch(config.actionUrl, { method: 'POST', body: formData, credentials: 'same-origin', signal: controller.signal });
      const data = await readJson(response);
      if (version !== invoiceExtractionVersion) return;
      invoiceDraftRows = (data.rows || []).map((row) => ({ ...row, unit: row.unit || detectedUnit(row.received_weight), priority: invoicePriority?.value || 'medium', assigned_employee_id: '', assigned_name: '', assignment_source: 'auto', quantity_confirmed: false, pack_parts: quantityPlanParts(row.quantity_planned || '') }));
      autoDistributionSnapshot = [];
      distributionReviewOpen = false;
      invoiceImportId = globalThis.crypto?.randomUUID?.() || `packing-import-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const invoiceNumber = document.querySelector('[data-draft-invoice-number]');
      const invoiceDate = document.querySelector('[data-draft-invoice-date]');
      if (invoiceNumber) invoiceNumber.value = data.invoice_number || '';
      if (invoiceDate) invoiceDate.value = data.invoice_date || '';
      renderInvoiceDraft();
      setInvoiceStep('review');
      setInvoiceProgress(true, 'Extraction complete', `${invoiceDraftRows.length} draft row${invoiceDraftRows.length === 1 ? '' : 's'} ready for review.`, 'success');
      setInvoiceStatus(`${data.message} Confirm each received quantity and unit. Packing instructions follow after redistribution.`);
    } catch (error) {
      if (version !== invoiceExtractionVersion || error.name === 'AbortError') return;
      setInvoiceStep('extract', 'error');
      setInvoiceProgress(true, 'Extraction failed', error.message || 'Could not extract this invoice. You can still use the manual fallback.', 'error');
      setInvoiceStatus(error.message || 'Invoice extraction failed.');
    } finally {
      if (version === invoiceExtractionVersion) {
        invoiceExtractionController = null;
        button?.classList.remove('is-loading');
        if (button) button.disabled = false;
      }
    }
  }

  async function createInvoiceDraft(form) {
    const manualMode = packingDraftMode === 'manual';
    if (packingCreatePending) return;
    if (manualMode && manualWizardStep !== 3) throw new Error('Review quantities and packer distribution before creating.');
    if (!distributionReviewOpen) throw new Error('Review packer distribution before creating the packing list.');
    if (!invoiceDraftRows.length) {
      invoiceDraftRows = parseManualDraft(new FormData(form).get('invoice_draft') || '');
      renderInvoiceDraft();
    }
    if (!invoiceDraftRows.length) throw new Error(manualMode ? 'Add at least one packing item.' : 'No invoice rows to create.');
    const invalidRows = invoiceDraftRows.map((row, index) => ({ index, row, accounting: quantityAccounting(row) })).filter((item) => !item.accounting.valid);
    if (invalidRows.length) {
      const first = invalidRows[0];
      throw new Error(`Row ${first.index + 1} (${first.row.item_name || 'unnamed item'}): ${first.accounting.message}. Correct all allocation warnings before creating packing items.`);
    }
    const unconfirmedRows = invoiceDraftRows.filter((row) => row.quantity_confirmed !== true);
    if (unconfirmedRows.length) throw new Error(`${unconfirmedRows.length} valid row${unconfirmedRows.length === 1 ? '' : 's'} still require confirmation before redistribution.`);
    packingCreatePending = true;
    const submit = form.querySelector('[data-confirm-quantities-create]');
    submit?.classList.add('is-loading');
    if (submit) submit.disabled = true;
    setInvoiceStep('create');
    try {
      const allocationRows=manualMode?invoiceDraftRows:monthlySubmission();
      const submittedCount = allocationRows.length;
      if (!invoiceImportId) invoiceImportId = globalThis.crypto?.randomUUID?.() || `packing-import-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      setInvoiceProgress(true, manualMode ? 'Creating packing items' : 'Loading invoice items', `Loading 0 of ${submittedCount} items…`, 'loading');
      setInvoiceStatus(`Submitting all ${submittedCount} reviewed items in one transaction…`);
      const formData = new FormData(form);
      const submittedRows = allocationRows.map((row) => ({
        ...row,
        assignment_source: 'manual',
        received_weight: `${String(row.received_weight || '').replace(/(\d),(?=\d{3}(?:\D|$))/g,'$1').match(/\d+(?:\.\d+)?/)?.[0] || ''}${row.unit || ''}`,
        allocation: quantityAccounting(row),
      }));
      const result = await post('create_invoice_rows', {
        rows_json: JSON.stringify(submittedRows),
        ...(manualMode?{}:{monthly_source_json:JSON.stringify(invoiceDraftRows.map(r=>({item_name:r.item_name,unit:r.unit,received_weight:r.received_weight,bulk_remainder:r.bulk_remainder||0,quantity_planned:quantityPlanFromParts(quantityPlanParts(r.quantity_planned))})))}),
        distribution_reviewed: '1',
        draft_mode: manualMode ? 'manual' : 'invoice',
        distribution_manually_adjusted: (manualMode ? autoDistributionSnapshot.length === submittedRows.length && submittedRows.some((row,index)=>String(row.assigned_employee_id||'')!==autoDistributionSnapshot[index]) : monthlyReview.edited) ? '1' : '0',
        reviewed_assignments_json: JSON.stringify(submittedRows.map((row, index) => ({ index, item_name: row.item_name, received_weight: row.received_weight, quantity_planned: row.quantity_planned, assigned_employee_id: row.assigned_employee_id }))),
        declared_count: submittedCount,
        import_id: invoiceImportId,
        invoice_number: formData.get('invoice_number') || '',
        invoice_date: formData.get('invoice_date') || '',
        supplier_name: formData.get('supplier_name') || '',
        sync_mode: manualMode ? 'create_only' : formData.get('sync_mode') || 'update_existing',
        client_timestamp: new Date().toISOString(),
        client_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || ''
      });
      const insertedCount = Number(result.inserted_count ?? result.created ?? 0);
      const updatedCount = Number(result.updated_count ?? result.updated ?? 0);
      const skippedCount = Number(result.skipped_count ?? result.skipped ?? 0);
      const failedCount = Number(result.failed_count ?? result.failed ?? 0);
      const acceptedCount = insertedCount + updatedCount + skippedCount;
      const databaseCount = Number(result.database_count ?? acceptedCount);
      if (result.success === false || failedCount > 0 || acceptedCount !== submittedCount || databaseCount !== submittedCount) {
        const failureText = (result.failed_rows || result.failed || []).map((row) => `Line ${Number(row.line_number ?? row.index ?? 0) + 1}: ${row.item || 'Unnamed item'} — ${row.reason || 'Not accepted'}`).join(' | ');
        setInvoiceStep('review', 'error');
        setInvoiceProgress(true, `${acceptedCount} of ${submittedCount} items loaded`, `${failedCount || submittedCount - acceptedCount} item${(failedCount || submittedCount - acceptedCount) === 1 ? '' : 's'} require attention.${failureText ? ` ${failureText}` : ''}`, 'error');
        setInvoiceStatus(failureText || `Reconciliation stopped: previewed ${submittedCount}, accepted ${acceptedCount}, confirmed in database ${databaseCount}. No rows were silently discarded.`);
        return;
      }
      setInvoiceProgress(true, manualMode ? 'Packing items created' : 'Invoice loaded', `${submittedCount} of ${submittedCount} items loaded successfully.`, 'success');
      setInvoiceStatus(`${submittedCount} of ${submittedCount} items loaded successfully.`);
      await refresh();
      clearPackingUploadDraft();
      invoiceModal.hidden = true;
      setInvoiceStep('upload');
      setCount(result.message || 'Packing rows created and synced.');
    } finally {
      packingCreatePending = false;
      submit?.classList.remove('is-loading');
      if (manualMode) updateManualWizardFooter();
      else if (submit) submit.disabled = false;
    }
  }

  function showDuplicateReview(groups) {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'duplicate-review-overlay';
      const duplicateCount = groups.reduce((sum, group) => sum + ((group.duplicates || []).length), 0);
      const groupHtml = groups.map((group, index) => {
        const keep = group.keep || {};
        const duplicates = group.duplicates || [];
        return `
          <section class="duplicate-review-group">
            <header>
              <span>Duplicate Group #${index + 1}</span>
              <strong>${esc(keep.item_name || 'Packing item')}</strong>
              <em>${esc(group.match_type || 'Possible duplicate')}</em>
            </header>
            <div class="duplicate-review-table-head">
              <span>Product / ID</span>
              <span>Source</span>
              <span>Date</span>
              <span>Received</span>
              <span>Qty</span>
              <span>Person</span>
              <span>Reason</span>
              <span>Action</span>
            </div>
            <div class="duplicate-review-row original">
              <strong title="${esc(keep.item_name || '')}">#${esc(keep.id || '')} ${esc(keep.item_name || '')}</strong>
              <span>${esc(keep.created_source || 'Packing list')}</span>
              <span>${esc(formatDate(keep.date_loaded || ''))}</span>
              <span>${esc(keep.received_weight || '-')}</span>
              <span>${esc(keep.quantity_planned || '-')}</span>
              <span>${esc(keep.assigned_name || 'Unassigned')}</span>
              <span>${esc(group.match_type || 'Original suggested')}</span>
              <span class="duplicate-keep-pill">Keep</span>
            </div>
            ${duplicates.map((row) => `
              <div class="duplicate-review-row duplicate" data-duplicate-row data-row-id="${esc(row.id)}" data-row-label="#${esc(row.id)} ${esc(row.item_name || '')}">
                <strong title="${esc(row.item_name || '')}">#${esc(row.id)} ${esc(row.item_name || '')}</strong>
                <span>${esc(row.created_source || 'Packing list')}</span>
                <span>${esc(formatDate(row.date_loaded || ''))}</span>
                <span>${esc(row.received_weight || '-')}</span>
                <span>${esc(row.quantity_planned || '-')}</span>
                <span>${esc(row.assigned_name || 'Unassigned')}</span>
                <span>${esc(group.match_type || 'Possible duplicate')}</span>
                <span class="duplicate-row-actions">
                  <label><input type="radio" name="dup-action-${esc(row.id)}" value="keep"> Keep</label>
                  <label><input type="radio" name="dup-action-${esc(row.id)}" value="archive" checked> Archive</label>
                  <label><input type="radio" name="dup-action-${esc(row.id)}" value="delete"> Delete</label>
                </span>
              </div>
            `).join('')}
          </section>
        `;
      }).join('');
      overlay.innerHTML = `
        <div class="duplicate-review-panel" role="dialog" aria-modal="true" aria-label="Duplicate packing rows">
          <div class="duplicate-review-head">
            <div>
              <span>PACKING LIST</span>
              <h2>Duplicate Review</h2>
              <p>Archive is selected by default. Delete requires a second confirmation.</p>
            </div>
            <button type="button" data-duplicate-close aria-label="Close">&times;</button>
          </div>
          <div class="duplicate-review-summary">
            <strong>${groups.length}</strong><span>groups</span>
            <strong>${groups.length}</strong><span>rows to keep</span>
            <strong data-archive-count>${duplicateCount}</strong><span>to archive</span>
            <strong data-delete-count>0</strong><span>to delete</span>
          </div>
          <div class="duplicate-review-body">${groupHtml}</div>
          <div class="duplicate-review-actions">
            <button type="button" data-duplicate-cancel>Cancel</button>
            <button class="button primary" type="button" data-duplicate-archive>Archive Selected Duplicates</button>
            <button class="button danger" type="button" data-duplicate-delete>Delete Selected Duplicates</button>
          </div>
        </div>
      `;
      document.body.appendChild(overlay);
      requestAnimationFrame(() => overlay.classList.add('is-open'));

      const selectedByAction = () => {
        const archive = [];
        const deleteIds = [];
        const deleteLabels = [];
        overlay.querySelectorAll('[data-duplicate-row]').forEach((row) => {
          const id = row.getAttribute('data-row-id');
          const checked = row.querySelector('input[type="radio"]:checked');
          if (!id || !checked) return;
          if (checked.value === 'archive') archive.push(id);
          if (checked.value === 'delete') {
            deleteIds.push(id);
            deleteLabels.push(row.getAttribute('data-row-label') || `#${id}`);
          }
        });
        return { archive, deleteIds, deleteLabels };
      };

      const updateSummary = () => {
        const selected = selectedByAction();
        const archiveCount = overlay.querySelector('[data-archive-count]');
        const deleteCount = overlay.querySelector('[data-delete-count]');
        if (archiveCount) archiveCount.textContent = String(selected.archive.length);
        if (deleteCount) deleteCount.textContent = String(selected.deleteIds.length);
      };

      const close = (payload = null) => {
        overlay.classList.remove('is-open');
        setTimeout(() => overlay.remove(), 180);
        resolve(payload);
      };

      overlay.addEventListener('click', async (event) => {
        if (event.target === overlay || event.target.closest('[data-duplicate-close]') || event.target.closest('[data-duplicate-cancel]')) {
          close(null);
          return;
        }
        if (event.target.closest('[data-duplicate-archive]')) {
          const selected = selectedByAction();
          close({ action: 'archive', ids: selected.archive });
          return;
        }
        if (event.target.closest('[data-duplicate-delete]')) {
          const selected = selectedByAction();
          if (!selected.deleteIds.length) {
            setCount('No duplicate rows are marked for delete.');
            return;
          }
          const preview = selected.deleteLabels.slice(0, 12).join('\n');
          const suffix = selected.deleteLabels.length > 12 ? `\n...and ${selected.deleteLabels.length - 12} more` : '';
          const ok = await window.PortalNotice.confirm(`You are about to delete ${selected.deleteIds.length} duplicate rows. Please review the selected items below.\n\n${preview}${suffix}\n\nThis is permanent. Continue?`);
          if (ok) close({ action: 'delete', ids: selected.deleteIds });
        }
      });
      overlay.addEventListener('change', updateSummary);
    });
  }

  async function findPackingDuplicates(button) {
    button?.classList.add('is-loading');
    if (button) button.disabled = true;
    try {
      const result = await post('find_duplicates');
      const groups = Array.isArray(result.groups) ? result.groups : [];
      if (!groups.length) {
        setCount(result.message || 'No duplicate packing rows found.');
        return;
      }

      const selection = await showDuplicateReview(groups);
      if (!selection) {
        setCount('Duplicate preview cancelled. No rows were changed.');
        return;
      }
      if (!selection.ids.length) {
        setCount(selection.action === 'delete' ? 'No duplicate rows were selected for delete.' : 'No duplicate rows were selected for archive.');
        return;
      }

      const archiveResult = await post(selection.action === 'delete' ? 'delete_duplicates' : 'archive_duplicates', { task_ids: selection.ids.join(',') });
      await refresh();
      setCount(archiveResult.message || 'Duplicate rows archived.');
    } finally {
      button?.classList.remove('is-loading');
      if (button) button.disabled = false;
    }
  }

  document.addEventListener('click', async (event) => {
    const openTools = event.target.closest('[data-open-packing-tools]');
    const closeTools = event.target.closest('[data-close-packing-tools]');
    const toolsTab = event.target.closest('[data-tools-tab]');
    const restoreTrash = event.target.closest('[data-restore-packing-item]');
    const deleteForever = event.target.closest('[data-delete-packing-item-permanently]');
    const restoreArchived = event.target.closest('[data-restore-archived-item]');
    const toolsBulk = event.target.closest('[data-tools-bulk]');
    const trashSelect = event.target.closest('[data-trash-select]');
    const trashSelectAll = event.target.closest('[data-trash-select-all]');
    const trashBulk = event.target.closest('[data-trash-bulk]');
    const trashClear = event.target.closest('[data-trash-clear-selection]');
    if (openTools) {
      const toolsPanel = document.querySelector('[data-packing-tools-panel]');
      toolsPanel?.classList.add('is-open');
      toolsPanel?.setAttribute('aria-hidden', 'false');
      document.querySelector('.packing-tools-backdrop')?.classList.add('is-open');
      await loadPackingTools();
      return;
    }
    if (closeTools) {
      document.querySelector('[data-packing-tools-panel]')?.classList.remove('is-open');
      document.querySelector('[data-packing-tools-panel]')?.setAttribute('aria-hidden', 'true');
      document.querySelector('.packing-tools-backdrop')?.classList.remove('is-open');
      return;
    }
    if (toolsTab) {
      packingTrashSelection.clear();
      packingToolsTab = toolsTab.dataset.toolsTab;
      document.querySelectorAll('[data-tools-tab]').forEach((button) => {
        const selectedTab = button === toolsTab;
        button.classList.toggle('is-active', selectedTab);
        button.setAttribute('aria-selected', String(selectedTab));
      });
      renderPackingTools();
      return;
    }
    if (trashSelect) {
      const id = String(trashSelect.dataset.trashSelect || '');
      if (packingTrashSelection.has(id)) packingTrashSelection.delete(id);
      else packingTrashSelection.add(id);
      renderPackingTools();
      return;
    }
    if (trashSelectAll) {
      const visibleIds = (packingToolsData?.trash || []).map((row) => String(row.id));
      const allSelected = visibleIds.length > 0 && visibleIds.every((id) => packingTrashSelection.has(id));
      visibleIds.forEach((id) => allSelected ? packingTrashSelection.delete(id) : packingTrashSelection.add(id));
      renderPackingTools();
      return;
    }
    if (trashClear) {
      packingTrashSelection.clear();
      renderPackingTools();
      return;
    }
    if (trashBulk) {
      if (packingTrashBulkInFlight || packingTrashSelection.size === 0) return;
      const ids = [...packingTrashSelection];
      const operation = trashBulk.dataset.trashBulk;
      if (operation === 'delete' && !await window.PortalNotice.confirm(`Permanently delete ${ids.length} selected item${ids.length === 1 ? '' : 's'}? This cannot be undone.`)) return;
      packingTrashBulkInFlight = true;
      document.querySelectorAll('[data-trash-bulk], [data-trash-clear-selection], [data-trash-select], [data-trash-select-all]').forEach((control) => { control.disabled = true; });
      trashBulk.classList.add('is-processing');
      try {
        const result = await post(operation === 'restore' ? 'trash_bulk_restore' : 'trash_bulk_delete_forever', { task_ids: ids.join(',') });
        packingTrashSelection.clear();
        await Promise.all([loadPackingTools(), refresh()]);
        setCount(result.message || `${ids.length} packing items updated.`);
      } catch (error) {
        const target = document.querySelector('[data-trash-bulk-error]');
        if (target) target.textContent = error.message || 'The bulk action could not be completed.';
      } finally {
        packingTrashBulkInFlight = false;
        trashBulk.classList.remove('is-processing');
        document.querySelectorAll('[data-trash-bulk], [data-trash-clear-selection], [data-trash-select], [data-trash-select-all]').forEach((control) => { control.disabled = false; });
      }
      return;
    }
    if (restoreTrash || restoreArchived) {
      if (restoreTrash?.classList.contains('is-processing')) return;
      restoreTrash?.classList.add('is-processing');
      try {
        await post(restoreTrash ? 'trash_restore' : 'archive_restore', { task_id: (restoreTrash || restoreArchived).getAttribute(restoreTrash ? 'data-restore-packing-item' : 'data-restore-archived-item') });
        await Promise.all([loadPackingTools(), refresh()]);
        setCount('Packing item restored.');
      } finally {
        restoreTrash?.classList.remove('is-processing');
      }
      return;
    }
    if (deleteForever) {
      if (deleteForever.classList.contains('is-processing')) return;
      const confirmation = window.prompt('Permanently delete this packing item? This cannot be undone. Type DELETE to continue.');
      if (confirmation !== 'DELETE') return;
      deleteForever.classList.add('is-processing');
      try {
        await post('trash_delete_forever', { task_id: deleteForever.dataset.deletePackingItemPermanently });
        await loadPackingTools();
        setCount('Packing item permanently deleted.');
      } finally {
        deleteForever.classList.remove('is-processing');
      }
      return;
    }
    if (toolsBulk) {
      await runPackingBulkAction(toolsBulk.dataset.toolsBulk);
      await loadPackingTools();
      return;
    }
    const summarySegment = event.target.closest('.packing-summary-segment');
    if (summarySegment) {
      event.preventDefault();
      event.stopPropagation();
      summarySegment.classList.remove('is-active');
      void summarySegment.offsetWidth;
      summarySegment.classList.add('is-active');
      showPackingSummaryTooltip(summarySegment);
      window.setTimeout(() => summarySegment.classList.remove('is-active'), 300);
      return;
    }
    const openCreate = event.target.closest('[data-open-packing-create]');
    const openInvoice = event.target.closest('[data-open-invoice]');
    const openMultiPacking = event.target.closest('[data-open-multi-packing]');
    const closeModal = event.target.closest('[data-close-modal]');
    const rowSelect = event.target.closest('[data-packing-row-select]');
    const rowCheckboxButton = event.target.closest('[data-packing-row-checkbox]');
    const selectAllButton = event.target.closest('[data-packing-select-all]');
    const label = event.target.closest('[data-packing-label][data-task-id]');
    const labelChoice = event.target.closest('[data-packing-label-value]');
    const personTrigger = event.target.closest('[data-packing-person-trigger]');
    const personOption = event.target.closest('[data-packing-person-option]');
    const editPackingPeople = event.target.closest('[data-edit-packing-people]');
    const check = event.target.closest('[data-packing-check]');
    const websiteCheck = event.target.closest('[data-packing-website-toggle]');
    const panelWebsite = event.target.closest('[data-packing-panel-website]');
    const panelButton = event.target.closest('[data-packing-open-panel]');
    const panelClose = event.target.closest('[data-packing-panel-close]');
    const saveWorkloadOverride = event.target.closest('[data-save-workload-override]');
    const tab = event.target.closest('[data-packing-panel-tab]');
    const saveNotes = event.target.closest('[data-packing-save-notes]');
    const expandNote = event.target.closest('[data-packing-expand-note]');
    const collapse = event.target.closest('[data-packing-collapse]');
    const exportButton = event.target.closest('[data-packing-export]');
    const resetColumns = event.target.closest('[data-reset-packing-columns]');
    const undo = event.target.closest('[data-packing-undo]');
    const refreshButton = event.target.closest('[data-packing-refresh]');
    const importPrevious = event.target.closest('[data-import-previous-packing]');
    const findDuplicates = event.target.closest('[data-find-packing-duplicates]');
    const extractInvoice = event.target.closest('[data-extract-invoice]');
    const selectInvoiceFile = event.target.closest('[data-select-invoice-file]');
    const removeInvoiceFile = event.target.closest('[data-remove-invoice-file]');
    const addDraftRow = event.target.closest('[data-add-draft-row]');
    const redistributeDraft = event.target.closest('[data-redistribute-draft]');
    if (packingDraftMode === 'manual' && event.target.closest('[data-manual-back]')) {
      event.preventDefault(); manualWizardStep = Math.max(1, manualWizardStep - 1); renderManualWizard(); setInvoiceStatus(manualWizardStep === 1 ? 'Edit quantities and notes, then continue.' : 'Review each packer assignment, then continue.'); return;
    }
    if (packingDraftMode === 'manual' && event.target.closest('[data-confirm-quantities-create]') && manualWizardStep < 3) {
      event.preventDefault(); advanceManualWizard(); return;
    }
    const reviewDistributionButton = event.target.closest('[data-confirm-quantities-create]');
    const resetAutoDistribution = event.target.closest('[data-reset-auto-distribution]');
    const splitDraftRowButton = event.target.closest('[data-split-draft-row]');
    const removeDraftRow = event.target.closest('[data-remove-draft-row]');
    const confirmQuantityRow = event.target.closest('[data-confirm-quantity-row]');
    const confirmAllValid = event.target.closest('[data-confirm-all-valid]');
    const togglePackBuilder = event.target.closest('[data-toggle-pack-builder]');
    const addPackPart = event.target.closest('[data-add-pack-part]');
    const removePackPart = event.target.closest('[data-remove-pack-part]');
    const leaveAsBulk = event.target.closest('[data-leave-as-bulk]');
    const themeToggle = event.target.closest('[data-theme-toggle]');
    const bulkAction = event.target.closest('[data-packing-bulk-action]');
    const addColumn = event.target.closest('[data-add-packing-column]');
    const colClose = event.target.closest('[data-packing-col-close]');
    const colOverlay = event.target.closest('#packing-column-overlay');
    const colType = event.target.closest('[data-packing-col-type]');
    const colBack = event.target.closest('[data-packing-col-back]');
    const colCreate = event.target.closest('[data-packing-col-create]');
    const editPackingLabels = event.target.closest('[data-packing-edit-labels]');
    const addPackingLabel = event.target.closest('[data-add-packing-label-row]');
    const savePackingLabel = event.target.closest('[data-save-packing-labels]');
    const removePackingLabel = event.target.closest('[data-remove-packing-label-row]');
    const autoPackingLabels = event.target.closest('[data-packing-auto-labels]');
    const closePriorityEditor = event.target.closest('[data-close-priority-label-editor]');
    const closeStatusEditor = event.target.closest('[data-close-status-label-editor]');

    try {
      if (editPackingLabels) {
        openPackingLabelEditor(editPackingLabels.dataset.packingEditLabels, editPackingLabels.dataset.packingEditTask || '');
        return;
      }

      if (addPackingLabel) {
        addPackingLabelRow(addPackingLabel.dataset.addPackingLabelRow);
        return;
      }

      if (removePackingLabel) {
        const editorRoot = removePackingLabel.closest('[data-priority-label-editor],[data-packing-status-label-editor]') || labelMenu;
        const rows = editorRoot?.querySelectorAll('[data-packing-label-editor-row]');
        if (rows && rows.length > 1) removePackingLabel.closest('[data-packing-label-editor-row]')?.remove();
        if (editorRoot?.matches('[data-priority-label-editor]')) requestAnimationFrame(positionPriorityPopup);
        if (editorRoot?.matches('[data-packing-status-label-editor]')) requestAnimationFrame(positionStatusPopup);
        return;
      }

      if (closeStatusEditor) { renderStatusOptions(); positionStatusPopup(); return; }

      if (savePackingLabel) {
        if (savePackingLabel.disabled) return;
        savePackingLabel.disabled = true;
        savePackingLabel.classList.add('is-saving');
        const originalText = savePackingLabel.textContent;
        savePackingLabel.textContent = 'Applying…';
        try {
          await savePackingLabelEditor(savePackingLabel.dataset.savePackingLabels);
        } finally {
          savePackingLabel.disabled = false;
          savePackingLabel.classList.remove('is-saving');
          savePackingLabel.textContent = originalText;
        }
        return;
      }

      if (autoPackingLabels) {
        setCount('Auto-assign labels uses the current packing rules. Choose a row label to update items.');
        return;
      }

      if (bulkAction) {
        await runPackingBulkAction(bulkAction.dataset.packingBulkAction);
        return;
      }

      if (addColumn) {
        openColumnModal();
        return;
      }

      if (colClose || colOverlay) {
        closeColumnModal();
        return;
      }

      if (colType) {
        const modal = document.getElementById('packing-column-modal');
        modal.dataset.selectedType = colType.dataset.packingColType;
        modal.querySelectorAll('.col-type-card').forEach((card) => card.classList.remove('selected'));
        colType.classList.add('selected');
        modal.querySelector('[data-packing-col-name-step]').hidden = false;
        modal.querySelector('[data-packing-col-name]').focus();
        return;
      }

      if (colBack) {
        const modal = document.getElementById('packing-column-modal');
        modal.dataset.selectedType = '';
        modal.querySelector('[data-packing-col-name-step]').hidden = true;
        modal.querySelectorAll('.col-type-card').forEach((card) => card.classList.remove('selected'));
        return;
      }

      if (colCreate) {
        const modal = document.getElementById('packing-column-modal');
        const type = modal?.dataset.selectedType || '';
        const name = modal?.querySelector('[data-packing-col-name]')?.value.trim() || '';
        if (!type || !name) return;
        await saveCustomColumn(name, type);
        closeColumnModal();
        return;
      }

      const step = event.target.closest('[data-invoice-step]');
      if (step && step.getAttribute('aria-disabled') !== 'true') {
        const target = step.dataset.invoiceStep;
        setInvoiceStep(target || 'upload');
        const focusMap = {
          upload: '[name="invoice_file"]',
          extract: '[data-extract-invoice]',
          review: '[data-invoice-draft-body] input',
          assign: '[data-redistribute-draft]',
          create: '[data-invoice-draft-form] [type="submit"]'
        };
        const focusTarget = invoiceModal?.querySelector(focusMap[target] || '');
        focusTarget?.focus?.();
        return;
      }

      if (openCreate) { event.preventDefault(); event.stopPropagation(); lastPackingModalTrigger = openCreate; createModal.hidden = false; return; }
      if (openMultiPacking) {
        event.preventDefault();
        event.stopPropagation();
        createModal.hidden = true;
        if (packingDraftMode !== 'manual') {
          saveInvoiceCorrectionDraft();
          invoiceDraftRows = manualDraftRows.map((row) => ({ ...row }));
          invoiceImportId = '';
        }
        setPackingDraftMode('manual');
        invoiceModal.hidden = false;
        if (!invoiceDraftRows.length) {
          invoiceDraftRows.push({ item_name: '', received_weight: '', unit: '', quantity_purchased: 1, quantity_planned: '', priority: invoicePriority?.value || 'medium', assigned_employee_id: '', assigned_name: '', assignment_source: 'auto', quantity_confirmed: false, pack_parts: [] });
        }
        renderInvoiceDraft();
        setInvoiceStep('review');
        invoiceModal.querySelector('[data-draft-field="item_name"]')?.focus();
        return;
      }
      if (openInvoice) {
        if (packingDraftMode === 'manual') {
          manualDraftRows = invoiceDraftRows.map((row) => ({ ...row }));
          invoiceDraftRows = [];
        }
        setPackingDraftMode('invoice');
        restoreInvoiceCorrectionDraft();
        invoiceModal.hidden = false;
        if (invoiceDraftRows.length) renderInvoiceDraft();
        setInvoiceStep(invoiceDraftRows.length ? 'review' : 'upload');
        return;
      }
      if (closeModal) {
        clearPackingUploadDraft();
        createModal?.querySelector('form')?.reset();
        createModal.hidden = true;
        invoiceModal.hidden = true;
        lastPackingModalTrigger?.focus({ preventScroll: true });
        lastPackingModalTrigger = null;
        return;
      }
      if (resetColumns) {
        localStorage.removeItem(packingColumnStorageKey());
        columnWidths = {};
        render();
        setCount('Column widths reset.');
        return;
      }
      if (exportButton) { exportCsv(); return; }
      if (undo) { await undoLast(); return; }
      if (refreshButton) { await refresh(); return; }
      if (selectInvoiceFile) {
        invoiceModal?.querySelector('[name="invoice_file"]')?.click();
        return;
      }

      if (closePriorityEditor) {
        renderPriorityOptions();
        requestAnimationFrame(positionPriorityPopup);
        return;
      }
      if (removeInvoiceFile) {
        const input = invoiceModal?.querySelector('[name="invoice_file"]');
        if (input) input.value = '';
        const name = invoiceModal?.querySelector('[data-invoice-file-name]');
        if (name) name.textContent = 'No PDF selected';
        removeInvoiceFile.hidden = true;
        return;
      }
      if (extractInvoice) {
        const form = extractInvoice.closest('[data-invoice-draft-form]');
        if (form) await extractInvoiceDraft(form);
        return;
      }
      if (addDraftRow) {
        invoiceDraftRows.push({ item_name: '', received_weight: '', unit: '', quantity_purchased: 1, quantity_planned: '', priority: invoicePriority?.value || 'medium', assigned_employee_id: '', assigned_name: '', assignment_source: 'auto', quantity_confirmed: false, pack_parts: [] });
        const result = assignDraftRows();
        renderInvoiceDraft();
        const newRow = invoiceDraftBody?.querySelector('tr:last-child');
        newRow?.classList.add('is-new');
        newRow?.querySelector('[data-draft-field="item_name"]')?.focus();
        setInvoiceStatus(result.message || 'Review the new row, enter quantity-to-pack, then confirm. Use Redistribute Packers after edits.');
        return;
      }
      if (redistributeDraft) {
        await runRedistributeDraft(redistributeDraft);
        redistributeDraft.classList.remove('is-loading');
        redistributeDraft.disabled = false;
        return;
      }
      if (reviewDistributionButton && reviewDistributionButton.type === 'button') {
        // Cancel this click's default action BEFORE changing the button to submit.
        // Otherwise the browser submits immediately after opening the review.
        event.preventDefault();
        event.stopPropagation();
        openDistributionReview();
        return;
      }
      if (resetAutoDistribution) {
        if(packingDraftMode==='invoice' && distributionReviewOpen){monthlyReview=null;await openDistributionReview();return;}
        invoiceDraftRows.forEach((row) => { row.assigned_employee_id = ''; row.assigned_name = ''; row.assignment_source = 'auto'; });
        if (autoDistributionSnapshot.length === invoiceDraftRows.length && autoDistributionSnapshot.every((id) => packers.some((packer) => String(packer.id) === id))) {
          invoiceDraftRows.forEach((row, index) => { row.assigned_employee_id = autoDistributionSnapshot[index]; row.assigned_name = packers.find((packer) => String(packer.id) === autoDistributionSnapshot[index])?.full_name || ''; });
        } else {
          redistributeDraftRows();
          autoDistributionSnapshot = invoiceDraftRows.map((row) => String(row.assigned_employee_id || ''));
        }
        renderInvoiceDraft();
        setInvoiceStatus('Original automatic packer distribution restored. Review before creating.');
        return;
      }
      if (togglePackBuilder) {
        const row = invoiceDraftRows[Number(togglePackBuilder.dataset.togglePackBuilder)];
        if (row) { row.builder_open = !row.builder_open; if (!row.pack_parts?.length) row.pack_parts = quantityPlanParts(row.quantity_planned || ''); renderInvoiceDraft(); }
        return;
      }
      if (addPackPart) {
        const index = Number(addPackPart.dataset.addPackPart); const row = invoiceDraftRows[index];
        if (row) { row.pack_parts = Array.isArray(row.pack_parts) ? row.pack_parts : []; row.builder_open = true; row.pack_parts.push({ amount: row.unit === 'units' ? 1 : 100, unit: row.unit === 'L' || row.unit === 'ml' ? 'ml' : row.unit === 'units' ? 'units' : 'g', count: 1 }); row.quantity_planned = quantityPlanFromParts(row.pack_parts); renderInvoiceDraft(); }
        return;
      }
      if (removePackPart) {
        const index = Number(removePackPart.dataset.rowIndex); const row = invoiceDraftRows[index];
        if (row?.pack_parts) { row.pack_parts.splice(Number(removePackPart.dataset.removePackPart), 1); row.quantity_planned = quantityPlanFromParts(row.pack_parts); renderInvoiceDraft(); }
        return;
      }
      if (leaveAsBulk) {
        const index = Number(leaveAsBulk.dataset.leaveAsBulk); const row = invoiceDraftRows[index]; const accounting = row ? quantityAccounting(row) : null;
        if (row && accounting?.difference > 0) { row.bulk_remainder = Number((accounting.difference / (parsePackUnit(row.unit)?.factor || 1)).toFixed(3)); renderInvoiceDraft(); }
        return;
      }
      if (confirmQuantityRow) {
        const row = invoiceDraftRows[Number(confirmQuantityRow.dataset.confirmQuantityRow)];
        if (row && receivedQuantityState(row).valid) { row.quantity_confirmed = true; row.assignment_stale = false; renderInvoiceDraft(); if (invoiceAutoRedistribute) await completeQuantityReview(); }
        return;
      }
      if (confirmAllValid) {
        invoiceDraftRows.forEach((row) => { if (receivedQuantityState(row).valid) { row.quantity_confirmed = true; row.assignment_stale = false; } });
        renderInvoiceDraft();
        if (invoiceAutoRedistribute) await completeQuantityReview();
        return;
      }
      if (splitDraftRowButton) {
        splitDraftRow(Number(splitDraftRowButton.dataset.splitDraftRow));
        return;
      }
      if (removeDraftRow) {
        invoiceDraftRows.splice(Number(removeDraftRow.dataset.removeDraftRow), 1);
        const result = redistributeDraftRows();
        renderInvoiceDraft();
        setInvoiceStatus(result.message || 'Draft row removed and packers redistributed.');
        return;
      }
      if (importPrevious) {
        try {
          importPrevious.classList.add('is-loading');
          await post('import_previous');
          await refresh();
        } finally {
          importPrevious.classList.remove('is-loading');
        }
        return;
      }
      if (findDuplicates) {
        await findPackingDuplicates(findDuplicates);
        return;
      }
      if (themeToggle) {
        const next = page.dataset.boardTheme === 'dark' ? 'light' : 'dark';
        page.dataset.boardTheme = next;
        localStorage.setItem('hambelelaPackingTheme', next);
        return;
      }
      if (rowCheckboxButton) {
        const id = String(rowCheckboxButton.dataset.packingRowCheckbox);
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
        updateSelection();
        return;
      }
      if (selectAllButton) {
        const group = selectAllButton.closest('[data-packing-month-group]');
        const ids = group
          ? [...group.querySelectorAll('[data-packing-row-select]')].map((input) => String(input.dataset.packingRowSelect))
          : visibleTasks().map((task) => String(task.id));
        const shouldSelectAll = selectAllButton.getAttribute('aria-checked') !== 'true';
        if (shouldSelectAll) ids.forEach((id) => selected.add(id));
        else ids.forEach((id) => selected.delete(id));
        updateSelection();
        return;
      }
      if (rowSelect) {
        const id = String(rowSelect.dataset.packingRowSelect);
        if (rowSelect.checked) selected.add(id);
        else selected.delete(id);
        updateSelection();
        return;
      }
      if (personTrigger) {
        event.preventDefault();
        event.stopPropagation();
        openPersonPopup(personTrigger, personTrigger.dataset.taskId);
        return;
      }
      if (personOption) {
        event.preventDefault();
        event.stopPropagation();
        const taskId = personPopupTaskId;
        const ids = selectedIdsFor(taskId);
        const employeeId = String(personOption.dataset.employeeId || '');
        const sourceTrigger = personPopupTrigger;
        const scrollState = labelInteractionScrollState || capturePackingScrollState(sourceTrigger);
        sourceTrigger?.closest('.packing-person-component')?.classList.add('is-saving');
        try {
          await updateTasksField(ids, 'assigned_employee_id', employeeId);
          ids.forEach((id) => {
            const task = tasks.find((item) => String(item.id) === String(id));
            const component = document.querySelector(`[data-packing-person-component][data-item-id="${CSS.escape(String(id))}"]`);
            if (task && component) component.outerHTML = renderPerson(task);
          });
          updateMetrics(visibleTasks());
          setCount(ids.length > 1 ? `${ids.length} packing assignments updated.` : 'Packing assignment updated.');
          closePersonPopup();
          restorePackingScrollState(scrollState, document.querySelector(`[data-packing-person-trigger][data-task-id="${CSS.escape(String(taskId))}"]`));
          labelInteractionScrollState = null;
        } catch (error) {
          sourceTrigger?.closest('.packing-person-component')?.classList.remove('is-saving');
          setCount(error.message || 'Unable to update Packing assignment.');
        }
        return;
      }
      if (editPackingPeople) {
        event.preventDefault();
        event.stopPropagation();
        if (currentUser.can_manage_people && currentUser.employee_accounts_url) {
          window.location.href = currentUser.employee_accounts_url;
        }
        return;
      }
      if (label) { openLabel(label, label.dataset.taskId, label.dataset.packingLabel); return; }
      if (labelChoice) {
        const ids = selectedIdsFor(labelChoice.dataset.packingLabelTask);
        const field = labelChoice.dataset.packingLabelField;
        const nextValue = labelChoice.dataset.packingLabelValue;
        const completedIds = field === 'packing_status' && packingStatusIsCompleted(nextValue)
          ? ids.filter((id) => !packingStatusIsCompleted(tasks.find((task) => String(task.id) === String(id))?.packing_status))
          : [];
        const sourceTrigger = document.querySelector(`[data-packing-label="${CSS.escape(field)}"][data-task-id="${CSS.escape(String(ids[0] || ''))}"]`);
        const scrollState = labelInteractionScrollState || capturePackingScrollState(sourceTrigger);
        const sourceComponent = sourceTrigger?.closest(field === 'priority' ? '.packing-priority-component' : '.packing-status-component');
        sourceComponent?.classList.add('is-saving');
        await updateTasksField(ids, field, nextValue);
        if (field === 'packing_status') {
          updateDateCompletedCells(ids);
          updateMetrics(visibleTasks());
        }
        if (field === 'priority' && ids.length === 1) {
          const taskId = ids[0];
          const component = document.querySelector(`.packing-priority-trigger[data-task-id="${CSS.escape(taskId)}"]`)?.closest('.packing-priority-component');
          const savedTask = tasks.find((task) => String(task.id) === String(taskId));
          if (component && savedTask) {
            component.dataset.priority = normalize(savedTask.priority).replace(/_/g, '-');
            component.dataset.priorityKey = normalize(savedTask.priority).replace(/_/g, '-');
            const savedDefinition = priorityDefinition(savedTask.priority);
            const savedColour = labelColor(labelOptionsFor('priority'), savedTask.priority);
            component.style.setProperty('--priority-colour', savedColour);
            component.style.setProperty('--priority-text-colour', savedDefinition?.[3] || readablePriorityTextColour(savedColour));
            const triggerLabel = component.querySelector('.packing-priority-trigger-label');
            if (triggerLabel) triggerLabel.textContent = labelText(labelOptionsFor('priority'), savedTask.priority);
          }
          updatePrioritySummaryForTask(taskId);
          closeLabel();
          sourceComponent?.classList.remove('is-saving');
          restorePackingScrollState(scrollState, sourceTrigger);
          labelInteractionScrollState = null;
          return;
        }
        if (field === 'packing_status') {
          ids.forEach((id) => {
            const savedTask = tasks.find((task) => String(task.id) === String(id));
            const components = document.querySelectorAll(`[data-packing-status-cell][data-item-id="${CSS.escape(String(id))}"]`);
            if (!components.length || !savedTask) return;
            const statusKey = normalize(savedTask.packing_status).replace(/_/g, '-');
            const definition = findOption(statuses, savedTask.packing_status);
            components.forEach((component) => {
              component.dataset.status = statusKey;
              component.dataset.statusKey = normalize(savedTask.packing_status);
              const label = component.querySelector('.packing-status-trigger-label');
              if (label) label.textContent = labelText(statuses, savedTask.packing_status);
              if (definition) {
                component.style.setProperty('--status-colour', itemColor(definition));
                component.style.setProperty('--status-text-colour', definition[3] || readablePriorityTextColour(itemColor(definition)));
              }
            });
            const tableComponent = [...components].find((component) => component.closest('.packing-date-group'));
            if (tableComponent) updatePackingStatusSummaryForComponent(tableComponent);
          });
          closeLabel();
          sourceComponent?.classList.remove('is-saving');
          restorePackingScrollState(scrollState, sourceTrigger);
          labelInteractionScrollState = null;
          completedIds.forEach((id) => playPackingStatusConfetti(document.querySelector(`[data-packing-status-cell][data-item-id="${CSS.escape(String(id))}"]`)));
          return;
        }
        closeLabel();
        render();
        if (currentTask && ids.includes(String(currentTask.id)) && panel.classList.contains('open')) openPanel(currentTask.id);
        completedIds.forEach((id) => playPackingStatusConfetti(document.querySelector(`[data-packing-status-cell][data-item-id="${CSS.escape(String(id))}"]`)));
        return;
      }
      if (websiteCheck) {
        event.preventDefault();
        event.stopPropagation();
        if (websiteCheck.dataset.locked === '1' || websiteCheck.dataset.saving === 'true') return;
        const itemId = String(websiteCheck.dataset.packingItemId || '');
        const previousChecked = websiteCheck.getAttribute('aria-pressed') === 'true';
        if (!itemId) return;
        const nextChecked = !previousChecked;
        websiteCheck.dataset.saving = 'true';
        websiteCheck.classList.add('is-saving');
        websiteCheck.dataset.checked = nextChecked ? 'true' : 'false';
        websiteCheck.setAttribute('aria-pressed', nextChecked ? 'true' : 'false');
        websiteCheck.setAttribute('aria-label', nextChecked ? 'Website Complete' : 'Mark Website Complete');
        updatePackingWebsiteSummaryForButton(websiteCheck);
        try {
          const result = await updateTasksField([itemId], 'packing_website_confirmed', nextChecked ? '1' : '0');
          const task = tasks.find((item) => String(item.id) === itemId);
          if (task) task.packing_website_confirmed = nextChecked ? 1 : 0;
          if (nextChecked) {
            websiteCheck.classList.add('is-confirmed');
            window.setTimeout(() => websiteCheck.classList.remove('is-confirmed'), 320);
          }
          if (currentTask && String(currentTask.id) === itemId && panel.classList.contains('open')) openPanel(itemId);
          updateMetrics();
          setCount(result.message || (nextChecked ? 'Website Complete confirmed.' : 'Website Complete cleared.'));
        } catch (error) {
          websiteCheck.dataset.checked = previousChecked ? 'true' : 'false';
          websiteCheck.setAttribute('aria-pressed', previousChecked ? 'true' : 'false');
          websiteCheck.setAttribute('aria-label', previousChecked ? 'Website Complete' : 'Mark Website Complete');
          updatePackingWebsiteSummaryForButton(websiteCheck);
          setCount(error.message || 'Unable to update website status.');
        } finally {
          websiteCheck.dataset.saving = 'false';
          websiteCheck.classList.remove('is-saving');
          websiteCheck.focus({ preventScroll: true });
        }
        return;
      }
      if (check) {
        const ids = selectedIdsFor(check.dataset.taskId);
        const scrollState = capturePackingScrollState(check);
        await updateTasksField(ids, check.dataset.packingCheck, check.checked ? '1' : '0');
        restorePackingScrollState(scrollState, check);
        return;
      }
      if (panelWebsite && currentTask && currentUser.can_confirm_front_website) {
        const previousChecked = Boolean(currentTask.frontdesk_website?.updated);
        if (previousChecked || !panelWebsite.checked) {
          panelWebsite.checked = previousChecked;
          return;
        }
        const control = panelWebsite.closest('[data-packing-website-control]');
        panelWebsite.disabled = true;
        control?.classList.add('is-saving');
        try {
          const result = await post('confirm_frontdesk_website_update', { task_id: String(currentTask.id) });
          const confirmation = result.data || {};
          currentTask.frontdesk_website = {
            updated: true,
            updated_at: confirmation.frontdesk_website_updated_at,
            updated_by: confirmation.frontdesk_website_updated_by || null,
            locked: true,
          };
          renderWebsiteConfirmation(currentTask);
          setCount(result.message || 'Front Desk website update confirmed.');
        } catch (error) {
          panelWebsite.checked = previousChecked;
          panelWebsite.disabled = false;
          setCount(error.message || 'Unable to update the website confirmation.');
        } finally {
          control?.classList.remove('is-saving');
        }
        return;
      }
      if (panelButton) { openPanel(panelButton.dataset.packingOpenPanel); return; }
      const saveInstructions = event.target.closest('[data-save-packing-instructions]');
      if (saveInstructions && currentTask) {
        const holder=saveInstructions.closest('[data-packing-instructions]'), message=holder.querySelector('[data-instructions-message]');
        if(saveInstructions.disabled)return;saveInstructions.disabled=true;message.textContent='Saving…';
        const fields={task_id:currentTask.id,csrf_token:config.filesCsrf};holder.querySelectorAll('[data-instruction-field]').forEach(input=>{fields[input.dataset.instructionField]=input.value;});
        try{const result=await post('save_packing_instructions',fields);currentTask.notes=result.notes;const task=tasks.find(row=>String(row.id)===String(currentTask.id));if(task)task.notes=result.notes;message.textContent='Instructions saved.';}catch(error){message.textContent=error.message;}finally{saveInstructions.disabled=false;}return;
      }
      if (saveWorkloadOverride && currentTask) {
        const holder = saveWorkloadOverride.closest('[data-packing-workload-override]');
        const points = holder?.querySelector('[data-workload-override-points]')?.value ?? '';
        const reason = String(holder?.querySelector('[data-workload-override-reason]')?.value || '').trim();
        const errorNode = holder?.querySelector('[data-workload-override-error]');
        if (!reason) { if (errorNode) errorNode.textContent = 'Enter a reason for this override.'; return; }
        saveWorkloadOverride.disabled = true;
        if (errorNode) errorNode.textContent = '';
        try {
          const result = await post('save_workload_override', { task_id: String(currentTask.id), points, reason });
          Object.assign(currentTask, result.data || {});
          const task = tasks.find((row) => String(row.id) === String(currentTask.id));
          if (task) Object.assign(task, result.data || {});
          setCount(result.message || 'Workload override saved.');
          openPanel(currentTask.id, 'details');
        } catch (error) {
          if (errorNode) errorNode.textContent = error.message || 'Unable to save the workload override.';
        } finally {
          saveWorkloadOverride.disabled = false;
        }
        return;
      }
      const packingInfoCard = event.target.closest('[data-packing-info-field]');
      if (packingInfoCard) {
        if (event.target.closest('[data-packing-info-cancel]')) { openPanel(currentTask.id); return; }
        if (event.target.closest('[data-packing-info-save]')) { await savePackingInfoCard(packingInfoCard); return; }
        if (!event.target.closest('[data-packing-info-input]')) beginPackingInfoEdit(packingInfoCard);
        return;
      }
      if (panelClose || event.target === backdrop) { closePanel(); return; }
      if (tab) {
        document.querySelectorAll('[data-packing-panel-tab]').forEach((button) => { button.classList.remove('active', 'is-active'); button.setAttribute('aria-selected', 'false'); });
        document.querySelectorAll('[data-packing-panel-name]').forEach((section) => section.classList.remove('active'));
        tab.classList.add('active', 'is-active');
        tab.setAttribute('aria-selected', 'true');
        document.querySelector(`[data-packing-panel-name="${tab.dataset.packingPanelTab}"]`)?.classList.add('active');
        if (currentTask && currentUser.can_view_front_website) renderWebsiteConfirmation(currentTask);
        if (currentTask && tab.dataset.packingPanelTab === 'details') markPackingItemUpdatesRead(currentTask.id, ['note_added']);
        if (currentTask && tab.dataset.packingPanelTab === 'files') markPackingItemUpdatesRead(currentTask.id, ['file_uploaded']);
        return;
      }
      if (saveNotes && currentTask) {
        const scrollState = capturePackingScrollState(saveNotes);
        await updateTasksField([String(currentTask.id)], 'notes', panelNotes.value);
        saveNotes.textContent = 'Saved';
        restorePackingScrollState(scrollState, saveNotes);
        window.setTimeout(() => { saveNotes.textContent = 'Save notes'; }, 1200);
        return;
      }
      if (expandNote) { expandNote.closest('.notes-cell')?.classList.toggle('is-expanded'); return; }
      if (collapse) {
        document.querySelectorAll('[data-packing-summary-bar]').forEach(hidePackingSummaryTooltip);
        const group = collapse.closest('.packing-date-group');
        if (group) {
          const isCollapsed = group.classList.toggle('is-collapsed');
          const content = group.querySelector('[data-packing-month-content]');
          if (content) content.hidden = isCollapsed;
          const monthLabel = group.querySelector('.packing-month-open-title')?.textContent?.trim() || 'month';
          group.querySelectorAll('[data-packing-collapse]').forEach((control) => {
            control.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
            control.setAttribute('aria-label', `${isCollapsed ? 'Expand' : 'Collapse'} ${monthLabel}`);
          });
          const groupKey = group.dataset.monthKey || group.dataset.groupKey || 'month';
          sessionStorage.setItem(`packing_month_collapsed_${groupKey}`, String(isCollapsed));
          return;
        }

        const row = collapse.closest('tr');
        if (row) {
          row.classList.toggle('collapsed');
          let next = row.nextElementSibling;
          while (next && !next.classList.contains('group-row')) {
            next.hidden = row.classList.contains('collapsed');
            next = next.nextElementSibling;
          }
        }
        return;
      }
    } catch (error) {
        setCount(error.message || 'Packing list action failed.');
    }
  });

  document.addEventListener('change', async (event) => {
    const invoiceFile = event.target.closest('[name="invoice_file"]');
    if (invoiceFile) {
      const file = invoiceFile.files?.[0];
      const name = invoiceModal?.querySelector('[data-invoice-file-name]');
      const remove = invoiceModal?.querySelector('[data-remove-invoice-file]');
      if (name) name.textContent = file ? `${file.name} · ${(file.size / 1048576).toFixed(2)} MB` : 'No PDF selected';
      if (remove) remove.hidden = !file;
      setInvoiceStep('upload');
    }
    const packingDate = event.target.closest('[data-packing-date-value]');
    if (packingDate) {
      try {
        await updateTasksField([String(packingDate.dataset.taskId)], packingDate.dataset.packingDateValue, packingDate.value);
        const task = tasks.find((item) => String(item.id) === String(packingDate.dataset.taskId));
        if (task) task[packingDate.dataset.packingDateValue] = packingDate.value;
        if (currentTask && String(currentTask.id) === String(packingDate.dataset.taskId) && panel.classList.contains('open')) openPanel(currentTask.id);
        setCount('Packing date updated.');
      } catch (error) {
        setCount(error.message || 'Unable to save packing date.');
        await refresh();
      }
      return;
    }
    const filter = event.target.closest('[data-packing-filter]');
    if (filter) {
      state.page = 1;
      if (filter.dataset.packingFilter === 'website') state.website = filter.value;
      if (filter.dataset.packingFilter === 'sort') state.sort = filter.value;
      if (filter.dataset.packingFilter === 'priority') state.priority = filter.value;
      if (filter.dataset.packingFilter === 'status') state.status = filter.value;
      if (filter.dataset.packingFilter === 'person') state.person = filter.value;
      render();
    }
    if (event.target.closest('[data-packing-group-select]')) {
      state.page = 1;
      state.groupBy = event.target.value || 'month';
      render();
    }
    if (event.target.closest('[data-packing-date]')) {
      state.page = 1;
      state.date = event.target.value || '';
      render();
    }
    if (event.target.closest('[data-invoice-priority]')) {
      applyInvoicePriorityToDraftRows(event.target.value || 'medium');
      renderInvoiceDraft();
      setInvoiceStatus('Priority updated for draft rows.');
    }
    const reviewPacker = event.target.closest('[data-review-packer]');
    if (reviewPacker) {
      const row = invoiceDraftRows[Number(reviewPacker.dataset.reviewPacker)];
      const packer = packers.find((item) => String(item.id) === String(reviewPacker.value));
      if (!row) return;
      row.assigned_employee_id = packer ? String(packer.id) : '';
      row.assigned_name = packer?.full_name || '';
      row.assignment_source = 'manual';
      renderDistributionReview();
      if (packingDraftMode === 'manual') updateManualWizardFooter();
      renderDraftWorkloadSummary();
      saveInvoiceCorrectionDraft();
      setInvoiceStatus(packer ? `${row.item_name || 'Item'} will be assigned to ${packer.full_name}.` : 'Choose an active employee eligible for Packing.');
      return;
    }
    const draftField = event.target.closest('[data-draft-field]');
    if (draftField) {
      const row = invoiceDraftRows[Number(draftField.closest('tr')?.dataset.draftIndex || 0)];
      if (row) {
        const fieldName = draftField.dataset.draftField;
        if (packingDraftMode === 'manual') {
          row[fieldName] = draftField.value;
          if (['received_weight','unit'].includes(fieldName)) row.quantity_confirmed = false;
          if (fieldName === 'quantity_planned') row.pack_parts = quantityPlanParts(row.quantity_planned || '');
          row.workload = draftWorkload(row);
          // A text field's change fires during blur, before the next button's
          // click. Replacing the table here destroys that button and loses the
          // click (unit menu, Add item, Continue). Keep text controls in place.
          if (draftField.tagName === 'SELECT') renderManualWizard();
          else updateDraftWorkloadCell(draftField, row);
          return;
        }

        row[fieldName] = draftField.value;
        if (['received_weight', 'unit'].includes(fieldName)) {
          row.quantity_confirmed = false;
          row.assignment_stale = true;
        }
        if (fieldName === 'assigned_employee_id') {
          const packer = packers.find((item) => String(item.id) === String(draftField.value));
          row.assigned_name = packer?.full_name || '';
          row.assignment_source = draftField.value ? 'manual' : 'auto';
          if (!draftField.value) {
            const result = assignDraftRows();
            renderInvoiceDraft();
            setInvoiceStatus(result.message || 'The row was returned to automatic distribution.');
            return;
          }
        }
        row.workload = draftWorkload(row);
        if (['quantity_planned', 'priority', 'bulk_remainder'].includes(fieldName)) {
          if (fieldName === 'quantity_planned') row.pack_parts = quantityPlanParts(row.quantity_planned || '');
          if (draftField.tagName === 'SELECT') renderInvoiceDraft();
          else {
            updateDraftWorkloadCell(draftField, row);
            renderDraftWorkloadSummary();
            saveInvoiceCorrectionDraft();
          }
          setInvoiceStatus(fieldName === 'priority' ? 'Weighted workload updated. Balance changed; use Redistribute Packers if required.' : 'Packing allocation updated in the background.');
          return;
        }
        if (['received_weight', 'unit'].includes(fieldName)) {
          if (draftField.tagName === 'SELECT') renderInvoiceDraft();
          else {
            updateDraftWorkloadCell(draftField, row);
            renderDraftWorkloadSummary();
            saveInvoiceCorrectionDraft();
          }
          setInvoiceStatus('Received quantity changed. Redistribution required after reconfirmation.');
          return;
        }
        updateDraftWorkloadCell(draftField, row);
        renderDraftWorkloadSummary();
      }
    }
  });

  let packingSearchTimer = 0;
  const applyPackingSearch = query => {
    window.clearTimeout(packingSearchTimer);
    document.querySelectorAll('[data-packing-search]').forEach(input => { input.value = query; });
    state.search = query;
    state.page = 1;
    render();
  };
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !event.target.matches('[data-packing-search]')) return;
    event.preventDefault();
    applyPackingSearch(event.target.value);
  });
  document.addEventListener('click', event => {
    if (event.target.closest('[data-packing-current-month]')) {
      state.date = currentMonth; state.page = 1;
      document.querySelectorAll('[data-packing-date]').forEach(control => { control.value = currentMonth; });
      render(); return;
    }
    const remove = event.target.closest('[data-packing-remove-filter]');
    if (remove) {
      const key = remove.dataset.packingRemoveFilter;
      if (!['date','priority','status','person','website'].includes(key)) return;
      state[key] = ''; state.page = 1;
      document.querySelectorAll(key==='date'?'[data-packing-date]':`[data-packing-filter="${key}"]`).forEach(control=>{control.value='';control.dispatchEvent(new Event('change',{bubbles:true}));});
      render(); return;
    }
    const button = event.target.closest('[data-packing-page]');
    if (!button || button.disabled) return;
    state.page = Number(button.dataset.packingPage) || 1;
    render();
  });
  document.addEventListener('change', event => {
    if (!event.target.matches('[data-packing-page-size]')) return;
    state.pageSize = [25,50,100].includes(Number(event.target.value)) ? Number(event.target.value) : 25;
    state.page = 1;
    render();
  });
  document.addEventListener('packing:clear-filters', () => {
    window.clearTimeout(packingSearchTimer);
    state.search = ''; state.date = currentMonth; state.priority = ''; state.status = ''; state.person = ''; state.website = ''; state.sort = ''; state.page = 1;
    document.querySelectorAll('[data-packing-search],[data-packing-date],[data-packing-filter],.portal-toolbar-search input').forEach(input => { input.value = ''; });
    document.querySelectorAll('[data-packing-date]').forEach(input => { input.value = currentMonth; });
    document.querySelectorAll('.portal-toolbar-search').forEach(el => el.classList.remove('has-value'));
    render();
  });
  document.addEventListener('input', (event) => {
    const share=event.target.closest('[data-month-share]');
    if(share&&monthlyReview){
      const [i,j,k]=share.dataset.monthShare.split(':').map(Number);
      const value=share.value===''?0:Number(share.value),line=monthlyReview.lines[i][j];
      if(!Number.isSafeInteger(value)||value<0){renderMonthlyReview(true);setInvoiceStatus('Choose a packer using a whole, positive quantity. All sizes move together.');return;}
      if(value>0)assignMonthlyProduct(monthlyReview,i,k);
      else if(line.shares[k]>0)assignMonthlyProduct(monthlyReview,i,-1);
      renderMonthlyReview(true);setInvoiceStatus(value>0?'All sizes of this product are allocated to '+monthlyReview.people[k].name+'.':'Assign the whole product to one packer before creating.');return;
    }
    const search = event.target.closest('[data-packing-search]');
    if (search) {
      window.clearTimeout(packingSearchTimer);
      // Keep the toolbar and original filter control in agreement. Filtering
      // must use the data set, not a second pass over already paginated rows.
      const query = search.value;
      document.querySelectorAll('[data-packing-search]').forEach(input => { input.value = query; });
      packingSearchTimer = window.setTimeout(() => {
        applyPackingSearch(query);
      }, 200);
    }
    const dateInput = event.target.closest('[data-packing-date]');
    if (dateInput) {
      state.date = dateInput.value.trim();
      render();
    }
    const draftField = event.target.closest('[data-draft-field]');
    if (draftField && draftField.tagName !== 'SELECT') {
      const row = invoiceDraftRows[Number(draftField.closest('tr')?.dataset.draftIndex || 0)];
      if (row) {
        row[draftField.dataset.draftField] = draftField.value;
        if (['received_weight', 'unit'].includes(draftField.dataset.draftField)) { row.quantity_confirmed = false; row.assignment_stale = true; }
        if (draftField.dataset.draftField === 'quantity_planned') row.pack_parts = quantityPlanParts(row.quantity_planned || '');
        row.workload = draftWorkload(row);
        updateDraftWorkloadCell(draftField, row);
        renderDraftWorkloadSummary();
        saveInvoiceCorrectionDraft();
      }
    }
    const packPartField = event.target.closest('[data-pack-part-field]');
    if (packPartField) {
      const rowIndex = Number(packPartField.closest('tr')?.dataset.draftIndex || 0);
      updatePackPart(rowIndex, Number(packPartField.dataset.packPartIndex), packPartField.dataset.packPartField, packPartField.value);
      const row = invoiceDraftRows[rowIndex];
      const quantityInput = packPartField.closest('tr')?.querySelector('[data-draft-field="quantity_planned"]');
      if (quantityInput && row) quantityInput.value = row.quantity_planned;
      if (row) updateDraftWorkloadCell(packPartField, row);
      renderDraftWorkloadSummary();
    }
    const autoRedistribute = event.target.closest('[data-auto-redistribute]');
    if (autoRedistribute) { invoiceAutoRedistribute = autoRedistribute.checked; saveInvoiceCorrectionDraft(); }
  });

  document.addEventListener('blur', async (event) => {
    const text = event.target.closest('[data-packing-text]');
    if (text) {
      const task = tasks.find((item) => String(item.id) === String(text.dataset.taskId));
      const nextValue = text.dataset.packingText === 'quantity_planned'
        ? String(text.value || '').trim().replace(/\s+/g, ' ')
        : text.value;
      if (task && String(task[text.dataset.packingText] || '') !== nextValue) {
        try {
          await updateTasksField(selectedIdsFor(text.dataset.taskId), text.dataset.packingText, nextValue);
          render();
        } catch (error) {
          body.innerHTML = `<tr><td colspan="${totalColumnCount()}">${esc(error.message)}</td></tr>`;
        }
      }
    }
  }, true);

  document.addEventListener('submit', async (event) => {
    const createForm = event.target.closest('[data-packing-create-form]');
    const invoiceForm = event.target.closest('[data-invoice-draft-form]');
    if (!createForm && !invoiceForm) return;
    event.preventDefault();
    try {
      if (createForm) await createFromForm(createForm);
      if (invoiceForm && packingDraftMode === 'manual' && manualWizardStep < 3) advanceManualWizard();
      else if (invoiceForm) await createInvoiceDraft(invoiceForm);
    } catch (error) {
      if (invoiceForm) {
        setInvoiceStep('review', 'error');
        setInvoiceProgress(true, 'Invoice load failed', error.message || 'No invoice items were loaded.', 'error');
        setInvoiceStatus(error.message || 'The invoice items could not be loaded. Review the rows and try again.');
      } else {
        body.innerHTML = `<tr><td colspan="${totalColumnCount()}">${esc(error.message)}</td></tr>`;
      }
    }
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('#packing-label-menu') && !event.target.closest('[data-priority-popup]') && !event.target.closest('[data-packing-status-popup]') && !event.target.closest('[data-packing-person-popup]') && !event.target.closest('[data-packing-person-trigger]') && !event.target.closest('[data-packing-label]')) closeLabel();
  });

  function getPackingSummaryTooltip() {
    let tooltip = document.querySelector('[data-packing-summary-tooltip]');
    if (tooltip) return tooltip;
    tooltip = document.createElement('div');
    tooltip.className = 'packing-summary-tooltip';
    tooltip.dataset.packingSummaryTooltip = '';
    tooltip.setAttribute('role', 'tooltip');
    document.body.appendChild(tooltip);
    return tooltip;
  }

  function showPackingSummaryTooltip(segment) {
    const bar = segment.closest('[data-packing-summary-bar]');
    const tooltip = getPackingSummaryTooltip();
    tooltip.textContent = `${segment.dataset.label} · ${segment.dataset.count}/${segment.dataset.total} · ${segment.dataset.percentage}%`;
    tooltip.classList.add('is-visible');
    bar.classList.add('has-active-segment');
    window.requestAnimationFrame(() => {
      const segmentRect = segment.getBoundingClientRect();
      const tooltipRect = tooltip.getBoundingClientRect();
      const padding = 8;
      const gap = 9;
      const left = Math.max(padding, Math.min(segmentRect.left + segmentRect.width / 2 - tooltipRect.width / 2, window.innerWidth - tooltipRect.width - padding));
      let top = segmentRect.top - tooltipRect.height - gap;
      tooltip.classList.toggle('is-below', top < padding);
      if (top < padding) top = segmentRect.bottom + gap;
      tooltip.style.left = `${Math.round(left)}px`;
      tooltip.style.top = `${Math.round(top)}px`;
    });
  }

  function hidePackingSummaryTooltip(bar) {
    const tooltip = document.querySelector('[data-packing-summary-tooltip]');
    if (!tooltip) return;
    tooltip.classList.remove('is-visible');
    bar?.classList.remove('has-active-segment');
  }

  document.addEventListener('pointerover', (event) => {
    const segment = event.target.closest('.packing-summary-segment');
    if (segment) showPackingSummaryTooltip(segment);
  });
  document.addEventListener('pointerout', (event) => {
    const segment = event.target.closest('.packing-summary-segment');
    if (segment && !segment.contains(event.relatedTarget)) hidePackingSummaryTooltip(segment.closest('[data-packing-summary-bar]'));
  });
  document.addEventListener('focusin', (event) => {
    const segment = event.target.closest('.packing-summary-segment');
    if (segment) showPackingSummaryTooltip(segment);
  });
  document.addEventListener('focusout', (event) => {
    const segment = event.target.closest('.packing-summary-segment');
    if (segment) hidePackingSummaryTooltip(segment.closest('[data-packing-summary-bar]'));
  });
  document.addEventListener('pointerdown', (event) => {
    const segment = event.target.closest('.packing-summary-segment');
    if (segment) {
      segment.classList.remove('is-active');
      void segment.offsetWidth;
      segment.classList.add('is-active');
      showPackingSummaryTooltip(segment);
      window.setTimeout(() => segment.classList.remove('is-active'), 300);
      return;
    }
    document.querySelectorAll('[data-packing-summary-bar]').forEach(hidePackingSummaryTooltip);
  });
  document.addEventListener('keydown', (event) => {
    const toolsTab = event.target.closest?.('[data-tools-tab]');
    if (toolsTab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      const tabs = [...toolsTab.closest('[role="tablist"]').querySelectorAll('[data-tools-tab]')];
      const current = tabs.indexOf(toolsTab);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      event.preventDefault();
      tabs[next]?.focus({ preventScroll: true });
      return;
    }
    const segment = event.target.closest('.packing-summary-segment');
    if (!segment || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    segment.classList.remove('is-active');
    void segment.offsetWidth;
    segment.classList.add('is-active');
    showPackingSummaryTooltip(segment);
    window.setTimeout(() => segment.classList.remove('is-active'), 300);
  });

  document.addEventListener('keydown', (event) => {
    const packingInfoInput = event.target.closest?.('[data-packing-info-input]');
    const packingInfoCard = event.target.closest?.('[data-packing-info-field]');
    if (!packingInfoInput && packingInfoCard && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      beginPackingInfoEdit(packingInfoCard);
      return;
    }
    if (packingInfoInput && event.key === 'Escape') {
      event.preventDefault();
      if (currentTask) openPanel(currentTask.id);
      return;
    }
    if (packingInfoInput && event.key === 'Enter') {
      event.preventDefault();
      void savePackingInfoCard(packingInfoCard);
      return;
    }
    if (event.key === 'Escape') {
      closeLabel();
      closeColumnModal();
    }
  });

  const storedTheme = localStorage.getItem('hambelelaPackingTheme');
  clearPackingUploadDraft();
  if (storedTheme) page.dataset.boardTheme = storedTheme;
  updateFilterBadge();
  animateMetricCards();
  loadCustomColumns()
    .catch(() => {})
    .finally(() => {
      refresh().catch((error) => {
        body.innerHTML = `<tr><td colspan="${totalColumnCount()}">${esc(error.message)}</td></tr>`;
        setCount('Could not load packing list');
        updateMetrics([]);
      });
      schedulePackingRefresh();
    });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh({ background: true }).catch(() => {});
  });
  window.addEventListener('online', () => refresh({ background: true }).catch(() => {}));
})();
