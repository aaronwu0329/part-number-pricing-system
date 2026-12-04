import type { PriceLevel } from './types';

export const priceLevels: { value: PriceLevel; label: string }[] = [
  { value: 'srp_ref', label: 'SRP 參考價' },
  { value: 'svp_bl', label: 'SVP BL' }, { value: 'svp_d', label: 'SVP D' },
  { value: 'svp_e', label: 'SVP E' }, { value: 'svp_f', label: 'SVP F' },
  { value: 'svp_g', label: 'SVP G' }, { value: 'svp_h', label: 'SVP H' },
  { value: 'svp_i', label: 'SVP I' }, { value: 'svp_j', label: 'SVP J' },
  { value: 'svp_ed', label: 'SVP ED' }, { value: 'svp_gv', label: 'SVP GV' }
];
