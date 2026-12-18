import type { ComponentType } from 'react';

export interface EquipmentProps {
  initialTab?: string;
  scope?: 'assets' | 'fleet';
  navigateTo?: (path: string) => void;
}

declare const Equipment: ComponentType<EquipmentProps>;
export default Equipment;
