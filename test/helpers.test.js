import { describe, it, expect } from 'vitest';
import {
  toNumber,
  normalizeCode,
  normalizeKey,
  getRecintoName,
  getComuna,
  getLat,
  getLon,
  pickProp,
  isNumericColumn,
} from '../src/utils/helpers.js';

describe('toNumber — parseo tolerante de números', () => {
  it('pasa números tal cual', () => {
    expect(toNumber(500)).toBe(500);
    expect(toNumber(0)).toBe(0);
    expect(toNumber(-39.8)).toBe(-39.8);
  });
  it('trata el punto como separador de miles (formato es-CL)', () => {
    expect(toNumber('1.200')).toBe(1200);
    expect(toNumber('1.200.000')).toBe(1200000);
  });
  it('respeta el punto decimal cuando no es patrón de miles', () => {
    expect(toNumber('1.2')).toBe(1.2);
    expect(toNumber('39.85')).toBe(39.85);
  });
  it('maneja mezclas miles+decimal', () => {
    expect(toNumber('1.234,56')).toBe(1234.56);
    expect(toNumber('1,234.56')).toBe(1234.56);
  });
  it('coma como decimal', () => {
    expect(toNumber('12,5')).toBe(12.5);
  });
  it('devuelve null para vacío o no numérico', () => {
    expect(toNumber('')).toBeNull();
    expect(toNumber(null)).toBeNull();
    expect(toNumber(undefined)).toBeNull();
    expect(toNumber('abc')).toBeNull();
  });
});

describe('normalizeCode — cruce tolerante a ceros a la izquierda', () => {
  it('02596 y 2596 son equivalentes', () => {
    expect(normalizeCode('02596')).toBe(normalizeCode('2596'));
    expect(normalizeCode('02596')).toBe('2596');
  });
  it('conserva el cero cuando el valor es cero', () => {
    expect(normalizeCode('0')).toBe('0');
    expect(normalizeCode('00')).toBe('0');
  });
  it('null/vacío → null', () => {
    expect(normalizeCode(null)).toBeNull();
    expect(normalizeCode('')).toBeNull();
  });
});

describe('normalizeKey', () => {
  it('recorta y pasa a minúsculas', () => {
    expect(normalizeKey('  R1 ')).toBe('r1');
    expect(normalizeKey('')).toBeNull();
  });
});

describe('getters de atributos (tolerantes a mayúsculas y a lo inyectado en el cruce)', () => {
  it('nombre prioriza __recintoNombre del cruce', () => {
    expect(getRecintoName({ __recintoNombre: 'ESC ALFA', nombre: 'otro' })).toBe('ESC ALFA');
    expect(getRecintoName({ RECINTO: 'ESC BETA' })).toBe('ESC BETA');
    expect(getRecintoName({})).toBeNull();
  });
  it('comuna desde GeoJSON o respaldo del Excel', () => {
    expect(getComuna({ comuna: 'VALDIVIA' })).toBe('VALDIVIA');
    expect(getComuna({ __recintoComuna: 'CORRAL' })).toBe('CORRAL');
  });
  it('lat/lon validan rango y aceptan __lat/__lon', () => {
    expect(getLat({ __lat: '-39.85' })).toBeCloseTo(-39.85);
    expect(getLon({ longitud: '-73.2' })).toBeCloseTo(-73.2);
    expect(getLat({ latitud: '999' })).toBeNull(); // fuera de rango
  });
});

describe('pickProp', () => {
  it('encuentra por coincidencia sin distinguir mayúsculas', () => {
    expect(pickProp({ Comuna: 'X' }, ['comuna'])).toBe('X');
    expect(pickProp({ a: '' }, ['a'])).toBeNull();
  });
});

describe('isNumericColumn', () => {
  it('detecta columnas mayoritariamente numéricas', () => {
    const rows = [{ c: '10' }, { c: '20' }, { c: 'x' }];
    expect(isNumericColumn(rows, 'c')).toBe(true);
  });
});
