/**
 * W16 S7 P7 人工视觉审阅记录页 UI（classic script，由生成器原样内联）。
 *
 * 硬约束（单测与 e2e 双向断言）：
 *   - 零 HTML 注入面：所有文本走 textContent，备注不可能被当作标记执行；
 *   - 零网络调用：没有远程请求、没有外部 URL、没有外部字体；
 *   - 零默认结论：初始记录由 core.buildEmptyRecord 生成，133 项全部未审阅；
 *   - 不静默覆盖：导入先校验、再确认、后应用；本机草稿只提示不自动加载。
 */
(function () {
  'use strict';

  var core = window.PsbP7Core;
  var DATA = JSON.parse(document.getElementById('p7-data').textContent);
  var DEPTH = DATA.page.depthFromRepoRoot;
  var STORAGE_KEY = 'psb.w16-s7-p7.human-review.v1';
  var STATUS_ORDER = core.STATUSES;
  var REVIEW_LABELS = {
    'not-reviewed': '还没看',
    'looks-consistent': '没看到明显问题',
    'issue-found': '我看到了问题',
    'cannot-determine': '我不确定',
  };
  var REVIEW_HELP = {
    'not-reviewed': '还没查看，或暂时留空。',
    'looks-consistent': '整体看着正常，没有明显问题。',
    'issue-found': '发现了明显问题，请在备注里写一句。',
    'cannot-determine': '看不清、打不开，或暂时无法判断。',
  };
  var HUMAN_VISUAL_LABELS = {
    'not-executed': 'not-executed（尚未做人工源稿视觉）',
    'automated-pixel-pair-sampled-not-manual':
      'automated-pixel-pair-sampled-not-manual（自动像素抽样，明确不是人工结论）',
  };

  var EXPECTED = {
    phase: DATA.baseline.phase,
    baseline: DATA.baseline,
    objects: DATA.objects.map(function (object) {
      return { id: object.id, kind: object.kind };
    }),
  };

  var byId = {};
  DATA.objects.forEach(function (object) {
    byId[object.id] = object;
  });
  var displayObjects = DATA.objects
    .filter(function (object) {
      return !(object.kind === 'block' && object.blockStatus === 'rejected');
    })
    .concat(
      DATA.objects.filter(function (object) {
        return object.kind === 'block' && object.blockStatus === 'rejected';
      }),
    );

  var state = {
    record: core.buildEmptyRecord(DATA.objects, DATA.baseline),
    selection: null,
    filters: { kind: 'all', blockStatus: 'reviewable', status: 'all', query: '' },
    dirty: false,
    pendingImport: null,
    observedAtNode: null,
    visibleIds: [],
  };

  var dom = {};

  // ---------- 小工具 ----------

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function relHref(repoRel) {
    var parts = String(repoRel).split('/');
    for (var i = 0; i < DEPTH; i += 1) parts.unshift('..');
    return parts.join('/');
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function formatTime(iso) {
    if (!iso) return '—';
    var date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleString('zh-CN', { hour12: false });
  }

  function stamp() {
    var date = new Date();
    function pad(value) {
      return value < 10 ? '0' + value : String(value);
    }
    return (
      String(date.getFullYear()) +
      pad(date.getMonth() + 1) +
      pad(date.getDate()) +
      '-' +
      pad(date.getHours()) +
      pad(date.getMinutes())
    );
  }

  function observationOf(objectId) {
    var list = state.record.observations;
    for (var i = 0; i < list.length; i += 1) if (list[i].objectId === objectId) return list[i];
    return null;
  }

  function setStatusLine(message, tone) {
    dom.statusLine.textContent = message || '';
    dom.statusLine.className = 'statusline' + (tone ? ' ' + tone : '');
  }

  function markDirty() {
    state.dirty = true;
    dom.saveState.textContent = '有新记录还没有下载；完成后请下载文件并发回给我。';
    dom.saveState.className = 'savestate dirty';
  }

  function markClean(message) {
    state.dirty = false;
    dom.saveState.textContent = message || '已同步到所选持久化位置';
    dom.saveState.className = 'savestate';
  }

  // ---------- 记录读写 ----------

  function withTimestamps(record) {
    var copy = core.sortedRecord({
      format: record.format,
      schemaVersion: record.schemaVersion,
      createdAt: record.createdAt || nowIso(),
      updatedAt: nowIso(),
      reviewer: record.reviewer,
      baseline: record.baseline,
      observations: record.observations,
      counts: record.counts,
    });
    return copy;
  }

  function rebuildCounts() {
    state.record.counts = core.countStatuses(state.record.observations);
  }

  function serializeCurrent() {
    rebuildCounts();
    return core.serializeRecord(withTimestamps(state.record));
  }

  // ---------- 列表与筛选 ----------

  function matches(object, observation) {
    var filters = state.filters;
    if (filters.kind !== 'all' && object.kind !== filters.kind) return false;
    if (
      filters.blockStatus === 'reviewable' &&
      object.kind === 'block' &&
      object.blockStatus === 'rejected'
    ) {
      return false;
    }
    if (
      filters.blockStatus === 'adapted' &&
      !(object.kind === 'block' && object.blockStatus === 'adapted')
    ) {
      return false;
    }
    if (
      filters.blockStatus === 'rejected' &&
      !(object.kind === 'block' && object.blockStatus === 'rejected')
    ) {
      return false;
    }
    if (filters.status !== 'all' && observation.status !== filters.status) return false;
    if (filters.query) {
      var query = filters.query.toLowerCase();
      var haystack = (object.id + ' ' + object.label).toLowerCase();
      if (haystack.indexOf(query) === -1) return false;
    }
    return true;
  }

  function kindBadge(object) {
    if (object.kind === 'image') return { text: '示例图片', tone: 'kind-image' };
    if (object.blockStatus === 'rejected') return { text: '保持拒收', tone: 'kind-rejected' };
    return { text: '设计对比', tone: 'kind-adapted' };
  }

  function objectTitle(object) {
    if (object.kind === 'image') return object.roleTitle || object.label;
    var categories = {
      'detail-preset': '作品详情页设计',
      custom: '自定义页面设计',
      gallery: '作品展列页设计',
    };
    var title = categories[object.category] || '页面设计';
    if (object.blockStatus === 'rejected') return title + '（保持拒收，不用审阅）';
    var peers = displayObjects.filter(function (candidate) {
      return (
        candidate.kind === 'block' &&
        candidate.blockStatus === 'adapted' &&
        candidate.category === object.category
      );
    });
    return title + ' ' + String(peers.indexOf(object) + 1).padStart(2, '0');
  }

  function technicalDetails(content) {
    var details = el('details', 'technical');
    details.appendChild(el('summary', null, '补充资料（通常不用看）'));
    details.appendChild(content);
    return details;
  }

  function renderList() {
    var list = dom.listBody;
    while (list.firstChild) list.removeChild(list.firstChild);
    var visible = 0;
    var visibleIds = [];
    var fragment = document.createDocumentFragment();
    for (var i = 0; i < displayObjects.length; i += 1) {
      var object = displayObjects[i];
      var observation = observationOf(object.id);
      if (!observation || !matches(object, observation)) continue;
      visible += 1;
      visibleIds.push(object.id);
      var badge = kindBadge(object);
      var row = el('button', 'row' + (state.selection === object.id ? ' selected' : ''));
      row.type = 'button';
      row.setAttribute('data-object-id', object.id);
      row.setAttribute('aria-pressed', state.selection === object.id ? 'true' : 'false');
      row.appendChild(el('span', 'cell-title', objectTitle(object)));
      row.appendChild(el('span', 'badge ' + badge.tone, badge.text));
      row.appendChild(
        el(
          'span',
          'cell-status status-' + observation.status,
          object.kind === 'block' && object.blockStatus === 'rejected'
            ? '无需审阅'
            : REVIEW_LABELS[observation.status],
        ),
      );
      var preview = observation.note ? observation.note.replace(/\s+/g, ' ').slice(0, 48) : '—';
      row.appendChild(el('span', 'cell-note', preview));
      row.addEventListener(
        'click',
        (function (id) {
          return function () {
            selectObject(id);
          };
        })(object.id),
      );
      fragment.appendChild(row);
    }
    list.appendChild(fragment);
    state.visibleIds = visibleIds;
    if (state.filters.blockStatus === 'rejected') {
      dom.listCount.textContent = String(visible) + ' 项已决定保持拒收（无需审阅）';
    } else if (state.filters.kind === 'image') {
      dom.listCount.textContent = '当前显示 ' + String(visible) + ' 张示例图片';
    } else if (state.filters.kind === 'block') {
      dom.listCount.textContent = '当前显示 ' + String(visible) + ' 个设计对比';
    } else {
      dom.listCount.textContent = '当前显示 ' + String(visible) + ' 项需要审阅';
    }
    if (visible === 0) {
      list.appendChild(
        el('p', 'empty', '没有符合当前筛选条件的审阅对象。清空搜索或把筛选改回「全部」。'),
      );
    }
  }

  function renderChips() {
    var counts = {
      'not-reviewed': 0,
      'looks-consistent': 0,
      'issue-found': 0,
      'cannot-determine': 0,
    };
    var total = 0;
    state.record.observations.forEach(function (observation) {
      var object = byId[observation.objectId];
      if (object && object.kind === 'block' && object.blockStatus === 'rejected') return;
      counts[observation.status] += 1;
      total += 1;
    });
    dom.chipAll.textContent = '全部记录 ' + String(total);
    for (var i = 0; i < STATUS_ORDER.length; i += 1) {
      var status = STATUS_ORDER[i];
      var chip = dom.statusChips[status];
      chip.textContent = REVIEW_LABELS[status] + ' ' + String(counts[status]);
      chip.className = 'chip status-' + status + (state.filters.status === status ? ' active' : '');
      chip.setAttribute('aria-pressed', state.filters.status === status ? 'true' : 'false');
    }
    dom.chipAll.className = 'chip' + (state.filters.status === 'all' ? ' active' : '');
    dom.chipAll.setAttribute('aria-pressed', state.filters.status === 'all' ? 'true' : 'false');
    dom.chipKindAll.textContent = '全部要看 ' + String(DATA.counts.adapted + DATA.counts.images);
    dom.chipKindBlock.textContent = '设计对比 ' + String(DATA.counts.adapted);
    dom.chipKindImage.textContent = '示例图片 ' + String(DATA.counts.images);
    dom.chipRejected.textContent =
      '查看 ' + String(DATA.counts.rejected) + ' 项保持拒收内容（不用审阅）';
    dom.chipKindAll.className =
      'chip' +
      (state.filters.kind === 'all' && state.filters.blockStatus === 'reviewable' ? ' active' : '');
    dom.chipKindBlock.className =
      'chip' +
      (state.filters.kind === 'block' && state.filters.blockStatus === 'reviewable'
        ? ' active'
        : '');
    dom.chipKindImage.className = 'chip' + (state.filters.kind === 'image' ? ' active' : '');
    dom.chipRejected.className =
      'chip' + (state.filters.blockStatus === 'rejected' ? ' active' : '');
    var recorded = total - counts['not-reviewed'];
    dom.progress.textContent =
      '已记录 ' + String(recorded) + ' / ' + String(total) + ' 项；另有 16 项保持拒收，不用审阅';
  }

  function setKindFilter(kind) {
    state.filters.kind = kind;
    state.filters.blockStatus = 'reviewable';
    renderChips();
    renderList();
  }

  function setBlockStatusFilter(value) {
    state.filters.kind = value === 'rejected' ? 'block' : 'all';
    state.filters.blockStatus = value;
    renderChips();
    renderList();
  }

  function setStatusFilter(status) {
    state.filters.status = status;
    renderChips();
    renderList();
  }

  // ---------- 详情 ----------

  function factRow(table, label, value) {
    var tr = el('tr');
    tr.appendChild(el('th', null, label));
    tr.appendChild(el('td', null, value));
    table.appendChild(tr);
    return tr;
  }

  function linkTo(repoRel, text) {
    var link = el('a', null, text || repoRel);
    link.href = relHref(repoRel);
    link.target = '_blank';
    link.rel = 'noopener';
    return link;
  }

  function frameBox(caption, repoRel, files, hint) {
    var box = el('div', 'framebox');
    var cap = el('div', 'cap');
    cap.appendChild(el('span', null, caption));
    cap.appendChild(linkTo(repoRel, '放大看完整页'));
    var frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.setAttribute('loading', 'lazy');
    frame.setAttribute('title', caption);
    frame.src = relHref(repoRel);
    box.appendChild(cap);
    box.appendChild(frame);
    if (hint) box.appendChild(el('div', 'files', hint));
    return box;
  }

  function renderBlockDetail(container, object) {
    container.appendChild(
      el(
        'p',
        'review-instruction',
        '设计项会显示三张对比图。只需留意有没有明显显示问题：内容挤在一起、文字被切掉、图片没出来或版面错位。不要评判设计好不好，也不用读懂或检查英文内容。',
      ),
    );
    var technical = el('div');
    var facts = el('table', 'facts');
    factRow(facts, '审阅编号', object.id);
    factRow(facts, '类型 / 类别', '设计块 · ' + object.category + ' · 家族 ' + object.sourceFamily);
    factRow(facts, '页面类型', object.pageKinds.join(' / '));
    factRow(
      facts,
      '设计来源',
      object.facts.designOrigin +
        '（声明：' +
        object.facts.designOriginDeclared +
        '）—— 仅为用户声明，无独立来源证据',
    );
    factRow(facts, '许可', object.facts.license + ' —— 独立许可未知，不以用户声明代替');
    factRow(
      facts,
      '人工源稿视觉',
      (HUMAN_VISUAL_LABELS[object.facts.humanSourceVisual] || object.facts.humanSourceVisual) +
        ' —— 本页要记录的就是这一步；机器检查不代表人工结论',
    );
    factRow(
      facts,
      '生产准入',
      object.facts.productionAdmission +
        '（生产登记表 quarantined / 0 blocks / 0 compositions / 0 fonts）',
    );
    factRow(facts, '原稿 HTML SHA-256', object.shas.archiveHtml || '—');
    factRow(facts, '原稿 CSS SHA-256', object.shas.archiveCss || '—');
    if (object.blockStatus === 'adapted') {
      factRow(facts, '适配稿 HTML SHA-256', object.shas.adaptedHtml || '—');
      factRow(facts, '适配稿 CSS SHA-256', object.shas.adaptedCss || '—');
      factRow(facts, '派生稿 HTML SHA-256', object.shas.derivedHtml || '—');
      factRow(facts, '派生稿 CSS SHA-256', object.shas.derivedCss || '—');
    }
    technical.appendChild(facts);

    if (object.blockStatus === 'rejected') {
      var rejection = el('div', 'rejectbox');
      rejection.appendChild(el('h3', null, '这项不用你判断'));
      rejection.appendChild(
        el(
          'p',
          null,
          '它没有可供比较的调整后版本。请跳过外观判断；这项会继续保持拒收，不需要重试或处理。',
        ),
      );
      container.appendChild(rejection);
      factRow(facts, '拒收原因代码', object.rejection.code);
      factRow(facts, '拒收原因', object.rejection.reasons.join(', '));
      if (object.rejection.note) factRow(facts, '补充说明', object.rejection.note);
      factRow(
        facts,
        '处置',
        object.disposition.decidedAt +
          ' 站长裁定：保持拒收；不重判、不升格、不重跑适配、不删除资产。',
      );
    } else {
      container.appendChild(el('h3', null, '对比三个版本'));
      var frames = el('div', 'frames');
      var previewBase = 'apps/site-runtime/review-assets/w16-s7-p7-human-review/previews/';
      frames.appendChild(
        frameBox(
          '原始设计',
          previewBase + object.label + '-original.html',
          null,
          '原设计版面，填入本地生成示例图片',
        ),
      );
      frames.appendChild(
        frameBox(
          '调整后的设计',
          previewBase + object.label + '-adapted.html',
          null,
          '调整版面，填入本地生成示例图片',
        ),
      );
      frames.appendChild(
        frameBox(
          '替换字体和图标后',
          previewBase + object.label + '-derived.html',
          null,
          '使用电脑自带字体和本地图标后的样子',
        ),
      );
      container.appendChild(frames);
      container.appendChild(el('p', 'meta', '记录你看到的变化即可，不需要下专业结论。'));
    }

    technical.appendChild(el('h3', null, '相关文件'));
    var evidence = el('ul', 'evidence');
    object.evidence.forEach(function (rel) {
      var li = el('li');
      li.appendChild(linkTo(rel));
      evidence.appendChild(li);
    });
    technical.appendChild(evidence);
    container.appendChild(technicalDetails(technical));
  }

  function renderImageDetail(container, object) {
    container.appendChild(
      el(
        'p',
        'review-instruction',
        '这项只有一张示例图片。只需看图片是否正常显示、主体有没有被切掉或模糊；不用评价图片生成得好不好。',
      ),
    );
    var figure = el('figure', 'imagebox');
    var image = document.createElement('img');
    image.src = relHref(object.imageRel);
    image.alt = object.label;
    image.loading = 'lazy';
    figure.appendChild(image);
    figure.appendChild(el('figcaption', 'meta', object.roleTitle));
    container.appendChild(figure);

    var facts = el('table', 'facts');
    factRow(facts, '审阅对象', '本地生成的示例图片，不是真实摄影作者经历');
    factRow(facts, '资产 ID', object.assetId);
    factRow(facts, '示例站文件', object.source.name);
    factRow(
      facts,
      '派生 WebP SHA-256',
      object.derivedSha256 + '（' + String(object.derivedBytes) + ' 字节）',
    );
    factRow(
      facts,
      '原图 PNG SHA-256',
      object.source.pngSha256 +
        '（' +
        String(object.source.pngBytes) +
        ' 字节，登记值：原图在本机源目录，本批未触碰）',
    );
    factRow(
      facts,
      '生成模型（用户声明）',
      object.source.model + ' —— 用户声明本地生成，未独立核实平台条款',
    );
    factRow(facts, '提示词', object.source.prompt);
    container.appendChild(technicalDetails(facts));
  }

  function renderObservationForm(container, object) {
    var observation = observationOf(object.id);
    var box = el('section', 'form');
    box.appendChild(el('h3', null, '你怎么看？'));
    box.appendChild(
      el('p', 'meta', '选一个最接近你感受的选项；不确定可以留空，也可以写一句原因。'),
    );

    var fieldset = el('fieldset');
    var legend = el('legend', null, '观察状态');
    fieldset.appendChild(legend);
    var options = el('div', 'options');
    STATUS_ORDER.forEach(function (status) {
      var label = el('label', 'option status-' + status);
      var input = document.createElement('input');
      input.type = 'radio';
      input.name = 'p7-status';
      input.value = status;
      input.checked = observation.status === status;
      input.addEventListener('change', function () {
        if (input.checked) applyStatus(object.id, status);
      });
      label.appendChild(input);
      var copy = el('span', 'option-copy');
      copy.appendChild(el('strong', null, REVIEW_LABELS[status]));
      copy.appendChild(el('small', null, REVIEW_HELP[status]));
      label.appendChild(copy);
      options.appendChild(label);
    });
    fieldset.appendChild(options);
    box.appendChild(fieldset);

    var noteLabel = el('label', 'notelabel', '补充一句（可不填）');
    var note = document.createElement('textarea');
    note.rows = 4;
    note.maxLength = core.NOTE_MAX;
    note.value = observation.note;
    note.placeholder = '例如：标题有点挤；图片显示不完整。只写你实际看到的，不需要专业词。';
    note.addEventListener('input', function () {
      applyNote(object.id, note.value);
    });
    note.addEventListener('change', function () {
      renderList();
    });
    noteLabel.appendChild(note);
    box.appendChild(noteLabel);

    var timeLine = el('p', 'meta');
    timeLine.appendChild(document.createTextNode('记录时间：'));
    state.observedAtNode = el('span', null, formatTime(observation.observedAt));
    timeLine.appendChild(state.observedAtNode);
    timeLine.appendChild(document.createTextNode('（页面自动填写，仅用于记录）'));
    box.appendChild(timeLine);

    box.appendChild(el('p', 'meta', '记录会暂存在当前页面；下载记录文件后才能发回给我。'));
    container.appendChild(box);
  }

  function renderDetail(focusStep) {
    if (!state.selection) {
      dom.detail.hidden = true;
      return;
    }
    var object = byId[state.selection];
    if (!object) {
      dom.detail.hidden = true;
      return;
    }
    dom.detail.hidden = false;
    var body = dom.detailBody;
    while (body.firstChild) body.removeChild(body.firstChild);

    var head = el('div', 'detailhead');
    var title = el('h2', null, objectTitle(object));
    head.appendChild(title);
    var badge = kindBadge(object);
    head.appendChild(el('span', 'badge ' + badge.tone, badge.text));
    var stepIndex = state.visibleIds.indexOf(object.id);
    var prev = el('button', 'stepbtn', '‹ 上一项');
    prev.type = 'button';
    prev.disabled = stepIndex <= 0;
    prev.addEventListener('click', function () {
      stepSelection(-1, 'prev');
    });
    head.appendChild(prev);
    var next = el('button', 'stepbtn', '下一项 ›');
    next.type = 'button';
    next.disabled = stepIndex === -1 || stepIndex >= state.visibleIds.length - 1;
    next.addEventListener('click', function () {
      stepSelection(1, 'next');
    });
    head.appendChild(next);
    var close = el('button', 'closebtn', '关闭（Esc）');
    close.type = 'button';
    close.addEventListener('click', closeDetail);
    head.appendChild(close);
    body.appendChild(head);
    if (object.kind === 'block') renderBlockDetail(body, object);
    else renderImageDetail(body, object);

    if (!(object.kind === 'block' && object.blockStatus === 'rejected')) {
      renderObservationForm(body, object);
    }
    dom.detail.scrollTop = 0;
    if (focusStep === 'prev') prev.focus();
    else if (focusStep === 'next') next.focus();
  }

  function selectObject(objectId) {
    state.selection = objectId;
    renderList();
    renderDetail();
    var row = dom.listBody.querySelector('[data-object-id="' + objectId + '"]');
    if (row && typeof row.focus === 'function') row.focus({ preventScroll: true });
  }

  function stepSelection(delta, focusStep) {
    var ids = state.visibleIds || [];
    var index = ids.indexOf(state.selection);
    if (index === -1) return;
    var nextId = ids[index + delta];
    if (!nextId) return;
    state.selection = nextId;
    renderList();
    renderDetail(focusStep);
  }

  function closeDetail() {
    state.selection = null;
    dom.detail.hidden = true;
    state.observedAtNode = null;
    renderList();
  }

  function applyStatus(objectId, status) {
    var observation = observationOf(objectId);
    if (!observation) return;
    observation.status = status;
    observation.observedAt = status === 'not-reviewed' ? null : observation.observedAt || nowIso();
    if (state.observedAtNode) state.observedAtNode.textContent = formatTime(observation.observedAt);
    markDirty();
    renderChips();
    renderList();
  }

  function applyNote(objectId, note) {
    var observation = observationOf(objectId);
    if (!observation) return;
    observation.note = note;
    if (note && !observation.observedAt) observation.observedAt = nowIso();
    markDirty();
  }

  // ---------- 持久化：导出 / 导入 / 本机草稿 ----------

  function exportRecord() {
    var text = serializeCurrent();
    var blob = new Blob([text], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'w16-s7-p7-review-record-' + stamp() + '.json';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 2000);
    markClean('记录文件已下载。');
    setStatusLine('请把刚下载的文件发回这段对话。', 'ok');
  }

  function saveToBrowser() {
    var text = serializeCurrent();
    try {
      window.localStorage.setItem(STORAGE_KEY, text);
      markClean('已暂存在这台电脑的浏览器中。');
      setStatusLine('这只是本机暂存，我收不到。完成后仍要下载记录文件并发回这段对话。', 'ok');
    } catch (cause) {
      setStatusLine(
        '本机浏览器暂存不可用（可能被浏览器策略禁用）：' +
          String(cause && cause.message ? cause.message : cause) +
          '。请用「下载记录文件」。',
        'bad',
      );
    }
  }

  function renderDraftBanner(raw) {
    var result = core.parseRecordText(raw, EXPECTED);
    var banner = dom.draftBanner;
    while (banner.firstChild) banner.removeChild(banner.firstChild);
    banner.hidden = false;
    if (!result.ok) {
      banner.className = 'draft invalid';
      banner.appendChild(
        el('strong', null, '检测到本机浏览器草稿，但它无法通过校验（可能来自旧版本或已损坏）。'),
      );
      banner.appendChild(el('p', 'meta', '本页不会自动加载它。错误：' + result.errors[0].message));
      var discardInvalid = el('button', null, '删除这份无效草稿');
      discardInvalid.type = 'button';
      discardInvalid.addEventListener('click', function () {
        try {
          window.localStorage.removeItem(STORAGE_KEY);
        } catch (cause) {
          setStatusLine('删除失败：' + String(cause), 'bad');
        }
        banner.hidden = true;
      });
      banner.appendChild(discardInvalid);
      return;
    }
    banner.className = 'draft';
    var counts = result.summary.counts;
    banner.appendChild(el('strong', null, '检测到本机浏览器草稿（不会自动加载）'));
    banner.appendChild(
      el(
        'p',
        null,
        '还没看 ' +
          String(counts['not-reviewed']) +
          ' / 没看到明显问题 ' +
          String(counts['looks-consistent']) +
          ' / 我看到了问题 ' +
          String(counts['issue-found']) +
          ' / 我不确定 ' +
          String(counts['cannot-determine']) +
          '；共 ' +
          String(result.summary.total) +
          ' 项。',
      ),
    );
    var actions = el('div', 'actions');
    var load = el('button', 'primary', '加载这份草稿');
    load.type = 'button';
    load.addEventListener('click', function () {
      var parsed = core.parseRecordText(raw, EXPECTED);
      if (!parsed.ok) return;
      state.record = parsed.record;
      state.selection = null;
      markClean('已加载本机浏览器草稿（尚未重新保存）');
      banner.hidden = true;
      renderAll();
      setStatusLine('已找回本机暂存。完成后请下载记录文件并发回这段对话。', 'ok');
    });
    var ignore = el('button', null, '忽略（保持当前记录）');
    ignore.type = 'button';
    ignore.addEventListener('click', function () {
      banner.hidden = true;
      setStatusLine('已忽略本机草稿；它仍保存在浏览器里，未被删除。');
    });
    actions.appendChild(load);
    actions.appendChild(ignore);
    banner.appendChild(actions);
  }

  function renderImportErrors(errors) {
    var panel = dom.importPanel;
    while (panel.firstChild) panel.removeChild(panel.firstChild);
    panel.hidden = false;
    panel.className = 'importpanel invalid';
    panel.appendChild(el('h3', null, '导入被拒绝：当前记录一个字段都没有改动'));
    var list = el('ul', 'errors');
    errors.slice(0, 12).forEach(function (entry) {
      var li = el('li');
      li.appendChild(document.createTextNode(entry.message));
      var technical = el('details', 'technical-error');
      technical.appendChild(el('summary', null, '技术编号'));
      technical.appendChild(el('code', null, entry.code));
      if (entry.ids && entry.ids.length > 0) {
        technical.appendChild(el('span', 'meta', '（' + entry.ids.slice(0, 10).join(', ') + '）'));
      }
      li.appendChild(technical);
      list.appendChild(li);
    });
    panel.appendChild(list);
    if (errors.length > 12) {
      panel.appendChild(el('p', 'meta', '另有 ' + String(errors.length - 12) + ' 条错误未展开。'));
    }
    var close = el('button', null, '知道了');
    close.type = 'button';
    close.addEventListener('click', function () {
      panel.hidden = true;
    });
    panel.appendChild(close);
  }

  function renderImportConfirm(record, summary) {
    var panel = dom.importPanel;
    while (panel.firstChild) panel.removeChild(panel.firstChild);
    panel.hidden = false;
    panel.className = 'importpanel ok';
    panel.appendChild(el('h3', null, '记录文件可以读取，请确认是否替换当前内容'));
    var counts = summary.counts;
    panel.appendChild(
      el(
        'p',
        null,
        '共 ' +
          String(summary.total) +
          ' 项：还没看 ' +
          String(counts['not-reviewed']) +
          ' / 没看到明显问题 ' +
          String(counts['looks-consistent']) +
          ' / 我看到了问题 ' +
          String(counts['issue-found']) +
          ' / 我不确定 ' +
          String(counts['cannot-determine']) +
          '。',
      ),
    );
    panel.appendChild(
      el(
        'p',
        'warn',
        '确认后会用这个文件替换本页当前记录。还没下载的内容会被覆盖；不确定时请选择取消。',
      ),
    );
    var actions = el('div', 'actions');
    var apply = el('button', 'primary', '确认替换当前记录');
    apply.type = 'button';
    apply.addEventListener('click', function () {
      state.record = record;
      state.pendingImport = null;
      state.selection = null;
      markDirty();
      panel.hidden = true;
      renderAll();
      setStatusLine('已读取记录。需要交回时，请下载记录文件并发回这段对话。', 'ok');
    });
    var cancel = el('button', null, '取消');
    cancel.type = 'button';
    cancel.addEventListener('click', function () {
      state.pendingImport = null;
      panel.hidden = true;
      setStatusLine('已取消导入；当前记录未变。');
    });
    actions.appendChild(apply);
    actions.appendChild(cancel);
    panel.appendChild(actions);
  }

  function handleImportText(text) {
    var result = core.parseRecordText(text, EXPECTED);
    if (!result.ok) {
      state.pendingImport = null;
      renderImportErrors(result.errors);
      setStatusLine('导入被拒绝：未改动任何现有记录。', 'bad');
      return;
    }
    state.pendingImport = result.record;
    renderImportConfirm(result.record, result.summary);
    setStatusLine('文件通过校验，请确认是否应用。', 'ok');
  }

  function onFileChosen() {
    var file = dom.fileInput.files && dom.fileInput.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      handleImportText(String(reader.result || ''));
    };
    reader.onerror = function () {
      setStatusLine('读取文件失败：' + String(reader.error || '未知错误'), 'bad');
    };
    reader.readAsText(file, 'utf-8');
    dom.fileInput.value = '';
  }

  function clearCurrent() {
    var confirmed = window.confirm(
      '清空本页上的 133 项观察（含备注）？浏览器草稿与已导出的文件不会被删除。',
    );
    if (!confirmed) return;
    state.record = core.buildEmptyRecord(DATA.objects, DATA.baseline);
    state.selection = null;
    markDirty();
    renderAll();
    setStatusLine('已清空本页记录；133 项回到「未审阅」。浏览器草稿与导出文件未受影响。');
  }

  // ---------- 装配 ----------

  function renderAll() {
    renderChips();
    renderList();
    renderDetail();
  }

  function bind() {
    dom.btnStart.addEventListener('click', function () {
      state.filters = { kind: 'all', blockStatus: 'reviewable', status: 'all', query: '' };
      dom.search.value = '';
      renderChips();
      renderList();
      if (state.visibleIds.length > 0) {
        selectObject(state.visibleIds[0]);
        dom.detail.scrollIntoView({ block: 'start' });
      }
    });
    dom.chipAll.addEventListener('click', function () {
      setStatusFilter('all');
    });
    STATUS_ORDER.forEach(function (status) {
      dom.statusChips[status].addEventListener('click', function () {
        setStatusFilter(status);
      });
    });
    dom.chipKindAll.addEventListener('click', function () {
      setKindFilter('all');
    });
    dom.chipKindBlock.addEventListener('click', function () {
      setKindFilter('block');
    });
    dom.chipKindImage.addEventListener('click', function () {
      setKindFilter('image');
    });
    dom.chipRejected.addEventListener('click', function () {
      setBlockStatusFilter(state.filters.blockStatus === 'rejected' ? 'reviewable' : 'rejected');
    });
    dom.search.addEventListener('input', function () {
      state.filters.query = dom.search.value.trim();
      renderList();
    });
    dom.search.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        dom.search.value = '';
        state.filters.query = '';
        renderList();
      }
    });
    dom.btnSave.addEventListener('click', saveToBrowser);
    dom.btnExport.addEventListener('click', exportRecord);
    dom.btnImport.addEventListener('click', function () {
      dom.fileInput.click();
    });
    dom.fileInput.addEventListener('change', onFileChosen);
    dom.btnClear.addEventListener('click', clearCurrent);
    dom.btnReload.addEventListener('click', function () {
      var raw;
      try {
        raw = window.localStorage.getItem(STORAGE_KEY);
      } catch (cause) {
        setStatusLine('浏览器暂存不可用：' + String(cause), 'bad');
        return;
      }
      if (!raw) {
        setStatusLine('本机浏览器里没有草稿。');
        return;
      }
      renderDraftBanner(raw);
      dom.draftBanner.scrollIntoView({ block: 'nearest' });
    });
    document.addEventListener('keydown', function (event) {
      var target = event.target;
      var typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (event.key === 'Escape' && state.selection) {
        closeDetail();
        return;
      }
      if (event.key === '/' && !typing) {
        event.preventDefault();
        dom.advancedFilters.open = true;
        dom.search.focus();
      }
    });
  }

  function init() {
    dom.btnStart = document.getElementById('btnstart');
    dom.statusLine = document.getElementById('statusline');
    dom.saveState = document.getElementById('savestate');
    dom.progress = document.getElementById('progress');
    dom.listBody = document.getElementById('listbody');
    dom.listCount = document.getElementById('listcount');
    dom.detail = document.getElementById('detail');
    dom.detailBody = document.getElementById('detailbody');
    dom.draftBanner = document.getElementById('draftbanner');
    dom.importPanel = document.getElementById('importpanel');
    dom.advancedFilters = document.getElementById('advancedfilters');
    dom.search = document.getElementById('search');
    dom.fileInput = document.getElementById('fileinput');
    dom.btnSave = document.getElementById('btnsave');
    dom.btnExport = document.getElementById('btnexport');
    dom.btnImport = document.getElementById('btnimport');
    dom.btnClear = document.getElementById('btnclear');
    dom.btnReload = document.getElementById('btnreload');
    dom.chipAll = document.getElementById('chipall');
    dom.chipKindAll = document.getElementById('chipkindall');
    dom.chipKindBlock = document.getElementById('chipkindblock');
    dom.chipKindImage = document.getElementById('chipkindimage');
    dom.chipRejected = document.getElementById('chiprejected');
    dom.statusChips = {};
    STATUS_ORDER.forEach(function (status) {
      dom.statusChips[status] = document.getElementById('chip-' + status);
    });
    bind();
    renderAll();
    markClean('目前没有已记录内容。');
    var raw = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (cause) {
      setStatusLine('浏览器暂存不可用：' + String(cause) + '。请用导出/导入 JSON 文件。', 'bad');
    }
    if (raw) renderDraftBanner(raw);
  }

  // 供 e2e 读取内部状态用（只读快照，不提供写入入口）。
  window.PsbP7Page = {
    snapshot: function () {
      return {
        total: state.record.observations.length,
        counts: core.countStatuses(state.record.observations),
        dirty: state.dirty,
        selection: state.selection,
        filters: {
          kind: state.filters.kind,
          blockStatus: state.filters.blockStatus,
          status: state.filters.status,
          query: state.filters.query,
        },
      };
    },
    core: core,
    data: DATA,
  };

  init();
})();
