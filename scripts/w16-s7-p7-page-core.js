/**
 * W16 S7 P7 人工视觉审阅记录格式核心（唯一权威实现）。
 *
 * 这份文件同时被三处使用，且三处用的是同一份源码：
 *   1. 生成器 `scripts/w16-s7-p7-human-review.mjs` 用 `node:vm` 加载它，构造空记录模板并自校验；
 *   2. 生成物 `index.html` 原样内联（classic script，无 import/export，file:// 双击可用）；
 *   3. 单测从页面与源文件两侧各取一份，逐字比对后加载，避免「页面校验」与「测试校验」两套实现漂移。
 *
 * 边界（与执行令一致）：
 *   - 只记录人工视觉观察，不做任何推断；本文件不含任何默认结论，空记录 133 项全部 `not-reviewed`。
 *   - 状态词为中性观察词，不含批准/放行语义。
 *   - 备注是纯文本：本文件只做类型与长度校验，绝不把备注当 HTML 解释；页面只用 textContent 渲染。
 *   - 零网络、零 DOM、零第三方依赖。
 */
(function (root) {
  'use strict';

  var FORMAT = 'psb-w16-s7-p7-human-visual-review';
  var SCHEMA_VERSION = 1;
  var PHASE = 'W16-S7-P7';

  /** 中性观察状态（顺序即界面顺序）。 */
  var STATUSES = ['not-reviewed', 'looks-consistent', 'issue-found', 'cannot-determine'];
  var STATUS_LABELS = {
    'not-reviewed': '未审阅',
    'looks-consistent': '看起来一致',
    'issue-found': '发现问题',
    'cannot-determine': '无法判断',
  };

  var NOTE_MAX = 2000;
  var REVIEWER_MAX = 200;

  var TOP_KEYS = [
    'format',
    'schemaVersion',
    'createdAt',
    'updatedAt',
    'reviewer',
    'baseline',
    'observations',
    'counts',
  ];
  var BASELINE_KEYS = ['phase', 'inherited', 'crossIndexSha256', 'objectsDigest', 'objects'];
  var INHERITED_KEYS = ['files', 'aggregate'];
  var OBJECT_COUNT_KEYS = ['total', 'blocks', 'adapted', 'rejected', 'images'];
  var OBSERVATION_KEYS = ['objectId', 'kind', 'status', 'note', 'observedAt'];

  var OBJECT_ID_PATTERN = /^(?:block:[a-z0-9][a-z0-9-]*|image:[A-Z0-9]{16,32})$/;
  var ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

  function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  function isIsoOrNull(value) {
    return value === null || (typeof value === 'string' && ISO_PATTERN.test(value));
  }

  function sortedKeys(value) {
    return Object.keys(value).sort();
  }

  function sameKeySet(actual, expectedKeys) {
    var keys = sortedKeys(actual);
    var want = expectedKeys.slice().sort();
    if (keys.length !== want.length) return false;
    for (var i = 0; i < keys.length; i += 1) if (keys[i] !== want[i]) return false;
    return true;
  }

  function countStatuses(observations) {
    var counts = {
      'not-reviewed': 0,
      'looks-consistent': 0,
      'issue-found': 0,
      'cannot-determine': 0,
    };
    for (var i = 0; i < observations.length; i += 1) {
      var status = observations[i] && observations[i].status;
      if (Object.prototype.hasOwnProperty.call(counts, status)) counts[status] += 1;
    }
    return counts;
  }

  function cloneBaseline(baseline) {
    return {
      phase: baseline.phase,
      inherited: { files: baseline.inherited.files, aggregate: baseline.inherited.aggregate },
      crossIndexSha256: baseline.crossIndexSha256,
      objectsDigest: baseline.objectsDigest,
      objects: {
        total: baseline.objects.total,
        blocks: baseline.objects.blocks,
        adapted: baseline.objects.adapted,
        rejected: baseline.objects.rejected,
        images: baseline.objects.images,
      },
    };
  }

  /** 空记录：133 项全部未审阅，零备注、零观察时间。模板与页面初始态都走这里。 */
  function buildEmptyRecord(objects, baseline) {
    var observations = [];
    for (var i = 0; i < objects.length; i += 1) {
      observations.push({
        objectId: objects[i].id,
        kind: objects[i].kind,
        status: 'not-reviewed',
        note: '',
        observedAt: null,
      });
    }
    return {
      format: FORMAT,
      schemaVersion: SCHEMA_VERSION,
      createdAt: null,
      updatedAt: null,
      reviewer: '',
      baseline: cloneBaseline(baseline),
      observations: observations,
      counts: countStatuses(observations),
    };
  }

  /** 观测按 objectId 码元序排列（导出/保存前调用，保证逐字节可复现）。 */
  function sortObservations(record) {
    var observations = record.observations.slice();
    observations.sort(function (a, b) {
      var A = String(a && a.objectId);
      var B = String(b && b.objectId);
      return A < B ? -1 : A > B ? 1 : 0;
    });
    return observations;
  }

  function sortedRecord(record) {
    return {
      format: record.format,
      schemaVersion: record.schemaVersion,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      reviewer: record.reviewer,
      baseline: cloneBaseline(record.baseline),
      observations: sortObservations(record).map(function (entry) {
        return {
          objectId: entry.objectId,
          kind: entry.kind,
          status: entry.status,
          note: entry.note,
          observedAt: entry.observedAt,
        };
      }),
      counts: record.counts,
    };
  }

  /** 序列化：固定 2 空格 + 末尾换行；不含时间戳改写。 */
  function serializeRecord(record) {
    return JSON.stringify(sortedRecord(record), null, 2) + '\n';
  }

  function summarize(record) {
    var counts = countStatuses(record.observations || []);
    var total = 0;
    for (var i = 0; i < STATUSES.length; i += 1) total += counts[STATUSES[i]];
    return { counts: counts, total: total };
  }

  function error(code, message, extra) {
    var entry = { code: code, message: message };
    if (extra && extra.ids) entry.ids = extra.ids.slice(0, 50);
    if (extra && typeof extra.count === 'number') entry.count = extra.count;
    return entry;
  }

  function validateBaseline(actual, expected) {
    var errors = [];
    if (!isPlainObject(actual)) {
      errors.push(error('record.baseline-mismatch', '缺少 baseline 块，无法绑定继承基线指纹。'));
      return errors;
    }
    if (!sameKeySet(actual, BASELINE_KEYS)) {
      errors.push(
        error(
          'record.baseline-mismatch',
          'baseline 字段集与格式 v1 不一致（期望 ' + BASELINE_KEYS.join(' / ') + '）。',
        ),
      );
      return errors;
    }
    if (actual.phase !== expected.phase) {
      errors.push(
        error(
          'record.baseline-mismatch',
          'baseline.phase 不符：期望 ' + expected.phase + '，实际 ' + String(actual.phase) + '。',
        ),
      );
    }
    if (!isPlainObject(actual.inherited) || !sameKeySet(actual.inherited, INHERITED_KEYS)) {
      errors.push(error('record.baseline-mismatch', 'baseline.inherited 字段集不符。'));
    } else {
      if (actual.inherited.files !== expected.inherited.files) {
        errors.push(
          error(
            'record.baseline-mismatch',
            '继承清单文件数不符：期望 ' +
              String(expected.inherited.files) +
              '，实际 ' +
              String(actual.inherited.files) +
              '。',
          ),
        );
      }
      if (actual.inherited.aggregate !== expected.inherited.aggregate) {
        errors.push(
          error('record.baseline-mismatch', '继承清单聚合指纹不符：记录来自另一套基线，拒绝导入。'),
        );
      }
    }
    if (actual.crossIndexSha256 !== expected.crossIndexSha256) {
      errors.push(
        error('record.baseline-mismatch', 'P6 交叉索引指纹不符：记录来自另一套审阅对象。'),
      );
    }
    if (actual.objectsDigest !== expected.objectsDigest) {
      errors.push(
        error('record.baseline-mismatch', '审阅对象集摘要不符：133 项对象集合已变化，拒绝导入。'),
      );
    }
    if (!isPlainObject(actual.objects) || !sameKeySet(actual.objects, OBJECT_COUNT_KEYS)) {
      errors.push(error('record.baseline-mismatch', 'baseline.objects 字段集不符。'));
    } else {
      for (var i = 0; i < OBJECT_COUNT_KEYS.length; i += 1) {
        var key = OBJECT_COUNT_KEYS[i];
        if (actual.objects[key] !== expected.objects[key]) {
          errors.push(
            error(
              'record.baseline-mismatch',
              '审阅对象计数不符（' +
                key +
                '）：期望 ' +
                String(expected.objects[key]) +
                '，实际 ' +
                String(actual.objects[key]) +
                '。',
            ),
          );
        }
      }
    }
    return errors;
  }

  function validateObservation(entry, index, expectedById) {
    var errors = [];
    if (!isPlainObject(entry)) {
      return [
        error('record.observation-invalid', '第 ' + (index + 1) + ' 项不是对象。', {
          count: 1,
        }),
      ];
    }
    if (!sameKeySet(entry, OBSERVATION_KEYS)) {
      errors.push(
        error(
          'record.observation-invalid',
          '第 ' +
            (index + 1) +
            ' 项的字段集不符（期望 ' +
            OBSERVATION_KEYS.join(' / ') +
            '；实际 ' +
            sortedKeys(entry).join(' / ') +
            '）。',
        ),
      );
      return errors;
    }
    var id = entry.objectId;
    if (typeof id !== 'string' || !OBJECT_ID_PATTERN.test(id)) {
      errors.push(
        error('record.observation-invalid', '第 ' + (index + 1) + ' 项的 objectId 格式不合法。'),
      );
      return errors;
    }
    if (entry.kind !== 'block' && entry.kind !== 'image') {
      errors.push(
        error('record.object-kind-mismatch', id + ' 的 kind 只能是 block 或 image。', {
          ids: [id],
        }),
      );
    } else if (entry.kind !== id.slice(0, id.indexOf(':'))) {
      errors.push(
        error('record.object-kind-mismatch', id + ' 的 kind 与 ID 前缀不一致。', { ids: [id] }),
      );
    }
    if (STATUSES.indexOf(entry.status) === -1) {
      errors.push(
        error(
          'record.status-invalid',
          id + ' 的观察状态不在允许集合内（只允许：' + STATUSES.join(' / ') + '）。',
          { ids: [id] },
        ),
      );
    }
    if (typeof entry.note !== 'string') {
      errors.push(error('record.note-invalid', id + ' 的备注必须是文本。', { ids: [id] }));
    } else if (entry.note.length > NOTE_MAX) {
      errors.push(
        error(
          'record.note-invalid',
          id +
            ' 的备注超过 ' +
            String(NOTE_MAX) +
            ' 字符（实际 ' +
            String(entry.note.length) +
            '）。',
          { ids: [id] },
        ),
      );
    }
    if (!isIsoOrNull(entry.observedAt)) {
      errors.push(
        error('record.timestamp-invalid', id + ' 的 observedAt 必须是 ISO-8601 时间或 null。', {
          ids: [id],
        }),
      );
    }
    var expected = expectedById[id];
    if (!expected) {
      errors.push(
        error('record.object-unknown', id + ' 不属于本次 133 个审阅对象，拒绝导入。', {
          ids: [id],
        }),
      );
    } else if (entry.kind !== expected.kind) {
      errors.push(
        error(
          'record.object-kind-mismatch',
          id + ' 的对象类型应为 ' + expected.kind + '，记录里是 ' + String(entry.kind) + '。',
          { ids: [id] },
        ),
      );
    }
    return errors;
  }

  function validateCounts(actual, observations, expectedTotal) {
    var errors = [];
    if (!isPlainObject(actual) || !sameKeySet(actual, STATUSES)) {
      return [error('record.counts-mismatch', 'counts 字段集必须是四个状态键。')];
    }
    var computed = countStatuses(observations);
    for (var i = 0; i < STATUSES.length; i += 1) {
      var key = STATUSES[i];
      if (typeof actual[key] !== 'number' || !Number.isInteger(actual[key]) || actual[key] < 0) {
        errors.push(error('record.counts-mismatch', 'counts["' + key + '"] 必须是非负整数。'));
        continue;
      }
      if (actual[key] !== computed[key]) {
        errors.push(
          error(
            'record.counts-mismatch',
            'counts["' +
              key +
              '"] 与观测不一致：记录 ' +
              String(actual[key]) +
              '，实际 ' +
              String(computed[key]) +
              '。',
          ),
        );
      }
    }
    var total = 0;
    for (var j = 0; j < STATUSES.length; j += 1) total += computed[STATUSES[j]];
    if (total !== expectedTotal) {
      errors.push(
        error(
          'record.counts-mismatch',
          '观测项合计 ' + String(total) + '，应为 ' + String(expectedTotal) + '。',
        ),
      );
    }
    return errors;
  }

  /**
   * 校验一份记录。`expected` 由页面内嵌数据或生成器给出：
   *   { phase, baseline, objects: [{ id, kind }], noteMax?, reviewerMax? }
   * 返回 { ok, errors, summary }；永不抛异常，永不改输入。
   */
  function validateRecord(record, expected) {
    var errors = [];
    if (!isPlainObject(record)) {
      return {
        ok: false,
        errors: [error('record.not-object', '记录根必须是 JSON 对象。')],
        summary: null,
      };
    }
    var unknown = sortedKeys(record).filter(function (key) {
      return TOP_KEYS.indexOf(key) === -1;
    });
    if (unknown.length > 0) {
      errors.push(
        error('record.unknown-key', '记录含未知顶层字段：' + unknown.join(' / ') + '。', {
          ids: unknown,
        }),
      );
    }
    var missing = TOP_KEYS.filter(function (key) {
      return !Object.prototype.hasOwnProperty.call(record, key);
    });
    if (missing.length > 0) {
      errors.push(error('record.missing-key', '记录缺少顶层字段：' + missing.join(' / ') + '。'));
    }
    if (record.format !== FORMAT) {
      errors.push(
        error(
          'record.format-mismatch',
          '不是本工具的记录格式（期望 ' + FORMAT + '，实际 ' + String(record.format) + '）。',
        ),
      );
    }
    if (record.schemaVersion !== SCHEMA_VERSION) {
      errors.push(
        error(
          'record.schema-version-unsupported',
          '记录格式版本不受支持（本页只支持 schemaVersion ' +
            String(SCHEMA_VERSION) +
            '，文件为 ' +
            String(record.schemaVersion) +
            '）。',
        ),
      );
    }
    if (!isIsoOrNull(record.createdAt) || !isIsoOrNull(record.updatedAt)) {
      errors.push(
        error('record.timestamp-invalid', 'createdAt / updatedAt 必须是 ISO-8601 时间或 null。'),
      );
    }
    if (typeof record.reviewer !== 'string' || record.reviewer.length > REVIEWER_MAX) {
      errors.push(
        error(
          'record.reviewer-invalid',
          'reviewer 必须是 ≤ ' + String(REVIEWER_MAX) + ' 字符的文本。',
        ),
      );
    }
    errors = errors.concat(validateBaseline(record.baseline, expected.baseline));

    var expectedById = {};
    for (var i = 0; i < expected.objects.length; i += 1) {
      expectedById[expected.objects[i].id] = expected.objects[i];
    }

    var observations = record.observations;
    if (!Array.isArray(observations)) {
      errors.push(error('record.observations-invalid', 'observations 必须是数组。'));
      return { ok: false, errors: errors, summary: null };
    }

    var seen = {};
    var duplicates = [];
    for (var j = 0; j < observations.length; j += 1) {
      var entry = observations[j];
      errors = errors.concat(validateObservation(entry, j, expectedById));
      var id = isPlainObject(entry) ? entry.objectId : null;
      if (typeof id === 'string') {
        if (seen[id]) {
          if (duplicates.indexOf(id) === -1) duplicates.push(id);
        } else {
          seen[id] = true;
        }
      }
    }
    if (duplicates.length > 0) {
      errors.push(
        error('record.object-duplicate', '同一对象出现多次：' + duplicates.join(', ') + '。', {
          ids: duplicates,
        }),
      );
    }
    var expectedIds = Object.keys(expectedById);
    var absent = expectedIds.filter(function (id) {
      return !seen[id];
    });
    if (absent.length > 0) {
      errors.push(
        error(
          'record.object-missing',
          '缺少 ' +
            String(absent.length) +
            ' 个审阅对象（例如：' +
            absent.slice(0, 10).join(', ') +
            '）。',
          { ids: absent, count: absent.length },
        ),
      );
    }
    var extra = Object.keys(seen).filter(function (id) {
      return !expectedById[id];
    });
    if (extra.length > 0) {
      errors.push(
        error(
          'record.object-unknown',
          '含 ' +
            String(extra.length) +
            ' 个不属于本批次的对象（例如：' +
            extra.slice(0, 10).join(', ') +
            '）。',
          { ids: extra, count: extra.length },
        ),
      );
    }
    errors = errors.concat(
      validateCounts(record.counts, observations, expected.baseline.objects.total),
    );

    return {
      ok: errors.length === 0,
      errors: errors,
      summary: { counts: countStatuses(observations), total: observations.length },
    };
  }

  /** 解析文本并校验；JSON 语法错误单独成码，不与结构错误混在一起。成功时返回解析后的记录。 */
  function parseRecordText(text, expected) {
    var parsed;
    try {
      parsed = JSON.parse(text);
    } catch (cause) {
      return {
        ok: false,
        errors: [
          error(
            'record.json-invalid',
            '文件不是合法 JSON：' + (cause && cause.message ? String(cause.message) : '解析失败'),
          ),
        ],
        summary: null,
        record: null,
      };
    }
    var result = validateRecord(parsed, expected);
    return {
      ok: result.ok,
      errors: result.errors,
      summary: result.summary,
      record: result.ok ? parsed : null,
    };
  }

  var api = {
    FORMAT: FORMAT,
    SCHEMA_VERSION: SCHEMA_VERSION,
    PHASE: PHASE,
    STATUSES: STATUSES,
    STATUS_LABELS: STATUS_LABELS,
    NOTE_MAX: NOTE_MAX,
    REVIEWER_MAX: REVIEWER_MAX,
    TOP_KEYS: TOP_KEYS,
    BASELINE_KEYS: BASELINE_KEYS,
    OBJECT_COUNT_KEYS: OBJECT_COUNT_KEYS,
    OBSERVATION_KEYS: OBSERVATION_KEYS,
    OBJECT_ID_PATTERN: OBJECT_ID_PATTERN,
    buildEmptyRecord: buildEmptyRecord,
    countStatuses: countStatuses,
    summarize: summarize,
    sortObservations: sortObservations,
    sortedRecord: sortedRecord,
    serializeRecord: serializeRecord,
    validateRecord: validateRecord,
    validateBaseline: validateBaseline,
    parseRecordText: parseRecordText,
  };

  root.PsbP7Core = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
