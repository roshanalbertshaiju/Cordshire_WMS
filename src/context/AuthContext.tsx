import React, { createContext, useContext, useState, ReactNode } from 'react';

export type UserRole =
  | 'executive_director'
  | 'admin'
  | 'warehouse_manager'
  | 'storekeeper'
  | 'maintenance_tech'
  | 'viewer';

export interface DemoUser {
  id: string;
  employeeNo?: string;
  fullName: string;
  fullNameAr: string;
  role: UserRole;
  department?: string;
  email: string;
  phone?: string;
  siteScope: string;
  authorizedWarehouseIds: string[] | 'ALL';
  allowedModules?: string[];
  status?: 'active' | 'inactive';
  isSystem?: boolean;
}

const USERS_STORAGE_KEY = 'ruwa_rbac_users_v1';

export const DEMO_USERS: DemoUser[] = [
  {
    id: 'usr-ed',
    employeeNo: 'EMP001',
    fullName: 'Faisal Al-Rashid',
    fullNameAr: 'فيصل الراشد',
    role: 'executive_director',
    department: 'Executive Board',
    email: 'executive.director@ruwa.sa',
    phone: '+966 50 100 0001',
    siteScope: 'All Sites • Full Access',
    authorizedWarehouseIds: 'ALL',
    status: 'active',
    isSystem: true,
  },
  {
    id: 'usr-admin',
    employeeNo: 'EMP002',
    fullName: 'Musa Al-Saadi',
    fullNameAr: 'موسى السعدي',
    role: 'admin',
    department: 'IT & ERP Admin',
    email: 'musa.alsaadi@ruwa.sa',
    phone: '+966 50 100 0002',
    siteScope: 'All Sites',
    authorizedWarehouseIds: 'ALL',
    status: 'active',
    isSystem: true,
  },
  {
    id: 'usr-wm',
    employeeNo: 'EMP003',
    fullName: 'Nader Al-Hussaini',
    fullNameAr: 'نادر الحسيني',
    role: 'warehouse_manager',
    department: 'Supply Chain & Stores',
    email: 'nader.h@ruwa.sa',
    phone: '+966 50 100 0003',
    siteScope: 'HQ & Project Sites',
    authorizedWarehouseIds: 'ALL',
    status: 'active',
    isSystem: true,
  },
  {
    id: 'usr-sk',
    employeeNo: 'EMP004',
    fullName: 'Ahmed Rob',
    fullNameAr: 'أحمد روب',
    role: 'storekeeper',
    department: 'Site Operations',
    email: 'ahmed.rob@ruwa.sa',
    phone: '+966 50 100 0004',
    siteScope: 'TPH / Consumables',
    authorizedWarehouseIds: ['wh-tph', 'wh-glf'],
    status: 'active',
    isSystem: true,
  },
  {
    id: 'usr-mt',
    employeeNo: 'EMP005',
    fullName: 'Khalid Al-Otaibi',
    fullNameAr: 'خالد العتيبي',
    role: 'maintenance_tech',
    department: 'Fleet & Heavy Equip.',
    email: 'khalid.m@ruwa.sa',
    phone: '+966 50 100 0005',
    siteScope: 'Fleet & Heavy Equip.',
    authorizedWarehouseIds: 'ALL',
    status: 'active',
    isSystem: true,
  },
  {
    id: 'usr-vw',
    employeeNo: 'EMP006',
    fullName: 'Finance Auditor',
    fullNameAr: 'المدقق المالي',
    role: 'viewer',
    department: 'Finance & Audit',
    email: 'audit@ruwa.sa',
    phone: '+966 50 100 0006',
    siteScope: 'Read-Only',
    authorizedWarehouseIds: 'ALL',
    status: 'active',
    isSystem: true,
  },
];

export const ROLE_LABELS: Record<UserRole, { en: string; ar: string }> = {
  executive_director: { en: 'Executive Director', ar: 'المدير التنفيذي' },
  admin: { en: 'System Admin', ar: 'مدير النظام' },
  warehouse_manager: { en: 'Warehouse Manager', ar: 'مدير المستودعات' },
  storekeeper: { en: 'Site Storekeeper', ar: 'أمين المستودع' },
  maintenance_tech: { en: 'Maintenance / Fleet', ar: 'فني الصيانة والأسطول' },
  viewer: { en: 'Executive / Auditor', ar: 'مدقق / عرض فقط' },
};

export const ROLE_ALLOWED_MODULES: Record<UserRole, string[]> = {
  executive_director: ['dashboard', 'requests', 'assets', 'fleet', 'stores', 'reports', 'users'],
  admin: ['dashboard', 'requests', 'assets', 'fleet', 'stores', 'reports', 'users'],
  warehouse_manager: ['dashboard', 'requests', 'assets', 'fleet', 'stores', 'reports'],
  storekeeper: ['dashboard', 'assets', 'stores'],
  maintenance_tech: ['dashboard', 'assets', 'fleet'],
  viewer: ['dashboard', 'assets', 'stores', 'reports'],
};

