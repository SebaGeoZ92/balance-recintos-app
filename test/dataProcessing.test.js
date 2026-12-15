import { describe, it, expect } from 'vitest';
import {
  runCalculation,
  joinExcel,
  guessColumn,
  filterByRegion,
  aggregateSubset,
  getFeatureId,
  uniqueComunas,
  uniqueRecintos,
} from '../src/services/dataProcessing.js';

const feat = (props) => ({ type: 'Feature', properties: props });
const calcBase = {
  mode: 'electoral',
  varCapacidad: 'neto',
  varConteo: 'conteo',
  isTables: false,
  electorsPerTable: 250,
};

describe('runCalculation — motor electoral', () => {
  it('capacidad del archivo en electores: ÷400 → mesas → balance', () => {
    // neto 2000 electores → floor(2000/400)=5 mesas → 5*250=1250 − 1667 = -417
    const feats = [feat({ cod: '02662', neto: 2000, conteo: 1667 })];
    const { results, totals } = runCalculation(feats, 'cod', calcBase);
    expect(results['02662'].mesasFisicas).toBe(5);
    expect(results['02662'].value).toBe(-417);
    expect(results['02662'].status).toBe('sobrecupo');
    expect(totals.sobrecupo).toBe(1);
  });

  it('override de capacidad (ficha/manual) es SIEMPRE en mesas, sin ÷400', () => {
    // override 6 mesas → 6*250=1500 − 1667 = -167
    const feats = [feat({ cod: '02662', neto: 2000, conteo: 1667 })];
    const { results } = runCalculation(feats, 'cod', calcBase, {
      '02662': { capacidad_real: 6 },
    });
    expect(results['02662'].mesasFisicas).toBe(6);
    expect(results['02662'].value).toBe(-167);
    expect(results['02662'].overridden).toBe(true);
  });

  it('toggle "Mesas": el valor del archivo se toma como mesas directas', () => {
    const feats = [feat({ cod: 'A', capm: 6, conteo: 1667 })];
    const calc = { ...calcBase, varCapacidad: 'capm', isTables: true };
    const { results } = runCalculation(feats, 'cod', calc);
    expect(results['A'].mesasFisicas).toBe(6);
    expect(results['A'].value).toBe(-167);
  });

  it('what-if: una propuesta aprobada traslada demanda y mejora el balance', () => {
    // relief 2 mesas → conteo 1667 - 2*250 = 1167 → 1250 - 1167 = +83 holgura
    const feats = [feat({ cod: '02662', neto: 2000, conteo: 1667 })];
    const { results } = runCalculation(feats, 'cod', calcBase, {}, { '02662': 2 });
    expect(results['02662'].conteo).toBe(1167);
    expect(results['02662'].value).toBe(83);
    expect(results['02662'].status).toBe('holgura');
  });

  it('la demanda descongestionada nunca baja de 0', () => {
    const feats = [feat({ cod: 'A', neto: 2000, conteo: 100 })];
    const { results } = runCalculation(feats, 'cod', calcBase, {}, { A: 10 });
    expect(results['A'].conteo).toBe(0);
  });

  it('override "resuelto" recolorea a estado resuelto', () => {
    const feats = [feat({ cod: 'A', neto: 2000, conteo: 5000 })];
    const { results, totals } = runCalculation(feats, 'cod', calcBase, {
      A: { resuelto: true },
    });
    expect(results['A'].status).toBe('resuelto');
    expect(totals.resuelto).toBe(1);
  });

  it('sin capacidad o sin conteo → sinDato (no rompe el agregado)', () => {
    const feats = [
      feat({ cod: 'A', neto: 2000 }), // sin conteo
      feat({ cod: 'B', conteo: 100 }), // sin capacidad
    ];
    const { results, totals } = runCalculation(feats, 'cod', calcBase);
    expect(results['A'].status).toBe('sinDato');
    expect(results['B'].status).toBe('sinDato');
    expect(totals.sinDato).toBe(2);
    expect(totals.count).toBe(0);
  });

  it('modo simbología solo asigna neutral con el valor crudo', () => {
    const feats = [feat({ cod: 'A', neto: 2000, conteo: 1 })];
    const calc = { ...calcBase, mode: 'symbology' };
    const { results } = runCalculation(feats, 'cod', calc);
    expect(results['A'].status).toBe('neutral');
    expect(results['A'].value).toBe(2000);
  });
});

