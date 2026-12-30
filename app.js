/* ============================================================
   主食换算 · 逻辑
   换算公式（热量等量）：
     生米重量 = 食物重量 × 食物热量(千卡/100g) ÷ 生米热量(千卡/100g)
   ============================================================ */

(function () {
  'use strict';

  /* ---------- 常量 ---------- */

  var DEFAULTS = { rice: 346, sweetPotato: 86, potato: 77, taro: 81 };
  var STORAGE_KEY = 'staple-converter:v1';
  var KCAL_LIMITS = { min: 1, max: 900 };

  var FOODS = {
    sweetPotato: { name: '红薯', emoji: '🍠' },
    potato: { name: '土豆', emoji: '🥔' },
    taro: { name: '芋头' }
  };

  var UNITS = {
    g: { label: '克', grams: 1 },
    liang: { label: '两', grams: 50 },
    jin: { label: '斤', grams: 500 },
    kg: { label: '千克', grams: 1000 }
  };

  // 快捷重量按钮（单位：克）
  var CHIPS = {
    toRice: [100, 150, 200, 300, 500],
    toFood: [50, 75, 100, 150, 200]
  };

  // 速查表的食物重量（克）
  var TABLE_WEIGHTS = [100, 200, 300, 500];

  /* ---------- 状态 ---------- */

  var state = {
    food: 'sweetPotato',
    direction: 'toRice', // 'toRice' 红薯/土豆/芋头 → 生米；'toFood' 生米 → 红薯/土豆/芋头
    unit: 'g',
    input: '200',
    kcal: {
      rice: DEFAULTS.rice,
      sweetPotato: DEFAULTS.sweetPotato,
      potato: DEFAULTS.potato,
      taro: DEFAULTS.taro
    }
  };

  /* ---------- DOM ---------- */

  function $(id) {
    return document.getElementById(id);
  }

  var els = {
    tabs: Array.prototype.slice.call(document.querySelectorAll('.food-tab')),
    weightInput: $('weightInput'),
    inputLabel: $('inputLabel'),
    unitSelect: $('unitSelect'),
    quickRow: $('quickRow'),
    swapBtn: $('swapBtn'),
    resultCard: $('resultCard'),
    resultLabel: $('resultLabel'),
    resultNum: $('resultNum'),
    resultUnit: $('resultUnit'),
    resultSub: $('resultSub'),
    formulaNote: $('formulaNote'),
    refTableBody: $('refTableBody'),
    settingsBtn: $('settingsBtn'),
    settingsDialog: $('settingsDialog'),
    settingsForm: $('settingsForm'),
    kcalRice: $('kcalRice'),
    kcalSweetPotato: $('kcalSweetPotato'),
    kcalPotato: $('kcalPotato'),
    kcalTaro: $('kcalTaro'),
    settingsError: $('settingsError'),
    resetCoeffsBtn: $('resetCoeffsBtn'),
    installBtn: $('installBtn'),
    toast: $('toast')
  };

  /* ---------- 工具函数 ---------- */

  // 清理输入：只保留数字和一个小数点
  function sanitizeInput(raw) {
    var value = String(raw == null ? '' : raw).replace(/[，,。]/g, '.');
    value = value.replace(/[^\d.]/g, '');
    var dot = value.indexOf('.');
    if (dot !== -1) {
      value = value.slice(0, dot + 1) + value.slice(dot + 1).replace(/\./g, '');
    }
    if (value.length > 10) value = value.slice(0, 10);
    return value;
  }

  // 解析正数，无效返回 NaN
  function parsePositive(raw) {
    var value = String(raw == null ? '' : raw).trim();
    if (!/^\d+(\.\d*)?$/.test(value) && !/^\.\d+$/.test(value)) return NaN;
    var n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : NaN;
  }

  // 四舍五入到指定小数位并去掉末尾的 0
  function trimNum(value, digits) {
    if (!Number.isFinite(value)) return '';
    var fixed = value.toFixed(digits);
    return fixed.indexOf('.') !== -1 ? fixed.replace(/\.?0+$/, '') : fixed;
  }

  // 以“克”为单位的主结果格式
  function formatGrams(grams) {
    if (!Number.isFinite(grams) || grams <= 0) return '—';
    if (grams < 0.01) return '<0.01';
    if (grams < 10) return trimNum(grams, 2);
    if (grams < 100) return trimNum(grams, 1);
    return Math.round(grams).toLocaleString('zh-CN');
  }

  function formatTwo(n) {
    if (!Number.isFinite(n)) return '—';
    if (n === 0) return '0';
    if (n > 0 && n < 0.01) return '<0.01';
    if (n < 1) return n.toFixed(2);
    return trimNum(n, 2);
  }

  function formatSmall(grams) {
    return formatTwo(grams / 50) + ' 两 · ' + formatTwo(grams / 500) + ' 斤';
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  /* ---------- 计算 ---------- */

  // 返回换算后的目标重量（克）
  function computeGrams(value, unit, food, direction, kcal) {
    var inputGrams = value * UNITS[unit].grams;
    if (direction === 'toRice') {
      return (inputGrams * kcal[food]) / kcal.rice;
    }
    return (inputGrams * kcal.rice) / kcal[food];
  }

  /* ---------- 本地存储 ---------- */

  function readStored() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;

      if (Object.prototype.hasOwnProperty.call(FOODS, saved.food)) state.food = saved.food;
      if (saved.direction === 'toRice' || saved.direction === 'toFood') state.direction = saved.direction;
      if (Object.prototype.hasOwnProperty.call(UNITS, saved.unit)) state.unit = saved.unit;
      if (typeof saved.input === 'string') state.input = sanitizeInput(saved.input);

      if (saved.kcal && typeof saved.kcal === 'object') {
        Object.keys(DEFAULTS).forEach(function (key) {
          var value = Number(saved.kcal[key]);
          if (Number.isFinite(value) && value >= KCAL_LIMITS.min && value <= KCAL_LIMITS.max) {
            state.kcal[key] = value;
          }
        });
      }
    } catch (_) {
      /* 本地存储不可用时按默认值运行 */
    }
  }

  function persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      /* 忽略：无痕模式或存储已满 */
    }
  }

  /* ---------- 渲染 ---------- */

  var tableKey = '';

  function renderTable() {
    var kcal = state.kcal;
    var key = kcal.rice + '/' + kcal.sweetPotato + '/' + kcal.potato + '/' + kcal.taro;
    if (key === tableKey) return;
    tableKey = key;

    var rows = TABLE_WEIGHTS.map(function (weight) {
      var fromSweetPotato = (weight * kcal.sweetPotato) / kcal.rice;
      var fromPotato = (weight * kcal.potato) / kcal.rice;
      var fromTaro = (weight * kcal.taro) / kcal.rice;
      return (
        '<tr>' +
        '<td>' + weight + ' 克</td>' +
        '<td class="num">' + escapeHtml(formatGrams(fromSweetPotato)) + '<small>克</small></td>' +
        '<td class="num">' + escapeHtml(formatGrams(fromPotato)) + '<small>克</small></td>' +
        '<td class="num">' + escapeHtml(formatGrams(fromTaro)) + '<small>克</small></td>' +
        '</tr>'
      );
    }).join('');

    els.refTableBody.innerHTML = rows;
  }

  function updateChipsActive() {
    var current = parsePositive(state.input);
    Array.prototype.forEach.call(els.quickRow.children, function (chip) {
      var grams = Number(chip.dataset.grams);
      var active = state.unit === 'g' && Number.isFinite(current) && current === grams;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function renderChips() {
    var frag = document.createDocumentFragment();
    CHIPS[state.direction].forEach(function (grams) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.grams = String(grams);
      btn.textContent = grams + ' 克';
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', function () {
        onChipClick(grams);
      });
      frag.appendChild(btn);
    });
    els.quickRow.replaceChildren(frag);
  }

  function render() {
    var food = FOODS[state.food];
    var kcal = state.kcal;
    var toRice = state.direction === 'toRice';

    // 食物选择
    els.tabs.forEach(function (tab) {
      var active = tab.dataset.food === state.food;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    // 文案
    els.inputLabel.textContent = toRice ? '去皮' + food.name + '重量' : '生米重量（生重）';
    els.resultLabel.textContent = toRice ? '相当于生米' : '相当于去皮' + food.name;
    els.resultUnit.textContent = toRice ? '克生米' : '克' + food.name;

    // 结果
    var value = parsePositive(state.input);
    var idle = !Number.isFinite(value);
    els.resultCard.classList.toggle('is-idle', idle);

    var resultText = '—';
    var subText = '请输入重量';

    if (!idle) {
      var grams = computeGrams(value, state.unit, state.food, state.direction, kcal);
      resultText = formatGrams(grams);
      subText = '约 ' + formatSmall(grams);
    }

    els.resultNum.textContent = resultText;
    els.resultNum.classList.toggle('is-long', resultText.length >= 7 && resultText.length < 10);
    els.resultNum.classList.toggle('is-xlong', resultText.length >= 10);
    els.resultSub.textContent = subText;

    // 公式说明
    var foodKcal = kcal[state.food];
    var factor = toRice ? foodKcal / kcal.rice : kcal.rice / foodKcal;
    var kcalLine =
      '每 100 克：生米 ' + trimNum(kcal.rice, 2) + ' 千卡，' + food.name + ' ' + trimNum(foodKcal, 2) + ' 千卡';
    els.formulaNote.textContent = toRice
      ? '1 克去皮' + food.name + ' ≈ ' + trimNum(factor, 3) + ' 克生米 · ' + kcalLine
      : '1 克生米 ≈ ' + trimNum(factor, 3) + ' 克去皮' + food.name + ' · ' + kcalLine;

    renderTable();
    updateChipsActive();
  }

  /* ---------- 轻提示 ---------- */

  var toastTimer = 0;

  function showToast(message, duration) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      els.toast.classList.remove('show');
    }, duration || 1900);
  }

  /* ---------- 交互 ---------- */

  function onChipClick(grams) {
    state.unit = 'g';
    els.unitSelect.value = 'g';
    state.input = String(grams);
    els.weightInput.value = state.input;
    render();
    persist();
  }

  function onSwap() {
    var value = parsePositive(state.input);
    if (Number.isFinite(value)) {
      // 把当前结果搬到输入框，实现“来回互换”
      var grams = computeGrams(value, state.unit, state.food, state.direction, state.kcal);
      state.input = trimNum(grams / UNITS[state.unit].grams, 4);
      els.weightInput.value = state.input;
    }
    state.direction = state.direction === 'toRice' ? 'toFood' : 'toRice';
    renderChips();
    render();
    persist();
  }

  function onUnitChange() {
    var newUnit = els.unitSelect.value;
    if (!UNITS[newUnit] || newUnit === state.unit) return;

    var value = parsePositive(state.input);
    if (Number.isFinite(value)) {
      // 保持实际重量不变，只换算显示单位
      var grams = value * UNITS[state.unit].grams;
      state.input = trimNum(grams / UNITS[newUnit].grams, 4);
      els.weightInput.value = state.input;
    }
    state.unit = newUnit;
    render();
    persist();
  }

  /* ---------- 设置弹窗 ---------- */

  function showSettingsError(message) {
    els.settingsError.textContent = message;
    els.settingsError.hidden = false;
  }

  function openSettings() {
    els.kcalRice.value = trimNum(state.kcal.rice, 2);
    els.kcalSweetPotato.value = trimNum(state.kcal.sweetPotato, 2);
    els.kcalPotato.value = trimNum(state.kcal.potato, 2);
    els.kcalTaro.value = trimNum(state.kcal.taro, 2);
    els.settingsError.hidden = true;
    els.settingsError.textContent = '';

    if (typeof els.settingsDialog.showModal === 'function') {
      if (!els.settingsDialog.open) els.settingsDialog.showModal();
    } else {
      els.settingsDialog.setAttribute('open', '');
    }
  }

  function closeSettings() {
    if (typeof els.settingsDialog.close === 'function') {
      if (els.settingsDialog.open) els.settingsDialog.close();
    } else {
      els.settingsDialog.removeAttribute('open');
    }
  }

  function onSubmitSettings(event) {
    event.preventDefault();

    var next = {
      rice: Number(els.kcalRice.value),
      sweetPotato: Number(els.kcalSweetPotato.value),
      potato: Number(els.kcalPotato.value),
      taro: Number(els.kcalTaro.value)
    };
    var labels = { rice: '生米', sweetPotato: '去皮红薯', potato: '去皮土豆', taro: '去皮芋头' };

    var keys = Object.keys(next);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var v = next[key];
      if (!Number.isFinite(v) || v < KCAL_LIMITS.min || v > KCAL_LIMITS.max) {
        showSettingsError('请为「' + labels[key] + '」填写 ' + KCAL_LIMITS.min + '–' + KCAL_LIMITS.max + ' 之间的数字。');
        return;
      }
    }

    state.kcal = next;
    closeSettings();
    render();
    persist();
    showToast('已保存，换算结果已更新');
  }

  function onResetCoeffs() {
    els.kcalRice.value = String(DEFAULTS.rice);
    els.kcalSweetPotato.value = String(DEFAULTS.sweetPotato);
    els.kcalPotato.value = String(DEFAULTS.potato);
    els.kcalTaro.value = String(DEFAULTS.taro);
    els.settingsError.hidden = true;
  }

  /* ---------- 事件绑定 ---------- */

  function bindEvents() {
    els.tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        if (state.food === tab.dataset.food) return;
        state.food = tab.dataset.food;
        render();
        persist();
      });
    });

    els.weightInput.addEventListener('input', function () {
      var cleaned = sanitizeInput(els.weightInput.value);
      if (els.weightInput.value !== cleaned) {
        els.weightInput.value = cleaned;
      }
      state.input = cleaned;
      render();
      persist();
    });

    els.weightInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        els.weightInput.blur();
      }
    });

    els.unitSelect.addEventListener('change', onUnitChange);
    els.swapBtn.addEventListener('click', onSwap);

    els.settingsBtn.addEventListener('click', openSettings);
    els.settingsForm.addEventListener('submit', onSubmitSettings);
    els.resetCoeffsBtn.addEventListener('click', onResetCoeffs);

    // 点击遮罩关闭弹窗
    els.settingsDialog.addEventListener('click', function (event) {
      if (event.target === els.settingsDialog) closeSettings();
    });

    // 其他标签页修改了设置时同步
    window.addEventListener('storage', function (event) {
      if (event.key !== STORAGE_KEY) return;
      readStored();
      els.unitSelect.value = state.unit;
      els.weightInput.value = state.input;
      renderChips();
      render();
    });
  }

  /* ---------- PWA：安装提示 ---------- */

  var deferredPrompt = null;

  function isStandaloneMode() {
    return (
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true
    );
  }

  function isIOSDevice() {
    var ua = window.navigator.userAgent || '';
    if (/iphone|ipad|ipod/i.test(ua)) return true;
    // iPadOS 13+ 的 Safari 默认使用桌面版 UA
    return window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  }

  function bindInstall() {
    if (!els.installBtn || isStandaloneMode()) return;

    // Android Chrome / Edge：使用系统安装提示
    window.addEventListener('beforeinstallprompt', function (event) {
      event.preventDefault();
      deferredPrompt = event;
      els.installBtn.hidden = false;
    });

    if (isIOSDevice()) {
      // iPhone / iPad 的 Safari 没有安装事件，给出“添加到主屏幕”的引导
      els.installBtn.hidden = false;
      els.installBtn.addEventListener('click', function () {
        showToast('点 Safari 底部的分享按钮 →「添加到主屏幕」', 3600);
      });
    } else {
      els.installBtn.addEventListener('click', function () {
        if (!deferredPrompt) return;
        var promptEvent = deferredPrompt;
        deferredPrompt = null;
        els.installBtn.hidden = true;
        promptEvent.prompt();
        if (promptEvent.userChoice && typeof promptEvent.userChoice.then === 'function') {
          promptEvent.userChoice.catch(function () {});
        }
      });
    }

    window.addEventListener('appinstalled', function () {
      deferredPrompt = null;
      if (els.installBtn) els.installBtn.hidden = true;
      showToast('已安装到手机');
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {
        /* 离线能力不可用时不影响正常使用 */
      });
    });
  }

  /* ---------- 启动 ---------- */

  function init() {
    readStored();
    els.unitSelect.value = state.unit;
    els.weightInput.value = state.input;

    renderChips();
    bindEvents();
    bindInstall();
    render();
    registerServiceWorker();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
