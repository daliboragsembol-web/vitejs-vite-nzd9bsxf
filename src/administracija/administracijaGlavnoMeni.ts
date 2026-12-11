export interface AdministracijaMeniStavka {
  id: 'kreiranje' | 'ureduvanje' | 'odjava';
  naslov: string;
  aktivnoZaSega: boolean;
}

export const ADMINISTRACIJA_GLAVNO_MENI: AdministracijaMeniStavka[] = [
  {
    id: 'kreiranje',
    naslov: 'Креирање (во подготовка)',
    aktivnoZaSega: false,
  },
  {
    id: 'ureduvanje',
    naslov: 'Уредување (во подготовка)',
    aktivnoZaSega: false,
  },
  {
    id: 'odjava',
    naslov: 'Одјави се',
    aktivnoZaSega: true,
  },
];
