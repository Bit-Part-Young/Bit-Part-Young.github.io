(function () {
  // Replace with your deployed Cloudflare Worker URL, e.g.:
  // 'https://bit-part-young-stats.your-subdomain.workers.dev'
  var API_BASE = 'https://bit-part-young-stats.3242809681.workers.dev';

  var widget = document.getElementById('stats-widget');
  var btn = document.getElementById('stats-btn');
  var panel = document.getElementById('stats-panel');
  if (!widget || !btn || !panel) return;

  var isZh = /^zh\b/i.test(document.documentElement.lang || '');
  var i18n = isZh
    ? { title: '站点统计', views: '浏览', visitors: '访客' }
    : { title: 'Site stats', views: 'Views', visitors: 'Visitors' };

  btn.setAttribute('aria-label', i18n.title);
  panel.setAttribute('aria-label', i18n.title);

  var labels = panel.querySelectorAll('[data-i18n]');
  for (var i = 0; i < labels.length; i++) {
    var key = labels[i].getAttribute('data-i18n');
    if (i18n[key]) labels[i].textContent = i18n[key];
  }

  var state = {
    pv: null,
    uv: null,
    clicks: {}
  };
  var lastFetchAt = 0;
  var lastClickAt = {};
  var CLICK_COOLDOWN_MS = 10000;

  function formatNum(value) {
    if (typeof value !== 'number' || !isFinite(value)) return '—';
    return value.toLocaleString();
  }

  function render() {
    var nodes = panel.querySelectorAll('[data-stat]');
    for (var j = 0; j < nodes.length; j++) {
      var statKey = nodes[j].getAttribute('data-stat');
      if (statKey === 'pv') {
        nodes[j].textContent = formatNum(state.pv);
      } else if (statKey === 'uv') {
        nodes[j].textContent = formatNum(state.uv);
      } else if (statKey && statKey.indexOf('click:') === 0) {
        var target = statKey.slice(6);
        nodes[j].textContent = formatNum(state.clicks[target]);
      }
    }
  }

  function applyPayload(data) {
    if (!data || typeof data !== 'object') return;
    if (typeof data.pv === 'number') state.pv = data.pv;
    if (typeof data.uv === 'number') state.uv = data.uv;
    if (data.clicks && typeof data.clicks === 'object') {
      state.clicks = data.clicks;
    }
    lastFetchAt = Date.now();
    render();
  }

  function apiUrl(path) {
    return API_BASE.replace(/\/+$/, '') + path;
  }

  function recordHit() {
    if (!API_BASE) return;
    fetch(apiUrl('/hit'), { method: 'POST', mode: 'cors' })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(applyPayload)
      .catch(function () {});
  }

  function refreshStats() {
    if (!API_BASE) return;
    if (Date.now() - lastFetchAt < 10000) return;
    fetch(apiUrl('/stats'), { method: 'GET', mode: 'cors' })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(applyPayload)
      .catch(function () {});
  }

  function trackClick(target) {
    if (!target) return;
    var now = Date.now();
    if (lastClickAt[target] && now - lastClickAt[target] < CLICK_COOLDOWN_MS) {
      return;
    }
    lastClickAt[target] = now;

    if (typeof state.clicks[target] === 'number') {
      state.clicks[target] += 1;
      render();
    }
    if (!API_BASE) return;

    var url = apiUrl('/click?target=' + encodeURIComponent(target));
    if (navigator.sendBeacon) {
      try {
        if (navigator.sendBeacon(url)) return;
      } catch (e) {}
    }
    fetch(url, { method: 'POST', mode: 'cors', keepalive: true }).catch(function () {});
  }

  function setOpen(open) {
    widget.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) refreshStats();
  }

  btn.addEventListener('click', function (e) {
    e.stopPropagation();
    setOpen(!widget.classList.contains('is-open'));
  });

  widget.addEventListener('mouseenter', function () {
    refreshStats();
  });

  document.addEventListener('click', function (e) {
    if (!widget.contains(e.target)) setOpen(false);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') setOpen(false);
  });

  var links = document.querySelectorAll('a[data-track]');
  for (var k = 0; k < links.length; k++) {
    (function (link) {
      var target = link.getAttribute('data-track');
      link.addEventListener('click', function () {
        trackClick(target);
      });
      link.addEventListener('auxclick', function (e) {
        if (e.button === 1) trackClick(target);
      });
    })(links[k]);
  }

  recordHit();
})();
