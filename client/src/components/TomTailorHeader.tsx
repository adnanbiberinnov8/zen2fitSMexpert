import React from 'react';
import { TomTailorLogo } from './TomTailorLogo';
import { Search, MapPin, User, Heart, ShoppingBag } from 'lucide-react';

export const TomTailorHeader: React.FC = () => {
  return (
    <header className="tt-nav-dark">
      {/* Top banner */}
      <div className="border-b border-white/20">
        <div className="tt-page-container">
          <div className="flex justify-between items-center py-2 text-xs">
            <span>Brezplačna vračila • trgovine</span>
            <span>Brezplačna dostava nad 60 €</span>
          </div>
        </div>
      </div>

      {/* Main navigation */}
      <div className="tt-page-container">
        <div className="flex items-center justify-between py-4">
          {/* Left navigation */}
          <nav className="hidden md:flex items-center space-x-8">
            <a href="#" className="text-white hover:text-gray-200 text-sm font-medium">
              Ženske
            </a>
            <a href="#" className="text-white hover:text-gray-200 text-sm font-medium">
              Moški
            </a>
            <a href="#" className="text-white hover:text-gray-200 text-sm font-medium">
              Otroci
            </a>
          </nav>

          {/* Logo */}
          <div className="flex-1 flex justify-center md:flex-none md:justify-start">
            <TomTailorLogo className="text-white" width={140} height={28} />
          </div>

          {/* Right icons */}
          <div className="flex items-center space-x-4">
            <button className="text-white hover:text-gray-200 p-1">
              <Search className="h-5 w-5" />
            </button>
            <button className="text-white hover:text-gray-200 p-1">
              <MapPin className="h-5 w-5" />
            </button>
            <button className="text-white hover:text-gray-200 p-1">
              <User className="h-5 w-5" />
            </button>
            <button className="text-white hover:text-gray-200 p-1">
              <Heart className="h-5 w-5" />
            </button>
            <button className="text-white hover:text-gray-200 p-1">
              <ShoppingBag className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};