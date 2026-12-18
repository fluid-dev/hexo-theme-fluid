/* global CONFIG, Fluid */

(function(window, document) {
  'use strict';

  // 从配置读取服务器地址
  const COUNTER_CONFIG = (CONFIG.web_analytics && CONFIG.web_analytics['hexo-fluid-counter']) || {};
  const API_SERVER = COUNTER_CONFIG.server_url || '';

  if (!API_SERVER) {
    console.warn('Hexo Fluid Counter: server_url is not configured');
    return;
  }

  // 批量自增计数，返回自增后的计数
  function increment(targets) {
    if (!targets || targets.length === 0) {
      return Promise.resolve({});
    }

    return fetch(`${API_SERVER}/api/v1/counts/increment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targets })
    })
      .then(res => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        }
        return res.json();
      })
      .then(data => data.counts || {})
      .catch(error => {
        console.error('Hexo Fluid Counter increment error:', error);
        return {};
      });
  }

  // 只读查询计数
  function fetchCounts(targets) {
    if (!targets || targets.length === 0) {
      return Promise.resolve({});
    }

    return fetch(`${API_SERVER}/api/v1/counts?targets=${targets.map(encodeURIComponent).join(',')}`)
      .then(res => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        }
        return res.json();
      })
      .then(data => data.counts || {})
      .catch(error => {
        console.error('Hexo Fluid Counter fetch error:', error);
        return {};
      });
  }

  // 校验是否为有效的主机（排除本地开发环境）
  function validHost() {
    const ignoreLocal = COUNTER_CONFIG.ignore_local;
    if (ignoreLocal !== false) {
      const hostname = window.location.hostname;
      if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') {
        return false;
      }
    }
    return true;
  }

  // 校验是否为有效的独立访客（24小时内只计一次）
  function validUV() {
    const key = 'HexoFluidCounter_UV_Flag';
    const now = Date.now();

    try {
      const flag = localStorage.getItem(key);
      if (flag) {
        const lastVisit = parseInt(flag, 10);
        // 距离上次访问小于 24 小时则不计为新 UV
        if (now - lastVisit <= 86400000) {
          return false;
        }
      }
      localStorage.setItem(key, now.toString());
    } catch (e) {
      // localStorage 不可用时默认计为 UV
      console.warn('Hexo Fluid Counter: localStorage is not available');
    }
    return true;
  }

  function addCount() {
    const enableIncr = CONFIG.web_analytics.enable && (!window.Fluid || !Fluid.ctx.dnt) && validHost();

    const pageCtn = document.querySelector('#hexo-fluid-counter-page-views-container');
    const pvCtn = document.querySelector('#hexo-fluid-counter-site-pv-container');
    const uvCtn = document.querySelector('#hexo-fluid-counter-site-uv-container');
    const pageEle = document.querySelector('#hexo-fluid-counter-page-views');
    const pvEle = document.querySelector('#hexo-fluid-counter-site-pv');
    const uvEle = document.querySelector('#hexo-fluid-counter-site-uv');

    // 页面浏览量目标，基于当前路径
    let pageTarget = null;
    if (pageCtn) {
      const pathConfig = COUNTER_CONFIG.path || 'window.location.pathname';
      const path = eval(pathConfig);
      pageTarget = decodeURI(path.replace(/\/*(index.html)?$/, '/'));
    }

    // 需要自增的目标（自增接口返回自增后的值）
    const incrTargets = [];
    // 只需要读取（不自增）的目标
    const readTargets = [];

    if (pageCtn) {
      if (enableIncr) {
        incrTargets.push(pageTarget);
      } else {
        readTargets.push(pageTarget);
      }
    }

    if (pvCtn) {
      if (enableIncr) {
        incrTargets.push('site-pv');
      } else {
        readTargets.push('site-pv');
      }
    }

    if (uvCtn) {
      // UV 在 24 小时内只自增一次，未自增时仅读取计数
      if (enableIncr && validUV()) {
        incrTargets.push('site-uv');
      } else {
        readTargets.push('site-uv');
      }
    }

    // 同时发起自增与只读请求，尽量减少往返次数
    Promise.all([
      increment(incrTargets),
      fetchCounts(readTargets)
    ]).then(([incrCounts, readCounts]) => {
      const counts = Object.assign({}, readCounts, incrCounts);

      if (pageCtn) {
        if (pageEle) {
          pageEle.textContent = counts[pageTarget] || 0;
        }
        pageCtn.style.display = 'inline';
      }
      if (pvCtn) {
        if (pvEle) {
          pvEle.textContent = counts['site-pv'] || 0;
        }
        pvCtn.style.display = 'inline';
      }
      if (uvCtn) {
        if (uvEle) {
          uvEle.textContent = counts['site-uv'] || 0;
        }
        uvCtn.style.display = 'inline';
      }
    });
  }

  addCount();

})(window, document);
