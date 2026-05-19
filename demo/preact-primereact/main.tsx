// @ts-nocheck
import { h, render, Fragment } from 'preact';
import { useSyncExternalStore } from 'preact/compat';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Button } from 'primereact/button';
import { get, set, sub, has, ask } from '../../dist/dumb.js';

function useNode<T = any>(id: string, fallback?: any): T {
  if (fallback !== undefined && !has(id)) set(id, fallback);
  return useSyncExternalStore(
    (notify) => sub(id, notify),
    () => get(id)
  );
}

function boot() {
  // Read server-injected state synchronously (no waterfall, no loading spinner)
  const payload = (window as any).__SERVER_PAYLOAD__ || [];
  const ids = payload.map(p => {
    set(p.id, p);
    return { id: p.id };
  });
  set('inventory', {
    data: ids,
    loading: false,
    error: null
  });
}

const nameBody = (row: any) => <NameCell id={row.id} />;
const stockBody = (row: any) => <StockCell id={row.id} />;
const actionBody = (row: any) => <ActionCell id={row.id} />;

function NameCell({ id }: { id: string }) {
  const p = useNode(id);
  return <span>{p?.name}</span>;
}

function StockCell({ id }: { id: string }) {
  const p = useNode(id);
  return <span data-id={id} className="stock-count" style={{ opacity: p?.stock <= 0 ? 0.5 : 1 }}>{p?.stock} left</span>;
}

function ActionCell({ id }: { id: string }) {
  const p = useNode(id);
  const action = useNode(`buy:${id}`, { loading: false, error: null });

  if (!p) return null;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
      <Button
        className="buy-button"
        data-id={id}
        label={action.loading ? "..." : "buy"}
        disabled={action.loading || p.stock <= 0}
        onClick={() => buy(id)}
        severity={action.error ? "danger" : "secondary"}
        size="small"
      />
      {action.error && <span className="error-msg" data-id={id} style={{ color: '#b00020', fontSize: '0.85rem' }}>failed</span>}
    </div>
  );
}

function buy(id: string) {
  const p = get(id);
  if (!p || p.stock <= 0) return;
  const next = { ...p, stock: p.stock - 1 };
  set(id, next);
  ask(`buy:${id}`, async () => {
    await new Promise(r => setTimeout(r, 200));
    if (Math.random() < 0.2) throw new Error(`fake db timeout for ${id}`);
    return next;
  }, next).catch(e => {
    set(id, p);
  });
}

function App() {
  const inv = useNode('inventory', { data: [], loading: false, error: null });
  const filter = useNode('filter', '');
  const errors = useNode('sys:errors', []);

  if (inv.error) return <div id="status" style={{ color: 'red' }}>fatal: {inv.error.message}</div>;

  const filtered = (inv.data || []).filter(row => {
    const p = get(row.id);
    return p && p.name.toLowerCase().includes(filter.toLowerCase());
  });

  return (
    <div>
      {errors.length > 0 && (
        <div id="errors" style={{ position: 'fixed', top: 20, right: 20, zIndex: 9999 }}>
          {errors.map((e, i) => (
            <div key={i} style={{ background: '#b00020', color: 'white', padding: 10, marginBottom: 5, borderRadius: 4, display: 'flex', gap: 10, alignItems: 'center' }}>
              System Alert: {e.message}
              <Button className="dismiss-error" icon="pi pi-times" rounded text severity="danger" aria-label="Cancel" onClick={() => {
                set('sys:errors', errors.filter((_, idx) => idx !== i));
              }} />
            </div>
          ))}
        </div>
      )}
      <div style={{ marginBottom: 20 }}>
        <input
          id="filter"
          placeholder="filter products"
          value={filter}
          onInput={(e) => set('filter', e.currentTarget.value)}
          style={{ padding: 8, width: 200 }}
        />
        <p id="status">{filtered.length} products</p>
      </div>
      <div className="card">
        <DataTable value={filtered} dataKey="id" size="small" showGridlines stripedRows className="inventory-table" tableStyle={{ width: '100%', tableLayout: 'fixed' }}>
          <Column header="Product" body={nameBody} style={{ width: '50%' }} />
          <Column header="Stock" body={stockBody} style={{ width: '25%' }} />
          <Column header="Action" body={actionBody} style={{ width: '25%' }} />
        </DataTable>
      </div>
    </div>
  );
}

boot();
render(<App />, document.getElementById('app')!);