describe('aggregateSubset — KPIs de un subconjunto', () => {
  it('suma solo los ids indicados', () => {
    const feats = [
      feat({ cod: 'A', neto: 4000, conteo: 100 }), // holgura
      feat({ cod: 'B', neto: 400, conteo: 5000 }), // sobrecupo
    ];
    const { results } = runCalculation(feats, 'cod', calcBase);
    const agg = aggregateSubset(results, ['A']);
    expect(agg.count).toBe(1);
    expect(agg.holgura).toBe(1);
    expect(agg.sobrecupo).toBe(0);
  });
});

describe('joinExcel — cruce y arrastre de atributos', () => {
  it('cruza por llave y arrastra valor, nombre, comuna y coordenadas', () => {
    const feats = [feat({ ID: 'R1' }), feat({ ID: 'R2' })];
    const excel = {
      rows: [{ COD: 'R1', CAP: 450, NOM: 'Escuela Alfa', COM: 'Valdivia', LAT: -39.8, LON: -73.2 }],
      keyColumn: 'COD',
      valueColumn: 'CAP',
      nameColumn: 'NOM',
      comunaColumn: 'COM',
      latColumn: 'LAT',
      lonColumn: 'LON',
    };
    const res = joinExcel(feats, excel, 'ID');
    expect(res.matched).toBe(1);
    expect(feats[0].properties.CAP).toBe(450);
    expect(feats[0].properties.__recintoNombre).toBe('Escuela Alfa');
    expect(feats[0].properties.__recintoComuna).toBe('Valdivia');
    expect(feats[0].properties.__lat).toBe(-39.8);
    expect(feats[1].properties.__joinMatched).toBe(false); // R2 no cruza
  });
});

describe('guessColumn — autodetección de columnas', () => {
  it('exacto primero, luego parcial', () => {
    expect(guessColumn(['CAPACIDAD REAL', 'cod_rec'], ['capacidad real'])).toBe('CAPACIDAD REAL');
    expect(guessColumn(['nombre_recinto'], ['recinto'])).toBe('nombre_recinto');
    expect(guessColumn(['x', 'y'], ['comuna'])).toBeNull();
  });
});

describe('filterByRegion / uniques', () => {
  const geo = {
    type: 'FeatureCollection',
    features: [
      feat({ cod: 'A', REG: 'XIV', __recintoComuna: 'CORRAL', __recintoNombre: 'E1' }),
      feat({ cod: 'B', REG: 'XIV', __recintoComuna: 'VALDIVIA', __recintoNombre: 'E2' }),
      feat({ cod: 'C', REG: 'X', __recintoComuna: 'OSORNO', __recintoNombre: 'E3' }),
    ],
  };
  it('filtra por valor de región', () => {
    expect(filterByRegion(geo, 'REG', 'XIV')).toHaveLength(2);
  });
  it('lista comunas y recintos únicos', () => {
    const xiv = filterByRegion(geo, 'REG', 'XIV');
    expect(uniqueComunas(xiv)).toEqual(['CORRAL', 'VALDIVIA']);
    expect(uniqueRecintos(xiv, 'CORRAL')).toEqual(['E1']);
  });
});

describe('getFeatureId', () => {
  it('usa la llave elegida', () => {
    expect(getFeatureId(feat({ cod: '02917' }), 'cod')).toBe('02917');
    expect(getFeatureId(feat({ cod: '' }), 'cod')).toBeNull();
  });
});
