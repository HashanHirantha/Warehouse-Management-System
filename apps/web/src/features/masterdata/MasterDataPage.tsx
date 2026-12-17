import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Package, PenTool, Plus, Ship, Warehouse } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useApp } from '../../store/AppContext';

interface ProductRow {
  id: string;
  itemCode: string;
  loaderCode: string | null;
  description: string;
  range: string;
  packConfig: string;
  cartonsPerPallet: number;
  barcodes: Array<{ barcode: string; type: string }>;
}

interface ContainerRow {
  id: string;
  contNo: string;
  countryIso2: string;
  status: string;
  dueDate: string | null;
  client: { name: string };
  country: { name: string; color: string };
  _count: { palletLines: number };
}

export const MasterDataPage: React.FC = () => {
  const { warehouses, refreshWarehouses, setActiveWarehouseId, user, toast } = useApp();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'warehouses' | 'products' | 'containers'>('warehouses');
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [containers, setContainers] = useState<ContainerRow[]>([]);

  // New warehouse form
  const [showWhForm, setShowWhForm] = useState(false);
  const [whCode, setWhCode] = useState('');
  const [whName, setWhName] = useState('');
  const [whWidth, setWhWidth] = useState(34);
  const [whLength, setWhLength] = useState(24);

  // New container form
  const [showContForm, setShowContForm] = useState(false);
  const [contNo, setContNo] = useState('');
  const [clientName, setClientName] = useState('');
  const [countryIso2, setCountryIso2] = useState('RU');

  const canEdit = user?.role === 'ADMIN' || user?.role === 'SUPERVISOR';

  const loadMasters = useCallback(async () => {
    const [pRes, cRes] = await Promise.all([
      apiRequest<{ products: ProductRow[] }>('/products'),
      apiRequest<{ containers: ContainerRow[] }>('/containers'),
    ]);
    setProducts(pRes.products);
    setContainers(cRes.containers);
  }, []);

  useEffect(() => {
    void loadMasters();
  }, [loadMasters]);

  const handleCreateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ warehouse: { id: string; code: string } }>('/warehouses', {
        method: 'POST',
        body: JSON.stringify({
          code: whCode,
          name: whName,
          widthM: Number(whWidth),
          lengthM: Number(whLength),
        }),
      });
      toast(`Created warehouse ${res.warehouse.code} — opening Layout Designer`, 'success');
      await refreshWarehouses();
      setActiveWarehouseId(res.warehouse.id);
      setShowWhForm(false);
      setWhCode('');
      setWhName('');
      navigate('/designer');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create warehouse', 'error');
    }
  };

  const handleCreateContainer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/containers', {
        method: 'POST',
        body: JSON.stringify({ contNo, clientName, countryIso2 }),
      });
      toast(`Added container order ${contNo}`, 'success');
      setShowContForm(false);
      setContNo('');
      setClientName('');
      await loadMasters();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add container', 'error');
    }
  };

  return (
    <main className="page-content">
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title">Warehouses & Master Data</h1>
          <p className="page-subtitle">
            Manage multiple stores (each with its own customizable layout & bay count), SKUs, and
            client container orders
          </p>
        </div>

        <div className="segmented">
          <button
            type="button"
            className={tab === 'warehouses' ? 'active' : ''}
            onClick={() => setTab('warehouses')}
          >
            Warehouses ({warehouses.length})
          </button>
          <button
            type="button"
            className={tab === 'products' ? 'active' : ''}
            onClick={() => setTab('products')}
          >
            Products ({products.length})
          </button>
          <button
            type="button"
            className={tab === 'containers' ? 'active' : ''}
            onClick={() => setTab('containers')}
          >
            Containers ({containers.length})
          </button>
        </div>
      </div>

      {tab === 'warehouses' && (
        <section className="card stack">
          <div className="row-between">
            <h2 className="section-title">Configured Warehouses</h2>
            {canEdit && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setShowWhForm((v) => !v)}
              >
                <Plus size={15} />
                <span>Add Warehouse</span>
              </button>
            )}
          </div>

          {showWhForm && (
            <form
              onSubmit={handleCreateWarehouse}
              className="card card-compact stack"
              style={{ background: 'var(--color-bg-canvas)' }}
            >
              <div className="grid-2">
                <div className="field">
                  <label>Store Code (e.g. FG2)</label>
                  <input
                    className="input mono-code"
                    value={whCode}
                    onChange={(e) => setWhCode(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>Store Name</label>
                  <input
                    className="input"
                    value={whName}
                    onChange={(e) => setWhName(e.target.value)}
                    placeholder="New Export Store"
                    required
                  />
                </div>
                <div className="field">
                  <label>Floor Width (m)</label>
                  <input
                    type="number"
                    className="input"
                    value={whWidth}
                    onChange={(e) => setWhWidth(Number(e.target.value))}
                  />
                </div>
                <div className="field">
                  <label>Floor Length (m)</label>
                  <input
                    type="number"
                    className="input"
                    value={whLength}
                    onChange={(e) => setWhLength(Number(e.target.value))}
                  />
                </div>
              </div>
              <div className="row">
                <button type="submit" className="btn btn-primary btn-sm">
                  Create & Open Layout Designer
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowWhForm(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Warehouse Name</th>
                  <th>Dimensions</th>
                  <th>Pallet Slots</th>
                  <th>Unified Bays</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {warehouses.map((w) => (
                  <tr key={w.id}>
                    <td className="mono-code">
                      <Warehouse size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                      {w.code}
                    </td>
                    <td style={{ fontWeight: 600 }}>{w.name}</td>
                    <td className="tnum">
                      {w.widthM}m × {w.lengthM}m
                    </td>
                    <td className="tnum">{w._count?.locations ?? 0}</td>
                    <td className="tnum">{w._count?.dockBays ?? 0}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setActiveWarehouseId(w.id);
                          navigate('/designer');
                        }}
                      >
                        <PenTool size={13} />
                        <span>Design Layout</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'products' && (
        <section className="card stack">
          <div className="row-between">
            <h2 className="section-title">
              <Package size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Basilur Tea SKUs & ITF-14 Barcodes
            </h2>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Item Code</th>
                  <th>Description</th>
                  <th>Range</th>
                  <th>Pack</th>
                  <th>ITF-14 Barcode</th>
                  <th>Cartons / Pallet</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className="mono-code">{p.itemCode}</td>
                    <td style={{ fontWeight: 600 }}>{p.description}</td>
                    <td>{p.range}</td>
                    <td className="text-xs text-muted">{p.packConfig}</td>
                    <td className="mono-code">{p.barcodes.map((b) => b.barcode).join(', ')}</td>
                    <td className="tnum">{p.cartonsPerPallet}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'containers' && (
        <section className="card stack">
          <div className="row-between">
            <h2 className="section-title">
              <Ship size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Client Export Container Orders
            </h2>
            {canEdit && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setShowContForm((v) => !v)}
              >
                <Plus size={15} />
                <span>Add Container</span>
              </button>
            )}
          </div>

          {showContForm && (
            <form
              onSubmit={handleCreateContainer}
              className="card card-compact stack"
              style={{ background: 'var(--color-bg-canvas)' }}
            >
              <div className="grid-2">
                <div className="field">
                  <label>Container# (e.g. RU17-01-27)</label>
                  <input
                    className="input mono-code"
                    value={contNo}
                    onChange={(e) => setContNo(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>Client Name</label>
                  <input
                    className="input"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>Country ISO2</label>
                  <select
                    className="select"
                    value={countryIso2}
                    onChange={(e) => setCountryIso2(e.target.value)}
                  >
                    <option value="RU">RU — Russia</option>
                    <option value="US">US — USA</option>
                    <option value="DE">DE — Germany</option>
                    <option value="PL">PL — Poland</option>
                    <option value="GB">GB — United Kingdom</option>
                  </select>
                </div>
              </div>
              <div className="row">
                <button type="submit" className="btn btn-primary btn-sm">
                  Save Container Order
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowContForm(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Container#</th>
                  <th>Country</th>
                  <th>Client</th>
                  <th>Status</th>
                  <th>Pallet Lines Stored</th>
                </tr>
              </thead>
              <tbody>
                {containers.map((c) => (
                  <tr key={c.id}>
                    <td className="mono-code">{c.contNo}</td>
                    <td>
                      <span className="badge badge-neutral">
                        <span
                          className="legend-swatch"
                          style={{ background: c.country.color, borderRadius: '50%' }}
                        />
                        {c.country.name}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{c.client.name}</td>
                    <td>
                      <span
                        className={`badge ${
                          c.status === 'LOADING' ? 'badge-info' : 'badge-success'
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="tnum">{c._count.palletLines}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
};
