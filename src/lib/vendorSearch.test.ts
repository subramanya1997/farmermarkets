import { describe, it, expect } from 'bun:test';
import { PRODUCT_CODES } from './listingEdits';
import { DIRECTORY_PRODUCT_CODES } from './directoryVendorRules';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';

describe('oils_vinegars category', () => {
  it('is included in PRODUCT_CODES', () => {
    expect(PRODUCT_CODES).toContain('oils_vinegars');
  });

  it('is included in DIRECTORY_PRODUCT_CODES', () => {
    expect(DIRECTORY_PRODUCT_CODES).toContain('oils_vinegars');
  });

  it('has a label in PRODUCT_LABELS', () => {
    expect(PRODUCT_LABELS).toHaveProperty('oils_vinegars');
    expect(PRODUCT_LABELS.oils_vinegars).toBe('Oils & vinegars');
  });

  it('appears in the correct position in PRODUCT_CODES (after wine)', () => {
    const codes = [...PRODUCT_CODES];
    const wineIndex = codes.indexOf('wine');
    const oilsIndex = codes.indexOf('oils_vinegars');
    expect(oilsIndex).toBeGreaterThan(wineIndex);
  });
});

describe('product category validation', () => {
  it('all PRODUCT_CODES have labels', () => {
    for (const code of PRODUCT_CODES) {
      expect(PRODUCT_LABELS).toHaveProperty(code);
      expect(typeof PRODUCT_LABELS[code as keyof typeof PRODUCT_LABELS]).toBe('string');
      expect(PRODUCT_LABELS[code as keyof typeof PRODUCT_LABELS].length).toBeGreaterThan(0);
    }
  });

  it('PRODUCT_CODES and DIRECTORY_PRODUCT_CODES match', () => {
    expect([...PRODUCT_CODES].sort()).toEqual([...DIRECTORY_PRODUCT_CODES].sort());
  });

  it('no duplicate codes in PRODUCT_CODES', () => {
    const codes = [...PRODUCT_CODES];
    const uniqueCodes = [...new Set(codes)];
    expect(codes.length).toBe(uniqueCodes.length);
  });

  it('all codes are lowercase with underscores', () => {
    for (const code of PRODUCT_CODES) {
      expect(code).toMatch(/^[a-z_]+$/);
      expect(code).not.toContain(' ');
      expect(code).not.toContain('-');
    }
  });
});

describe('category gaps audit', () => {
  it('documents the current categories', () => {
    const categories = [...PRODUCT_CODES];
    
    // Current categories as of this implementation
    const expected = [
      'fresh_produce',
      'meat',
      'dairy',
      'eggs',
      'herbs',
      'crafts',
      'prepared_food',
      'baked_goods',
      'flowers',
      'honey',
      'preserves',
      'wine',
      'oils_vinegars',
    ];
    
    expect(categories).toEqual(expected);
  });

  it('identifies potential category gaps for future consideration', () => {
    // Categories mentioned in the issue as potentially missing:
    const potentialGaps = [
      'pantry_staples', // Mentioned in issue
      'spices',         // Mentioned in issue
      // 'honey',       // Already exists
      'coffee_tea',     // Mentioned in issue
      'nuts',           // Mentioned in issue
      'condiments',     // Mentioned in issue (could overlap with preserves)
    ];
    
    // This test documents gaps without failing - it's informational
    for (const gap of potentialGaps) {
      const exists = PRODUCT_CODES.includes(gap as typeof PRODUCT_CODES[number]);
      // Just log the gap status, don't fail
      if (!exists) {
        console.log(`Potential category gap: ${gap}`);
      }
    }
    
    // Always pass - this is just documentation
    expect(true).toBe(true);
  });
});
