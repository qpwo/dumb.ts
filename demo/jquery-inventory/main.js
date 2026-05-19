/**
 * Static demo app showing dumb.ts with jQuery delegated events.
 * Build first with npm run build, then serve the repo root and open this file.
 */
import {
  ask,
  get,
  need,
  set,
  watch
} from '../../dist/dumb.js';

boot();
bindEvents();

function boot() {
  watch('inventory-query', renderTable);
  watch('inventory-filter', renderVisibleRows);
  watch('sys:errors', renderErrors);
  set('inventory-filter', '');
  loadInventory();
}

function bindEvents() {
  $(document).on('input', '#filter', function onFilter() {
    set('inventory-filter', this.value.toLowerCase());
  });
  $(document).on('click', '[data-action="buy"]', function onBuy() {
    buy($(this).closest('[data-id]').data('id'));
  });
  $(document).on('click', '[data-error]', function onDismissError() {
    var errors = get('sys:errors') || [];
    var i = Number($(this).data('error'));
    set('sys:errors', errors.filter(function keep(_, j) {
      return j !== i;
    }));
  });
}

function loadInventory() {
  ask('inventory-query', async function worker() {
    await delay(300);
    return Array.from({ length: 200 }, function product(_, i) {
      var id = 'product:' + i;
      set(id, {
        id,
        name: 'Enterprise Server v' + i,
        stock: 3 + i % 8
      });
      watch(id, renderRow);
      watch('buy:' + id, function renderBuy() {
        renderRow(need(id));
      });
      return id;
    });
  }).catch(function failed(error) {
    console.error(error);
  });
}

function renderTable(query) {
  if (!query || query.loading) {
    $('#status').text('loading inventory');
    return;
  }
  if (query.error) {
    $('#status').text('failed: ' + query.error.message);
    return;
  }
  $('#status').text(String(query.data.length) + ' products');
  $('#rows').html(query.data.map(rowHtml).join(''));
  renderVisibleRows();
}

function rowHtml(id) {
  return [
    '<tr data-id="' + escapeHtml(id) + '">',
    '<td class="name"></td>',
    '<td class="stock"></td>',
    '<td><button data-action="buy">buy</button><span class="error"></span></td>',
    '</tr>'
  ].join('');
}

function renderVisibleRows() {
  var query = get('inventory-query');
  if (!query || !query.data) return;
  query.data.forEach(function render(id) {
    renderRow(need(id));
  });
}

function renderRow(product) {
  var filter = get('inventory-filter') || '';
  var action = get('buy:' + product.id);
  var visible = product.name.toLowerCase().includes(filter);
  var row = $('[data-id="' + cssEscape(product.id) + '"]');
  row.toggle(visible);
  row.toggleClass('out', product.stock <= 0);
  row.find('.name').text(product.name);
  row.find('.stock').text(product.stock + ' left');
  row.find('button').prop('disabled', Boolean(action && action.loading) || product.stock <= 0);
  row.find('.error').text(action && action.error ? ' failed' : '');
}

function buy(id) {
  var product = need(id);
  if (product.stock <= 0) return;
  var next = {
    ...product,
    stock: product.stock - 1
  };
  set(id, next);
  ask('buy:' + id, async function worker() {
    await delay(200);
    if (Math.random() < 0.2) throw new Error('fake db timeout for ' + id);
    return next;
  }, next).catch(function failed(error) {
    set(id, product);
    console.error(error);
  });
}

function renderErrors(errors) {
  $('#errors').html((errors || []).map(function html(error, i) {
    return '<div>system error: ' + escapeHtml(error.message) + ' <button data-error="' + i + '">dismiss</button></div>';
  }).join(''));
}

function delay(ms) {
  return new Promise(function sleep(resolve) {
    setTimeout(resolve, ms);
  });
}

function cssEscape(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}

function escapeHtml(value) {
  var div = document.createElement('div');
  div.textContent = String(value);
  return div.innerHTML;
}
