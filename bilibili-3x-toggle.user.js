// ==UserScript==
// @name         Bilibili 3x Toggle
// @namespace    https://example.com/
// @version      1.1.0
// @description  Add a 3.0x playback option to the Bilibili player and toggle between 3.0x and 1.0x with a configurable shortcut key.
// @author       Codex
// @match        https://www.bilibili.com/video/*
// @match        https://www.bilibili.com/list/*
// @match        https://www.bilibili.com/medialist/play/*
// @match        https://www.bilibili.com/bangumi/play/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// ==/UserScript==

(function () {
  'use strict';

  const TARGET_RATE = 3;
  const DEFAULT_RATE = 1;
  const DEFAULT_SHORTCUT = 'L';
  const SHORTCUT_STORAGE_KEY = 'toggleShortcutKey';
  const RATE_BUTTON_SELECTOR = '.bpx-player-ctrl-playbackrate';
  const RATE_RESULT_SELECTOR = '.bpx-player-ctrl-playbackrate-result';
  const RATE_MENU_SELECTOR = '.bpx-player-ctrl-playbackrate-menu';
  const RATE_ITEM_SELECTOR = '.bpx-player-ctrl-playbackrate-menu-item';
  const ACTIVE_CLASS = 'bpx-state-active';
  const CUSTOM_ITEM_FLAG = 'data-bilibili-3x-toggle';
  const CUSTOM_ITEM_SELECTOR = `[${CUSTOM_ITEM_FLAG}="true"]`;

  let currentVideo = null;
  let refreshPending = false;
  let shortcutKey = DEFAULT_SHORTCUT;
  let menuCommandIds = [];
  const DISALLOWED_SHORTCUT_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta']);

  function normalizeShortcutKey(rawValue) {
    const value = String(rawValue || '').trim();
    if (!value) {
      return '';
    }

    const lowerValue = value.toLowerCase();
    const aliasMap = {
      ' ': 'Space',
      space: 'Space',
      '空格': 'Space',
      enter: 'Enter',
      return: 'Enter',
      '回车': 'Enter',
      esc: 'Escape',
      escape: 'Escape',
      '退出': 'Escape',
      tab: 'Tab',
      '制表': 'Tab',
      backspace: 'Backspace',
      '退格': 'Backspace',
      delete: 'Delete',
      del: 'Delete',
      '删除': 'Delete',
      arrowup: 'ArrowUp',
      arrowdown: 'ArrowDown',
      arrowleft: 'ArrowLeft',
      arrowright: 'ArrowRight',
      up: 'ArrowUp',
      down: 'ArrowDown',
      left: 'ArrowLeft',
      right: 'ArrowRight',
      '上': 'ArrowUp',
      '下': 'ArrowDown',
      '左': 'ArrowLeft',
      '右': 'ArrowRight'
    };

    if (aliasMap[lowerValue]) {
      return aliasMap[lowerValue];
    }

    if (/^f([1-9]|1[0-2])$/i.test(value)) {
      return value.toUpperCase();
    }

    if (value.length === 1) {
      return value.toUpperCase();
    }

    return value.slice(0, 1).toUpperCase() + value.slice(1);
  }

  function getShortcutDisplayValue(key) {
    return key === 'Space' ? '空格' : key;
  }

  function readStoredValue(name, fallbackValue) {
    if (typeof GM_getValue === 'function') {
      return GM_getValue(name, fallbackValue);
    }

    return window.localStorage.getItem(name) || fallbackValue;
  }

  function writeStoredValue(name, value) {
    if (typeof GM_setValue === 'function') {
      GM_setValue(name, value);
      return;
    }

    window.localStorage.setItem(name, value);
  }

  function loadShortcutKey() {
    const savedValue = readStoredValue(SHORTCUT_STORAGE_KEY, DEFAULT_SHORTCUT);
    const normalizedValue = normalizeShortcutKey(savedValue) || DEFAULT_SHORTCUT;

    if (normalizedValue !== savedValue) {
      writeStoredValue(SHORTCUT_STORAGE_KEY, normalizedValue);
    }

    return normalizedValue;
  }

  function saveShortcutKey(nextShortcutKey) {
    shortcutKey = normalizeShortcutKey(nextShortcutKey) || DEFAULT_SHORTCUT;
    writeStoredValue(SHORTCUT_STORAGE_KEY, shortcutKey);
    registerMenuCommands();
  }

  function promptForShortcut() {
    const input = window.prompt(
      '请输入新的快捷键。\n支持单个字母、数字，或 Space / Enter / F1-F12 等键。\n当前快捷键: ' +
        getShortcutDisplayValue(shortcutKey),
      shortcutKey
    );

    if (input === null) {
      return;
    }

    const normalizedKey = normalizeShortcutKey(input);
    if (!normalizedKey) {
      window.alert('快捷键不能为空。');
      return;
    }

    if (DISALLOWED_SHORTCUT_KEYS.has(normalizedKey)) {
      window.alert('不建议把 Shift、Ctrl、Alt、Meta 这类修饰键单独设为快捷键。');
      return;
    }

    saveShortcutKey(normalizedKey);
    window.alert('快捷键已更新为: ' + getShortcutDisplayValue(shortcutKey));
  }

  function resetShortcutKey() {
    saveShortcutKey(DEFAULT_SHORTCUT);
    window.alert('快捷键已恢复为默认值: ' + getShortcutDisplayValue(DEFAULT_SHORTCUT));
  }

  function unregisterMenuCommands() {
    if (typeof GM_unregisterMenuCommand !== 'function') {
      menuCommandIds = [];
      return;
    }

    menuCommandIds.forEach((commandId) => {
      GM_unregisterMenuCommand(commandId);
    });
    menuCommandIds = [];
  }

  function registerMenuCommands() {
    if (typeof GM_registerMenuCommand !== 'function') {
      return;
    }

    unregisterMenuCommands();
    menuCommandIds.push(
      GM_registerMenuCommand(
        '设置 3x 切换快捷键 (当前: ' + getShortcutDisplayValue(shortcutKey) + ')',
        promptForShortcut
      )
    );
    menuCommandIds.push(
      GM_registerMenuCommand('恢复默认快捷键 (' + getShortcutDisplayValue(DEFAULT_SHORTCUT) + ')', resetShortcutKey)
    );
  }

  function isEditableTarget(target) {
    if (!(target instanceof Element)) {
      return false;
    }

    return Boolean(
      target.closest(
        'input, textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"]'
      )
    );
  }

  function getVideo() {
    return document.querySelector('video');
  }

  function isSameRate(left, right) {
    return Math.abs(Number(left) - Number(right)) < 0.01;
  }

  function formatRate(rate) {
    if (Number.isInteger(rate) || Math.round(rate * 10) === rate * 10) {
      return `${rate.toFixed(1)}x`;
    }

    return `${rate.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}x`;
  }

  function getActiveRateLabel(rate) {
    return formatRate(rate);
  }

  function syncRateUI(rate) {
    const numericRate = Number(rate) || DEFAULT_RATE;

    document.querySelectorAll(RATE_MENU_SELECTOR).forEach((menu) => {
      let activeLabel = '';

      menu.querySelectorAll(RATE_ITEM_SELECTOR).forEach((item) => {
        const itemRate = Number(item.getAttribute('data-value'));
        const isActive = Number.isFinite(itemRate) && isSameRate(itemRate, numericRate);
        item.classList.toggle(ACTIVE_CLASS, isActive);

        if (isActive) {
          activeLabel = (item.textContent || '').trim();
        }
      });

      const container = menu.closest(RATE_BUTTON_SELECTOR);
      const resultNode = container ? container.querySelector(RATE_RESULT_SELECTOR) : null;
      if (resultNode) {
        resultNode.textContent = activeLabel || getActiveRateLabel(numericRate);
      }
    });
  }

  function setPlaybackRate(rate) {
    const video = getVideo();
    if (!video) {
      return false;
    }

    video.playbackRate = rate;
    syncRateUI(rate);
    return true;
  }

  function togglePlaybackRate() {
    const video = getVideo();
    if (!video) {
      return;
    }

    const nextRate = isSameRate(video.playbackRate, TARGET_RATE) ? DEFAULT_RATE : TARGET_RATE;
    setPlaybackRate(nextRate);
  }

  function createCustomRateItem() {
    const item = document.createElement('li');
    item.className = 'bpx-player-ctrl-playbackrate-menu-item';
    item.setAttribute('data-value', String(TARGET_RATE));
    item.setAttribute(CUSTOM_ITEM_FLAG, 'true');
    item.textContent = formatRate(TARGET_RATE);
    item.tabIndex = 0;

    item.addEventListener('click', () => {
      setPlaybackRate(TARGET_RATE);
    });

    item.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') {
        return;
      }

      event.preventDefault();
      setPlaybackRate(TARGET_RATE);
    });

    return item;
  }

  function ensureCustomRateItem() {
    document.querySelectorAll(RATE_MENU_SELECTOR).forEach((menu) => {
      if (menu.querySelector(CUSTOM_ITEM_SELECTOR)) {
        return;
      }

      const customItem = createCustomRateItem();
      const firstItem = menu.querySelector(RATE_ITEM_SELECTOR);

      if (firstItem) {
        menu.insertBefore(customItem, firstItem);
      } else {
        menu.appendChild(customItem);
      }
    });
  }

  function handleVideoRateChange() {
    if (!currentVideo) {
      return;
    }

    syncRateUI(currentVideo.playbackRate || DEFAULT_RATE);
  }

  function bindVideo() {
    const nextVideo = getVideo();
    if (nextVideo === currentVideo) {
      return;
    }

    if (currentVideo) {
      currentVideo.removeEventListener('ratechange', handleVideoRateChange);
    }

    currentVideo = nextVideo;

    if (currentVideo) {
      currentVideo.addEventListener('ratechange', handleVideoRateChange);
      syncRateUI(currentVideo.playbackRate || DEFAULT_RATE);
    }
  }

  function refresh() {
    ensureCustomRateItem();
    bindVideo();

    if (currentVideo) {
      syncRateUI(currentVideo.playbackRate || DEFAULT_RATE);
    }
  }

  function scheduleRefresh() {
    if (refreshPending) {
      return;
    }

    refreshPending = true;
    requestAnimationFrame(() => {
      refreshPending = false;
      refresh();
    });
  }

  function isShortcutMatch(event) {
    const normalizedEventKey = normalizeShortcutKey(event.key);
    return normalizedEventKey === shortcutKey;
  }

  function handleKeydown(event) {
    if (event.defaultPrevented || event.isComposing || event.repeat) {
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (!isShortcutMatch(event)) {
      return;
    }

    if (isEditableTarget(event.target)) {
      return;
    }

    if (!getVideo()) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();
    togglePlaybackRate();
  }

  const observer = new MutationObserver(() => {
    scheduleRefresh();
  });

  shortcutKey = loadShortcutKey();
  registerMenuCommands();
  document.addEventListener('keydown', handleKeydown, true);
  observer.observe(document.documentElement, { childList: true, subtree: true });

  refresh();
})();
