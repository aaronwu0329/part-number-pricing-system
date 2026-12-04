import type { InstanaPriceRow } from '../src/lib/types';

export function demoRows(): InstanaPriceRow[] {
  const items = [
    ['DEMO001', 'License + SW Subscription & Support', 'License + SW Subscription & Support 12 Months', '100'],
    ['DEMO002', 'SW Subscription & Support Renewal', 'Annual SW Subscription & Support Renewal', '20'],
    ['DEMO003', 'SW Subscriptn & Supt Reinstatement', 'SW Subscription & Support Reinstatement 12 Months', '30'],
    ['DEMO004', 'Advanced Support 12 Months', 'Advanced Support 12 Months', '10'],
    ['DEMO005', 'Subscription License', 'Subscription License', '5']
  ];
  return items.map(([id, type, suffix, unitPrice]) => {
    const name = id === 'DEMO005' ? 'Demo Cloud' : 'Demo Queue';
    return {
      part_number: id, part_type: type, product_name: name, product_tradename: name,
      part_description: name + ' Authorized User ' + suffix, charge_unit: 'Authorized User',
      ibm_pid: name, software_brand: 'Demo', price_coverage: id === 'DEMO005' ? 'Month' : 'Year',
      iso_currncy_code: 'USD', price_start_date: '', price_end_date: '', srp_ref: unitPrice,
      svp_bl: String(Number(unitPrice) * 0.9), svp_d: String(Number(unitPrice) * 0.8), svp_e: '', svp_f: '', svp_g: '', svp_h: '', svp_i: '', svp_j: '', svp_ed: '', svp_gv: ''
    };
  });
}