export function getUserAllowedModules(user: DemoUser): string[] {
  if (Array.isArray(user.allowedModules)) return user.allowedModules;
  return ROLE_ALLOWED_MODULES[user.role] || [];
}

interface AuthContextType {
  users: DemoUser[];
  currentUser: DemoUser;
  isAuthenticated: boolean;
  signIn: (email?: string) => void;
  signOut: () => void;
  switchRole: (userId: string) => void;
  addUser: (input: Omit<DemoUser, 'id' | 'isSystem'>) => DemoUser;
  updateUser: (userId: string, patch: Partial<Omit<DemoUser, 'id'>>) => void;
  removeUser: (userId: string) => void;
  resetUsers: () => void;
  canWriteAssets: boolean;
  canManageTransfers: boolean;
  canManageMaintenance: boolean;
  canManageConsumables: boolean;
  canApproveRequests: boolean;
  canManageGovernance: boolean;
  canAccessWarehouse: (warehouseId: string) => boolean;
  canAccessModule: (moduleId: string) => boolean;
  canAccessSubmodule: (moduleId: string, submoduleId: string) => boolean;
  isAdmin: boolean;
  isExecutiveDirector: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function loadStoredUsers(): DemoUser[] {
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) return DEMO_USERS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEMO_USERS;
    const storedIds = new Set(parsed.map((u: DemoUser) => u.id));
    const missingSystem = DEMO_USERS.filter((u) => !storedIds.has(u.id));
    return [...missingSystem, ...parsed];
  } catch {
    return DEMO_USERS;
  }
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [users, setUsers] = useState<DemoUser[]>(() => loadStoredUsers());

  const [currentUserId, setCurrentUserId] = useState<string>(() => {
    try {
      return localStorage.getItem('ruwa_demo_user') || 'usr-ed';
    } catch {
      return 'usr-ed';
    }
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ruwa_signed_out') !== '1';
    } catch {
      return true;
    }
  });

  const persistUsers = (next: DemoUser[]) => {
    setUsers(next);
    try {
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const currentUser = users.find((u) => u.id === currentUserId) || users[0] || DEMO_USERS[0];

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

  const addUser = (input: Omit<DemoUser, 'id' | 'isSystem'>): DemoUser => {
    const nextIdx = users.length + 1;
    const created: DemoUser = {
      ...input,
      id: `usr-${Date.now().toString(36)}`,
      employeeNo: input.employeeNo?.trim() || `EMP${String(nextIdx).padStart(3, '0')}`,
      status: input.status || 'active',
      isSystem: false,
    };
    persistUsers([...users, created]);
    return created;
  };

  const updateUser = (userId: string, patch: Partial<Omit<DemoUser, 'id'>>) => {
    persistUsers(users.map((u) => (u.id === userId ? { ...u, ...patch } : u)));
  };

  const removeUser = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    if (!target || target.isSystem) return;
    const next = users.filter((u) => u.id !== userId);
    persistUsers(next);
    if (currentUserId === userId) {
      switchRole(next[0]?.id || 'usr-ed');
    }
  };

  const resetUsers = () => {
    persistUsers(DEMO_USERS);
    switchRole('usr-ed');
  };

  const signIn = (email?: string) => {
    if (email) {
      const matched = users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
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
  const isFullAccess = r === 'executive_director' || r === 'admin';
  const allowedMods = getUserAllowedModules(currentUser);
  const canAccessWarehouse = (warehouseId: string) =>
    currentUser.authorizedWarehouseIds === 'ALL' ||
    currentUser.authorizedWarehouseIds.includes(warehouseId);
  const canAccessModule = (moduleId: string) => allowedMods.includes(moduleId);
  const canAccessSubmodule = (moduleId: string, submoduleId: string) => {
    if (!canAccessModule(moduleId)) return false;
    if (moduleId === 'requests' && submoduleId === 'governance') return isFullAccess;
    return true;
  };

  return (
    <AuthContext.Provider
      value={{
        users,
        currentUser,
        isAuthenticated,
        signIn,
        signOut,
        switchRole,
        addUser,
        updateUser,
        removeUser,
        resetUsers,
        isAdmin: isFullAccess,
        isExecutiveDirector: r === 'executive_director',
        canWriteAssets: isFullAccess || r === 'warehouse_manager',
        canManageTransfers: isFullAccess || r === 'warehouse_manager' || r === 'storekeeper',
        canManageMaintenance: isFullAccess || r === 'warehouse_manager' || r === 'maintenance_tech',
        canManageConsumables: isFullAccess || r === 'warehouse_manager' || r === 'storekeeper',
        canApproveRequests: isFullAccess || r === 'warehouse_manager',
        canManageGovernance: isFullAccess,
        canAccessWarehouse,
        canAccessModule,
        canAccessSubmodule,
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
