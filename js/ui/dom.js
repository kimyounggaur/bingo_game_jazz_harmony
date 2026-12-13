// 화면을 만드는 작은 도우미들. 틀(프레임워크) 없이 DOM을 직접 만든다.

const SVG_NS = 'http://www.w3.org/2000/svg';

function append(el, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(el, child);
    else if (typeof child === 'string' || typeof child === 'number') el.appendChild(document.createTextNode(String(child)));
    else el.appendChild(child);
  }
}

function setProps(el, props, isSvg) {
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.setAttribute('class', value);
    else if (key === 'text') el.textContent = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style' && typeof value === 'object') {
      for (const [prop, v] of Object.entries(value)) el.style.setProperty(prop, v);
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) el.setAttribute(key, '');
    else if (isSvg) el.setAttribute(key, String(value));
    else el.setAttribute(key, String(value));
  }
}

/**
 * 요소 하나를 만든다.
 *   h('button', { class: 'btn', onClick: fn }, '시작')
 */
export function h(tag, props = null, ...children) {
  const el = document.createElement(tag);
  if (props) setProps(el, props, false);
  append(el, children);
  return el;
}

/** SVG 요소 하나를 만든다. */
export function svg(tag, attrs = null, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) setProps(el, attrs, true);
  append(el, children);
  return el;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/** 안의 내용을 바꾼다. */
export function replace(node, ...children) {
  clear(node);
  append(node, children);
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * 화면 공통 기능: 대화 상자, 짧은 알림, 화면 낭독기용 안내.
 * alert / confirm 은 쓰지 않는다 (막아 두는 환경이 있다).
 */
export function createUi(root) {
  const live = h('div', { class: 'sr-only', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const toastBox = h('div', { class: 'toast-box', role: 'status', 'aria-live': 'polite' });
  document.body.append(live, toastBox);
  const open = [];

  function announce(text) {
    live.textContent = '';
    // 같은 문장을 연달아 넣어도 다시 읽도록 한 박자 뒤에 넣는다
    setTimeout(() => {
      live.textContent = text;
    }, 30);
  }

  function toast(text, ms = 2600) {
    const item = h('div', { class: 'toast' }, text);
    toastBox.appendChild(item);
    setTimeout(() => item.remove(), ms);
  }

  /**
   * 대화 상자.
   * @param {object} options
   * @param {string} options.title
   * @param {Node|Node[]|string} [options.body]
   * @param {{label: string, kind?: string, onClick?: function, keepOpen?: boolean, focus?: boolean}[]} [options.actions]
   * @param {function} [options.onDismiss] Esc나 바깥을 눌러 닫을 때
   * @param {boolean} [options.dismissible]
   * @returns {{el: HTMLElement, close: function}}
   */
  function modal({ title, body = null, actions = [], onDismiss = null, dismissible = true, wide = false, className = '' }) {
    const previous = document.activeElement;
    const titleId = `modal-title-${Date.now().toString(36)}-${open.length}`;
    let closed = false;

    function close() {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onDocKey, true);
      backdrop.remove();
      const idx = open.indexOf(api);
      if (idx >= 0) open.splice(idx, 1);
      if (open.length === 0) root.removeAttribute('inert');
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) previous.focus();
    }

    function dismiss() {
      if (!dismissible) return;
      close();
      if (onDismiss) onDismiss();
    }

    function onDocKey(e) {
      if (open[open.length - 1] !== api) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [...dialog.querySelectorAll(FOCUSABLE)];
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (!dialog.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    const buttons = actions.map((action) => h('button', {
      type: 'button',
      class: `btn ${action.kind ? `btn--${action.kind}` : ''}`,
      dataset: action.focus ? { autofocus: '1' } : {},
      onClick: () => {
        if (!action.keepOpen) close();
        if (action.onClick) action.onClick();
      },
    }, action.label));

    const dialog = h('div', {
      class: `modal ${wide ? 'modal--wide' : ''} ${className}`,
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId,
    },
    h('h2', { class: 'modal__title', id: titleId, tabindex: '-1' }, title),
    body ? h('div', { class: 'modal__body' }, body) : null,
    buttons.length ? h('div', { class: 'modal__actions' }, buttons) : null);

    const backdrop = h('div', {
      class: 'modal-backdrop',
      onMousedown: (e) => {
        if (e.target === backdrop) dismiss();
      },
    }, dialog);

    const api = { el: dialog, close };
    open.push(api);
    root.setAttribute('inert', '');
    document.addEventListener('keydown', onDocKey, true);
    document.body.appendChild(backdrop);
    const target = dialog.querySelector('[data-autofocus]') || dialog.querySelector('.modal__title');
    if (target) target.focus();
    return api;
  }

  /** 예/아니오를 묻는 대화 상자 */
  function confirm({ title, text, yes = '확인', no = '취소', danger = false, onYes, onNo = null }) {
    return modal({
      title,
      body: text ? h('p', null, text) : null,
      onDismiss: onNo,
      actions: [
        { label: no, kind: 'ghost', onClick: onNo, focus: true },
        { label: yes, kind: danger ? 'danger' : 'primary', onClick: onYes },
      ],
    });
  }

  return {
    announce,
    toast,
    modal,
    confirm,
    get modalOpen() {
      return open.length > 0;
    },
    closeAllModals() {
      for (const m of open.slice()) m.close();
    },
  };
}

/** 고를 수 있는 항목 묶음 (라디오 버튼). 화면 낭독기와 키보드가 그대로 동작한다. */
export function radioGroup({ name, legend, options, value, onChange, hint = null }) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const group = h('fieldset', { class: 'field' },
    h('legend', { class: 'field__legend' }, legend),
    h('div', { class: 'seg', role: 'presentation' },
      options.map((opt, i) => {
        const id = `${name}-${i}`;
        const input = h('input', {
          type: 'radio',
          name,
          id,
          class: 'seg__input',
          value: JSON.stringify(opt.value),
          checked: same(opt.value, value),
          disabled: Boolean(opt.disabled),
          onChange: () => onChange(opt.value),
        });
        return h('span', { class: 'seg__item' }, input, h('label', { class: 'seg__label', for: id }, opt.label));
      })),
    hint ? h('p', { class: 'field__hint' }, hint) : null);
  return group;
}

/** 켜고 끄는 항목 (체크박스) */
export function toggle({ id, label, checked, onChange, hint = null }) {
  const input = h('input', {
    type: 'checkbox',
    id,
    class: 'switch__input',
    checked: Boolean(checked),
    onChange: () => onChange(input.checked),
  });
  return h('div', { class: 'field field--switch' },
    h('div', { class: 'switch' }, input, h('label', { class: 'switch__label', for: id }, label)),
    hint ? h('p', { class: 'field__hint' }, hint) : null);
}

/** 숫자 하나를 크게 보여 주는 칸 */
export function statTile(label, value, note = null) {
  return h('div', { class: 'stat' },
    h('div', { class: 'stat__label' }, label),
    h('div', { class: 'stat__value' }, value),
    note ? h('div', { class: 'stat__note' }, note) : null);
}
