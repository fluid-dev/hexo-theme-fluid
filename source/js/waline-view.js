/* global CONFIG, Fluid */

(function(window, document) {
  'use strict';

  const waline = CONFIG.waline || {};

  if (!waline.serverURL) {
    console.warn('Waline: serverURL is not configured');
    return;
  }

  // 与 Waline 客户端 getServerURL 一致的地址归一化
  function getServerURL(serverURL) {
    let url = serverURL.replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(url)) {
      url = 'https://' + url;
    }
    return url;
  }

  const API_BASE = getServerURL(waline.serverURL) + '/api';
  const LANG = waline.lang || navigator.language;

  // 校验是否为有效的主机（始终排除本地开发环境）
  function validHost() {
    const hostname = window.location.hostname;
    return hostname !== 'localhost' && hostname !== '127.0.0.1' && hostname !== '[::1]';
  }

  // 校验是否为有效的独立访客（24小时内只计一次）
  function validUV() {
    const key = 'Waline_Pageview_UV_Flag';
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
      console.warn('Waline: localStorage is not available');
    }
    return true;
  }

  // 兼容旧版服务端返回的裸数字 / 对象结构
  function normalizeData(data) {
    if (Array.isArray(data)) {
      return data.map(item => (item && typeof item.time === 'number' ? item.time : 0));
    }
    if (typeof data === 'number') {
      return [data];
    }
    if (data && typeof data.time === 'number') {
      return [data.time];
    }
    return [];
  }

  // 查询计数，支持一次查询多个 path，返回与 path 顺序一致的计数数组
  async function getRecords(paths) {
    const query = `path=${encodeURIComponent(paths.join(','))}&type=time&lang=${encodeURIComponent(LANG)}`;
    try {
      const resp = await fetch(`${API_BASE}/article?${query}`);
      const res = await resp.json();
      if (!res || res.errno !== 0) {
        throw new Error((res && res.errmsg) || 'Unknown error');
      }
      return normalizeData(res.data);
    } catch (error) {
      console.error('Waline fetch error:', error);
      return [];
    }
  }

  // 自增计数（一次只能自增一个 path），返回自增后的计数，失败返回 null
  async function increment(target) {
    try {
      const resp = await fetch(`${API_BASE}/article?lang=${encodeURIComponent(LANG)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: target, type: 'time', action: 'inc' })
      });
      const res = await resp.json();
      if (!res || res.errno !== 0) {
        console.error('Waline increment error:', (res && res.errmsg) || 'Unknown error');
        return null;
      }
      const list = normalizeData(res.data);
      return list.length > 0 ? list[0] : null;
    } catch (error) {
      console.error('Waline increment error:', error);
      return null;
    }
  }

  async function addCount() {
    const enableIncr = CONFIG.web_analytics.enable && (!window.Fluid || !Fluid.ctx.dnt) && validHost();

    // 收集页面中实际存在的目标节点
    const targets = [];

    const pageCtn = document.querySelector('#waline-page-views-container');
    if (pageCtn) {
      const pathConfig = waline.path || 'window.location.pathname';
      const path = eval(pathConfig);
      const target = decodeURI(path.replace(/\/*(index.html)?$/, '/'));
      targets.push({ name: 'page', target, container: pageCtn, selector: '#waline-page-views' });
    }

    const pvCtn = document.querySelector('#waline-site-pv-container');
    if (pvCtn) {
      targets.push({ name: 'pv', target: 'site-pv', container: pvCtn, selector: '#waline-site-pv' });
    }

    const uvCtn = document.querySelector('#waline-site-uv-container');
    if (uvCtn) {
      targets.push({ name: 'uv', target: 'site-uv', container: uvCtn, selector: '#waline-site-uv' });
    }

    if (targets.length === 0) {
      return;
    }

    // 计算需要自增的目标与只需要读取的目标
    const incrTargets = [];
    const readOnlyTargets = [];
    const uvItem = targets.find(item => item.name === 'uv');
    const uvValid = enableIncr && uvItem ? validUV() : false;

    targets.forEach(item => {
      if (!enableIncr) {
        readOnlyTargets.push(item.target);
      } else if (item.name === 'uv') {
        if (uvValid) {
          incrTargets.push(item.target);
        } else {
          readOnlyTargets.push(item.target);
        }
      } else {
        incrTargets.push(item.target);
      }
    });

    // 汇总每个目标对应的计数
    const counts = {};

    // 自增目标逐个 POST（Waline 不支持批量自增）
    await Promise.all(incrTargets.map(async target => {
      const time = await increment(target);
      if (time !== null) {
        counts[target] = time;
      }
    }));

    // 只读目标合并为一次 GET
    if (readOnlyTargets.length > 0) {
      const list = await getRecords(readOnlyTargets);
      readOnlyTargets.forEach((target, index) => {
        if (typeof list[index] === 'number') {
          counts[target] = list[index];
        }
      });
    }

    // 将计数填充到对应元素并显示容器
    targets.forEach(item => {
      const ele = document.querySelector(item.selector);
      if (ele) {
        ele.textContent = typeof counts[item.target] === 'number' ? counts[item.target] : 0;
        item.container.style.display = 'inline';
      }
    });
  }

  addCount();
})(window, document);
