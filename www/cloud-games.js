/* v1.2.0 网棋对局库：输入用户名免密获取 lichess / chess.com 最近 100 盘对局并一键复盘。
 * 独立模块，不改动任何既有评价/复盘逻辑；获取结果存 localStorage，重复打开直接读缓存。 */
(function () {
  'use strict';

  var AGREE_KEY = 'cr_cloud_agree';
  var CACHE_KEY = 'cr_cloud_cache';
  var MAX_GAMES = 100;

  function $(id) { return document.getElementById(id); }

  var els = {};

  function init() {
    els.user = $('cloudUser');
    els.platform = $('cloudPlatform');
    els.btnFetch = $('btnCloudFetch');
    els.status = $('cloudStatus');
    els.list = $('cloudList');
    els.meta = $('cloudMeta');
    if (!els.user || !els.btnFetch) return;
    els.btnFetch.addEventListener('click', function () { requestFetch(); });
    var ok = $('btnCloudAgreeOk');
    if (ok) ok.addEventListener('click', function () {
      try { localStorage.setItem(AGREE_KEY, '1'); } catch (e) {}
      UI.hideDialog('dlgCloudAgree');
      doFetch();
    });
    renderFromCache();
  }

  function requestFetch() {
    var agreed = false;
    try { agreed = localStorage.getItem(AGREE_KEY) === '1'; } catch (e) {}
    if (!agreed) { UI.showDialog('dlgCloudAgree'); return; }
    doFetch();
  }

  function doFetch() {
    var user = (els.user.value || '').trim();
    if (!user) { UI.toast('请先输入用户名', false); return; }
    var platform = els.platform.value === 'chess' ? 'chess' : 'lichess';
    els.btnFetch.disabled = true;
    els.status.textContent = '正在从 ' + (platform === 'chess' ? 'chess.com' : 'lichess.org') + ' 获取对局…';
    var p = platform === 'chess' ? fetchChessCom(user) : fetchLichess(user);
    p.then(function (games) {
      els.btnFetch.disabled = false;
      if (!games.length) {
        els.status.textContent = '未找到对局：用户名可能不存在，或该账号还没有公开对局。';
        return;
      }
      var cache = { platform: platform, username: user, fetchedAt: fmtNow(), games: games };
      var saved = writeCache(cache);
      els.status.textContent = '已获取 ' + games.length + ' 盘' +
        (saved ? '并保存到本机，之后打开无需重新获取' : '（本机保存失败，但本次仍可复盘）');
      renderList(cache);
    }).catch(function (e) {
      els.btnFetch.disabled = false;
      els.status.textContent = '获取失败：' + (e && e.message ? e.message : '网络错误');
      UI.toast('获取失败，请检查网络与用户名拼写', false);
    });
  }

  /* ---- lichess：一次请求返回多盘 PGN 文本 ---- */
  function fetchLichess(user) {
    var url = 'https://lichess.org/api/games/user/' + encodeURIComponent(user) +
      '?max=' + MAX_GAMES + '&clocks=false&evals=false&opening=false';
    return fetch(url, {
      headers: {
        'Accept': 'application/x-chess-pgn'
      }
    }).then(function (r) {
      if (r.status === 404) throw new Error('用户不存在（lichess.org）');
      if (r.status === 429) throw new Error('请求过于频繁，请几分钟后再试');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (text) { return parseMultiPgn(text, 'lichess', user); });
  }

  /* ---- chess.com：先取月份归档列表，再从最近月份逐个取对局 ---- */
  function fetchChessCom(user) {
    var u = encodeURIComponent(user).toLowerCase();
    var base = 'https://api.chess.com/pub/player/' + u + '/games/';
    return fetch(base + 'archives', {
      headers: { 'Accept': 'application/json' }
    }).then(function (r) {
      if (r.status === 404) throw new Error('用户不存在（chess.com）');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      var archives = (data && data.archives) || [];
      var i = archives.length - 1;
      var months = 0;
      var games = [];
      function next() {
        if (i < 0 || games.length >= MAX_GAMES || months >= 6) return Promise.resolve(games);
        months++;
        return fetch(archives[i], { headers: { 'Accept': 'application/json' } }).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }).then(function (d) {
          var list = (d && d.games) || [];
          for (var j = list.length - 1; j >= 0 && games.length < MAX_GAMES; j--) {
            if (list[j] && list[j].pgn) games.push(makeEntry(String(list[j].pgn), 'chess', user));
          }
          i--;
          return next();
        });
      }
      return next();
    });
  }

  /* ---- PGN 解析 ---- */
  function pgnHeaders(pgn) {
    var h = {};
    var re = /\[(\w+)\s+"([^"]*)"\]/g;
    var m;
    while ((m = re.exec(pgn)) !== null) h[m[1]] = m[2];
    return h;
  }

  /* 多盘 PGN 按 [Event " 边界切分（对任意空行风格都稳定） */
  function parseMultiPgn(text, platform, username) {
    var t = String(text).replace(/\r\n/g, '\n').trim();
    if (!t) return [];
    var starts = [];
    var re = /\[Event\s+"/g;
    var m;
    while ((m = re.exec(t)) !== null) starts.push(m.index);
    if (!starts.length) return [];
    var games = [];
    for (var i = 0; i < starts.length && games.length < MAX_GAMES; i++) {
      var end = (i + 1 < starts.length) ? starts[i + 1] : t.length;
      var chunk = t.slice(starts[i], end).trim();
      if (chunk) games.push(makeEntry(chunk, platform, username));
    }
    return games;
  }

  function makeEntry(pgn, platform, username) {
    var h = pgnHeaders(pgn);
    var white = h.White || '?';
    var black = h.Black || '?';
    var uname = String(username || '').toLowerCase();
    var color = white.toLowerCase() === uname ? '白' : (black.toLowerCase() === uname ? '黑' : '');
    var date = h.UTCDate ? (h.UTCDate + (h.UTCTime ? ' ' + h.UTCTime.slice(0, 5) : '')) : (h.Date || '');
    return { pgn: pgn, platform: platform, white: white, black: black, result: h.Result || '*', date: date, color: color };
  }

  /* ---- 缓存 ---- */
  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var c = JSON.parse(raw);
      return (c && c.games && c.games.length) ? c : null;
    } catch (e) { return null; }
  }

  function writeCache(cache) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); return true; }
    catch (e) {
      try { localStorage.removeItem(CACHE_KEY); } catch (e2) {}
      return false;
    }
  }

  function renderFromCache() {
    var cache = readCache();
    if (cache) {
      els.user.value = cache.username || '';
      if (els.platform) els.platform.value = cache.platform === 'chess' ? 'chess' : 'lichess';
      renderList(cache);
    } else {
      if (els.list) els.list.innerHTML = '<div class="cloud-empty">尚无缓存对局。输入用户名后点击「获取对局」。</div>';
      if (els.meta) els.meta.textContent = '';
    }
  }

  /* ---- 列表渲染与复盘 ---- */
  function resultText(r) {
    if (r === '1-0') return '白胜';
    if (r === '0-1') return '黑胜';
    if (r === '1/2-1/2') return '和棋';
    return '进行中';
  }

  function fmtNow() {
    var d = new Date();
    function two(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
  }

  function renderList(cache) {
    if (els.meta) {
      els.meta.textContent = cache.username + '（' + (cache.platform === 'chess' ? 'chess.com' : 'lichess.org') +
        '）· 获取于 ' + cache.fetchedAt + ' · 共 ' + cache.games.length + ' 盘';
    }
    var html = '';
    for (var i = 0; i < cache.games.length; i++) {
      var g = cache.games[i];
      html += '<button class="cloud-item" data-idx="' + i + '">' +
        '<span class="ci-color">' + (g.color || '·') + '</span>' +
        '<span class="ci-players">' + esc(g.white) + ' 对 ' + esc(g.black) + '</span>' +
        '<span class="ci-result">' + resultText(g.result) + '</span>' +
        '<span class="ci-date">' + esc(g.date || '') + '</span>' +
        '</button>';
    }
    els.list.innerHTML = html || '<div class="cloud-empty">没有对局</div>';
    var btns = els.list.querySelectorAll('.cloud-item');
    for (var k = 0; k < btns.length; k++) {
      btns[k].addEventListener('click', function () { reviewOne(parseInt(this.getAttribute('data-idx'), 10)); });
    }
  }

  function reviewOne(idx) {
    var cache = readCache();
    if (!cache || !cache.games[idx]) { UI.toast('缓存已失效，请重新获取', false); return; }
    var game = importPgnText(cache.games[idx].pgn);
    if (!game) { UI.toast('该盘 PGN 解析失败', false); return; }
    UI.hideAllDialogs();
    App.game = {
      startFen: game.startFen, ucis: game.ucis, sans: game.sans,
      headers: game.headers, result: game.result, fenHistory: []
    };
    replayTo(game.ucis.length);
    App.gameMeta = game.sans.map(function (s) { return { san: s, cls: null }; });
    switchView('review');
    startReview(game);
  }

  /* 供自测使用 */
  window.CLOUD = {
    parseMultiPgn: parseMultiPgn,
    pgnHeaders: pgnHeaders,
    readCache: readCache,
    writeCache: writeCache,
    makeEntry: makeEntry,
    MAX_GAMES: MAX_GAMES
  };

  init();
})();
