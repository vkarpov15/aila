import { beforeEach, describe, expect, it } from 'vitest';
import { attr, element, elementClose, elementOpen, patch, patchElement, skip, text } from '../index.js';

let root;

beforeEach(() => {
  root = document.createElement('div');
});

describe('patch', () => {
  it('renders elements, attributes and text', () => {
    patch(root, () => {
      element('h1', { class: 'title' }, 'Hello');
      element('p', () => {
        text('Count: ');
        element('strong', 0);
      });
      element('hr');
    });
    expect(root.innerHTML).toBe('<h1 class="title">Hello</h1><p>Count: <strong>0</strong></p><hr>');
  });

  it('reuses nodes with the same tag at the same position', () => {
    const render = (title, count) => () => {
      element('h1', title);
      element('p', { 'data-count': count }, `${count} items`);
    };
    patch(root, render('Before', 1));
    const [h1, p] = root.children;
    const text = h1.firstChild;

    patch(root, render('After', 2));
    expect(root.children[0]).toBe(h1);
    expect(root.children[1]).toBe(p);
    expect(h1.firstChild).toBe(text);
    expect(root.innerHTML).toBe('<h1>After</h1><p data-count="2">2 items</p>');
  });

  it('replaces nodes whose tag changed', () => {
    patch(root, () => {
      element('p', 'one');
      text('two');
    });
    const p = root.firstChild;

    patch(root, () => {
      element('div', 'one');
      element('span', 'two');
    });
    expect(root.firstChild).not.toBe(p);
    expect(root.innerHTML).toBe('<div>one</div><span>two</span>');

    patch(root, () => text('three'));
    expect(root.innerHTML).toBe('three');
  });

  it('removes children and attributes that are no longer rendered', () => {
    patch(root, () => {
      element('p', { id: 'a', title: 'A' }, 'a');
      element('p', 'b');
    });
    patch(root, () => element('p', { id: 'a' }, 'a'));
    expect(root.innerHTML).toBe('<p id="a">a</p>');
  });

  it('only writes attributes and text that changed', () => {
    const render = value => () => element('p', { title: 'same' }, value);
    patch(root, render(1));
    const p = root.firstChild;
    const writes = [];
    p.setAttribute = name => writes.push(name);

    patch(root, render(1));
    patch(root, render('1'));
    expect(writes).toEqual([]);
    expect(p.textContent).toBe('1');
  });

  it('formats text, reformatting only when the value or formatter changes', () => {
    let calls = 0;
    const upper = value => {
      calls++;
      return value.toUpperCase();
    };
    const lower = value => value.toLowerCase();
    patch(root, () => text('Hi', upper));
    patch(root, () => text('Hi', upper));
    expect(root.textContent).toBe('HI');
    expect(calls).toBe(1);

    patch(root, () => text('Hi', lower));
    expect(root.textContent).toBe('hi');
  });

  it('adopts attributes on existing markup and removes the ones not rendered', () => {
    root.innerHTML = '<p class="old" title="keep">text</p>';
    const p = root.firstChild;
    patch(root, () => element('p', { title: 'keep' }, 'text'));
    expect(root.firstChild).toBe(p);
    expect(root.innerHTML).toBe('<p title="keep">text</p>');
  });

  it('applies statics once and keeps them while the same object is passed', () => {
    const statics = { type: 'button' };
    patch(root, () => element('button', { statics, class: 'a' }, 'Go'));
    const button = root.firstChild;
    const writes = [];
    const setAttribute = button.setAttribute.bind(button);
    button.setAttribute = (name, value) => {
      writes.push(name);
      setAttribute(name, value);
    };

    patch(root, () => element('button', { statics, class: 'b' }, 'Go'));
    expect(writes).toEqual(['class']);
    expect(button.outerHTML).toBe('<button type="button" class="b">Go</button>');

    // Dropping statics removes them like any other omitted attribute
    patch(root, () => element('button', 'Go'));
    expect(button.outerHTML).toBe('<button>Go</button>');
  });

  it('reapplies statics when a different object is passed', () => {
    patch(root, () => element('input', { statics: { type: 'text', name: 'q' } }));
    patch(root, () => element('input', { statics: { type: 'search' } }));
    expect(root.innerHTML).toBe('<input type="search">');
  });

  it('throws when an attribute overrides a static', () => {
    expect(() => patch(root, () => {
      element('input', { statics: { type: 'text' }, type: 'search' });
    })).toThrow('Cannot override static attribute type');
  });

  it('supports elementOpen, attr and elementClose', () => {
    const statics = { type: 'submit' };
    const render = disabled => () => {
      elementOpen('button', statics);
      if (disabled) {
        attr('disabled', '');
      }
      text('Save');
      elementClose();
    };
    patch(root, render(true));
    expect(root.innerHTML).toBe('<button type="submit" disabled="">Save</button>');
    patch(root, render(false));
    expect(root.innerHTML).toBe('<button type="submit">Save</button>');
  });

  it('attaches @event handlers', () => {
    const clicks = [];
    patch(root, () => element('button', { '@click': event => clicks.push(event.type) }, 'Go'));
    const button = root.firstChild;
    button.click();
    expect(clicks).toEqual(['click']);
    expect(button.outerHTML).toBe('<button>Go</button>');

    // Custom events work the same way
    patch(root, () => element('div', { '@my-event': event => clicks.push(event.detail) }));
    root.firstChild.dispatchEvent(new CustomEvent('my-event', { detail: 42 }));
    expect(clicks).toEqual(['click', 42]);
  });

  it('switches to the latest handler without registering the listener again', () => {
    const calls = [];
    const render = label => () => element('button', { '@click': () => calls.push(label) });
    patch(root, render('first'));
    const button = root.firstChild;
    let added = 0;
    const addEventListener = button.addEventListener.bind(button);
    button.addEventListener = (...args) => {
      added++;
      addEventListener(...args);
    };

    patch(root, render('second'));
    button.click();
    expect(calls).toEqual(['second']);
    expect(added).toBe(0);
  });

  it('removes @event handlers that are no longer rendered', () => {
    const calls = [];
    patch(root, () => element('input', {
      '@click': () => calls.push('click'),
      '@focus': () => calls.push('focus')
    }));
    const input = root.firstChild;

    patch(root, () => element('input', { '@focus': () => calls.push('focus') }));
    input.click();
    input.dispatchEvent(new Event('focus'));
    expect(calls).toEqual(['focus']);
  });

  it('keeps @event handlers passed as statics', () => {
    let clicks = 0;
    const statics = { '@click': () => clicks++ };
    patch(root, () => element('button', { statics }));
    patch(root, () => element('button', { statics }));
    root.firstChild.click();
    expect(clicks).toBe(1);

    expect(() => patch(root, () => {
      element('button', { statics, '@click': () => {} });
    })).toThrow('Cannot override static attribute @click');
  });

  it('skip() preserves the children of the current element', () => {
    patch(root, () => element('div', 'placeholder'));
    const div = root.firstChild;
    div.innerHTML = '<canvas></canvas>';

    patch(root, () => element('div', { class: 'chart' }, skip));
    expect(root.innerHTML).toBe('<div class="chart"><canvas></canvas></div>');
  });

  it('skip() preserves the children of the root', () => {
    root.innerHTML = '<p>untouched</p>';
    patch(root, () => skip());
    expect(root.innerHTML).toBe('<p>untouched</p>');
  });

  it('throws when skip() comes after children', () => {
    expect(() => patch(root, () => {
      element('div', () => {
        element('span');
        skip();
      });
    })).toThrow('skip() must precede children');
  });

  it('throws when rendering children after skip()', () => {
    expect(() => patch(root, () => {
      element('div', () => {
        skip();
        element('span');
      });
    })).toThrow('Cannot render children after skip()');
  });

  it('renders into a nested patch() and then carries on with the outer one', () => {
    const inner = document.createElement('div');
    patch(root, () => {
      element('p', () => {
        text('before');
        patch(inner, () => element('span', 'inner'));
        text(' after');
      });
      element('hr');
    });
    expect(inner.innerHTML).toBe('<span>inner</span>');
    expect(root.innerHTML).toBe('<p>before after</p><hr>');
  });

  it('restores the outer patch() when a nested one throws', () => {
    const inner = document.createElement('div');
    patch(root, () => {
      element('p', () => {
        expect(() => patch(inner, () => {
          element('span', () => {
            throw new Error('boom');
          });
        })).toThrow('boom');
        text('still here');
      });
    });
    expect(root.innerHTML).toBe('<p>still here</p>');
  });

  it('throws when helpers are called outside patch(), including after a patch() threw', () => {
    expect(() => patch(root, () => {
      element('div', () => {
        throw new Error('boom');
      });
    })).toThrow('boom');

    for (const helper of [() => element('p'), () => text('a'), () => attr('a', 'b'), skip, elementClose]) {
      expect(helper).toThrow('Must be called inside patch()');
    }
  });

  it('element() and elementOpen() return the element', () => {
    let p;
    let div;
    patch(root, () => {
      p = element('p', 'a');
      div = elementOpen('div');
      elementClose();
    });
    expect(p).toBe(root.children[0]);
    expect(div).toBe(root.children[1]);
  });

  it('patchElement() re-renders an element in place and leaves its siblings alone', () => {
    const items = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];
    // A component that re-renders only itself when clicked
    function listItem(item) {
      const li = element('li', () => {
        text(item.name);
        element('button', { '@click': () => {
          item.name = item.name.toUpperCase();
          patchElement(li, () => listItem(item));
        } }, 'Shout');
      });
    }
    patch(root, () => element('ul', () => items.forEach(listItem)));
    const lis = [...root.querySelectorAll('li')];
    const writes = [];
    new MutationObserver(records => writes.push(...records)).observe(root, { subtree: true, characterData: true, childList: true });

    lis[1].querySelector('button').click();
    expect(root.querySelector('ul').innerHTML).toBe('<li>a<button>Shout</button></li><li>B<button>Shout</button></li><li>c<button>Shout</button></li>');
    expect([...root.querySelectorAll('li')]).toEqual(lis);
    return Promise.resolve().then(() => {
      expect(writes.map(record => record.target)).toEqual([lis[1].firstChild]);
    });
  });

  it('patchElement() returns the element, replacing it when the tag changes', () => {
    patch(root, () => {
      element('p', 'first');
      element('p', 'second');
    });
    const [first, second] = root.children;
    expect(patchElement(second, () => element('p', 'changed'))).toBe(second);

    const replacement = patchElement(second, () => element('div', 'replaced'));
    expect(replacement).not.toBe(second);
    expect(root.firstChild).toBe(first);
    expect(root.innerHTML).toBe('<p>first</p><div>replaced</div>');
  });

  it('patchElement() throws unless exactly one node is rendered', () => {
    patch(root, () => element('p'));
    const p = root.firstChild;
    expect(() => patchElement(p, () => {})).toThrow('patchElement() must render exactly one node');
    expect(() => patchElement(p, () => {
      element('p');
      element('p');
    })).toThrow('patchElement() must render exactly one node');
  });

  it('throws on unbalanced elementOpen and elementClose', () => {
    expect(() => patch(root, () => elementClose())).toThrow('Unexpected elementClose');
    expect(() => patch(root, () => elementOpen('div'))).toThrow('Missing elementClose');
  });
});
