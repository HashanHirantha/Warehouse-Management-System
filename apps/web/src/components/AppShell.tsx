import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  ArrowLeftRight,
  Database,
  LayoutGrid,
  Leaf,
  LogOut,
  MapPin,
  PackagePlus,
  PenTool,
  Smartphone,
  Warehouse,
} from 'lucide-react';
import { useApp } from '../store/AppContext';

export const AppShell: React.FC = () => {
  const { user, warehouses, activeWarehouseId, setActiveWarehouseId, logout, online } = useApp();

  const canDesign = user?.role === 'ADMIN' || user?.role === 'SUPERVISOR';

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Primary Navigation">
        <div className="sidebar-brand">
          <div className="brand-mark" aria-hidden="true">
            <Leaf size={19} />
          </div>
          <div>
            <div className="brand-name">Basilur WMS</div>
            <div className="text-xs text-muted">Tea Export Store</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section-label">Operations</div>
          <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <LayoutGrid size={18} />
            <span>Live Dashboard</span>
          </NavLink>
          <NavLink to="/find" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <MapPin size={18} />
            <span>Find Stock</span>
          </NavLink>
          <NavLink
            to="/allocate"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          >
            <PackagePlus size={18} />
            <span>Instant Allocate</span>
          </NavLink>
          <NavLink
            to="/rearrange"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          >
            <ArrowLeftRight size={18} />
            <span>Re-Arrange</span>
          </NavLink>

          <div className="nav-section-label">Warehouse Floor</div>
          <NavLink
            to="/mobile"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          >
            <Smartphone size={18} />
            <span>Floor Counter App</span>
          </NavLink>

          <div className="nav-section-label">Configuration</div>
          {canDesign && (
            <NavLink
              to="/designer"
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <PenTool size={18} />
              <span>Layout Designer</span>
            </NavLink>
          )}
          <NavLink
            to="/masterdata"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          >
            <Database size={18} />
            <span>Stores & Master Data</span>
          </NavLink>
        </nav>

        <div className="sidebar-footer">
          <div style={{ minWidth: 0 }}>
            <div className="text-sm" style={{ fontWeight: 600 }}>
              {user?.fullName}
            </div>
            <div className="text-xs text-muted">{user?.role}</div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={logout}
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <Warehouse size={18} color="var(--color-brand-primary)" />
            <select
              className="select"
              style={{ width: 'auto', minWidth: 230, fontWeight: 600 }}
              aria-label="Select Warehouse"
              value={activeWarehouseId}
              onChange={(e) => setActiveWarehouseId(e.target.value)}
            >
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>
          </div>

          <div className="topbar-right">
            <span className={`badge ${online ? 'badge-success' : 'badge-warning'}`}>
              <span className="pulse-dot" />
              {online ? 'LAN Online' : 'Offline Mode'}
            </span>
            <NavLink to="/mobile" className="btn btn-secondary btn-sm">
              <Smartphone size={15} />
              <span>Floor Mode</span>
            </NavLink>
          </div>
        </header>

        <Outlet />
      </div>
    </div>
  );
};
