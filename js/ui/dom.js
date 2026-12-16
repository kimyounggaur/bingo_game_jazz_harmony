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

function setProps(el, props) {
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
    else el.setAttribute(key, String(value));
  }
}

/**
 * 요소 하나를 만든다.
 *   h('button', { class: 'btn', onClick: fn }, '시작')
 */
export function h(tag, props = null, ...children) {
  const el = document.createElement(tag);
  if (props) setProps(el, props);
  append(el, children);
  return el;
}

/** SVG 요소 하나를 만든다. */
export function svg(tag, attrs = null, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) setProps(el, attrs);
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

export function visibleFocusables(container) {
  return [...container.querySelectorAll(FOCUSABLE)]
    .filter((el) => !el.hidden && !(typeof el.closest === 'function' && el.closest('[hidden]')));
}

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
      const items = visibleFocusables(dialog);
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
    const auto = dialog.querySelector('[data-autofocus]');
    const autoVisible = auto && !auto.hidden && !(typeof auto.closest === 'function' && auto.closest('[hidden]'));
    const target = (autoVisible ? auto : null) || dialog.querySelector('.modal__title');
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

/**
 * 고를 수 있는 항목 묶음 (라디오 버튼). 화면 낭독기와 키보드가 그대로 동작한다.
 * @param {object} o
 * @param {string} [o.aside] legend 옆 작은 글
 * @param {Node} [o.lead] legend 바로 아래에 둘 요소 (뜻 글 등)
 * @param {string} [o.describedBy] 선택지마다 붙일 aria-describedby
 * @param {Node[]} [o.after] 선택지 아래에 둘 요소들 (설명, 경고 등)
 * @param {string} [o.className] fieldset에 더할 클래스
 */
export function radioGroup({ name, legend, options, value, onChange, hint = null, aside = null, lead = null, describedBy = null, after = null, className = '' }) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const group = h('fieldset', { class: `field ${className}`.trim(), 'data-field': name },
    h('legend', { class: 'field__legend' }, legend, aside ? h('small', null, aside) : null),
    lead,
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
          'aria-describedby': describedBy,
          onChange: () => onChange(opt.value),
        });
        return h('span', { class: 'seg__item' }, input, h('label', { class: 'seg__label', for: id }, opt.label));
      })),
    hint ? h('p', { class: 'field__hint' }, hint) : null,
    after);
  return group;
}

/**
 * 켜고 끄는 항목 (체크박스)
 * @param {object} o
 * @param {string} [o.hintId] 설명 글의 id (aria-describedby로 이어진다)
 * @param {string} [o.describedBy] aria-describedby. 없으면 hintId
 * @param {boolean} [o.disabled] 누를 수 없게 (줄 전체가 흐려진다)
 * @param {Node[]} [o.after] 설명 아래에 둘 요소들 (경고 등)
 */
export function toggle({ id, label, checked, onChange, hint = null, hintId = null, describedBy = null, disabled = false, after = null }) {
  const input = h('input', {
    type: 'checkbox',
    id,
    class: 'switch__input',
    checked: Boolean(checked),
    disabled: Boolean(disabled),
    'aria-describedby': describedBy || (hint && hintId ? hintId : null),
    onChange: () => onChange(input.checked),
  });
  return h('div', { class: `field field--switch${disabled ? ' is-off' : ''}` },
    h('div', { class: 'switch' }, input, h('label', { class: 'switch__label', for: id }, label)),
    hint ? h('p', { class: 'field__hint', id: hintId }, hint) : null,
    after);
}

/** 조건부 경고 글 한 줄 ("!" 아이콘 + 글). 처음에는 숨겨 둔다. */
export function warnLine(id, text) {
  return h('p', { class: 'field__warn', id, hidden: true },
    h('span', { class: 'field__warn-icon', 'aria-hidden': 'true' }, '!'),
    h('span', null, text));
}

