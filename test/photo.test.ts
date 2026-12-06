import { describe, expect, it } from 'vitest';
import { decodePhoto } from '../worker/index';

describe('decodePhoto', () => {
  it('aceita JPEG em base64', () => {
    const p = decodePhoto('data:image/jpeg;base64,' + btoa('\xff\xd8\xff abc'));
    expect(p?.mime).toBe('image/jpeg');
    expect(p?.bytes[0]).toBe(0xff);
  });
  it('recusa outros tipos e lixo', () => {
    expect(decodePhoto('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
    expect(decodePhoto('data:text/html;base64,PGI+')).toBeNull();
    expect(decodePhoto('nao e foto')).toBeNull();
  });
  it('recusa fotos grandes demais', () => {
    expect(decodePhoto('data:image/png;base64,' + btoa('x'.repeat(1_000_001)))).toBeNull();
  });
});
