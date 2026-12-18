import React, { createContext, useContext, useState, ReactNode } from 'react';

interface WarehouseContextType {
  selectedWarehouseId: string; // 'ALL' or specific warehouse id
  setSelectedWarehouseId: (id: string) => void;
}

const WarehouseContext = createContext<WarehouseContextType | undefined>(undefined);

export const WarehouseProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [selectedWarehouseId, setSelectedWarehouseIdState] = useState<string>(() => {
    try {
      return localStorage.getItem('ruwa_active_site') || 'ALL';
    } catch {
      return 'ALL';
    }
  });

  const setSelectedWarehouseId = (id: string) => {
    setSelectedWarehouseIdState(id);
    try {
      localStorage.setItem('ruwa_active_site', id);
    } catch {
      // ignore
    }
  };

  return (
    <WarehouseContext.Provider value={{ selectedWarehouseId, setSelectedWarehouseId }}>
      {children}
    </WarehouseContext.Provider>
  );
};

export const useWarehouseScope = (): WarehouseContextType => {
  const ctx = useContext(WarehouseContext);
  if (!ctx) throw new Error('useWarehouseScope must be used within WarehouseProvider');
  return ctx;
};
