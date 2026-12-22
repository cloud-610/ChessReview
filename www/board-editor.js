/* v1.2.3 拖动摆子导入 FEN —— 可视化棋盘编辑器
 * 独立模块：不改动既有棋盘/对局逻辑，只在 FEN 对话框里提供一个“摆子”入口。
 * 交互：点选调色板棋子后点格子放置；按住棋盘上的棋子可拖动（拖出棋盘即删除）；
 *       橡皮擦点格子清空。输出标准 FEN 交给原「载入局面」流程。 */
(function () {
  'use strict';

  var LET = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
  var NAME = { pawn: '兵', knight: '马', bishop: '象', rook: '车', queen: '后', king: '王' };
  var WHITE = ['wking', 'wqueen', 'wrook', 'wbishop', 'wknight', 'wpawn'];
  var BLACK = ['bking', 'bqueen', 'brook', 'bbishop', 'bknight', 'bpawn'];

  var board = [];          // 64 格：0=a8 … 63=h1，存棋子键或 null
  var selected = null;     // 当前选中的调色板键，'erase' 表示橡皮擦
  var els = {};
  var drag = null;
  var inited = false;

  function $(id) { return document.getElementById(id); }

  /* 与 UI.renderBoard 相同的取图逻辑（自定义图片 → lichess 图片 → 内置 SVG） */
  function pieceInner(key) {
    try {
      var U = window.UI;
      if (U && U.PIECE_DATA && U.PIECE_DATA[key]) return '<img src="' + U.PIECE_DATA[key] + '" alt="">';
      if (U && U.PIECE_SET && U.PIECE_FILE &&
        (!U.PIECE_AVAIL || U.PIECE_AVAIL[U.PIECE_FILE[key]])) {
        return '<img src="' + U.PIECE_SET + U.PIECE_FILE[key] + '.' + (U.PIECE_EXT || 'svg') + '" alt="">';
      }
      return (U && U.PIECE_SVG && U.PIECE_SVG[key]) || '';
    } catch (e) { return ''; }
  }

  /* ---------------- 棋盘 ---------------- */
  function buildGrid() {
    var grid = els.grid;
    if (!grid || grid.childElementCount) return;
    for (var i = 0; i < 64; i++) {
      // 显示顺序从左上角（a8）开始；内部统一用棋盘坐标：a1=0 … h8=63（与 core-chess 一致）
      var sq = (7 - (i >> 3)) * 8 + (i & 7);
      var file = sq & 7, rank = (sq >> 3) + 1;
      var cell = document.createElement('div');
      cell.className = 'ed-sq ' + (((file + rank) % 2) ? 'dark' : 'light');
      cell.dataset.sq = sq;
      cell.addEventListener('pointerdown', function (e) {
        onCellDown(+this.dataset.sq, e);
      });
      grid.appendChild(cell);
    }
    els.cells = Array.prototype.slice.call(grid.children);
  }

  function render() {
    if (!els.cells) return;
    for (var i = 0; i < 64; i++) {
      var cell = els.cells[i];
      var sq = +cell.dataset.sq;
      var key = board[sq];
      cell.innerHTML = key ? '<div class="ed-piece">' + pieceInner(key) + '</div>' : '';
      cell.classList.toggle('sel', !!selected && selected !== 'erase' && key === selected);
    }
    updatePreview();
  }

  /* ---------------- 调色板 ---------------- */
  function buildPalette() {
    var pal = els.palette;
    if (!pal || pal.childElementCount) return;
    WHITE.concat(BLACK).forEach(function (key) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ed-pal ed-' + key;
      b.dataset.key = key;
      b.title = (key[0] === 'w' ? '白' : '黑') + NAME[key.slice(1)];
      b.innerHTML = pieceInner(key);
      b.addEventListener('click', function () { pick(this.dataset.key); });
      pal.appendChild(b);
    });
    var er = document.createElement('button');
    er.type = 'button';
    er.className = 'ed-pal ed-erase';
    er.dataset.key = 'erase';
    er.title = '橡皮擦（点格子清空）';
    er.innerHTML = '<span class="ed-erase-x">×</span>';
    er.addEventListener('click', function () { pick('erase'); });
    pal.appendChild(er);
    var clr = document.createElement('button');
    clr.type = 'button';
    clr.className = 'btn small';
    clr.textContent = '清空棋盘';
    clr.addEventListener('click', function () { board = blank(); render(); });
    pal.appendChild(clr);
  }

  function pick(key) {
    selected = (selected === key) ? null : key;
    var pals = els.palette.querySelectorAll('.ed-pal');
    for (var i = 0; i < pals.length; i++) {
      pals[i].classList.toggle('on', pals[i].dataset.key === selected);
    }
    render();
  }

  /* ---------------- 指针交互 ---------------- */
  function onCellDown(idx, e) {
    e.preventDefault();
    if (selected) {
      if (selected === 'erase') { board[idx] = null; render(); return; }
      board[idx] = selected;
      render();
      return;
    }
    if (!board[idx]) return;
    drag = { from: idx, key: board[idx], moved: false, ghost: null };
    var g = document.createElement('div');
    g.className = 'ed-ghost';
    g.innerHTML = pieceInner(board[idx]);
    document.body.appendChild(g);
    drag.ghost = g;
    moveGhost(e.clientX, e.clientY);
  }

  function moveGhost(x, y) {
    if (!drag || !drag.ghost) return;
    drag.ghost.style.left = x + 'px';
    drag.ghost.style.top = y + 'px';
  }

  function cellAt(x, y) {
    var el = document.elementFromPoint(x, y);
    if (!el || !el.closest) return null;
    var cell = el.closest('.ed-sq');
    return cell ? +cell.dataset.sq : null;
  }

  function onMove(e) {
    if (!drag) return;
    drag.moved = true;
    moveGhost(e.clientX, e.clientY);
    e.preventDefault();
  }

  function onUp(e) {
    if (!drag) return;
    var d = drag;
    drag = null;
    if (d.ghost) d.ghost.remove();
    if (!d.moved) return;
    var to = cellAt(e.clientX, e.clientY);
    if (to === null) {
      board[d.from] = null;          // 拖出棋盘 = 删除该子
    } else if (to !== d.from) {
      board[to] = d.key;
      board[d.from] = null;
    }
    render();
  }

  /* ---------------- FEN ---------------- */
  function blank() { return new Array(64).fill(null); }

  function buildFen() {
    var out = '';
    for (var r = 7; r >= 0; r--) {
      var empty = 0, row = '';
      for (var f = 0; f < 8; f++) {
        var k = board[r * 8 + f];
        if (!k) { empty++; continue; }
        if (empty) { row += empty; empty = 0; }
        var l = LET[k.slice(1)] || 'p';
        row += (k.charAt(0) === 'w') ? l.toUpperCase() : l;
      }
      if (empty) row += empty;
      out += (r === 7 ? '' : '/') + row;
    }
    var cast = (els.castK.checked ? 'K' : '') + (els.castQ.checked ? 'Q' : '') +
      (els.castk.checked ? 'k' : '') + (els.castq.checked ? 'q' : '');
    return out + ' ' + (els.turn.value === 'b' ? 'b' : 'w') + ' ' + (cast || '-') + ' - 0 1';
  }

  function updatePreview() {
    if (els.preview) els.preview.textContent = buildFen();
    // 实时合法性提示：改一格就能看到能不能导入
    if (els.status) {
      var err = (typeof window.checkFenImport === 'function') ? window.checkFenImport(buildFen()) : '';
      els.status.textContent = err ? '✘ ' + err : '✔ 局面合法，可导入';
    }
  }

  /* 把 FEN 载入编辑棋盘（用于「取当前局面」与再次打开时回填） */
  function loadFen(fen) {
    board = blank();
    try {
      var pos = new Position(fen);
      var b = pos.board;
      for (var i = 0; i < 64; i++) {
        var p = b[i];
        if (!p) continue;
        board[i] = (p & 8 ? 'b' : 'w') + ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'][p & 7];
      }
      var parts = String(pos.fen()).split(' ');
      els.turn.value = parts[1] === 'b' ? 'b' : 'w';
      var cast = parts[2] || '-';
      els.castK.checked = cast.indexOf('K') >= 0;
      els.castQ.checked = cast.indexOf('Q') >= 0;
      els.castk.checked = cast.indexOf('k') >= 0;
      els.castq.checked = cast.indexOf('q') >= 0;
    } catch (e) {
      els.castK.checked = els.castQ.checked = els.castk.checked = els.castq.checked = false;
    }
    selected = null;
    var pals = els.palette ? els.palette.querySelectorAll('.ed-pal') : [];
    for (var j = 0; j < pals.length; j++) pals[j].classList.remove('on');
    render();
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    if (inited) return true;
    els.grid = $('edGrid');
    els.palette = $('edPalette');
    els.turn = $('edTurn');
    els.castK = $('edCastK'); els.castQ = $('edCastQ');
    els.castk = $('edCastk'); els.castq = $('edCastq');
    els.preview = $('edFenPreview');
    els.status = $('edStatus');
    if (!els.grid || !els.palette || !els.turn) return false;
    els.cells = null;
    buildGrid();
    buildPalette();
    document.addEventListener('pointermove', onMove, { passive: false });
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
    var btnCur = $('edBtnCurrent');
    if (btnCur) btnCur.addEventListener('click', function () {
      try { loadFen(window.APP && APP.pos ? APP.pos.fen() : START_FEN); }
      catch (e) { loadFen(START_FEN); }
    });
    var btnLoad = $('edBtnLoad');
    if (btnLoad) btnLoad.addEventListener('click', function () {
      var fen = buildFen();
      // v1.2.3：完整合法性校验（缺王/两王相邻/兵在底线/超子力/非行棋方被将）
      var err = (typeof window.checkFenImport === 'function') ? window.checkFenImport(fen) : '';
      if (err) {
        if (window.UI) UI.toast('局面无效：' + err, false);
        if (els.status) els.status.textContent = '✘ ' + err;
        return;
      }
      var inp = $('fenInput');
      if (inp) inp.value = fen;
      if (window.UI) UI.hideDialog('dlgEditor');
      var load = $('btnFenLoad');
      if (load) load.click();
    });
    [els.turn, els.castK, els.castQ, els.castk, els.castq].forEach(function (el) {
      if (el) el.addEventListener('change', updatePreview);
    });
    inited = true;
    return true;
  }

  function open() {
    if (!init()) return;
    if (window.UI) {
      UI.hideAllDialogs();
      UI.showDialog('dlgEditor');
    }
    var fen = null;
    try { fen = (window.APP && APP.pos) ? APP.pos.fen() : START_FEN; } catch (e) { fen = START_FEN; }
    loadFen(fen || START_FEN);
  }

  window.BOARD_EDITOR = { open: open, buildFen: buildFen, loadFen: loadFen, _board: function () { return board; } };
})();
