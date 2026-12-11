/* v1.2.1 外观主题：lichess 官方棋子集与棋盘主题 + 自定义棋子图片导入。
 * 纯新增模块，不影响既有评价/复盘逻辑。
 * 棋子：<img> 加载 assets/pieces/<set>/*.svg；
 * 自定义棋子：原生侧居中裁方并缩放到 150×150 存 PNG，JS 通过 data URL 显示
 *   （彻底绕开 WebView 对 file:// 图片的加载限制）；未导入的棋子回退默认内联 SVG。
 * 棋盘：body[data-board] → 单层整图背景（见 style.css 末尾）。
 * 流畅度：启动后预加载全部棋子集与棋盘纹理；切换时就地替换元素内容，不清空重建、不闪。 */
(function () {
  'use strict';

  var PIECE_SETS = ['cburnett', 'merida', 'pirouetti', 'chessnut', 'chess7', 'reillycraig'];
  var BOARD_THEMES = ['green', 'brown', 'blue', 'purple', 'ic', 'wood', 'blue3', 'maple', 'grey', 'marble'];
  var BOARD_FILES = {
    green: 'green.png', brown: 'brown.png', blue: 'blue.png', purple: 'purple.png', ic: 'ic.png',
    wood: 'wood.jpg', blue3: 'blue3.jpg', maple: 'maple.jpg', grey: 'grey.jpg', marble: 'marble.jpg'
  };

  /* PIECE_SVG 键名 → lichess / 自定义棋子文件名 */
  var FILE = {
    wpawn: 'wP', wknight: 'wN', wbishop: 'wB', wrook: 'wR', wqueen: 'wQ', wking: 'wK',
    bpawn: 'bP', bknight: 'bN', bbishop: 'bB', brook: 'bR', bqueen: 'bQ', bking: 'bK'
  };

  var CELL_KEYS = ['wking', 'wqueen', 'wrook', 'wbishop', 'wknight', 'wpawn',
    'bking', 'bqueen', 'brook', 'bbishop', 'bknight', 'bpawn'];
  var CELL_NAMES = {
    wking: '白王', wqueen: '白后', wrook: '白车', wbishop: '白象', wknight: '白马', wpawn: '白兵',
    bking: '黑王', bqueen: '黑后', brook: '黑车', bbishop: '黑象', bknight: '黑马', bpawn: '黑兵'
  };

  var preloaded = false;
  var customData = null; // { wK: 'data:image/png;base64,...' }

  function preload() {
    if (preloaded) return;
    preloaded = true;
    try {
      for (var si = 0; si < PIECE_SETS.length; si++) {
        var set = PIECE_SETS[si];
        for (var k in FILE) {
          if (!FILE.hasOwnProperty(k)) continue;
          var im = new Image();
          im.src = '../pieces/' + set + '/' + FILE[k] + '.svg';
        }
      }
      for (var name in BOARD_FILES) {
        if (!BOARD_FILES.hasOwnProperty(name)) continue;
        var bm = new Image();
        bm.src = '../board/' + BOARD_FILES[name];
      }
    } catch (e) {}
  }

  function hasAndroid() {
    try { return !!(window.Android && window.Android.customPieceData); } catch (e) { return false; }
  }

  /* 读取全部已导入棋子为 data URL 映射（键=棋子渲染键，如 wking） */
  function readCustomData() {
    if (!hasAndroid()) return null;
    var map = null;
    for (var i = 0; i < CELL_KEYS.length; i++) {
      var cellKey = CELL_KEYS[i];
      try {
        var d = window.Android.customPieceData(cellKey);
        if (d && d.length > 30) { if (!map) map = {}; map[cellKey] = d; }
      } catch (e) {}
    }
    return map;
  }

  function refreshCustomData() {
    customData = readCustomData();
    return customData;
  }

  function applyBoard(name) {
    try {
      if (name && BOARD_THEMES.indexOf(name) >= 0) document.body.setAttribute('data-board', name);
      else document.body.removeAttribute('data-board');
    } catch (e) {}
  }

  /* 就地替换每枚棋子内容（不删 DOM、不清缓存、无闪烁） */
  function swapPiecesInPlace() {
    try {
      if (!window.UI || !UI.els || !UI.els.pieceLayer) return false;
      var pieces = UI.els.pieceLayer.querySelectorAll('.piece');
      if (!pieces.length) return false;
      var set = UI.PIECE_SET, file = UI.PIECE_FILE, ext = UI.PIECE_EXT || 'svg',
        avail = UI.PIECE_AVAIL, data = UI.PIECE_DATA;
      for (var i = 0; i < pieces.length; i++) {
        var el = pieces[i];
        var key = el.dataset.key;
        if (!key) return false;
        var inner;
        var du = data && data[key];
        if (du) {
          inner = '<img src="' + du + '" alt="">';
        } else if (set && file && file[key] && (!avail || avail[file[key]])) {
          inner = '<img src="' + set + file[key] + '.' + ext + '" alt="">';
        } else {
          inner = UI.PIECE_SVG[key];
        }
        el.innerHTML = inner;
      }
      var promo = UI.els.promoLayer;
      if (promo && !promo.classList.contains('hidden')) promo.classList.add('hidden');
      return true;
    } catch (e) { return false; }
  }

  function redrawBoard() {
    try {
      if (window.App && App.pos && UI.els && UI.els.board) {
        UI._pieceEls = {}; UI.els.pieceLayer.innerHTML = '';
        UI.renderBoard(App.pos.fen(), { lastMove: UI._lastMove || null });
      }
    } catch (e) {}
  }

  function applyPieces(name) {
    try {
      if (!window.UI) return;
      UI.PIECE_AVAIL = null;
      UI.PIECE_DATA = null;
      if (name === 'custom') {
        if (!hasAndroid()) {
          UI.PIECE_SET = null;
          UI.PIECE_EXT = null;
          if (window.UI && UI.toast) UI.toast('自定义棋子需要 Android 环境', false);
          return;
        }
        var data = customData || refreshCustomData();
        if (!data) {
          UI.PIECE_SET = null;
          UI.PIECE_EXT = null;
          if (window.UI && UI.toast) UI.toast('还没有导入自定义棋子，请点击下方棋子选择图片', false);
          return;
        }
        UI.PIECE_SET = null;
        UI.PIECE_EXT = null;
        UI.PIECE_DATA = data;
      } else if (name && PIECE_SETS.indexOf(name) >= 0) {
        UI.PIECE_SET = '../pieces/' + name + '/';
        UI.PIECE_FILE = FILE;
        UI.PIECE_EXT = 'svg';
      } else {
        UI.PIECE_SET = null;
        UI.PIECE_EXT = null;
      }
      if (!swapPiecesInPlace()) redrawBoard();
    } catch (e) {}
  }

  function apply() {
    var s = (window.App && App.settings) || {};
    applyBoard(s.boardTheme);
    applyPieces(s.pieceSet);
  }

  /* ---------------- 自定义棋子图片（设置页） ---------------- */

  function setCellImg(cell, key, bust) {
    var img = cell.querySelector('.cp-img');
    var ph = cell.querySelector('.cp-ph');
    if (!img) return;
    var src = null;
    if (hasAndroid()) {
      src = (customData && customData[key]) || null;
      if (!src) {
        try {
          var d = window.Android.customPieceData(key);
          if (d && d.length > 30) { src = d; if (!customData) customData = {}; customData[key] = d; }
        } catch (e) {}
      }
    }
    if (!src) { img.style.display = 'none'; img.removeAttribute('src'); if (ph) ph.style.display = ''; return; }
    img.onerror = function () { img.style.display = 'none'; if (ph) ph.style.display = ''; };
    img.onload = function () { img.style.display = ''; if (ph) ph.style.display = 'none'; };
    if (ph) ph.style.display = '';
    img.style.display = 'none';
    img.src = src;
  }

  function renderCustomPreviews() {
    var grid = document.getElementById('customPieceGrid');
    if (!grid) return;
    var cells = grid.querySelectorAll('.cp-cell');
    for (var i = 0; i < cells.length; i++) {
      var key = cells[i].getAttribute('data-piece');
      if (key) setCellImg(cells[i], key, false);
    }
  }

  function onCustomPieceImported(key, ok, reason) {
    try {
      if (!ok) {
        UI.toast('图片导入失败：' + (reason || '未知原因'), false);
        return;
      }
      var cell = document.querySelector('#customPieceGrid .cp-cell[data-piece="' + key + '"]');
      if (cell) setCellImg(cell, key, true);
      if (window.App && App.settings) {
        App.settings.pieceSet = 'custom';
        if (typeof saveSettings === 'function') saveSettings();
      }
      var sel = document.getElementById('setPiece');
      if (sel) sel.value = 'custom';
      refreshCustomData();
      var wasData = (UI.PIECE_SET === null && UI.PIECE_DATA);
      if (wasData) {
        UI.PIECE_DATA = customData;
        if (!swapPiecesInPlace()) redrawBoard();
      } else {
        applyPieces('custom');
      }
      UI.toast('已导入「' + (CELL_NAMES[key] || key) + '」，图片已缩放为 150×150', false);
    } catch (e) {}
  }

  function clearCustom() {
    try {
      if (window.Android && window.Android.clearCustomPieces) window.Android.clearCustomPieces();
      customData = null;
      var grid = document.getElementById('customPieceGrid');
      if (grid) {
        var cells = grid.querySelectorAll('.cp-cell');
        for (var i = 0; i < cells.length; i++) {
          var img = cells[i].querySelector('.cp-img');
          var ph = cells[i].querySelector('.cp-ph');
          if (img) { img.style.display = 'none'; img.removeAttribute('src'); }
          if (ph) ph.style.display = '';
        }
      }
      if (window.App && App.settings) {
        App.settings.pieceSet = 'default';
        if (typeof saveSettings === 'function') saveSettings();
      }
      var sel = document.getElementById('setPiece');
      if (sel) sel.value = 'default';
      applyPieces('default');
      UI.toast('已清除自定义棋子，恢复默认外观');
    } catch (e) {}
  }

  function initCustomUI() {
    var grid = document.getElementById('customPieceGrid');
    if (!grid) return;
    var cells = grid.querySelectorAll('.cp-cell');
    for (var i = 0; i < cells.length; i++) {
      cells[i].addEventListener('click', function () {
        var key = this.getAttribute('data-piece');
        if (!key) return;
        if (window.Android && window.Android.pickPieceImage) {
          UI.toast('请选择「' + (CELL_NAMES[key] || key) + '」的图片（将自动缩放到 150×150）', false);
          window.Android.pickPieceImage(key);
        } else {
          UI.toast('自定义棋子需要 Android 环境', false);
        }
      });
    }
    var clr = document.getElementById('btnCustomPieceClear');
    if (clr) clr.addEventListener('click', clearCustom);
    renderCustomPreviews();
    setTimeout(preload, 300);
  }

  window.THEME = {
    apply: apply,
    applyBoard: applyBoard,
    applyPieces: applyPieces,
    renderCustomPreviews: renderCustomPreviews,
    onCustomPieceImported: onCustomPieceImported,
    clearCustom: clearCustom,
    PIECE_SETS: PIECE_SETS,
    BOARD_THEMES: BOARD_THEMES
  };

  function bootTheme() {
    try { initCustomUI(); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootTheme);
  else bootTheme();
})();