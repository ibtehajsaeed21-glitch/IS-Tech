import React from 'react';
import { Home, LayoutGrid, Search, ShoppingBag, User } from 'lucide-react';
import type { AppRoute } from './Header';

interface MobileBottomNavProps {
  currentRoute: AppRoute;
  cartCount: number;
  onNavigate: (route: AppRoute, params?: Record<string, string>) => void;
  onOpenCart: () => void;
  onFocusSearch: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentRoute,
  cartCount,
  onNavigate,
  onOpenCart,
  onFocusSearch,
}) => {
  if (currentRoute === 'admin' || currentRoute === 'product') return null;

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-zinc-200 px-2 py-1 grid grid-cols-5 gap-1 no-print"
    >
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
          currentRoute === 'home' ? 'text-blue-600' : 'text-slate-600'
        }`}
      >
        <Home className="w-4 h-4" />
        <span>Home</span>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('catalog', { category: 'all' })}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
          currentRoute === 'catalog' ? 'text-blue-600' : 'text-slate-600'
        }`}
      >
        <LayoutGrid className="w-4 h-4" />
        <span>Categories</span>
      </button>

      <button
        type="button"
        onClick={onFocusSearch}
        className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-600"
      >
        <Search className="w-4 h-4" />
        <span>Search</span>
      </button>

      <button
        type="button"
        onClick={onOpenCart}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium relative ${
          currentRoute === 'cart' ? 'text-blue-600' : 'text-slate-600'
        }`}
      >
        <ShoppingBag className="w-4 h-4" />
        <span>Cart ({cartCount})</span>
      </button>

      <button
        type="button"
        onClick={() => onNavigate('account')}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
          currentRoute === 'account' ? 'text-blue-600' : 'text-slate-600'
        }`}
      >
        <User className="w-4 h-4" />
        <span>Account</span>
      </button>
    </nav>
  );
};
