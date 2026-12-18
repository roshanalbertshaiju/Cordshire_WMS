import logoImg from '../fleet/assets/logo.png';

export interface CompanyProfile {
  nameEn: string;
  nameAr: string;
  divisionEn: string;
  divisionAr: string;
  crNumber: string;
  vatNumber: string;
  addressEn: string;
  addressAr: string;
  phone: string;
  email: string;
  website: string;
  logoUrl: string;
}

/**
 * Single source of truth for commercial letterhead branding across
 * Asset Hub A4 documents, Reports, QR Labels, and Fleet printables.
 * Replace placeholder values with your live legal entity details.
 */
export const COMPANY_PROFILE: CompanyProfile = {
  nameEn: 'XYZ Company',
  nameAr: 'شركة إكس واي زد',
  divisionEn: 'Asset Hub & Fleet Logistics Division',
  divisionAr: 'قسم إدارة الأصول والأسطول والخدمات اللوجستية',
  crNumber: '0000000000',
  vatNumber: '000000000000000',
  addressEn: '123 Business District, City, Country',
  addressAr: '١٢٣ حي الأعمال، المدينة، الدولة',
  phone: '+000 00 000 0000',
  email: 'assets@xyz-company.com',
  website: 'www.xyz-company.com',
  logoUrl: logoImg,
};
