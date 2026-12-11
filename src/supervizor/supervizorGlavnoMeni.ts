export interface SupervizorMeniStavka {
  id: 'izvestai' | 'odjava';
  naslov: string;
  dozvolenoZaGazda: boolean;
}

export const SUPERVIZOR_GLAVNO_MENI: SupervizorMeniStavka[] = [
  {
    id: 'izvestai',
    naslov: 'Преглед на извештаи',
    dozvolenoZaGazda: true,
  },
  {
    id: 'odjava',
    naslov: 'Одјави се',
    dozvolenoZaGazda: true,
  },
];