/** 접는 묶음. 머리 버튼(aria-expanded)과 몸통(region)을 만든다. */
export function fold({ id, title, value = '', open = false, body = [] }) {
  const btnId = `fold-${id}-btn`;
  const bodyId = `fold-${id}-body`;
  const valueEl = h('span', { class: 'fold__value' }, value);
  const head = h('button', {
    type: 'button',
    class: 'fold__head',
    id: btnId,
    'aria-expanded': String(open),
    'aria-controls': bodyId,
    onClick: () => setOpen(head.getAttribute('aria-expanded') !== 'true'),
  },
  h('span', { class: 'fold__title' }, title),
  valueEl,
  h('span', { class: 'fold__arrow', 'aria-hidden': 'true' }, '▾'));
  const bodyEl = h('div', { class: 'fold__body', id: bodyId, role: 'region', 'aria-labelledby': btnId, hidden: !open }, body);
  const el = h('section', { class: 'fold', id: `fold-${id}`, 'data-open': String(open) },
    h('h2', { class: 'fold__heading' }, head),
    bodyEl);
  function setOpen(next) {
    head.setAttribute('aria-expanded', String(next));
    el.dataset.open = String(next);
    bodyEl.hidden = !next;
  }
  return {
    el,
    head,
    body: bodyEl,
    setOpen,
    get isOpen() {
      return head.getAttribute('aria-expanded') === 'true';
    },
    setValue(text) {
      valueEl.textContent = text;
    },
  };
}

/** 라디오 묶음의 선택만 바꾼다 (다시 그리지 않아 초점이 유지된다). */
export function setRadioValue(scope, name, value) {
  const want = JSON.stringify(value);
  for (const input of scope.querySelectorAll(`input[name="${name}"]`)) input.checked = input.value === want;
}

/** 아이콘 + 짧은 라벨 버튼. label은 보이는 글, name은 읽어 줄 이름(label을 포함해야 한다). */
export function iconButton({ action, label, name, icon, onClick }) {
  return h('button', {
    type: 'button',
    class: 'iconbtn',
    'data-action': action,
    'aria-label': name,
    title: name,
    onClick,
  }, icon, h('span', { class: 'iconbtn__label' }, label));
}

/**
 * 큰 카드 모양의 라디오 묶음 (첫 화면 단계 카드).
 * options: [{ value, num, name, badge, desc, examples, examplesLabel, arrows }]
 * id 규칙은 radioGroup과 같다 (`${name}-${i}`).
 */
export function choiceCards({ name, legend, options, value, onChange }) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  return h('fieldset', { class: 'field choices', 'data-field': name },
    h('legend', { class: 'sr-only' }, legend),
    options.map((opt, i) => {
      const id = `${name}-${i}`;
      const chips = [];
      opt.examples.forEach((ex, j) => {
        if (j > 0 && opt.arrows) chips.push(h('span', { class: 'chip chip--static chip--arrow', 'aria-hidden': 'true' }, '→'));
        chips.push(h('span', { class: 'chip chip--static' }, ex));
      });
      return h('span', { class: 'choice__item' },
        h('input', {
          type: 'radio',
          name,
          id,
          class: 'choice__input',
          value: JSON.stringify(opt.value),
          checked: same(opt.value, value),
          onChange: () => onChange(opt.value),
        }),
        h('label', { class: 'choice', for: id },
          h('span', { class: 'choice__num', 'aria-hidden': 'true' }, String(opt.num)),
          h('span', { class: 'choice__name' },
            h('span', { class: 'sr-only' }, `${opt.num}단계 `),
            opt.name,
            opt.badge ? h('span', { class: 'badge' }, opt.badge) : null),
          h('span', { class: 'choice__desc' }, opt.desc),
          h('span', { class: 'choice__chips', role: 'group', 'aria-label': opt.examplesLabel }, chips),
          h('span', { class: 'choice__mark', 'aria-hidden': 'true' }, '✓')));
    }));
}

/** '89%' → ['89', '%'], '3.2초' → ['3.2', '초'], '-' → '-' (숫자로 시작하지 않으면 그대로) */
export function numberParts(text) {
  const m = /^(-?\d+(?:\.\d+)?)(\D.*)$/.exec(String(text));
  return m ? [m[1], m[2]] : String(text);
}

/**
 * 숫자 하나를 크게 보여 주는 칸.
 * value가 [숫자, 단위] 배열이면 숫자는 크게, 단위는 작게 나눠 그린다 (글자는 '89%' 그대로 이어진다).
 */
export function statTile(label, value, note = null) {
  const shown = Array.isArray(value)
    ? [h('span', { class: 'stat__num' }, value[0]), h('span', { class: 'stat__unit' }, value[1])]
    : value;
  return h('div', { class: 'stat' },
    h('div', { class: 'stat__label' }, label),
    h('div', { class: 'stat__value' }, shown),
    note ? h('div', { class: 'stat__note' }, note) : null);
}
