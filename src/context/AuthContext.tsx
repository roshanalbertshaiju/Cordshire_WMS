import React, { createContext, useContext, useState, ReactNode } from 'react';

export type UserRole = 'admin' | 'warehouse_manager' | 'storekeeper' | 'maintenance_tech' | 'viewer';

export interface DemoUser {
  id: string;
  fullName: string;
  fullNameAr: string;
  role: UserRole;
  email: string;
  siteScope: string;
  authorizedWarehouseIds: string[] | 'ALL';
}

export const DEMO_USERS: DemoUser[] = [
  {
    id: 'usr-admin',
    fullName: 'Musa Al-Saadi',
    fullNameAr: 'موسى السعدي',
    role: 'admin',
    email: 'musa.alsaadi@ruwa.sa',
    siteScope: 'All Sites',
    authorizedWarehouseIds: 'ALL',
  },
  {
    id: 'usr-wm',
    fullName: 'Nader Al-Hussaini',
    fullNameAr: 'نادر الحسيني',
    role: 'warehouse_manager',
    email: 'nader.h@ruwa.sa',
    siteScope: 'HQ & Project Sites',
    authorizedWarehouseIds: 'ALL',
  },
  {
    id: 'usr-sk',
    fullName: 'Ahmed Rob',
    fullNameAr: 'أحمد روب',
    role: 'storekeeper',
    email: 'ahmed.rob@ruwa.sa',
    siteScope: 'TPH / Consumables',
    authorizedWarehouseIds: ['wh-tph', 'wh-glf'],
  },
  {
    id: 'usr-mt',
    fullName: 'Khalid Al-Otaibi',
    fullNameAr: 'خالد العتيبي',
    role: 'maintenance_tech',
    email: 'khalid.m@ruwa.sa',
    siteScope: 'Fleet & Heavy Equip.',
    authorizedWarehouseIds: 'ALL',
  },
  {
    id: 'usr-vw',
    fullName: 'Finance Auditor',
    fullNameAr: 'المدقق المالي',
    role: 'viewer',
    email: 'audit@ruwa.sa',
    siteScope: 'Read-Only',
    authorizedWarehouseIds: 'ALL',
  },
];

export const ROLE_LABELS: Record<UserRole, { en: string; ar: string }> = {
  admin: { en: 'System Admin', ar: 'مدير النظام' },
  warehouse_manager: { en: 'Warehouse Manager', ar: 'مدير المستودعات' },
  storekeeper: { en: 'Site Storekeeper', ar: 'أمين المستودع' },
  maintenance_tech: { en: 'Maintenance / Fleet', ar: 'فني الصيانة والأسطول' },
  viewer: { en: 'Executive / Auditor', ar: 'مدقق / عرض فقط' },
};

interface AuthContextType {
  currentUser: DemoUser;
  isAuthenticated: boolean;
  signIn: (email?: string) => void;
  signOut: () => void;
  switchRole: (userId: string) => void;
  canWriteAssets: boolean;
  canManageTransfers: boolean;
  canManageMaintenance: boolean;
  canManageConsumables: boolean;
  canApproveRequests: boolean;
  canManageGovernance: boolean;
  canAccessWarehouse: (warehouseId: string) => boolean;
  isAdmin: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [currentUserId, setCurrentUserId] = useState<string>(() => {
    try {
      return localStorage.getItem('ruwa_demo_user') || 'usr-admin';
    } catch {
      return 'usr-admin';
    }
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ruwa_signed_out') !== '1';
    } catch {
      return true;
    }
  });

  const currentUser = DEMO_USERS.find((u) => u.id === currentUserId) || DEMO_USERS[0];

  const switchRole = (userId: string) => {
    setCurrentUserId(userId);
    setIsAuthenticated(true);
    try {
      localStorage.setItem('ruwa_demo_user', userId);
      localStorage.removeItem('ruwa_signed_out');
    } catch {
      // ignore
    }
  };

  const signIn = (email?: string) => {
    if (email) {
      const matched = DEMO_USERS.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
      if (matched) {
        setCurrentUserId(matched.id);
        try {
          localStorage.setItem('ruwa_demo_user', matched.id);
        } catch {
          // ignore
        }
      }
    }
    setIsAuthenticated(true);
    try {
      localStorage.removeItem('ruwa_signed_out');
    } catch {
      // ignore
    }
  };

  const signOut = () => {
    setIsAuthenticated(false);
    try {
      localStorage.setItem('ruwa_signed_out', '1');
    } catch {
      // ignore
    }
  };

  const r = currentUser.role;
  const canAccessWarehouse = (warehouseId: string) =>
    currentUser.authorizedWarehouseIds === 'ALL' ||
    currentUser.authorizedWarehouseIds.includes(warehouseId);

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isAuthenticated,
        signIn,
        signOut,
        switchRole,
        isAdmin: r === 'admin',
        canWriteAssets: r === 'admin' || r === 'warehouse_manager',
        canManageTransfers: r === 'admin' || r === 'warehouse_manager' || r === 'storekeeper',
        canManageMaintenance: r === 'admin' || r === 'warehouse_manager' || r === 'maintenance_tech',
        canManageConsumables: r === 'admin' || r === 'warehouse_manager' || r === 'storekeeper',
        canApproveRequests: r === 'admin' || r === 'warehouse_manager',
        canManageGovernance: r === 'admin',
        canAccessWarehouse,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
