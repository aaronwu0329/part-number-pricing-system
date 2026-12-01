export function productKey(text: string): string {
  return text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '');
}

export function isRedHatFamily(name: string): boolean {
  return /\bred[\s-]*hat\b|^(?:rt\s+)?rh(?:el|acm|tssc)?\b/i.test(name.trim());
}

export function matchesProductLookup(name: string, query: string): boolean {
  const key = productKey(query);
  if (!key) return false;
  return (key === 'redhat' && isRedHatFamily(name)) || productKey(name).includes(key);
}
